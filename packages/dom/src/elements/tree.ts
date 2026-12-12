/* The elements of a document as an element list shows them: a tree in
   paint order, but a stack's members in their stack order, with no
   framework, so the list, find and any other binding read the same rows. */

import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  Id,
} from '@drawsmith/core';
import { backdropIds, stackOf } from '@drawsmith/core/document';
import { DEFAULT_LABELS, type Labels, regionWords } from '../labels';

/** One row of an element list. */
export interface ElementListItem {
  readonly id: Id;
  readonly kind: 'node' | 'edge' | 'group';
  /** What the row shows: the element's `name`, else its label; for an
   *  edge with neither, its two ends (`lineName` in the editor's
   *  words); for a region, what its rule draws (`regionWords`); else its
   *  id. */
  readonly name: string;
  /** Whether `name` is the element's own `name`, which changes nothing
   *  drawn, rather than its label or a name made for it. */
  readonly ownName: boolean;
  /** The element's label, as drawn; undefined when it has none. */
  readonly label: string | undefined;
  /** For a node, its shape (`rect` when it names none); undefined for
   *  edges and groups. */
  readonly shape: string | undefined;
  /** For a group, whether it is drawn as a frame (`frame` not false), so
   *  a panel marks only those as frames; false for nodes and edges. */
  readonly frame: boolean;
  readonly hidden: boolean;
  readonly locked: boolean;
  /** For a node, whether it is drawn as a backdrop, beneath the lines
   *  (`backdropIds`: never in a sequence diagram); false for edges and
   *  groups. */
  readonly backdrop: boolean;
  /** True when the element itself is in the selection. */
  readonly selected: boolean;
  /** For a stack (a group whose `layout` is the `stack` rule), true: its children are its members in
   *  the order the stack places them, first member first (nodes, then
   *  groups), followed by any backdrops it holds back to front, and a
   *  panel lists them as given rather than front first. False otherwise. */
  readonly stack: boolean;
  /** For a group, what it holds directly, in the same order as the top
   *  level (see `stack` for a stack's); empty for nodes and edges. */
  readonly children: readonly ElementListItem[];
}

type Element = DiagramNode | DiagramEdge | DiagramGroup;

/** The rows a tree was last built with, by id, so rows that did not
 *  change are given again as they were. */
export type ElementListMemory = Map<Id, ElementListItem>;

function sameItems(
  a: readonly ElementListItem[],
  b: readonly ElementListItem[]
): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

/** Options of `elementTree`. */
export interface ElementTreeOptions {
  /** The words an unlabelled edge is named with. Absent: English. */
  labels?: Labels;
  /** The rows of the tree before, which are kept where nothing changed;
   *  filled with the rows of this one. */
  memory?: ElementListMemory;
}

/** Whether a group is a stack no one sees or names: not drawn
 *  (`frame: false`), with no `name` or label, as the board round a
 *  timeline's periods or a board's columns. It only stands its members in
 *  turn, so it is no row of its own: what it holds is listed where it
 *  would stand. A plain group that is not drawn stays a row, since it is
 *  how a person picks the things it holds as one (the Group command makes
 *  one), and a region is called by what its rule draws. */
function unseenStack(g: DiagramGroup): boolean {
  return (
    g.layout?.name === 'stack' &&
    g.frame === false &&
    g.name === undefined &&
    g.label === undefined
  );
}

/** The element tree of a document, in paint order, but for the members
 *  of a stack, which are in stack order (see `ElementListItem.stack`). A
 *  stack no one sees or names (`unseenStack`) is left out, what it holds
 *  standing in its place, last member first where the list is in paint
 *  order. */
