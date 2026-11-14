/**
 * A mind map document as a Mermaid mind map: each tree written depth first,
 * a child indented under its parent, children in the order of the edges to
 * them. Mermaid has one root; a document with more writes each as a tree of
 * its own, which the import reads back but Mermaid rejects.
 */
import type { BuiltinShape, DiagramDoc, DiagramNode } from '../../model/types';
import {
  docFields,
  edgeFields,
  escapeText,
  groupFields,
  Lines,
  type Notes,
  nodeFields,
} from './common';

/** Each shape's Mermaid brackets. A node with no shape is bare text,
 *  Mermaid's default, which a mind map draws in its own look. */
const SHAPES: Partial<Record<BuiltinShape, [string, string]>> = {
  rect: ['[', ']'],
  round: ['(', ')'],
  circle: ['((', '))'],
  callout: ['))', '(('],
  cloud: [')', '('],
  hexagon: ['{{', '}}'],
};

export function writeMindmap(
  doc: DiagramDoc,
  notes: Notes,
  classes: ReadonlyMap<string, string>
): string {
  docFields(doc, notes);
  if (doc.direction !== undefined) notes.dropped('A mind map direction');
  for (const g of doc.groups ?? []) {
    groupFields(g, notes);
    notes.dropped('A group (mind maps have none)', g.id);
  }
  const byId = new Map(doc.nodes.map(n => [n.id, n]));
  const parent = new Map<string, string>();
  const children = new Map<string, string[]>();
  for (const e of doc.edges) {
    edgeFields(e, notes);
    if (!byId.has(e.from) || !byId.has(e.to)) {
      notes.add(
        'skipped',
        `Edge "${e.id}" does not join two nodes; it was left out.`,
        e.id
      );
      continue;
    }
    if (parent.has(e.to) || e.from === e.to || reaches(e.to, e.from)) {
      notes.add(
        'skipped',
        `Edge "${e.id}" is not a branch of the tree (a second parent, a loop or a cycle); a Mermaid mind map holds only the tree, so it was left out.`,
        e.id
      );
      continue;
    }
    parent.set(e.to, e.from);
    children.set(e.from, [...(children.get(e.from) ?? []), e.to]);
    if (
      e.label !== undefined ||
      e.fromLabel !== undefined ||
      e.toLabel !== undefined
    )
      notes.dropped('A branch label', e.id);
    if ((e.toHead ?? 'solid') !== 'none' || (e.fromHead ?? 'none') !== 'none')
      notes.dropped('An arrowhead on a branch', e.id);
    if (e.style !== undefined || e.dash || e.routing !== undefined || e.hidden)
      notes.dropped('A branch style', e.id);
  }
  function reaches(from: string, to: string): boolean {
    for (let p: string | undefined = to; p !== undefined; p = parent.get(p))
      if (p === from) return true;
    return false;
  }

  const out = new Lines();
  out.line('mindmap');
  let index = 0;
  let link = 0;
  const roots = doc.nodes.filter(n => !parent.has(n.id));
  if (roots.length > 1)
    notes.add(
      'not-reimported',
      `A Mermaid mind map has one root; "${roots[1]?.id}" and any after it are written as roots of their own, which Mermaid rejects.`,
      roots[1]?.id
    );
  const write = (n: DiagramNode, depth: number): void => {
    out.indent(depth + 1);
    out.line(nodeText(n, index, notes));
    index++;
    if (n.icon !== undefined) out.line(`::icon(${n.icon})`);
    const cls = classes.get(n.id);
    if (cls !== undefined) out.line(`:::${cls}`);
    out.indent(-(depth + 1));
    for (const c of children.get(n.id) ?? []) {
      const edge = doc.edges.find(e => e.from === n.id && e.to === c);
      if (edge && edge.id !== `link:${link}`)
        notes.renumbered('branches', edge.id, `link:${link}`);
      link++;
      write(byId.get(c) as DiagramNode, depth + 1);
    }
  };
  for (const r of roots) write(r, 0);
  return out.text();
}

function nodeText(n: DiagramNode, index: number, notes: Notes): string {
  nodeFields(n, notes, ['label', 'shape', 'icon']);
  for (const k of ['style', 'link', 'compartments', 'stereotype'] as const)
    if (n[k] !== undefined) notes.dropped(`A mind map node's "${k}"`, n.id);
  const shape = n.shape as BuiltinShape | undefined;
  let brackets = shape === undefined ? undefined : SHAPES[shape];
  if (shape !== undefined && !brackets) {
    notes.approx(
      `A mind map has no "${shape}" shape; it is written as a rounded box`,
      n.id
    );
    brackets = SHAPES.round as [string, string];
  }
  const label = n.label ?? '';
  // An id Mermaid cannot hold is left out; the import then gives the node
  // `node:<n>`, which is its id already when it came from there.
  const id = /^[^\s()[\]{}"'`:]+$/.test(n.id) ? n.id : undefined;
  if (brackets && id === undefined && n.id !== `node:${index}`)
    notes.renumbered('nodes without a mind map id', n.id, `node:${index}`);
  const simple =
    /^[^\s()[\]{}"'`:][^()[\]{}"'`]*$/.test(label) &&
    !/\s$/.test(label) &&
    !label.includes('::');
  if (!brackets) {
    // Bare text, Mermaid's own default: it holds no id, so the import gives
    // the node `node:<n>`.
    if (n.id !== `node:${index}`)
      notes.renumbered('mind map topics with no shape', n.id, `node:${index}`);
    return simple ? label : `"${escapeText(label)}"`;
  }
  return `${id ?? ''}${brackets[0]}"${escapeText(label)}"${brackets[1]}`;
}
