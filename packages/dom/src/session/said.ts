// What the session says in its status region of the steps taken, so a
// person who cannot see the canvas knows: that an arrange command took
// nodes across the lines, that a group became a frame or a frame a group
// that is not drawn, how many bends a move or a resize took off, and that
// a row of a table or a class box was added, removed or moved.

import {
  BEND_COMMANDS,
  type DiagramStore,
  type StepName,
} from '@drawsmith/core/edit';
import { type Labels, stepLabel } from '../labels';

/** What the announcements need from the session. */
export interface SaidDeps {
  readonly store: DiagramStore;
  labels(): Labels;
  destroyed(): boolean;
  /** Says `text` in the status region. */
  say(text: string): void;
}

/** The session's announcements of steps. */
export interface Said {
  /** Says once that the step just taken sent nodes behind the lines or
   *  brought them in front, in the words its history title uses: called
   *  after a command the session performed changed the document. */
  crossing(): void;
  /** Stops listening to the store. */
  destroy(): void;
}

/** The arrange commands, whose step may take nodes across the lines. */
const CROSSING_COMMANDS: ReadonlySet<string> = new Set([
  'bringForward',
  'sendBackward',
  'bringToFront',
  'sendToBack',
]);

/** The steps that edit a diagram by its order, which are said in full,
 *  since the picture changes in a way that is not seen as one move: a
 *  message added or moved in time, a lifeline moved, a swimlane moved
 *  among its lanes. */
const ORDER_COMMANDS: ReadonlySet<string> = new Set([
  'addMessage',
  'moveMessage',
  'moveLifeline',
  'moveLane',
]);

/** The steps that change the rows of a table or a class box, said in
 *  full, since a row added, removed or moved is not seen as a move. */
const ROW_COMMANDS: ReadonlySet<string> = new Set([
  'addRow',
  'removeRow',
  'moveRow',
]);

/** Whether a step moved or resized nodes and the session says the bends
 *  it took off lines. Auto layout's history step says its own. */
function pruning(command: string | undefined): boolean {
  return (
    command !== undefined &&
    BEND_COMMANDS.has(command) &&
    !command.startsWith('autoLayout')
  );
}

/** Starts saying what each new step says of itself. */
export function createSaid(deps: SaidDeps): Said {
  const { store } = deps;

  /** What the session says of a step just taken, whoever ran it (a key,
   *  a gesture, the inspector, a menu), or null for nothing: that a group
   *  became a frame or a frame a group that is not drawn, so a person
   *  whose container stops being drawn hears why; how many bends a
   *  move or a resize took off lines; and what a step in a sequence
   *  diagram's order did. */
  function stepSaid(step: StepName | undefined): string | null {
    const labels = deps.labels();
    if (step?.command === 'setFrame' && typeof step.value === 'boolean')
      return labels.frameChanged(step.value);
    if (step?.bends && pruning(step.command))
      return labels.bendsRemoved(step.bends, step.lines ?? 1);
    if (
      step &&
      (ORDER_COMMANDS.has(step.command ?? '') ||
        ROW_COMMANDS.has(step.command ?? ''))
    )
      return stepLabel(step, labels);
    return null;
  }

  /** The newest undo step last looked at, so a step is said once. */
  let lastStep: unknown = store.getState().history.undo[0];
  // A gesture's step is made when it ends, so this listens to every change
  // rather than to ops.
  const off = store.subscribe(() => {
    if (deps.destroyed()) return;
    const { undo, redo } = store.getState().history;
    const top = undo[0];
    if (top === lastStep) return;
    lastStep = top;
    // A step just taken, not one undo or redo uncovered.
    if (redo.length > 0) return;
    const text = stepSaid(top?.name);
    if (text !== null) deps.say(text);
  });

  return {
    crossing() {
      const step = store.getState().history.undo[0]?.name;
      if (!step || typeof step.value !== 'boolean') return;
      if (!CROSSING_COMMANDS.has(step.command ?? '')) return;
      deps.say(stepLabel(step, deps.labels()));
    },
    destroy: off,
  };
}
