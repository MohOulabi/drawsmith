/* Reading one value of the store's state, re-rendering only when it
   changes: for the few small facts a part needs that no hook gives on its
   own (whether every selected element is locked, the diagram's
   direction). The value must be a primitive or an object kept by the
   store, so equal values compare the same. */

import type { Id } from '@drawsmith/core';
import { type DiagramState, lookup } from '@drawsmith/core/edit';
import { useDiagramStore } from '@drawsmith/react/edit';
import { useSyncExternalStore } from 'react';

/** `read(state)`, read again whenever the store changes. */
export function useRead<T>(read: (state: DiagramState) => T): T {
  const store = useDiagramStore();
  const get = () => read(store.getState());
  return useSyncExternalStore(store.subscribe, get, get);
}

/** Whether something is selected and every selected element has `key`
 *  set to true. */
export function allSelected(
  state: DiagramState,
  key: 'locked' | 'hidden'
): boolean {
  const { doc, selection } = state;
  return (
    selection.length > 0 &&
    selection.every((id: Id) => lookup(doc, id)?.el[key] === true)
  );
}
