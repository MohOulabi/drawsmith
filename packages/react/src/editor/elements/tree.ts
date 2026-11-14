/* The elements of a document as an element list shows them: a tree in
   paint order, with no framework, so the list, find and any other binding
   read the same rows. */

import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  Id,
} from '@drawsmith/core';
import { backdropIds } from '@drawsmith/core/svg';
import { DEFAULT_LABELS, type Labels } from '../labels';

/** One row of an element list. */
export interface ElementListItem {
  readonly id: Id;
  readonly kind: 'node' | 'edge' | 'group';
  /** What the row shows: the element's `name`, else its label; for an
   *  edge with neither, its two ends (`lineName` in the editor's
   *  words); else its id. */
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
  /** For a group, what it holds directly, in the same order as the top
   *  level; empty for nodes and edges. */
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

/** The element tree of a document, in paint order. */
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
  const nameOf = (el: Element) => el.name ?? el.label;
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
  const inside = (key: Id): ElementListItem[] => {
    const held = nodes.get(key) ?? [];
    return [
      ...held.filter(n => backdrops.has(n.id)).map(n => item('node', n, [])),
      ...(groups.get(key) ?? []).map(g => item('group', g, inside(g.id))),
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
