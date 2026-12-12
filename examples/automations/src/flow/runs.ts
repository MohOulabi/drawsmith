// The runs of one session, kept as a log the page reads. Each run is the
// library's runner at work: `runWorkflow` calls the handlers, and every
// event it says is folded here into one row per step run, a summary and
// the marks the canvas shows. A step that waits for a person holds the
// run; the answer reaches the run still going through `arrive`, or, once
// that run has ended with the step held, starts the next part of the same
// run from `resumeFrom()`. Events carry ids and names, never values, so
// each handler is wrapped to keep what it was given and what it returned.
// No React here: the page subscribes, and the tests drive it with a fake
// clock.

import type { DiagramDoc, Id } from '@drawsmith/core';
import {
  eventMarks,
  type RunEvent,
  type RunFrom,
  runWorkflow,
  type StepCall,
  type StepHandler,
  type StepHandlers,
  type WorkflowRun,
} from '@drawsmith/workflow/run';
import { automationHandlers, type TestOutcome } from './handlers';
import type {
  AutomationStepTypes,
  AutomationTypes,
  StepTypeName,
} from './step-types';

/** Where one step run stands. */
export type RowStatus = 'running' | 'held' | 'done' | 'failed' | 'cancelled';

/** One try of a step that retries. */
export interface Try {
  attempt: number;
  error?: string;
}

/** One step run: a step's call, or its calls from being held to leaving. */
export interface StepRun {
  /** Unique in its run. */
  key: string;
  step: Id;
  stepType: string;
  name: string;
  status: RowStatus;
  /** Milliseconds from the run's start. */
  start: number;
  end?: number;
  /** The tries a step that retries made; empty for one that does not. */
  tries: Try[];
  /** What reached the step: its in's value, or a trigger's record. */
  input?: unknown;
  /** What it passed on, or what a last step did. */
  output?: unknown;
  /** The outs it left by. */
  outs?: readonly string[];
  error?: { message: string; reason: string };
  /** The question a person is asked, for a step that waits for one. */
  ask?: { approver: string; question: string };
  /** The person's answer, and when it came, in run time. */
  answer?: { value: Answer; at: number };
  /** When the step was first held, in run time. */
  heldAt?: number;
}

/** How a person answers a step that waits for them. */
export type Answer = 'approved' | 'rejected';

/** How a run stands. `waiting`: nothing runs, and a person is asked. */
export type RunState =
  | 'running'
  | 'waiting'
  | 'succeeded'
  | 'failed'
  | 'cancelled';

/** An event as the log keeps it: its time from the run's start, and a
 *  failure's error as its message. */
export type LoggedEvent = Omit<RunEvent, 'at'> & { at: number; part: number };

/** One run of a workflow. */
export interface RunRecord {
  id: string;
  /** From 1, in the order runs were started this session. */
  number: number;
  workflowId: string;
  workflowName: string;
  /** On the session's clock, in milliseconds. */
  startedAt: number;
  /** How long it took, once it is over. */
  duration?: number;
  state: RunState;
  rows: readonly StepRun[];
  events: readonly LoggedEvent[];
  /** The marks the canvas shows for this run. */
  marks: Readonly<Record<Id, string>>;
  /** How many steps the workflow has. */
  totalSteps: number;
  /** Each step's name, by id, as it was when the run started. */
  names: Readonly<Record<Id, string>>;
  /** The step that failed, and why. */
  failure?: { step: Id; message: string };
  /** A short sentence on the latest thing that happened, for a screen
   *  reader. */
  said: string;
}

/** A workflow as a run reads it. */
export interface RunInput {
  id: string;
  name: string;
  doc: DiagramDoc;
  initial: unknown;
}

export interface RunSessionOptions {
  stepTypes: AutomationStepTypes;
  /** Waits `ms`, or rejects once `signal` is aborted. */
  wait(ms: number, signal: AbortSignal): Promise<void>;
  /** The clock, in milliseconds. Absent: the wall clock. */
  now?: () => number;
  /** How a step behaves in a test run. Absent: as written. */
  outcomeOf?: (workflowId: string, step: Id) => TestOutcome;
}

/** The runs of a session, and the controls of each. */
export interface RunSession {
  /** Starts a run of `workflow`; its id. */
  start(workflow: RunInput): string;
  /** Answers a step a run holds for a person. False when the run does
   *  not hold that step. */
  answer(runId: string, step: Id, value: Answer): boolean;
  /** Stops a run where it is. */
  cancel(runId: string): void;
  /** Every run, newest last. The same array until something changes. */
  runs(): readonly RunRecord[];
  subscribe(listener: () => void): () => void;
  /** The session's clock. */
  now(): number;
}

/** What the session keeps about a run beyond its record. */
interface Live {
  record: RunRecord;
  rows: StepRun[];
  events: LoggedEvent[];
  marks: Record<Id, string>;
  doc: DiagramDoc;
  initial: unknown;
  /** The part of the run going on now, and the last one started. */
  current: WorkflowRun | null;
  last: WorkflowRun | null;
  parts: number;
}

