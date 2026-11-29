// The order workflow's own choices on top of its step kinds: which lines
// it allows beyond the kinds' rule, the command that deletes and keeps the
// flow joined, and the runner that plays a run on the drawing. The page
// and the docs' live examples share them.

import type { Id } from '@drawsmith/core';
import type { CanConnect, CommandEntry } from '@drawsmith/core/edit';
import { findLoop } from '@drawsmith/workflow';
import { DELETE_AND_JOIN, deleteAndJoin } from '@drawsmith/workflow/edit';
import { createRunner, type Runner } from '@/components/workflow/run-panel';
import type { OrderKinds } from './workflow/kinds';
import { MOST_STEPS, orderRules } from './workflow/play';
import { orderLines, START_LINE } from './workflow/run-log';
import {
  createSimClock,
  simulatedHandlers,
  withOffSwitch,
} from './workflow/simulate';
import { orderMarks, waitingMarks } from './workflow/states';

/**
 * Which lines the workflow allows: the kinds' rule first, then no loop that
 * does not go through a wait, so a loop always gives the stock time to
 * arrive. `loop` is the sentence that refusal says.
 */
export function orderCanConnect(kinds: OrderKinds, loop: string): CanConnect {
  return question => {
    const answer = kinds.canConnect(question);
    if (answer !== true) return answer;
    const { from, to, edge, doc } = question;
    const found = findLoop(doc, from.id, to.id, {
      ...(edge ? { without: edge.id } : {}),
      passes: n => kinds.kindOf(n) !== 'wait',
    });
    return found ? { allowed: false, reason: loop } : true;
  };
}

/** The workflow's commands: the delete that keeps the flow joined, which
 *  the delete switch governs, named `label` in a palette. */
export function orderCommands(label: string): readonly CommandEntry[] {
  return [
    { name: DELETE_AND_JOIN, run: deleteAndJoin, label, needs: ['delete'] },
  ];
}

/** A runner of the workflow: the simulated handlers with the off switch,
 *  on a clock that follows real time, with the seed `seed()` gives when
 *  Run is pressed. */
export function orderRunner(kinds: OrderKinds, seed: () => number): Runner {
  // The steps the run has started, for what a finished run passed over.
  const started = new Set<Id>();
  return createRunner({
    kinds,
    rules: orderRules(kinds),
    maxStepRuns: MOST_STEPS,
    first: START_LINE,
    handlers: () => {
      const clock = createSimClock(1);
      return {
        handlers: withOffSwitch(kinds, simulatedHandlers(seed(), clock)),
        now: clock.now,
        stop: clock.stop,
      };
    },
    lines: (doc, event) => orderLines(kinds, doc, event),
    startMarks: doc => {
      started.clear();
      return waitingMarks(kinds, doc);
    },
    marks: (doc, event) => orderMarks(kinds, doc, event, started),
  });
}
