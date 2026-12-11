// A run of the approval flow, on the registry's runner: it checks the flow
// with its rules, runs it, shows each event on the drawing as marks, keeps
// the log, and holds at every approval with its question until the page
// answers. An answer given while the run still goes on, as while the
// reminder waits on its timer, is taken by that run at once. An answer
// given after the run has ended starts a new run from where it held, the
// join still holding the budget check that reached it before. Nothing is
// saved: the run lives in the page.

import type { Rule } from '@drawsmith/core';
import { hasStart } from '@drawsmith/workflow';
import { eventLines } from '@/components/workflow/run-log';
import { createRunner, type Runner } from '@/components/workflow/run-panel';
import { approvalHandlers } from './handlers';
import { type ApprovalStepTypes, nameOf } from './step-types';
import type { Words } from './words';

/** The rules a flow meets before it runs: the types' own two, and that it
 *  has a request to start from. */
export function approvalRules(stepTypes: ApprovalStepTypes): readonly Rule[] {
  return [...stepTypes.pack.rules, hasStart(stepTypes)];
}

/** Waits on the wall clock, giving up when `signal` is aborted. */
export function wallWait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(signal.reason);
    });
  });
}

export interface ApprovalRunnerOptions {
  stepTypes: ApprovalStepTypes;
  /** The question's words and its answers' words. */
  words: Pick<Words, 'question' | 'approve' | 'reject'>;
  /** Waits `ms`; the page's waits on the wall clock. */
  wait(ms: number, signal: AbortSignal): Promise<void>;
  /** The clock the log is timed by, in milliseconds. Absent: the wall
   *  clock. */
  now?: () => number;
}

/** The runner of the approval flow. The handlers say each step's line
 *  themselves, so of the events only a failure and the end are said. */
export function approvalRunner({
  stepTypes,
  words,
  wait,
  now,
}: ApprovalRunnerOptions): Runner {
  return createRunner({
    stepTypes,
    rules: approvalRules(stepTypes),
    first: { at: 0, key: 'start' },
    handlers: ({ say, asking }) => ({
      handlers: approvalHandlers({
        wait,
        say: (step, line) => say({ ...line, step: step.id }),
        pending: () => asking().length > 0,
      }),
      ...(now ? { now } : {}),
    }),
    lines: (doc, event) =>
      event.type === 'step-failed' || event.type === 'ended'
        ? eventLines(doc, event)
        : [],
    ask: (_doc, step) =>
      stepTypes.typeOf(step) === 'approve'
        ? {
            text: words.question(
              String(stepTypes.settingsOf(step).approver ?? ''),
              nameOf(step, step.id)
            ),
            answers: [
              { value: 'approved', label: words.approve },
              { value: 'rejected', label: words.reject },
            ],
          }
        : undefined,
  });
}