/** The step run a call of `step` belongs to: the latest one. */
function rowOf(live: Live, step: Id): StepRun | undefined {
  for (let i = live.rows.length - 1; i >= 0; i--)
    if (live.rows[i]?.step === step) return live.rows[i];
  return undefined;
}

/** A value with what JSON cannot hold turned into words. */
function plain(value: unknown): unknown {
  if (value instanceof Error) return value.message;
  return value;
}

/** Runs of `stepTypes`' workflows, with the app's handlers. */
export function createRunSession(options: RunSessionOptions): RunSession {
  const { stepTypes } = options;
  const now = options.now ?? (() => Date.now());
  const lives = new Map<string, Live>();
  const order: string[] = [];
  const listeners = new Set<() => void>();
  let snapshot: readonly RunRecord[] = [];
  let count = 0;

  /** Makes the record of `live` new from its parts and tells listeners. */
  function publish(live: Live, change: Partial<RunRecord> = {}): void {
    live.record = {
      ...live.record,
      ...change,
      rows: live.rows.map(r => ({ ...r, tries: [...r.tries] })),
      events: [...live.events],
      marks: { ...live.marks },
    };
    snapshot = order.map(id => (lives.get(id) as Live).record);
    for (const listener of [...listeners]) listener();
  }

  const elapsed = (live: Live) => now() - live.record.startedAt;
  const nameOf = (live: Live, step: Id) => live.record.names[step] ?? step;

  /** Folds one event into the run's rows, marks and state. */
  function fold(live: Live, event: RunEvent, offset: number): void {
    const at = offset + event.at;
    const logged = {
      ...event,
      at,
      part: live.parts,
      ...('error' in event ? { error: plain(event.error) } : {}),
    } as LoggedEvent;
    live.events.push(logged);
    for (const [id, mark] of Object.entries(eventMarks(event)))
      live.marks[id] = mark;
    let said = live.record.said;
    const change: Partial<RunRecord> = {};
    switch (event.type) {
      case 'step-started': {
        const row = rowOf(live, event.step);
        if (row && row.status === 'held') row.status = 'running';
        else
          live.rows.push({
            key: `${event.step}#${live.rows.length}`,
            step: event.step,
            stepType: event.stepType,
            name: nameOf(live, event.step),
            status: 'running',
            start: at,
            tries: [],
          });
        break;
      }
      case 'step-finished': {
        const row = rowOf(live, event.step);
        if (row) {
          row.status = 'done';
          row.end = at;
          row.outs = event.outs;
        }
        break;
      }
      case 'step-held': {
        const row = rowOf(live, event.step);
        if (row) {
          row.status = 'held';
          row.heldAt ??= at;
          if (row.ask && !row.answer)
            said = `${row.name} is waiting for ${row.ask.approver} to answer.`;
        }
        break;
      }
      case 'step-failed': {
        let row = rowOf(live, event.step);
        if (!row || row.status === 'done') {
          row = {
            key: `${event.step}#${live.rows.length}`,
            step: event.step,
            stepType: event.stepType ?? '',
            name: nameOf(live, event.step),
            status: 'failed',
            start: at,
            tries: [],
          };
          live.rows.push(row);
        }
        row.status = 'failed';
        row.end = at;
        row.error = { message: event.message, reason: event.reason };
        change.failure = { step: event.step, message: event.message };
        said = `${row.name} failed: ${event.message}`;
        break;
      }
      case 'ended': {
        live.current = null;
        const asked = live.rows.some(r => r.status === 'held' && r.ask);
        if (event.outcome === 'completed' && asked) {
          change.state = 'waiting';
          break;
        }
        const state =
          event.outcome === 'completed'
            ? 'succeeded'
            : event.outcome === 'cancelled'
              ? 'cancelled'
              : 'failed';
        finish(live, state, at, change);
        said =
          state === 'succeeded'
            ? `Run ${live.record.number} succeeded in ${seconds(at)}.`
            : state === 'cancelled'
              ? `Run ${live.record.number} was cancelled.`
              : `Run ${live.record.number} failed.`;
        break;
      }
      default:
        break;
    }
    publish(live, { ...change, said });
  }

  /** Puts a run that is over in its last state: what still runs or waits
   *  is cancelled, and every step never reached is skipped. */
  function finish(
    live: Live,
    state: RunState,
    at: number,
    change: Partial<RunRecord>
  ): void {
    for (const row of live.rows)
      if (row.status === 'running' || row.status === 'held') {
        row.status = 'cancelled';
        row.end = at;
      }
    for (const [id, mark] of Object.entries(live.marks))
      if (mark === 'waiting') live.marks[id] = 'skipped';
    change.state = state;
    change.duration = at;
  }

  /** The app's handlers for one run, each wrapped to keep what its call
   *  was given and what it gave back. */
  function handlersFor(live: Live): StepHandlers<AutomationTypes> {
    const workflowId = live.record.workflowId;
    const own = automationHandlers({
      wait: options.wait,
      now,
      outcome: step => options.outcomeOf?.(workflowId, step.id) ?? 'succeeds',
      note: {
        attempt(step, attempt, error) {
          const row = rowOf(live, step.id);
          row?.tries.push(
            error === undefined ? { attempt } : { attempt, error }
          );
          if (row) publish(live);
        },
        output(step, value) {
          const row = rowOf(live, step.id);
          if (row) row.output = value;
        },
        asking(step, ask) {
          const row = rowOf(live, step.id);
          if (row) row.ask = ask;
        },
      },
    });
    const wrapped: Record<
      string,
      StepHandler<AutomationTypes, StepTypeName>
    > = {};
    for (const [type, handler] of Object.entries(own) as [
      StepTypeName,
      StepHandler<AutomationTypes, StepTypeName>,
    ][])
      wrapped[type] = async (call: StepCall<AutomationTypes, StepTypeName>) => {
        const row = rowOf(live, call.step.id);
        if (row && row.input === undefined)
          row.input =
            call.port === undefined && Object.keys(call.values).length === 0
              ? call.initial
              : (call.values.in ?? call.values);
        const result = await handler(call);
        if (row && result && typeof result === 'object') {
          const [value] = Object.values(result);
          row.output = value;
        }
        return result;
      };
    return wrapped as unknown as StepHandlers<AutomationTypes>;
  }

  /** Starts a part of a run: the first, or one that goes on from where
   *  the last one held. */
  function startPart(live: Live, from?: readonly RunFrom[]): void {
    live.parts++;
    const offset = elapsed(live);
    const run = runWorkflow(stepTypes, live.doc, handlersFor(live), {
      runId:
        live.parts === 1 ? live.record.id : `${live.record.id}.${live.parts}`,
      initial: live.initial,
      now,
      onEvent: event => fold(live, event, offset),
      ...(from ? { from } : {}),
    });
    live.current = run;
    live.last = run;
  }

  return {
    start(workflow) {
      count++;
      const id = `run-${count}`;
      const steps = workflow.doc.nodes.filter(
        n => stepTypes.typeOf(n) !== undefined
      );
      const live: Live = {
        record: {
          id,
          number: count,
          workflowId: workflow.id,
          workflowName: workflow.name,
          startedAt: now(),
          state: 'running',
          rows: [],
          events: [],
          marks: {},
          totalSteps: steps.length,
          names: Object.fromEntries(steps.map(n => [n.id, n.label ?? n.id])),
          said: `Run ${count} of ${workflow.name} started.`,
        },
        rows: [],
        events: [],
        marks: Object.fromEntries(steps.map(n => [n.id, 'waiting'])),
        doc: workflow.doc,
        initial: workflow.initial,
        current: null,
        last: null,
        parts: 0,
      };
      lives.set(id, live);
      order.push(id);
      publish(live);
      startPart(live);
      return id;
    },
    answer(runId, step, value) {
      const live = lives.get(runId);
      const row = live && rowOf(live, step);
      if (!live || !row || row.status !== 'held' || !row.ask || row.answer)
        return false;
      row.answer = { value, at: elapsed(live) };
      const said = `${row.name} ${value === 'approved' ? 'approved' : 'rejected'}.`;
      const entry: RunFrom = { step, value, answer: true };
      if (live.current?.arrive(entry)) {
        publish(live, { said });
        return true;
      }
      const from = [...(live.last?.resumeFrom() ?? []), entry];
      publish(live, { state: 'running', said });
      startPart(live, from);
      return true;
    },
    cancel(runId) {
      const live = lives.get(runId);
      if (!live) return;
      if (live.current) {
        live.current.cancel();
        return;
      }
      if (live.record.state !== 'waiting') return;
      const change: Partial<RunRecord> = {};
      finish(live, 'cancelled', elapsed(live), change);
      publish(live, {
        ...change,
        said: `Run ${live.record.number} was cancelled.`,
      });
    },
    runs: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    now,
  };
}

