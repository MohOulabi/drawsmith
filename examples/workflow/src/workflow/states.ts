// How a run looks: the package's marks in the palette's ink, Iron gall,
// with the page's own two beside them. The hand colour is kept for what a
// person does, so a run is drawn in ink: a step running in a heavier line,
// one done in a lighter one, one that failed dashed, one held dashed; a
// line data is passing along dashed and heavier, and one it has passed in
// ink. The page adds `waiting`, a step the run has not reached yet, and
// `skipped`, a step turned off or one a finished run never reached, dashed
// in its own graphite. The card's chip says each step's state again in an
// icon and a word. The page gives these to the editor as Lineweight's
// theme with `marks`, so the canvas and every picture exported during a
// run show the same thing.

import type { DiagramDoc, Id } from '@drawsmith/core';
import type { MarkStyle, Marks } from '@drawsmith/core/svg';
import { eventMarks, RUN_MARKS, type RunEvent } from '@drawsmith/workflow/run';
import { isOff, type OrderStepTypes } from './step-types';

/** The run's states, by the mark the page sets. */
export const ORDER_MARKS: Readonly<Record<string, MarkStyle>> = {
  waiting: {},
  running: { ...RUN_MARKS.running, color: 'indigo' },
  held: { ...RUN_MARKS.held, color: 'indigo' },
  done: { ...RUN_MARKS.done, color: 'indigo' },
  failed: { ...RUN_MARKS.failed, color: 'indigo' },
  skipped: { dash: true },
  flowing: { ...RUN_MARKS.flowing, color: 'indigo' },
  passed: { ...RUN_MARKS.passed, color: 'indigo' },
};

/** The marks a run starts with: every step waiting. */
export function waitingMarks(
  stepTypes: OrderStepTypes,
  doc: DiagramDoc
): Marks {
  const marks: Record<Id, string> = {};
  for (const n of doc.nodes)
    if (stepTypes.typeOf(n) !== undefined) marks[n.id] = 'waiting';
  return marks;
}

/**
 * The marks of the page's runs: the package's, with an action that left by
 * `failed` marked failed, a step turned off marked skipped, and, when a run
 * completes, every step it never started marked skipped too. `started` is
 * the steps started so far, which the page keeps for the run.
 */
export function orderMarks(
  stepTypes: OrderStepTypes,
  doc: DiagramDoc,
  event: RunEvent,
  started: Set<Id>
): Marks {
  const marks: Record<Id, string> = { ...eventMarks(event) };
  if (event.type === 'step-started') started.add(event.step);
  if (event.type === 'step-finished') {
    const node = doc.nodes.find(n => n.id === event.step);
    if (node && isOff(node)) marks[event.step] = 'skipped';
    else if (event.outs.includes('failed')) marks[event.step] = 'failed';
  }
  if (event.type === 'ended' && event.outcome === 'completed')
    for (const n of doc.nodes)
      if (stepTypes.typeOf(n) !== undefined && !started.has(n.id))
        marks[n.id] = 'skipped';
  return marks;
}
