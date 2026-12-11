// What each step does when a run reaches it: one handler per step type.
// None of them knows the page: a timer waits through `wait`, a line of the
// log is said through `say`, and the reminder asks `pending` whether an
// approval still waits for its answer. The tests give an instant timer.

import type { DiagramNode } from '@drawsmith/core';
import { type StepHandlers, whenAll } from '@drawsmith/workflow/run';
import type { ApprovalTypes } from './step-types';
import type { LogLine } from './words';

/** What travels along a `request` line. */
export interface Request {
  who: string;
  amount: number;
  what: string;
}

/** What travels along a `decision` line. */
export interface Decision {
  approved: boolean;
  request?: Request;
}

/** What travels along a `check` line. */
export interface BudgetCheck {
  within: boolean;
  request: Request;
}

/** How long a budget check takes, in milliseconds. */
export const CHECK_TAKES = 600;

export interface HandlerNeeds {
  /** Waits `ms`, or rejects once `signal` is aborted. */
  wait(ms: number, signal: AbortSignal): Promise<void>;
  /** Adds a line to the log about `step`. */
  say(step: DiagramNode, line: Omit<LogLine, 'at' | 'step' | 'name'>): void;
  /** Whether any approval still waits for its answer. */
  pending(): boolean;
}

function asRequest(value: unknown): Request {
  const r = (value ?? {}) as Partial<Request>;
  return {
    who: String(r.who ?? ''),
    amount: Number(r.amount ?? 0),
    what: String(r.what ?? ''),
  };
}

/** The flow's handlers, over what the page or a test gives them. */
export function approvalHandlers({
  wait,
  say,
  pending,
}: HandlerNeeds): StepHandlers<ApprovalTypes> {
  return {
    request: ({ settings, step }) => {
      const request = asRequest(settings);
      say(step, { key: 'requested', request });
      return { out: request };
    },
    route: ({ values, settings, step }) => {
      const request = asRequest(values.in);
      const under = request.amount < settings.limit;
      say(step, { key: 'routed', detail: under ? 'under' : 'over' });
      return under ? { under: request } : { over: request };
    },
    parallel: ({ values, step }) => {
      say(step, { key: 'split' });
      return { branches: values.in };
    },
    // Asked: hold, so the run stops here, until the person's answer
    // comes: leave with the decision. Put back as it was after a run that
    // ended, with no answer, it holds again without asking twice.
    approve: ({ answered, answer, resumed, settings, step }) => {
      if (!answered) {
        if (!resumed) say(step, { key: 'asked', detail: settings.approver });
        return;
      }
      say(step, { key: 'answered', detail: String(answer) });
      const decision: Decision = { approved: answer === 'approved' };
      return { decision };
    },
    check: async ({ values, settings, step, signal }) => {
      await wait(CHECK_TAKES, signal);
      const request = asRequest(values.in);
      const within = request.amount <= settings.budget;
      say(step, { key: 'checked', detail: within ? 'within' : 'over' });
      const result: BudgetCheck = { within, request };
      return { result };
    },
    // A final step: it waits on its timer, then reminds only if the
    // approval has had no answer meanwhile.
    reminder: async ({ settings, step, signal }) => {
      await wait(settings.seconds * 1000, signal);
      if (pending()) say(step, { key: 'reminded', detail: settings.to });
      else say(step, { key: 'no-reminder' });
    },
    join: whenAll(({ values, step }) => {
      const decision = values.decision as Decision;
      const check = values.check as BudgetCheck;
      say(step, { key: 'joined' });
      const out: Decision = {
        approved: decision.approved && check.within,
        request: check.request,
      };
      return { out };
    }),
    // A request that reaches the record needed no approval.
    record: ({ values, step }) => {
      const value = values.in as Partial<Decision>;
      const approved =
        typeof value?.approved === 'boolean' ? value.approved : true;
      say(step, {
        key: 'recorded',
        detail: approved ? 'approved' : 'rejected',
      });
    },
  };
}