/** A duration in plain words: `840 ms`, `2.4 s`, `1 min 12 s`. */
export function seconds(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(ms < 10_000 ? 2 : 1)} s`;
  const m = Math.floor(ms / 60_000);
  return `${m} min ${Math.round((ms % 60_000) / 1000)} s`;
}

/** A run as JSON a person can keep or paste into a ticket. */
export function runJson(run: RunRecord): string {
  return JSON.stringify(
    {
      run: run.id,
      workflow: { id: run.workflowId, name: run.workflowName },
      state: run.state,
      startedAt: new Date(run.startedAt).toISOString(),
      durationMs: run.duration ?? null,
      steps: run.rows.map(r => ({
        step: r.step,
        name: r.name,
        type: r.stepType,
        status: r.status,
        startMs: r.start,
        durationMs: r.end === undefined ? null : r.end - r.start,
        ...(r.tries.length > 0 ? { tries: r.tries } : {}),
        ...(r.outs ? { leftBy: r.outs } : {}),
        input: r.input ?? null,
        output: r.output ?? null,
        ...(r.ask ? { asked: r.ask } : {}),
        ...(r.answer ? { answer: r.answer.value } : {}),
        ...(r.error ? { error: r.error } : {}),
      })),
      events: run.events,
    },
    null,
    2
  );
}
