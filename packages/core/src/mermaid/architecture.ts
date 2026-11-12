/**
 * A parsed architecture diagram to a network document: groups to groups,
 * services to icon nodes, junctions to small circles, and edges with the
 * sides they leave and enter by as ports.
 */

import type {
  ArchitectureDiagram,
  ArchSide,
  Label,
  Span,
} from '../mermaid-parser';
import { LIMITS } from '../model/constants';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  Side,
} from '../model/types';
import { ICON_RE } from '../schema/patterns';
import { fitId, linkId } from './ids';
import { labelText } from './labels';
import type { Warnings } from './warnings';
import { addWarning } from './warnings';

const SIDES: Record<ArchSide, Side> = {
  L: 'left',
  R: 'right',
  T: 'top',
  B: 'bottom',
};

/** Size of a junction, which Mermaid draws as a point where edges meet. */
const JUNCTION_SIZE = 16;

interface Declared {
  kind: 'group' | 'service' | 'junction';
  parent?: string;
  span: Span;
}

export function architectureToDoc(
  d: ArchitectureDiagram,
  w: Warnings
): DiagramDoc {
  const declared = new Map<string, Declared>();
  const nodes: DiagramNode[] = [];
  const groups: DiagramGroup[] = [];
  /** The Mermaid id of each element, before it was fitted. */
  const raw = new Map<object, string>();

  const title = (label: Label | undefined, id: string): string => {
    if (!label) return id.slice(0, LIMITS.textLength);
    const t = labelText(label);
    if (t.formatting)
      addWarning(
        w,
        'formatting-dropped',
        'info',
        'Formatting was taken out of the label; labels are plain text.',
        label.span
      );
    return t.text;
  };
  const icon = (value: string | undefined, at: Span): string | undefined => {
    if (value === undefined) return undefined;
    if (ICON_RE.test(value)) return value;
    addWarning(
      w,
      'invalid-value',
      'warning',
      `"${value}" is not an icon key.`,
      at
    );
    return undefined;
  };

  for (const st of d.body) {
    if (st.kind === 'accTitle' || st.kind === 'accDescr')
      addWarning(
        w,
        'unsupported-feature',
        'info',
        `"${st.kind}" text is not kept: the document has no place for it.`,
        st.span
      );
    if (st.kind !== 'group' && st.kind !== 'service' && st.kind !== 'junction')
      continue;
    if (declared.has(st.id)) {
      addWarning(
        w,
        'duplicate-id',
        'warning',
        `"${st.id}" is declared twice; the later declaration was skipped.`,
        st.span
      );
      continue;
    }
    declared.set(st.id, {
      kind: st.kind,
      ...(st.parent !== undefined ? { parent: st.parent } : {}),
      span: st.span,
    });
    const id = fitId(st.id);
    if (st.kind === 'group') {
      const g: DiagramGroup = { id, label: title(st.title, st.id) };
      if (st.icon)
        addWarning(
          w,
          'unsupported-feature',
          'info',
          `The group icon "${st.icon}" is not kept; groups have no icon.`,
          st.span
        );
      groups.push(g);
      raw.set(g, st.id);
    } else if (st.kind === 'service') {
      const n: DiagramNode = { id, label: title(st.title, st.id) };
      const key = icon(st.icon, st.span);
      if (key !== undefined) {
        n.shape = 'icon';
        n.icon = key;
      }
      nodes.push(n);
      raw.set(n, st.id);
    } else {
      const n: DiagramNode = {
        id,
        label: '',
        shape: 'circle',
        w: JUNCTION_SIZE,
        h: JUNCTION_SIZE,
      };
      nodes.push(n);
      raw.set(n, st.id);
    }
  }

  // Parents: they must name a group, and must not loop.
  const parentOf = (id: string): string | undefined => {
    const p = declared.get(id)?.parent;
    return p !== undefined && declared.get(p)?.kind === 'group' ? p : undefined;
  };
  const loops = (id: string): boolean => {
    const seen = new Set<string>([id]);
    for (let p = parentOf(id); p !== undefined; p = parentOf(p)) {
      if (seen.has(p)) return true;
      seen.add(p);
    }
    return false;
  };
  const resolved = new Map<string, string>();
  for (const [id, dec] of declared) {
    if (dec.parent === undefined) continue;
    if (parentOf(id) === undefined)
      addWarning(
        w,
        'unknown-target',
        'warning',
        `"${dec.parent}" is not a group; "${id}" is left outside any group.`,
        dec.span
      );
    else if (dec.kind === 'group' && loops(id))
      addWarning(
        w,
        'unknown-target',
        'warning',
        `Groups nest in a loop; "${id}" is left at the top level.`,
        dec.span
      );
    else resolved.set(id, parentOf(id) as string);
  }
  for (const n of nodes) {
    const p = resolved.get(raw.get(n) as string);
    if (p !== undefined) n.group = fitId(p);
  }
  for (const g of groups) {
    const p = resolved.get(raw.get(g) as string);
    if (p !== undefined) g.parent = fitId(p);
  }

  const edges: DiagramEdge[] = [];
  let index = 0;
  for (const st of d.body) {
    if (st.kind !== 'edge') continue;
    const id = linkId(index++);
    const end = (e: typeof st.from): { id: string; port?: Side } | null => {
      const dec = declared.get(e.id);
      if (!dec) {
        addWarning(
          w,
          'unknown-target',
          'warning',
          `"${e.id}" is not declared; the edge was skipped.`,
          e.span
        );
        return null;
      }
      if (e.group) {
        const p = resolved.get(e.id);
        if (p !== undefined) return { id: fitId(p) };
        addWarning(
          w,
          'unknown-target',
          'warning',
          `"${e.id}" is in no group; the edge starts at the service itself.`,
          e.span
        );
      }
      return dec.kind === 'group'
        ? { id: fitId(e.id) }
        : { id: fitId(e.id), port: SIDES[e.side] };
    };
    const from = end(st.from);
    const to = end(st.to);
    if (!from || !to) continue;
    const edge: DiagramEdge = { id, from: from.id, to: to.id };
    if (st.label) edge.label = title(st.label, '');
    if (from.port) edge.fromPort = from.port;
    if (to.port) edge.toPort = to.port;
    if (st.startArrow) edge.fromHead = 'solid';
    if (!st.endArrow) edge.toHead = 'none';
    edges.push(edge);
  }

  return {
    version: 1,
    kind: 'network',
    nodes,
    edges,
    ...(groups.length ? { groups } : {}),
  };
}
