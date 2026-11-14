/* One undo step for a control a person works many times in a row: a slider
   dragged, a colour area dragged, a number field stepped by its arrow keys.
   Each change runs at once, so the picture follows the hand, and each one
   after the first joins the step the first made, through the store's
   `merge`, so the whole is undone at once. */

import type { RunOptions } from '@drawsmith/core/edit';
import { useCallback, useRef } from 'react';
import { useRootContext } from './context';

/**
 * Runs `act` with the run options it is to pass on to `useRunCommand`'s
 * `run`, `useStyle().setStyle` or `store.run`, and gives back what `act`
 * gives. With `continued` false the change is an undo step of its own
 * (`options` is undefined); with `continued` true it joins the step this
 * control made last, when nothing else has changed the document since, and
 * otherwise is a step of its own.
 */
export type UndoStep = <T>(
  continued: boolean,
  act: (options: RunOptions | undefined) => T
) => T;

/**
 * An `UndoStep` for one control. A control calls it for every change it
 * makes, with `continued` false for the first of a drag or a run of keys
 * and true for the rest:
 *
 *   const step = useUndoStep();
 *   const { setStyle } = useStyle();
 *   onChange={(width, dragging) =>
 *     step(dragging, options => setStyle({ strokeWidth: width }, options))}
 *
 * Each control keeps its own: two controls used in turn make two steps.
 */
export function useUndoStep(): UndoStep {
  const { store } = useRootContext('useUndoStep');
  const last = useRef(-1);
  return useCallback(
    <T>(continued: boolean, act: (options: RunOptions | undefined) => T): T => {
      const version = store.getState().version;
      const joins = continued && version === last.current;
      const out = act(joins ? { merge: true, ifVersion: version } : undefined);
      const now = store.getState().version;
      // A first change that changed nothing made no step of this control's
      // to join: the step at this version is someone else's.
      last.current = joins || now !== version ? now : -1;
      return out;
    },
    [store]
  ) as UndoStep;
}
