// The order workflow's own choices on top of its step types: which lines
// it allows beyond the types' rule, the workflow's kind with that rule and
// the delete that keeps the flow joined, and the runner that plays a run
// on the drawing. The page and the docs' live examples share them.

import { defineKind, type Id, type Kind } from '@drawsmith/core';
import type { CanConnect } from '@drawsmith/core/edit';
import { findLoop } from '@drawsmith/workflow';
import { joinedDelete } from '@drawsmith/workflow/edit';
import { createRunner, type Runner } from '@/components/workflow/run-panel';
import { MOST_STEPS, orderRules } from './workflow/play';
import { orderLines, START_LINE } from './workflow/run-log';
import {
  createSimClock,
  simulatedHandlers,
  withOffSwitch,
} from './workflow/simulate';
import { orderMarks, waitingMarks } from './workflow/states';
import type { OrderStepTypes } from './workflow/step-types';

/**
 * Which lines the workflow allows: the types' rule first, then no loop that
 * does not go through a wait, so a loop always gives the stock time to
 * arrive. `loop` is the sentence that refusal says.
 */
export function orderCanConnect(
  stepTypes: OrderStepTypes,
  loop: string
): CanConnect {
  return question => {
    const answer = stepTypes.canConnect(question);
    if (answer !== true) return answer;
    const { from, to, edge, doc } = question;
    const found = findLoop(doc, from.id, to.id, {
      ...(edge ? { without: edge.id } : {}),
      passes: n => stepTypes.typeOf(n) !== 'wait',
    });
    return found ? { allowed: false, reason: loop } : true;
  };
}

/**
 * The order workflow as a kind: the types' own, called `label`, with the
 * order's connection rule (`orderCanConnect`, refusing a loop with
 * `loop`), the delete that keeps the flow joined in place of the editor's
 * own, and none of the types offered as nodes, since the page's rail
 * offers them with their icons.
 */
export function orderKind(
  stepTypes: OrderStepTypes,
  words: { label: string; loop: string }
): Kind {
  const kind = stepTypes.kind;
  return defineKind({
    extends: kind,
    name: kind.name,
    label: words.label,
    canConnect: orderCanConnect(stepTypes, words.loop),
    commands: { deleteElements: joinedDelete },
    nodes: Object.fromEntries(
      Object.keys(kind.nodes ?? {}).map(t => [t, null])
    ),
  });
}

/** A runner of the workflow: the simulated handlers with the off switch,
 *  on a clock that follows real time, with the seed `seed()` gives when
 *  Run is pressed. */
export function orderRunner(
  stepTypes: OrderStepTypes,
  seed: () => number
): Runner {
  // The steps the run has started, for what a finished run passed over.
  const started = new Set<Id>();
  return createRunner({
    stepTypes,
    rules: orderRules(stepTypes),
    maxStepRuns: MOST_STEPS,
    first: START_LINE,
    handlers: () => {
      const clock = createSimClock(1);
      return {
        handlers: withOffSwitch(stepTypes, simulatedHandlers(seed(), clock)),
        now: clock.now,
        stop: clock.stop,
      };
    },
    lines: (doc, event) => orderLines(stepTypes, doc, event),
    startMarks: doc => {
      started.clear();
      return waitingMarks(stepTypes, doc);
    },
    marks: (doc, event) => orderMarks(stepTypes, doc, event, started),
  });
}
