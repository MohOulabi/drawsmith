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
  type SettingsOf,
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
  /** The step's settings: its type's defaults under its own, typed by
   *  the defaults its type declares. */
  settings: SettingsOf<T[K]>;
  /** The latest value at each in port since the step last left. */
  values: Readonly<Record<string, unknown>>;
  /** The in ports with a line in the flow and no value yet. */
  waiting: readonly string[];
  /** The in port this call's value arrived at. Absent at a start. */
  port?: string;
  /** The line it arrived along. Absent at a start, for an entry of
   *  `from` and for a value given to `arrive`. */
  edge?: Id;
  /** True when this call is an entry of the run's `from`. False for a
   *  value given to the live run's `arrive`. */
  resumed: boolean;
  /** True when this call brings an answer: an entry given with `answer`,
   *  to `arrive` or in `from`. A step put back by `resumeFrom()` with
   *  what it held is called with `resumed` true and this false. */
  answered: boolean;
  /** The answer, when `answered`. It is not one of `values`, which keep
   *  what reached the step's ins. */
  answer: unknown;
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
        /** Every step type the document uses that has no handler, in the
         *  order their first steps come, for a run that failed before
         *  any call because of them. */
        missing?: readonly string[];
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
   *  `initial`. With `answer`, the answer. */
  value?: unknown;
  /** True when the value answers the step: the call has `answered` true
   *  and the value as `answer`, its ins keep what they held, and `port`
   *  is not read. Absent: the value arrives at the port. */
  answer?: boolean;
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
  /** Absent or true: a run whose document uses a step type with no
   *  handler fails before any call, naming every such type. False: it
   *  starts, and fails when it reaches a step of such a type, for a host
   *  that runs only part of a flow. */
  checkHandlers?: boolean;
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
  /**
   * Gives a step the run holds at a value while the run goes on, as an
   * arrival at its in (`entry.port`, or its first). The step is called
   * with it at once, as it would be by a line, so a page answers a step
   * that waits for a person without waiting for the run to end. True when
   * the run took it. False when the run is over, when the step is not
   * held now (never reached, already answered, or being called), or when
   * it has no such in: give the same entry to a later run's `from` then.
   * With `answer: true` the handler is told it is an answer.
   */
  arrive(entry: RunFrom): boolean;
  /**
   * Where the run holds now, as a later run's `from`: for each held step,
   * in document order, an arrival for each value it keeps at an in port,
   * in the type's order, and for a held step with no ins, one entry with
   * the `initial` it was called with. A later run given these goes on
   * from where this one stopped, its joins still holding what reached
   * them. Read it once the run has ended. To answer a step that waits
   * for a person, add an entry for it with `answer: true` after these:
   * the step is put back with what it held, then called with the answer.
   */
  resumeFrom(): RunFrom[];
}

/**
 * The step types `doc` uses that `handlers` has no handler for, in the
 * order their first steps come in the document. Empty when a run can
 * start. A run started without one fails before any call, with
 * `no-handler` and these types as its `ended` event's `missing`, unless
 * it is made with `checkHandlers: false`; this says so before.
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

/** Says which step types have no handler, in a plain sentence. */
function noHandler(types: readonly string[]): string {
  const last = types.at(-1);
  const named =
    types.length > 1 ? `${types.slice(0, -1).join(', ')} or ${last}` : last;
  return `No handler runs a step of type ${named}.`;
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
  /** For an entry given with `answer`: the answer. */
  answer?: { value: unknown };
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
  /** For a step with no ins, the `initial` of its latest call. */
  initial?: unknown;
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
  let missing: string[] = [];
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
      ...(missing.length > 0 ? { missing } : {}),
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
  function put(state: StepState, arrival: Arrival): void {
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
    // An answer to a step with no ins keeps the initial it was called with.
    const initial = arrival.initial
      ? arrival.initial.value
      : arrival.answer && state.ins.length === 0 && 'initial' in state
        ? state.initial
        : options.initial;
    if (state.ins.length === 0) state.initial = initial;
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
    if (typeof handler !== 'function')
      return fail(state, arrival, 'no-handler', noHandler([state.stepType]));
    let result: unknown;
    try {
      result = await handler({
        runId,
        step: state.node,
        stepType,
        data: stepTypes.byName[stepType]?.data as T[keyof T & string]['data'],
        settings: stepTypes.settingsOf(state.node) as SettingsOf<
          T[keyof T & string]
        >,
        values: { ...state.values },
        waiting: state.wired.filter(p => !(p in state.values)),
        ...(arrival.port === undefined ? {} : { port: arrival.port }),
        ...edgeOf(arrival.edge),
        resumed: arrival.resumed,
        answered: arrival.answer !== undefined,
        answer: arrival.answer?.value,
        initial,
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
        put(to, {
          port: e.toPort,
          edge: e.id,
          value: values[e.fromPort],
          resumed: false,
        });
    }
  }

  /** The arrival an entry makes at its step. A step with no ins is called
   *  as a start is, with the entry's value as that call's initial. */
  function fromEntry(entry: RunFrom, resumed: boolean): Arrival {
    const state = states.get(entry.step) as StepState;
    if (entry.answer)
      return { value: undefined, resumed, answer: { value: entry.value } };
    if (state.ins.length === 0)
      return { value: undefined, resumed, initial: { value: entry.value } };
    return {
      port: entry.port ?? (state.ins[0] as string),
      value: entry.value,
      resumed,
    };
  }

  function begin(): void {
    if (outcome !== null) return;
    // Found before any call: every step type with no handler, told at
    // the first step of the first, then a `from` entry that names no step.
    if (options.checkHandlers !== false) {
      missing = missingHandlers(stepTypes, doc, handlers);
      const first = [...states.values()].find(s => s.stepType === missing[0]);
      if (first) {
        fail(first, undefined, 'no-handler', noHandler(missing));
        return;
      }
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
      for (const entry of options.from)
        put(states.get(entry.step) as StepState, fromEntry(entry, true));
    else
      for (const state of states.values())
        if (state.ins.length === 0)
          put(state, { value: undefined, resumed: false });
    running--;
    settle();
  }

  // Nothing happens before the caller has the run in hand.
  void Promise.resolve().then(begin);
  return {
    runId,
    cancel: () => stop('cancelled'),
    ended,
    arrive(entry) {
      const state = states.get(entry.step);
      if (over || outcome !== null || !state?.held) return false;
      if (
        !entry.answer &&
        entry.port !== undefined &&
        !state.ins.includes(entry.port)
      )
        return false;
      put(state, fromEntry(entry, false));
      return true;
    },
    resumeFrom() {
      const from: RunFrom[] = [];
      for (const state of states.values()) {
        if (!state.held) continue;
        const step = state.node.id;
        if (state.ins.length === 0) from.push({ step, value: state.initial });
        for (const port of state.ins)
          if (port in state.values)
            from.push({ step, port, value: state.values[port] });
      }
      return from;
    },
  };
}

/** A handler that holds while a wired in port has no value yet, and then
 *  calls `handler`: a join that waits for every branch. */
export function whenAll<T extends StepTypeMap, K extends keyof T & string>(
  handler: StepHandler<T, K>
): StepHandler<T, K> {
  return call => (call.waiting.length > 0 ? undefined : handler(call));
}
