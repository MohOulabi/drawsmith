/* A small runner for a drawn flow: the drawing is the program. It reads the
   document as a flow of steps, calls the host's handler for each step, and
   sends the values a handler returns along the lines that leave by the
   outs it names. It says what happens as events. It is not an engine:
   nothing is saved, scheduled, retried or timed out, and it checks no
   rule. */

import type { DiagramDoc, DiagramNode, Id } from '@drawsmith/core';
import {
  type Flow,
  readFlow,
  type StepSettings,
  type StepTypeMap,
  type StepTypes,
} from '@drawsmith/workflow';

/** What a handler is given for one call of a step. */
export interface StepCall<T extends StepTypeMap, K extends keyof T & string> {
  /** The run's id, as every event carries it. */
  runId: string;
  /** The step's node, as the document has it. */
  step: DiagramNode;
  stepType: K;
  /** The type's own data. */
  data: T[K]['data'];
  /** The step's settings: its type's defaults under its own. */
  settings: StepSettings;
  /** The latest value at each in port since the step last left. */
  values: Readonly<Record<string, unknown>>;
  /** The in ports with a line in the flow and no value yet. */
  waiting: readonly string[];
  /** The in port this call's value arrived at. Absent at a start. */
  port?: string;
  /** The line it arrived along. Absent at a start and for an entry of
   *  `from`. */
  edge?: Id;
  /** True when this call is an entry of the run's `from`. */
  resumed: boolean;
  /** The run's `initial`. */
  initial: unknown;
  /** Aborted when the run is cancelled or fails, for a handler with work
   *  to stop. */
  signal: AbortSignal;
}

/** What a handler returns: a value by out port, each key present leaving
 *  by that out. No key holds a step that has outs. */
// biome-ignore lint/suspicious/noConfusingVoidType: a handler that returns nothing holds its step
export type StepResult = Readonly<Record<string, unknown>> | void;

/** Runs one call of a step of type `K`. */
export type StepHandler<T extends StepTypeMap, K extends keyof T & string> = (
  call: StepCall<T, K>
) => StepResult | Promise<StepResult>;

/** A handler for each step type. Where the types are known to the type
 *  system, as `defineSteps` gives them, one missing or misnamed is a
 *  type error; `missingHandlers` checks handlers made at run time. */
export type StepHandlers<T extends StepTypeMap> = {
  readonly [K in keyof T & string]: StepHandler<T, K>;
};

/** Why a step failed. */
export type FailReason = 'threw' | 'no-port' | 'no-handler' | 'no-step';

/** How a run ended. */
export type RunOutcome = 'completed' | 'cancelled' | 'failed' | 'limit';

/** What every event carries: its run, its place in the run's order from
 *  0, and its time in milliseconds from the run's start. */
export interface RunEventBase {
  runId: string;
  seq: number;
  at: number;
}

/** What happens in a run, in order. Ids and names only, never values, so
 *  an event is JSON but for a failure's `error`. */
export type RunEvent = RunEventBase &
  (
    | {
        type: 'step-arrived';
        step: Id;
        stepType: string;
        port: string;
        edge?: Id;
      }
    | {
        type: 'step-started';
        step: Id;
        stepType: string;
        port?: string;
        edge?: Id;
      }
    | {
        type: 'step-finished';
        step: Id;
        stepType: string;
        edge?: Id;
        /** The outs it left by, in the type's order. */
        outs: readonly string[];
        /** The lines leaving by them, which the run follows. */
        edges: readonly Id[];
      }
    | {
        type: 'step-held';
        step: Id;
        stepType: string;
        edge?: Id;
        waiting: readonly string[];
      }
    | {
        type: 'step-failed';
        step: Id;
        stepType?: string;
        edge?: Id;
        reason: FailReason;
        message: string;
        /** What was thrown, for `threw`. */
        error?: unknown;
      }
    | {
        type: 'ended';
        outcome: RunOutcome;
        /** How many calls were started. */
        started: number;
        /** The steps held when the run ended, in document order. */
        held: readonly Id[];
        /** The call limit, for `limit`. */
        limit?: number;
      }
  );

