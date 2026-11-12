/* The selection, and what changes it. */

import type { Id } from '@drawsmith/core';
import { useMemo } from 'react';
import { shallowEqual, useRootContext, useStoreSelector } from './context';

/** What `useSelection` returns. */
export interface SelectionValue {
  /** The selected ids (nodes, edges and groups), in the order selected. */
  readonly ids: readonly Id[];
  /** The group the user has entered, whose members are selected one by
   *  one; null when none is. */
  readonly entered: Id | null;
  /** Selects exactly `ids` (unknown ids are left out) and leaves any
   *  entered group, unless `entered` names one. */
  select(ids: readonly Id[], options?: { entered?: Id | null }): void;
  /** Selects what a click on `id` selects: its outermost group, or within
   *  the entered group the child holding it. */
  selectUnit(id: Id): void;
  /** Adds what a click on `id` selects to the selection, or takes it out:
   *  a shift-click. */
  toggle(id: Id): void;
  /** Goes one group deeper towards `id`: a double click. */
  enter(id: Id): void;
  /** Selects every top-level node and group and every edge. */
  selectAll(): void;
  /** Empties the selection and leaves the entered group. */
  clear(): void;
}

/** The selection and its actions. Re-renders only when the selection or
 *  the entered group changes, not on other changes to the document. */
export function useSelection(): SelectionValue {
  const { store } = useRootContext('useSelection');
  const slice = useStoreSelector(
    store,
    s => ({ ids: s.selection, entered: s.entered }),
    [],
    shallowEqual
  );
  const actions = useMemo(
    () => ({
      select: (ids: readonly Id[], options?: { entered?: Id | null }) =>
        store.select(ids, options),
      selectUnit: (id: Id) => store.selectUnit(id),
      toggle: (id: Id) => store.selectUnit(id, { toggle: true }),
      enter: (id: Id) => store.enter(id),
      selectAll: () => store.selectAll(),
      clear: () => store.clearSelection(),
    }),
    [store]
  );
  return useMemo(() => ({ ...slice, ...actions }), [slice, actions]);
}
