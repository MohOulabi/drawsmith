// A run of a workflow to its end with no page: the rules the page refuses
// a run by, then the simulated handlers with the off switch on a clock
// that does not wait, giving the same log the page shows for the same
// seed. The run script and the page's check both play runs this way.

import type { DiagramDoc, Rule } from '@drawsmith/core';
import { hasStart, runStepRules } from '@drawsmith/workflow';
import { type RunOutcome, runWorkflow } from '@drawsmith/workflow/run';
import { type LogLine, refusedLines } from '@/components/workflow/run-log';
import { orderLines, START_LINE } from './run-log';
import { createSimClock, simulatedHandlers, withOffSwitch } from './simulate';
import type { OrderStepTypes } from './step-types';

/** Most calls one run makes, so a loop cannot run for ever. */
export const MOST_STEPS = 400;

/** The rules a workflow meets before it runs: the types' own, and that it
 *  has a trigger. */
export function orderRules(stepTypes: OrderStepTypes): readonly Rule[] {
  return [...stepTypes.pack.rules, hasStart(stepTypes)];
}

/** Plays `doc` with `seed` to its end, as fast as it goes. */
export async function playLog(
  stepTypes: OrderStepTypes,
  doc: DiagramDoc,
  seed: number
): Promise<{ lines: LogLine[]; outcome: RunOutcome | 'refused' }> {
  const found = runStepRules(doc, orderRules(stepTypes));
  if (found.length)
    return { lines: [START_LINE, ...refusedLines(found)], outcome: 'refused' };
  const lines = [START_LINE];
  const clock = createSimClock(0);
  const ended = await runWorkflow(
    stepTypes,
    doc,
    withOffSwitch(stepTypes, simulatedHandlers(seed, clock)),
    {
      now: clock.now,
      maxStepRuns: MOST_STEPS,
      onEvent: event => lines.push(...orderLines(stepTypes, doc, event)),
    }
  ).ended;
  clock.stop();
  return { lines, outcome: ended.outcome };
}
