// The page's handlers: a run with no network, where each step only takes
// some time and makes seeded random choices, so the same seed always gives
// the same run. They are ordinary handlers passed to `runWorkflow`, as a
// host's real ones would be.
//
// Time is the simulation's own clock: a step waits on it, and the run is
// timed by it, so a run's log is the same whether the clock follows real
// time (the page, where the drawing shows the run as it goes) or runs as
// fast as it can (a script). Waits end one at a time in the order of
// their time, ties in the order they were asked for, which keeps steps
// running side by side in the same order everywhere.

import type { StepHandlers } from '@drawsmith/workflow/run';
import type { OrderStepTypes, StepTypeName } from './step-types';

/** How long each type takes, in milliseconds; a wait takes half a second
 *  for each second it is set to. */
const TAKES: Record<StepTypeName, number> = {
  trigger: 500,
  action: 900,
  condition: 600,
  wait: 0,
  end: 300,
};

/** A clock that only moves when a wait ends. */
export interface SimClock {
  /** Milliseconds since the clock was made. */
  now(): number;
  /** Ends `ms` from now, or at once when `signal` is aborted. */
  sleep(ms: number, signal?: AbortSignal): Promise<void>;
  /** Ends no more waits. */
  stop(): void;
}

/**
 * A clock whose waits end one at a time, the earliest first. `speed` is
 * real milliseconds for each of the clock's: 1 follows real time, 0 ends
 * each wait as soon as what the last one started has run.
 */
export function createSimClock(speed: number): SimClock {
  let time = 0;
  let count = 0;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  // Real time when `time` was reached, to take off the next real delay.
  let since = Date.now();
  const waits: { at: number; n: number; end: () => void }[] = [];
  const earliest = () => {
    let best = 0;
    for (let i = 1; i < waits.length; i++) {
      const a = waits[i] as (typeof waits)[number];
      const b = waits[best] as (typeof waits)[number];
      if (a.at < b.at || (a.at === b.at && a.n < b.n)) best = i;
    }
    return best;
  };
  const schedule = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    if (stopped || waits.length === 0) return;
    const next = waits[earliest()] as (typeof waits)[number];
    const delay = Math.max(0, (next.at - time) * speed - (Date.now() - since));
    timer = setTimeout(fire, delay);
  };
  const fire = () => {
    timer = null;
    if (stopped) return;
    const [w] = waits.splice(earliest(), 1);
    if (!w) return;
    time = w.at;
    since = Date.now();
    w.end();
    // A macrotask later, so what that wait set going has asked for its
    // own waits first.
    schedule();
  };
  return {
    now: () => time,
    sleep: (ms, signal) =>
      new Promise<void>(end => {
        if (signal?.aborted) return end();
        const wait = { at: time + Math.max(0, ms), n: count++, end };
        waits.push(wait);
        signal?.addEventListener('abort', () => {
          const i = waits.indexOf(wait);
          if (i >= 0) waits.splice(i, 1);
          end();
          schedule();
        });
        schedule();
      }),
    stop() {
      stopped = true;
      if (timer !== null) clearTimeout(timer);
      timer = null;
      waits.length = 0;
    },
  };
}

/** A number from 0 to 1 for a seed and a step, the same every time. */
function chance(seed: number, id: string): number {
  let h = (seed ^ 0x9e3779b9) >>> 0;
  for (let i = 0; i < id.length; i++)
    h = Math.imul(h ^ id.charCodeAt(i), 0x5bd1e995) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/** The handlers of the order types. */
export type OrderHandlers = StepHandlers<OrderStepTypes['byName']>;

/**
 * The simulated handlers for one run with `seed`, timed by `clock`. Each
 * hands on the value it was given, by the out it chooses: an action fails
 * by its `fails` setting (sometimes is four times in ten), a condition
 * answers yes as often as its `chance` says, a wait waits, and an end
 * leaves by none. A step run again in a loop makes its choice afresh.
 */
export function simulatedHandlers(
  seed: number,
  clock: SimClock
): OrderHandlers {
  const visits = new Map<string, number>();
  /** The step's choice key: its id, and its visit after the first. */
  const salt = (id: string) => {
    const n = (visits.get(id) ?? 0) + 1;
    visits.set(id, n);
    return n > 1 ? `${id}#${n}` : id;
  };
  return {
    trigger: async ({ initial, signal }) => {
      await clock.sleep(TAKES.trigger, signal);
      return { next: initial };
    },
    action: async ({ step, settings, values, signal }) => {
      const key = salt(step.id);
      await clock.sleep(TAKES.action, signal);
      const fails =
        settings.fails === 'always' ||
        (settings.fails === 'sometimes' && chance(seed, key) < 0.4);
      return fails ? { failed: values.in } : { done: values.in };
    },
    condition: async ({ step, settings, values, signal }) => {
      const key = salt(step.id);
      await clock.sleep(TAKES.condition, signal);
      const yes = chance(seed, key) * 100 < Number(settings.chance);
      return yes ? { yes: values.in } : { no: values.in };
    },
    wait: async ({ settings, values, signal }) => {
      await clock.sleep(Number(settings.seconds) * 500, signal);
      return { next: values.in };
    },
    end: async ({ signal }) => {
      await clock.sleep(TAKES.end, signal);
    },
  };
}

/**
 * The handlers with the page's off switch: a step turned off is passed
 * over, leaving by its first out with the value it was given, and its own
 * handler is not called.
 */
export function withOffSwitch(
  stepTypes: OrderStepTypes,
  handlers: OrderHandlers
): OrderHandlers {
  const out: Record<string, unknown> = {};
  for (const [stepType, handler] of Object.entries(handlers))
    out[stepType] = (
      call: Parameters<NonNullable<OrderHandlers['action']>>[0]
    ) => {
      if (call.step.meta?.off !== true)
        return (handler as (c: typeof call) => unknown)(call);
      const first = stepTypes.portsOf(call.step).outs[0];
      return first
        ? {
            [first.name]:
              call.port === undefined ? call.initial : call.values[call.port],
          }
        : undefined;
    };
  return out as OrderHandlers;
}
