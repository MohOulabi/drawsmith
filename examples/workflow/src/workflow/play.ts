// A run of a workflow to its end with no page: the rules the page refuses
// a run by, then the simulated handlers with the off switch on a clock
// that does not wait, giving the same log the page shows for the same
// seed. The run script and the page's check both play runs this way.

import type { DiagramDoc, Rule } from '@drawsmith/core';
import { hasStart, runStepRules } from '@drawsmith/workflow';
import { type RunOutcome, runWorkflow } from '@drawsmith/workflow/run';
import { type LogLine, refusedLines } from '@/components/workflow/run-log';
import type { OrderKinds } from './kinds';
import { orderLines, START_LINE } from './run-log';
import { createSimClock, simulatedHandlers, withOffSwitch } from './simulate';

/** Most calls one run makes, so a loop cannot run for ever. */
export const MOST_STEPS = 400;

/** The rules a workflow meets before it runs: the kinds' own, and that it
 *  has a trigger. */
export function orderRules(kinds: OrderKinds): readonly Rule[] {
  return [...kinds.pack.rules, hasStart(kinds)];
}

/** Plays `doc` with `seed` to its end, as fast as it goes. */
export async function playLog(
  kinds: OrderKinds,
  doc: DiagramDoc,
  seed: number
): Promise<{ lines: LogLine[]; outcome: RunOutcome | 'refused' }> {
  const found = runStepRules(doc, orderRules(kinds));
  if (found.length)
    return { lines: [START_LINE, ...refusedLines(found)], outcome: 'refused' };
  const lines = [START_LINE];
  const clock = createSimClock(0);
  const ended = await runWorkflow(
    kinds,
    doc,
    withOffSwitch(kinds, simulatedHandlers(seed, clock)),
    {
      now: clock.now,
      maxStepRuns: MOST_STEPS,
      onEvent: event => lines.push(...orderLines(kinds, doc, event)),
    }
  ).ended;
  clock.stop();
  return { lines, outcome: ended.outcome };
}