export function elementTree(
  doc: DiagramDoc,
  selection: readonly Id[],
  options: ElementTreeOptions = {}
): ElementListItem[] {
  const labels = options.labels ?? DEFAULT_LABELS;
  const before = options.memory;
  const after: ElementListMemory = new Map();
  const selected = new Set(selection);
  const backdrops = backdropIds(doc);
  const named = new Map<Id, string>();
  // A region with no name of its own is called by what its rule draws.
  const nameOf = (el: Element) =>
    el.name ??
    el.label ??
    ('layout' in el && el.layout && el.layout.name !== 'stack'
      ? regionWords(el, labels)
      : undefined);
  for (const n of doc.nodes) named.set(n.id, nameOf(n) ?? n.id);
  for (const g of doc.groups ?? []) named.set(g.id, nameOf(g) ?? g.id);
  const item = (
    kind: ElementListItem['kind'],
    el: Element,
    children: readonly ElementListItem[]
  ): ElementListItem => {
    let name = nameOf(el);
    if (name === undefined && kind === 'edge') {
      const e = el as DiagramEdge;
      const from = named.get(e.from);
      const to = named.get(e.to);
      if (from !== undefined && to !== undefined)
        name = labels.lineName(from, to);
    }
    const next: ElementListItem = {
      id: el.id,
      kind,
      name: name ?? el.id,
      ownName: el.name !== undefined,
      label: el.label,
      shape:
        kind === 'node' ? ((el as DiagramNode).shape ?? 'rect') : undefined,
      frame: kind === 'group' && (el as DiagramGroup).frame !== false,
      hidden: el.hidden === true,
      locked: el.locked === true,
      backdrop: kind === 'node' && backdrops.has(el.id),
      selected: selected.has(el.id),
      stack: kind === 'group' && (el as DiagramGroup).layout?.name === 'stack',
      children,
    };
    const was = before?.get(el.id);
    const kept =
      was &&
      was.kind === next.kind &&
      was.name === next.name &&
      was.ownName === next.ownName &&
      was.label === next.label &&
      was.shape === next.shape &&
      was.frame === next.frame &&
      was.hidden === next.hidden &&
      was.locked === next.locked &&
      was.backdrop === next.backdrop &&
      was.selected === next.selected &&
      was.stack === next.stack &&
      sameItems(was.children, children)
        ? was
        : next;
    after.set(el.id, kept);
    return kept;
  };
  // What each group holds directly, keyed by group id; '' is the top level,
  // which no id can be since ids are not empty.
  const groups = new Map<Id, DiagramGroup[]>();
  const nodes = new Map<Id, DiagramNode[]>();
  const add = <T>(map: Map<Id, T[]>, key: Id, el: T) => {
    const list = map.get(key);
    if (list) list.push(el);
    else map.set(key, [el]);
  };
  for (const g of doc.groups ?? []) add(groups, g.group ?? '', g);
  for (const n of doc.nodes) add(nodes, n.group ?? '', n);
  const stacks = new Set<Id>();
  for (const g of doc.groups ?? [])
    if (g.layout?.name === 'stack') stacks.add(g.id);
  // What an unseen stack holds stands in its place. In a list in paint
  // order it is given last member first: members of a stack never overlap,
  // so a panel that shows such a list front first reads them in turn.
  const groupsIn = (key: Id): ElementListItem[] =>
    (groups.get(key) ?? []).flatMap(g => {
      if (!unseenStack(g)) return [item('group', g, inside(g.id))];
      const held = inside(g.id);
      return stacks.has(key) ? held : held.reverse();
    });
  const inside = (key: Id): ElementListItem[] => {
    const held = nodes.get(key) ?? [];
    if (stacks.has(key))
      return [
        ...held.filter(n => stackOf(doc, n.id)).map(n => item('node', n, [])),
        ...groupsIn(key),
        ...held.filter(n => !stackOf(doc, n.id)).map(n => item('node', n, [])),
      ];
    return [
      ...held.filter(n => backdrops.has(n.id)).map(n => item('node', n, [])),
      ...groupsIn(key),
      ...(key === '' ? doc.edges.map(e => item('edge', e, [])) : []),
      ...held.filter(n => !backdrops.has(n.id)).map(n => item('node', n, [])),
    ];
  };
  const top = inside('');
  if (before) {
    before.clear();
    for (const [id, it] of after) before.set(id, it);
  }
  return top;
}
