/* The elements as a layers panel lists them, and what such a panel does to
   them, each through a command so it undoes as one step. */

import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  Id,
} from '@drawsmith/core';
import {
  type ApplyOutcome,
  ancestors,
  type DiagramStore,
  group,
  moveGroup,
  moveLayer,
  patch,
  reorderLayer,
  setHidden,
  ungroup,
} from '@drawsmith/core/edit';
import { useMemo } from 'react';
import { shallowEqual, useRootContext, useStoreSelector } from './context';

/** One row of a layers panel. */
export interface LayerItem {
  readonly id: Id;
  readonly kind: 'node' | 'edge' | 'group';
  /** What the row shows: the element's `name`, else its label, else its
   *  id. */
  readonly name: string;
  /** The element's label, as drawn; undefined when it has none. */
  readonly label: string | undefined;
  readonly hidden: boolean;
  readonly locked: boolean;
  /** True when the element itself is in the selection. */
  readonly selected: boolean;
  /** For a group, what it holds directly, in the same order as the top
   *  level; empty for nodes and edges. */
  readonly children: readonly LayerItem[];
}

/** What `useLayers` returns. */
export interface LayersValue {
  /**
   * The top-level rows, back to front in paint order: groups first (the
   * scene draws frames beneath everything), then edges, then nodes, each in
   * document order. A group's children are its inner groups, then its
   * nodes. A panel that lists the front first reverses each list.
   */
  readonly items: readonly LayerItem[];
  /** Moves an element to another's place in the same list (dragging a
   *  row): `reorderLayer`. */
  reorder(id: Id, over: Id): ApplyOutcome;
  /** Moves an element one place in its list, `up` to the front:
   *  `moveLayer`. */
  move(id: Id, dir: 'up' | 'down'): ApplyOutcome;
  /** Moves the nodes of a group, as one block, before another group's
   *  nodes or before a node (dragging a group row): `moveGroup`. */
  moveGroup(id: Id, over: Id): ApplyOutcome;
  /** Hides or shows an element; absent `hidden` flips it: `setHidden`. */
  setHidden(id: Id, hidden?: boolean): ApplyOutcome;
  /** Locks or unlocks an element: `patch` on its `locked` field. */
  setLocked(id: Id, locked: boolean): ApplyOutcome;
  /** Sets the name the panel shows (the element's `name`, which changes
   *  nothing drawn); an empty name falls back to the label: `patch`. */
  rename(id: Id, name: string): ApplyOutcome;
  /** Puts elements in a new group and selects it: `group`. */
  group(ids: readonly Id[]): ApplyOutcome;
  /** Dissolves a group, selecting what it held: `ungroup`. */
  ungroup(id: Id): ApplyOutcome;
  /** Selects exactly this element, entering the group around it so it is
   *  selected on its own; with `toggle`, adds it to the selection or takes
   *  it out. */
  select(id: Id, options?: { toggle?: boolean }): void;
}

type Element = DiagramNode | DiagramEdge | DiagramGroup;

function item(
  kind: LayerItem['kind'],
  el: Element,
  selected: ReadonlySet<Id>,
  children: readonly LayerItem[]
): LayerItem {
  return {
    id: el.id,
    kind,
    name: el.name ?? el.label ?? el.id,
    label: el.label,
    hidden: el.hidden === true,
    locked: el.locked === true,
    selected: selected.has(el.id),
    children,
  };
}

/** The layer tree of a document, in paint order. */
export function layerTree(
  doc: DiagramDoc,
  selection: readonly Id[]
): LayerItem[] {
  const selected = new Set(selection);
  // What each group holds directly, keyed by group id; '' is the top level,
  // which no id can be since ids are not empty.
  const groups = new Map<Id, DiagramGroup[]>();
  const nodes = new Map<Id, DiagramNode[]>();
  const add = <T>(map: Map<Id, T[]>, key: Id, el: T) => {
    const list = map.get(key);
    if (list) list.push(el);
    else map.set(key, [el]);
  };
  for (const g of doc.groups ?? []) add(groups, g.parent ?? '', g);
  for (const n of doc.nodes) add(nodes, n.group ?? '', n);
  const inside = (key: Id): LayerItem[] => [
    ...(groups.get(key) ?? []).map(g =>
      item('group', g, selected, inside(g.id))
    ),
    ...(key === '' ? doc.edges.map(e => item('edge', e, selected, [])) : []),
    ...(nodes.get(key) ?? []).map(n => item('node', n, selected, [])),
  ];
  return inside('');
}

function layerActions(store: DiagramStore): Omit<LayersValue, 'items'> {
  return {
    reorder: (id, over) => store.run(reorderLayer, { id, over }),
    move: (id, dir) => store.run(moveLayer, { id, dir }),
    moveGroup: (id, over) => store.run(moveGroup, { id, over }),
    setHidden: (id, hidden) =>
      store.run(
        setHidden,
        hidden === undefined ? { ids: [id] } : { ids: [id], hidden }
      ),
    setLocked: (id, locked) =>
      store.run(patch, { id, set: { locked: locked ? true : null } }),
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

/** The layer tree and the actions of a layers panel. Re-renders when the
 *  document or the selection changes. */
export function useLayers(): LayersValue {
  const { store } = useRootContext('useLayers');
  const { doc, selection } = useStoreSelector(
    store,
    s => ({ doc: s.doc, selection: s.selection }),
    [],
    shallowEqual
  );
  const items = useMemo(() => layerTree(doc, selection), [doc, selection]);
  const actions = useMemo(() => layerActions(store), [store]);
  return useMemo(() => ({ items, ...actions }), [items, actions]);
}
