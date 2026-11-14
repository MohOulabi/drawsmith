/* The elements as an element list shows them, and what such a list does to
   them, each through a command so it undoes as one step. */

import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  Id,
} from '@drawsmith/core';
import {
  type ApplyResult,
  ancestors,
  type DiagramStore,
  group,
  moveGroup,
  patch,
  reorderByOne,
  reorderElement,
  setBackdrop,
  setHidden,
  setLocked,
  ungroup,
} from '@drawsmith/core/edit';
import { backdropIds } from '@drawsmith/core/svg';
import { useMemo, useRef } from 'react';
import { DEFAULT_LABELS, type Labels } from '../editor/labels';
import { shallowEqual, useRootContext, useStoreSelector } from './context';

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

/** What `useElementList` returns. */
export interface ElementListValue {
  /**
   * The top-level rows, back to front in paint order: backdrops first
   * (beneath every frame), then groups (the scene draws frames beneath the
   * lines), then edges, then nodes, each in document order. A group's
   * children are its backdrops, then its inner groups, then its other
   * nodes. A panel that lists the front first reverses each list. A row
   * that did not change is the same object as before, children and all,
   * so a panel can compare rows by identity.
   */
  readonly items: readonly ElementListItem[];
  /** Moves an element to another's place in the same list (dragging a
   *  row): `reorderElement`. */
  reorder(id: Id, over: Id): ApplyResult;
  /** Moves an element one place in its list, `up` to the front:
   *  `reorderByOne`. */
  reorderByOne(id: Id, dir: 'up' | 'down'): ApplyResult;
  /** Moves the nodes of a group, as one block, before another group's
   *  nodes or before a node (dragging a group row): `moveGroup`. */
  moveGroup(id: Id, over: Id): ApplyResult;
  /** Hides or shows an element; absent `hidden` flips it: `setHidden`. */
  setHidden(id: Id, hidden?: boolean): ApplyResult;
  /** Locks or unlocks an element: `patch` on its `locked` field; absent
   *  `locked` flips it: `setLocked`. */
  setLocked(id: Id, locked?: boolean): ApplyResult;
  /** Sends a node behind the lines or brings it in front; absent
   *  `backdrop` flips it: `setBackdrop`. */
  setBackdrop(id: Id, backdrop?: boolean): ApplyResult;
  /** Sets the name the panel shows (the element's `name`, which changes
   *  nothing drawn); an empty name falls back to the label: `patch`. */
  rename(id: Id, name: string): ApplyResult;
  /** Puts elements in a new group and selects it: `group`. */
  group(ids: readonly Id[]): ApplyResult;
  /** Dissolves a group, selecting what it held: `ungroup`. */
  ungroup(id: Id): ApplyResult;
  /** Selects exactly this element, entering the group around it so it is
   *  selected on its own; with `toggle`, adds it to the selection or takes
   *  it out. */
  select(id: Id, options?: { toggle?: boolean }): void;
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

function elementListActions(
  store: DiagramStore
): Omit<ElementListValue, 'items'> {
  return {
    reorder: (id, over) => store.run(reorderElement, { id, over }),
    reorderByOne: (id, dir) => store.run(reorderByOne, { id, dir }),
    moveGroup: (id, over) => store.run(moveGroup, { id, over }),
    setHidden: (id, hidden) =>
      store.run(
        setHidden,
        hidden === undefined ? { ids: [id] } : { ids: [id], hidden }
      ),
    setLocked: (id, locked) =>
      locked === undefined
        ? store.run(setLocked, { ids: [id] })
        : store.run(patch, { id, set: { locked: locked ? true : null } }),
    setBackdrop: (id, backdrop) =>
      store.run(
        setBackdrop,
        backdrop === undefined ? { ids: [id] } : { ids: [id], backdrop }
      ),
    rename: (id, name) =>
      store.run(patch, { id, set: { name: name.trim() || null } }),
    group: ids => store.run(group, { ids }),
    ungroup: id => store.run(ungroup, { ids: [id] }),
    select: (id, options) => {
      const { doc, selection, entered } = store.getState();
      if (options?.toggle)
        store.select(
          selection.includes(id)
            ? selection.filter(s => s !== id)
            : [...selection, id],
          { entered }
        );
      else store.select([id], { entered: ancestors(doc, id)[0] ?? null });
    },
  };
}

/** The element tree and the actions of an element list. Re-renders when the
 *  document, the selection or the editor's words change; rows that did
 *  not change keep their identity. */
export function useElementList(): ElementListValue {
  const { store, labels } = useRootContext('useElementList');
  const { doc, selection } = useStoreSelector(
    store,
    s => ({ doc: s.doc, selection: s.selection }),
    [],
    shallowEqual
  );
  const memory = useRef<ElementListMemory>(new Map());
  const items = useMemo(
    () => elementTree(doc, selection, { labels, memory: memory.current }),
    [doc, selection, labels]
  );
  const actions = useMemo(() => elementListActions(store), [store]);
  return useMemo(() => ({ items, ...actions }), [items, actions]);
}