/** The last event of a run. */
export type RunEnded = Extract<RunEvent, { type: 'ended' }>;

/** An arrival a run starts with in place of its starts. */
export interface RunFrom {
  step: Id;
  /** The in port. Absent: the step's first in. A step with no ins is
   *  called once as a start is, with no port. */
  port?: string;
  /** The value at the port. For a step with no ins, that call's
   *  `initial`. */
  value?: unknown;
}

/** How a run is made. */
export interface RunOptions {
  /** Absent: `run`. */
  runId?: string;
  /** The value every call is given as `initial`. */
  initial?: unknown;
  /** Arrivals to start with. Absent: every start, called once. */
  from?: readonly RunFrom[];
  /** Most calls one run makes. Default `MAX_STEP_RUNS`; `Infinity` is
   *  allowed. */
  maxStepRuns?: number;
  /** The clock events are timed by, in milliseconds. Absent: the wall
   *  clock. */
  now?: () => number;
  /** Told each event as it happens. A throw from it is dropped. */
  onEvent?: (event: RunEvent) => void;
}

/** A run under way. */
export interface WorkflowRun {
  readonly runId: string;
  /** Stops the run where it is: no new call is made, and the results of
   *  calls still running are dropped. */
  cancel(): void;
  /** The `ended` event, once every started call has settled. Never
   *  rejects. */
  readonly ended: Promise<RunEnded>;
}

/**
 * The step types `doc` uses that `handlers` has no handler for, in the
 * order their first steps come in the document. Empty when a run can
 * start. A run started without one fails before any call, with
 * `no-handler`; this says so before, and names every such type.
 */
export function missingHandlers<T extends StepTypeMap>(
  stepTypes: StepTypes<T>,
  doc: DiagramDoc,
  handlers: NoInfer<Partial<StepHandlers<T>>>
): string[] {
  const missing: string[] = [];
  for (const step of readFlow(stepTypes as StepTypes, doc).steps.values())
    if (
      !missing.includes(step.stepType) &&
      typeof handlers[step.stepType as keyof T & string] !== 'function'
    )
      missing.push(step.stepType);
  return missing;
}

/** The default most calls one run makes: a guard against a frozen page,
 *  not a policy. */
export const MAX_STEP_RUNS = 10_000 as const;

/** One value on its way into a step. */
interface Arrival {
  port?: string;
  edge?: Id;
  value: unknown;
  resumed: boolean;
  /** For a `from` entry at a step with no ins: its value, given as this
   *  call's `initial`. */
  initial?: { value: unknown };
}

/** A step's state while a run lasts. */
interface StepState {
  readonly node: DiagramNode;
  readonly stepType: string;
  readonly ins: readonly string[];
  readonly outs: readonly string[];
  /** The in ports with a line in the flow. */
  readonly wired: readonly string[];
  values: Record<string, unknown>;
  queue: Arrival[];
  busy: boolean;
  held: boolean;
}

