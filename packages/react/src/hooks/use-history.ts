/* Undo and redo, and the steps of the history by name. */

import type { HistoryStep, StoreState } from '@drawsmith/core/edit';
import { useMemo, useRef } from 'react';
import { useRootContext, useStoreSelector } from './context';

/** What `useHistory` returns. */
export interface HistoryValue {
  /** True when there is a step to undo. */
  readonly canUndo: boolean;
  /** True when there is a step to redo. */
  readonly canRedo: boolean;
  /** The steps that can be undone, newest first. Each keeps its object
   *  while it lives, so a row drawn from one can be memoised by it. A
   *  writing still open is among them, marked `writing: 'open'`, with
   *  the steps beneath it after it. */
  readonly undoSteps: readonly HistoryStep[];
  /** The steps that can be redone, the next one first. */
  readonly redoSteps: readonly HistoryStep[];
  /** How many steps can be undone now: while a writing is open, those
   *  above it. */
  readonly undoCount: number;
  /** How many steps can be redone. */
  readonly redoCount: number;
  /** How many older steps the history limit has dropped since the
   *  document was loaded. */
  readonly dropped: number;
  /** Undoes the last step; false when there was none. */
  undo(): boolean;
  /** Redoes the last undone step; false when there was none. */
  redo(): boolean;
  /** Undoes or redoes to stand just after the step `id`, or before every
   *  step given null, as one change; false when no step has that id. */
  goTo(id: number | null): boolean;
}

type Slice = Pick<
  HistoryValue,
  | 'canUndo'
  | 'canRedo'
  | 'undoSteps'
  | 'redoSteps'
  | 'undoCount'
  | 'redoCount'
  | 'dropped'
>;

const FIELDS = [
  'canUndo',
  'canRedo',
  'undoSteps',
  'redoSteps',
  'undoCount',
  'redoCount',
  'dropped',
] as const;

function sliceOf(s: StoreState): Slice {
  const { undo, redo, dropped } = s.history;
  const open = undo.findIndex(step => step.writing === 'open');
  return {
    canUndo: s.canUndo,
    canRedo: s.canRedo,
    undoSteps: undo,
    redoSteps: redo,
    undoCount: open < 0 ? undo.length : open,
    redoCount: redo.length,
    dropped,
  };
}

/**
 * Undo, redo and going to a step, with the steps both ways. A component
 * re-renders only when a field it has read changes: one that shows only
 * `canUndo`, or only the counts, does not re-render for each new step.
 */
export function useHistory(): HistoryValue {
  const { store } = useRootContext('useHistory');
  const used = useRef(new Set<keyof Slice>()).current;
  const slice = useStoreSelector(store, sliceOf, [], (a, b) => {
    for (const k of used) if (!Object.is(a[k], b[k])) return false;
    return true;
  });
  return useMemo(() => {
    const value = {
      undo: () => store.undo(),
      redo: () => store.redo(),
      goTo: (id: number | null) => store.goTo(id),
    } as HistoryValue;
    for (const k of FIELDS)
      Object.defineProperty(value, k, {
        enumerable: true,
        get: () => {
          if (used.has(k)) return slice[k];
          // A field read for the first time may have changed since this
          // value was made, while nothing watched it.
          used.add(k);
          return sliceOf(store.getState())[k];
        },
      });
    return value;
  }, [slice, store, used]);
}
