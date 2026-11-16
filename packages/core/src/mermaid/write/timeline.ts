/**
 * A timeline document as a Mermaid timeline: the title, then each section
 * with its periods in order, each period with every node under it written as
 * one of its events (depth first, so a period whose events branch still
 * keeps them all). A root drawn as a section (`stadium`) is a section; any
 * other root is a period of its own. A document whose nodes carry no colour
 * is written with `disableMulticolor`, which is how the import reads one
 * back.
 */
import type { DiagramDoc, DiagramNode } from '../../model/types';
import {
  droppedFields,
  groupFields,
  Lines,
  type Notes,
  nodeFields,
} from './common';
import { lineText, readOutline, SECTION_SHAPE } from './outline';

/** The shapes a timeline's nodes are drawn with. */
const OWN_SHAPES: ReadonlySet<string> = new Set([
  SECTION_SHAPE,
  'rect',
  'round',
]);

/** A label as timeline text. */
const text = (label: string, first: boolean): string => lineText(label, first);

export function writeTimeline(doc: DiagramDoc, notes: Notes): string {
  if (doc.layout !== undefined && doc.layout !== 'tree')
    notes.dropped('The layout name');
  if (doc.background !== undefined) notes.dropped('The background colour');
  if (doc.meta !== undefined) notes.dropped('Host data (meta)');
  if (doc.direction === 'BT' || doc.direction === 'RL')
    notes.dropped(`The direction ${doc.direction}`);

  for (const g of doc.groups ?? []) {
    groupFields(g, notes);
    notes.dropped('A group (a timeline has none)', g.id);
  }

  const {
    byId,
    children,
    roots,
    title: head,
  } = readOutline(doc, notes, 'a timeline');
  const title = head?.text;

  let coloured = false;
  for (const n of doc.nodes) {
    if (n === head?.node) continue;
    nodeFields(n, notes, ['label', 'shape', 'style', 'icon', 'group']);
    droppedFields(n, [['icon', 'A timeline icon']], notes);
    for (const k of ['link', 'compartments', 'stereotype'] as const)
      if (n[k] !== undefined) notes.dropped(`A timeline node's "${k}"`, n.id);
    if (n.shape !== undefined && !OWN_SHAPES.has(n.shape))
      notes.approx('A timeline draws only its own three shapes', n.id);
    const s = n.style;
    if (s) {
      const plain =
        Object.keys(s).every(k => k === 'color') &&
        typeof s.color === 'string' &&
        !s.color.startsWith('#');
      if (!plain) notes.dropped('A node style', n.id);
      if (s.color !== undefined) coloured = true;
    }
  }

  const out = new Lines();
  if (doc.nodes.length > 0 && !coloured) {
    out.line('---');
    out.line('config:');
    out.line('  timeline:');
    out.line('    disableMulticolor: true');
    out.line('---');
  }
  out.line(doc.direction === 'LR' ? 'timeline TD' : 'timeline');
  out.indent(1);
  if (title) out.line(`title ${text(title, false)}`);

  /** Counts for the ids the import would give. */
  let sections = 0;
  let periods = 0;
  let events = 0;
  const expect = (n: DiagramNode, as: string, what: string): void => {
    if (n.id !== as) notes.renumbered(what, n.id, as);
  };

  const descendants = (id: string, into: DiagramNode[]): void => {
    for (const c of children.get(id) ?? []) {
      into.push(byId.get(c) as DiagramNode);
      descendants(c, into);
    }
  };
  const period = (p: DiagramNode): void => {
    expect(p, `period:${periods++}`, 'timeline periods');
    const below: DiagramNode[] = [];
    descendants(p.id, below);
    for (const e of below) expect(e, `event:${events++}`, 'timeline events');
    out.line(
      [
        text(p.label ?? '', true),
        ...below.map(e => text(e.label ?? '', false)),
      ].join(' : ')
    );
  };

  let open = false;
  for (const r of roots) {
    const section = r.shape === SECTION_SHAPE;
    if (section) {
      const label = (r.label ?? '').trim();
      if (label === '')
        notes.approx('A section with no text is written as "-"', r.id);
      expect(r, `section:${sections++}`, 'timeline sections');
      out.line(`section ${label === '' ? '-' : text(label, false)}`);
      open = true;
      out.indent(1);
      for (const c of children.get(r.id) ?? [])
        period(byId.get(c) as DiagramNode);
      out.indent(-1);
    } else {
      if (open)
        notes.approx(
          'A period outside a section after a section is written inside it',
          r.id
        );
      period(r);
    }
  }
  return out.text();
}

/**
 * Whether `doc` has the form the import gives a timeline, so that
 * `toMermaid` can write it without being told the type: laid out as a tree
 * with no groups, every line dashed with no arrowhead and no label, a
 * section (`stadium`) only at the top, a period (`rect`) only at the top or
 * under a section, an event (`round`) only under a period or another event,
 * and a node of words alone (`text`) with no line to it, for the title.
 */
export function isTimelineDoc(doc: DiagramDoc): boolean {
  if (doc.layout !== 'tree' || doc.groups?.length) return false;
  const shape = new Map(doc.nodes.map(n => [n.id, n.shape]));
  const parent = new Map<string, string>();
  for (const e of doc.edges) {
    if (
      e.dash !== true ||
      (e.toHead ?? 'solid') !== 'none' ||
      (e.fromHead ?? 'none') !== 'none' ||
      e.label !== undefined ||
      !shape.has(e.from) ||
      !shape.has(e.to) ||
      parent.has(e.to)
    )
      return false;
    parent.set(e.to, e.from);
  }
  let periods = 0;
  for (const n of doc.nodes) {
    const up = parent.get(n.id);
    const above = up === undefined ? undefined : shape.get(up);
    switch (n.shape) {
      case 'stadium':
        if (up !== undefined) return false;
        break;
      case 'rect':
        periods++;
        if (up !== undefined && above !== 'stadium') return false;
        break;
      case 'round':
        if (above !== 'rect' && above !== 'round') return false;
        break;
      case 'text':
        if (up !== undefined) return false;
        break;
      default:
        return false;
    }
  }
  return periods > 0;
}
