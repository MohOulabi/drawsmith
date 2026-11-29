/* The element list's hook: the elements as an element list shows them
   (`elementTree`), and what such a list does to them, each through a
   command so it undoes as one step. */

import type { Id } from '@drawsmith/core';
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
import {
  type ElementListItem,
  type ElementListMemory,
  elementTree,
} from '@drawsmith/dom/edit';
import { useMemo, useRef } from 'react';
import { shallowEqual, useRootContext, useStoreSelector } from './context';

/** What `useElementList` returns. */
export interface ElementListValue {
  /**
   * The top-level rows, back to front in paint order: backdrops first
   * (beneath every frame), then groups (the scene draws frames beneath the
   * lines), then edges, then nodes, each in document order. A group's
   * children are its backdrops, then its inner groups, then its other
   * nodes. A stack's children are its members in stack order, first
   * member first, then its backdrops (`ElementListItem.stack`). A panel
   * that lists the front first reverses each list but a stack's. A row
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