/** An object whose keys can be read as outs. */
function isResult(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Runs `doc` with a handler for each step type. Without `from`, every
 * start (a step with no ins) is called once. A call's returned values
 * leave by the outs they are keyed by, along every line there, and each
 * arrival is a call of the step it reaches. One step never has two calls
 * at once; different steps run side by side. A step that returns no key
 * is held, keeping its values. A throw or an out that does not exist
 * fails the step and ends the run. The run is over when no call is
 * running and nothing is waiting to be called; `ended` says how.
 */
export function runWorkflow<T extends StepTypeMap>(
  stepTypes: StepTypes<T>,
  doc: DiagramDoc,
  handlers: NoInfer<StepHandlers<T>>,
  options: RunOptions = {}
): WorkflowRun {
  const runId = options.runId ?? 'run';
  const now = options.now ?? (() => Date.now());
  const limit = options.maxStepRuns ?? MAX_STEP_RUNS;
  const t0 = now();
  const abort = new AbortController();
  let seq = 0;
  let started = 0;
  let running = 0;
  let outcome: RunOutcome | null = null;
  let over = false;
  let finish!: (event: RunEnded) => void;
  const ended = new Promise<RunEnded>(resolve => {
    finish = resolve;
  });

  /** Tells the host an event, never letting its throw reach the run. */
  function emit(event: RunEvent): void {
    try {
      options.onEvent?.(event);
    } catch {
      // A listener's fault is the listener's.
    }
  }
  function base(): RunEventBase {
    return { runId, seq: seq++, at: now() - t0 };
  }
  const edgeOf = (edge: Id | undefined) => (edge === undefined ? {} : { edge });

  const flow: Flow = readFlow(stepTypes as StepTypes, doc);
  const states = new Map<Id, StepState>();
  for (const s of flow.steps.values()) {
    const ins = s.ports.ins.map(p => p.name);
    states.set(s.node.id, {
      node: s.node,
      stepType: s.stepType,
      ins,
      outs: s.ports.outs.map(p => p.name),
      wired: ins.filter(p => flow.in(s.node.id, p).length > 0),
      values: {},
      queue: [],
      busy: false,
      held: false,
    });
  }

  /** Ends the run once nothing is running, and stops new calls at once. */
  function stop(how: RunOutcome): void {
    if (outcome !== null) return;
    outcome = how;
    abort.abort();
    for (const state of states.values()) state.queue.length = 0;
    settle();
  }

  /** Emits `ended` when nothing is running and nothing waits. */
  function settle(): void {
    if (over || running > 0) return;
    for (const state of states.values()) if (state.queue.length) return;
    over = true;
    const how = outcome ?? 'completed';
    outcome = how;
    const event: RunEnded = {
      ...base(),
      type: 'ended',
      outcome: how,
      started,
      held: [...states.values()].filter(s => s.held).map(s => s.node.id),
      ...(how === 'limit' ? { limit } : {}),
    };
    emit(event);
    finish(event);
  }

  function fail(
    state: { node: { id: Id }; stepType?: string },
    arrival: Arrival | undefined,
    reason: FailReason,
    message: string,
    error?: unknown
  ): void {
    emit({
      ...base(),
      type: 'step-failed',
      step: state.node.id,
      ...(state.stepType === undefined ? {} : { stepType: state.stepType }),
      ...edgeOf(arrival?.edge),
      reason,
      message,
      ...(reason === 'threw' ? { error } : {}),
    });
    stop('failed');
  }

  /** Puts a value on its way into a step. */
  function arrive(state: StepState, arrival: Arrival): void {
    if (outcome !== null) return;
    if (arrival.port !== undefined)
      emit({
        ...base(),
        type: 'step-arrived',
        step: state.node.id,
        stepType: state.stepType,
        port: arrival.port,
        ...edgeOf(arrival.edge),
      });
    state.queue.push(arrival);
    if (!state.busy) void next(state);
  }

  /** Calls a step for each arrival waiting at it, one at a time. */
  async function next(state: StepState): Promise<void> {
    state.busy = true;
    for (
      let arrival = state.queue.shift();
      arrival !== undefined && outcome === null;
      arrival = state.queue.shift()
    ) {
      if (started >= limit) {
        state.queue.unshift(arrival);
        stop('limit');
        break;
      }
      running++;
      try {
        await call(state, arrival);
      } finally {
        running--;
      }
    }
    state.busy = false;
    settle();
  }

  async function call(state: StepState, arrival: Arrival): Promise<void> {
    started++;
    if (arrival.port !== undefined) state.values[arrival.port] = arrival.value;
    state.held = false;
    const id = state.node.id;
    emit({
      ...base(),
      type: 'step-started',
      step: id,
      stepType: state.stepType,
      ...(arrival.port === undefined ? {} : { port: arrival.port }),
      ...edgeOf(arrival.edge),
    });
    const stepType = state.stepType as keyof T & string;
    const handler = handlers[stepType] as
      | StepHandler<T, keyof T & string>
      | undefined;
    let result: unknown;
    try {
      result = await handler?.({
        runId,
        step: state.node,
        stepType,
        data: stepTypes.byName[stepType]?.data as T[keyof T & string]['data'],
        settings: stepTypes.settingsOf(state.node),
        values: { ...state.values },
        waiting: state.wired.filter(p => !(p in state.values)),
        ...(arrival.port === undefined ? {} : { port: arrival.port }),
        ...edgeOf(arrival.edge),
        resumed: arrival.resumed,
        initial: arrival.initial ? arrival.initial.value : options.initial,
        signal: abort.signal,
      });
    } catch (error) {
      if (outcome !== null) return;
      const message = error instanceof Error ? error.message : String(error);
      return fail(state, arrival, 'threw', message, error);
    }
    if (outcome !== null) return;
    if (result !== undefined && !isResult(result))
      return fail(
        state,
        arrival,
        'no-port',
        `${id} returned ${result === null ? 'null' : typeof result}, not values by out port.`
      );
    const keys = result === undefined ? [] : Object.keys(result);
    const wrong = keys.find(k => !state.outs.includes(k));
    if (wrong !== undefined)
      return fail(
        state,
        arrival,
        'no-port',
        `${id} has no out named ${JSON.stringify(wrong)}.`
      );
    if (keys.length === 0 && state.outs.length > 0) {
      state.held = true;
      emit({
        ...base(),
        type: 'step-held',
        step: id,
        stepType: state.stepType,
        ...edgeOf(arrival.edge),
        waiting: state.wired.filter(p => !(p in state.values)),
      });
      return;
    }
    const values = result as Record<string, unknown>;
    const outs = state.outs.filter(p => keys.includes(p));
    const leaving = outs.flatMap(p => flow.out(id, p));
    state.values = {};
    emit({
      ...base(),
      type: 'step-finished',
      step: id,
      stepType: state.stepType,
      ...edgeOf(arrival.edge),
      outs,
      edges: leaving.map(e => e.id),
    });
    for (const e of leaving) {
      const to = states.get(e.to);
      if (to)
        arrive(to, {
          port: e.toPort,
          edge: e.id,
          value: values[e.fromPort],
          resumed: false,
        });
    }
  }

  function begin(): void {
    if (outcome !== null) return;
    // Found before any call: the first step whose type has no handler,
    // then a `from` entry that names no step.
    for (const state of states.values())
      if (!handlers[state.stepType as keyof T & string]) {
        fail(
          state,
          undefined,
          'no-handler',
          `No handler runs a step of type ${state.stepType}.`
        );
        return;
      }
    for (const entry of options.from ?? [])
      if (!states.has(entry.step)) {
        fail(
          { node: { id: entry.step } },
          undefined,
          'no-step',
          `No step has the id ${JSON.stringify(entry.step)}.`
        );
        return;
      }
    running++;
    if (options.from)
      for (const entry of options.from) {
        const state = states.get(entry.step) as StepState;
        // A step with no ins is called as a start is, with the entry's
        // value as that call's initial.
        if (state.ins.length === 0)
          arrive(state, {
            value: undefined,
            resumed: true,
            initial: { value: entry.value },
          });
        else
          arrive(state, {
            port: entry.port ?? (state.ins[0] as string),
            value: entry.value,
            resumed: true,
          });
      }
    else
      for (const state of states.values())
        if (state.ins.length === 0)
          arrive(state, { value: undefined, resumed: false });
    running--;
    settle();
  }

  // Nothing happens before the caller has the run in hand.
  void Promise.resolve().then(begin);
  return {
    runId,
    cancel: () => stop('cancelled'),
    ended,
  };
}

/** A handler that holds while a wired in port has no value yet, and then
 *  calls `handler`: a join that waits for every branch. */
export function whenAll<T extends StepTypeMap, K extends keyof T & string>(
  handler: StepHandler<T, K>
): StepHandler<T, K> {
  return call => (call.waiting.length > 0 ? undefined : handler(call));
}
