// What each step does when a run reaches it: one handler per step type,
// typed by the step types, as `runWorkflow` takes them. They stand in for
// real services: they take real time through `wait`, call the stand-in
// API, and fail when the person testing the workflow asks a step to. None
// of them knows the page: what they have to tell the log beyond the
// values they return (a retry, a receipt, a question) goes through
// `note`. The tests give an instant timer.

import type { DiagramNode } from '@drawsmith/core';
import type { StepHandlers } from '@drawsmith/workflow/run';
import { callApi, fill, readPath } from './stand-in-api';
import type { AutomationTypes } from './step-types';

/** How a step behaves in a test run: as written, failing on its first
 *  try and then going through on a retry, or failing every time. */
export type TestOutcome = 'succeeds' | 'flaky' | 'fails';

/** What the handlers tell the log about a call beyond what they return. */
export interface Note {
  /** One try of a call that retries: its number from 1, and its error. */
  attempt(step: DiagramNode, attempt: number, error?: string): void;
  /** What a last step did, which no line carries on. */
  output(step: DiagramNode, value: unknown): void;
  /** A person is asked to answer this step. */
  asking(step: DiagramNode, ask: { approver: string; question: string }): void;
}

export interface HandlerNeeds {
  /** Waits `ms`, or rejects once `signal` is aborted. */
  wait(ms: number, signal: AbortSignal): Promise<void>;
  /** How the step behaves in this run. */
  outcome(step: DiagramNode): TestOutcome;
  note: Note;
  /** The clock, for the times written into records. */
  now(): number;
}

/** How long each kind of work takes, in milliseconds. */
export const TAKES = {
  trigger: 160,
  call: 720,
  retryPause: 350,
  logic: 180,
  write: 260,
  send: 480,
} as const;

/** The record a step was given, as an object. */
function recordOf(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** Throws when the person testing asked this step to fail. */
function failIfAsked(
  needs: HandlerNeeds,
  step: DiagramNode,
  message: string
): void {
  if (needs.outcome(step) === 'fails') throw new Error(message);
}

/** Compares a value read from a record with the one a condition names. */
export function compare(left: unknown, op: string, right: unknown): boolean {
  const a = Number(left);
  const b = Number(right);
  const numbers = !Number.isNaN(a) && !Number.isNaN(b);
  if (op === '=') return numbers ? a === b : String(left) === String(right);
  if (op === '!=') return numbers ? a !== b : String(left) !== String(right);
  if (!numbers) return false;
  if (op === '>') return a > b;
  if (op === '>=') return a >= b;
  if (op === '<') return a < b;
  return false;
}

/** A record with only the paths named, each kept where it was. */
export function keepOnly(
  record: unknown,
  paths: string
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const path of paths
    .split(',')
    .map(p => p.trim())
    .filter(Boolean)) {
    const value = readPath(record, path);
    if (value === undefined) continue;
    const keys = path.split('.');
    let at = out;
    for (const key of keys.slice(0, -1)) {
      at[key] = recordOf(at[key]);
      at = at[key] as Record<string, unknown>;
    }
    at[keys.at(-1) as string] = value;
  }
  return out;
}

/** The app's handlers, over what the page or a test gives them. */
export function automationHandlers(
  needs: HandlerNeeds
): StepHandlers<AutomationTypes> {
  const { wait, note } = needs;
  return {
    webhook: async ({ initial, settings, step, signal }) => {
      await wait(TAKES.trigger, signal);
      failIfAsked(
        needs,
        step,
        `${settings.path} received a body that is not JSON.`
      );
      return { event: recordOf(initial) };
    },
    schedule: async ({ initial, settings, step, signal }) => {
      await wait(TAKES.trigger, signal);
      failIfAsked(needs, step, 'The schedule fired twice for the same week.');
      return {
        tick: {
          ...recordOf(initial),
          firedAt: new Date(needs.now()).toISOString(),
          schedule: `${settings.every} ${settings.at} ${settings.zone}`,
        },
      };
    },
    // Retries as many times as the step says, pausing between tries. A
    // step that answers with an error status fails once its tries run out.
    http: async ({ values, settings, step, signal }) => {
      const tries = Math.max(1, Number(settings.retries) + 1);
      const outcome = needs.outcome(step);
      const target = fill(String(settings.url), values.in);
      for (let attempt = 1; ; attempt++) {
        await wait(TAKES.call, signal);
        const broken =
          outcome === 'fails' || (outcome === 'flaky' && attempt === 1);
        const answer = broken
          ? { status: 503, body: { error: 'Service Unavailable' } }
          : callApi(String(settings.method), String(settings.url), values.in);
        if (answer.status < 400) {
          if (tries > 1) note.attempt(step, attempt);
          return {
            response: {
              ...recordOf(values.in),
              ...answer.body,
              http: { status: answer.status, url: target },
            },
          };
        }
        const error =
          `${settings.method} ${target} answered ${answer.status} ${String(answer.body.error ?? '')}`.trim();
        if (tries > 1) note.attempt(step, attempt, error);
        if (attempt >= tries)
          throw new Error(
            tries > 1 ? `${error}, after ${tries} tries.` : `${error}.`
          );
        await wait(TAKES.retryPause, signal);
      }
    },
    condition: async ({ values, settings, step, signal }) => {
      await wait(TAKES.logic, signal);
      failIfAsked(needs, step, `${settings.field} is not in the record.`);
      const holds = compare(
        readPath(values.in, String(settings.field)),
        String(settings.op),
        settings.value
      );
      return holds ? { yes: values.in } : { no: values.in };
    },
    delay: async ({ values, settings, step, signal }) => {
      await wait(Number(settings.seconds) * 1000, signal);
      failIfAsked(needs, step, 'The timer was dropped by the scheduler.');
      return { next: values.in };
    },
    transform: async ({ values, settings, step, signal }) => {
      await wait(TAKES.logic, signal);
      failIfAsked(needs, step, `Cannot read the fields ${settings.keep}.`);
      return { out: keepOnly(values.in, String(settings.keep)) };
    },
    compose: async ({ values, settings, step, signal }) => {
      await wait(TAKES.write, signal);
      failIfAsked(needs, step, 'The template has an unclosed {{.');
      return {
        message: { text: fill(String(settings.template), values.in) },
      };
    },
    // Asked: hold, so the run stops here until the person answers. Put
    // back by a run that resumes, it holds again without asking twice.
    approval: ({ values, answered, answer, resumed, settings, step }) => {
      if (!answered) {
        if (!resumed)
          note.asking(step, {
            approver: String(settings.approver),
            question: String(settings.question),
          });
        return;
      }
      failIfAsked(needs, step, 'The answer could not be recorded.');
      const decision = answer === 'approved' ? 'approved' : 'rejected';
      const record = {
        ...recordOf(values.in),
        approval: {
          by: settings.approver,
          decision,
          at: new Date(needs.now()).toISOString(),
        },
      };
      return decision === 'approved'
        ? { approved: record }
        : { rejected: record };
    },
    notify: async ({ values, settings, step, signal }) => {
      await wait(TAKES.send, signal);
      failIfAsked(
        needs,
        step,
        `The ${settings.channel} service refused the message to ${settings.to}.`
      );
      note.output(step, {
        sent: true,
        channel: settings.channel,
        to: settings.to,
        text: readPath(values.in, 'text') ?? '',
      });
    },
  };
}
