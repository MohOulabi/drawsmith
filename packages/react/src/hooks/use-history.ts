/* Undo and redo. */

import { useMemo } from 'react';
import { shallowEqual, useRootContext, useStoreSelector } from './context';

/** What `useHistory` returns. */
export interface HistoryValue {
  /** True when there is a step to undo. */
  readonly canUndo: boolean;
  /** True when there is a step to redo. */
  readonly canRedo: boolean;
  /** Undoes the last step; false when there was none. */
  undo(): boolean;
  /** Redoes the last undone step; false when there was none. */
  redo(): boolean;
}

/** Undo and redo, and whether each can be done now. Re-renders only when
 *  one of those two changes. */
export function useHistory(): HistoryValue {
  const { store } = useRootContext('useHistory');
  const slice = useStoreSelector(
    store,
    s => ({ canUndo: s.canUndo, canRedo: s.canRedo }),
    [],
    shallowEqual
  );
  return useMemo(
    () => ({ ...slice, undo: () => store.undo(), redo: () => store.redo() }),
    [slice, store]
  );
}
