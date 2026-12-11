import type { DiagramDoc, DiagramEdge, DiagramNode } from '@drawsmith/core';
import { defineSteps, type StepTypes } from '@drawsmith/workflow';
import { describe, expect, it } from 'vitest';
import {
  eventMarks,
  MAX_STEP_RUNS,
  missingHandlers,
  RUN_MARKS,
  type RunEvent,
  type RunOptions,
  runMarks,
  runWorkflow,
  type StepHandlers,
  whenAll,
} from './index';

const stepTypes = defineSteps({
  start: { outs: [{ name: 'next' }] },
  check: {
    ins: [{ name: 'in' }],
    outs: [{ name: 'yes' }, { name: 'no' }],
    settings: { min: 100 },
  },
  join: {
    ins: [{ name: 'a' }, { name: 'b' }],
    outs: [{ name: 'out' }],
  },
  wait: { ins: [{ name: 'in' }], outs: [{ name: 'next' }] },
  end: { ins: [{ name: 'in' }], data: { word: 'over' } },
});
type K = typeof stepTypes.byName;

/** A pause of `ms`, by the runtime's timer (the package compiles without
 *  the DOM's or Node's types). */
const later = (
  globalThis as unknown as {
    setTimeout(f: () => void, ms: number): unknown;
  }
).setTimeout;
const sleep = (ms: number) =>
  new Promise<void>(resolve => {
    later(resolve, ms);
  });

function node(id: string, stepType: string): DiagramNode {
  return { id, shape: `custom:${stepType}`, label: id };
}
function edge(
  id: string,
  from: string,
  fromPort: string,
  to: string,
  toPort = 'in'
): DiagramEdge {
  return { id, from, fromPort, to, toPort };
}
function doc(nodes: DiagramNode[], edges: DiagramEdge[]): DiagramDoc {
  return { version: 1, kind: 'flowchart', nodes, edges };
}

/** start, a check, and two ends. */
const BRANCH = doc(
  [
    node('s', 'start'),
    node('c', 'check'),
    node('big', 'end'),
    node('small', 'end'),
  ],
  [
    edge('sc', 's', 'next', 'c'),
    edge('cy', 'c', 'yes', 'big'),
    edge('cn', 'c', 'no', 'small'),
  ]
);

/** Handlers for the types a test's document uses, which are not all of
 *  them: the runner is held to what it does without one. */
type Some = Partial<StepHandlers<K>>;

const BRANCH_HANDLERS: Some = {
  start: ({ initial }) => ({ next: initial }),
  check: ({ values, settings }) =>
    Number(values.in) >= Number(settings.min)
      ? { yes: values.in }
      : { no: values.in },
  end: () => {},
};

/** Runs to the end and gives the events and the last one. */
async function run(d: DiagramDoc, handlers: Some, options: RunOptions = {}) {
  const events: RunEvent[] = [];
  let t = 0;
  const r = runWorkflow(stepTypes, d, handlers as StepHandlers<K>, {
    now: () => t++,
    ...options,
    onEvent: e => {
      events.push(e);
      options.onEvent?.(e);
    },
  });
  const ended = await r.ended;
  return { events, ended, r };
}

const types = (events: RunEvent[]) =>
  events.map(e => ('step' in e ? `${e.type} ${e.step}` : e.type));

describe('runWorkflow', () => {
  it('follows the outs each handler returns, with their values', async () => {
    const seen: unknown[] = [];
    const { events, ended } = await run(
      BRANCH,
      {
        ...BRANCH_HANDLERS,
        end: ({ values, step, data }) => {
          seen.push([step.id, values.in, data.word]);
        },
      },
      { initial: 250 }
    );
    expect(ended).toMatchObject({
      type: 'ended',
      outcome: 'completed',
      started: 3,
      held: [],
    });
    expect(seen).toEqual([['big', 250, 'over']]);
    expect(types(events)).toEqual([
      'step-started s',
      'step-finished s',
      'step-arrived c',
      'step-started c',
      'step-finished c',
      'step-arrived big',
      'step-started big',
      'step-finished big',
      'ended',
    ]);
    const finished = events.filter(e => e.type === 'step-finished');
    expect(finished.map(e => [e.step, e.outs, e.edges, e.edge])).toEqual([
      ['s', ['next'], ['sc'], undefined],
      ['c', ['yes'], ['cy'], 'sc'],
      ['big', [], [], 'cy'],
    ]);
  });

  it('gives a run its id, a seq from 0 and times by its clock', async () => {
    const { events } = await run(BRANCH, BRANCH_HANDLERS, {
      runId: 'order-7',
      initial: 5,
    });
    expect(events.every(e => e.runId === 'order-7')).toBe(true);
    expect(events.map(e => e.seq)).toEqual(events.map((_, i) => i));
    // The clock was read once at the start, then once per event.
    expect(events.map(e => e.at)).toEqual(events.map((_, i) => i + 1));
    const plain = await run(BRANCH, BRANCH_HANDLERS);
    expect(plain.events[0]?.runId).toBe('run');
  });

  it('emits nothing before it returns', async () => {
    const events: RunEvent[] = [];
    const r = runWorkflow(
      stepTypes,
      BRANCH,
      BRANCH_HANDLERS as StepHandlers<K>,
      {
        onEvent: e => events.push(e),
      }
    );
    expect(events).toEqual([]);
    expect(r.runId).toBe('run');
    await r.ended;
    expect(events.length).toBeGreaterThan(0);
  });

  it('runs every start, side by side, the same way each time', async () => {
    const two = doc(
      [
        node('s1', 'start'),
        node('s2', 'start'),
        node('e1', 'end'),
        node('e2', 'end'),
      ],
      [edge('a', 's1', 'next', 'e1'), edge('b', 's2', 'next', 'e2')]
    );
    const handlers: Some = {
      start: async () => ({ next: 1 }),
      end: () => {},
    };
    const a = await run(two, handlers);
    const b = await run(two, handlers);
    expect(types(a.events)).toEqual(types(b.events));
    expect(types(a.events).slice(0, 2)).toEqual([
      'step-started s1',
      'step-started s2',
    ]);
  });

  it('holds a step that returns no key, keeping its values', async () => {
    const calls: unknown[] = [];
    const { events, ended } = await run(BRANCH, {
      ...BRANCH_HANDLERS,
      check: ({ values, waiting }) => {
        calls.push([values, waiting]);
      },
    });
    expect(calls).toEqual([[{ in: undefined }, []]]);
    expect(events.find(e => e.type === 'step-held')).toMatchObject({
      step: 'c',
      edge: 'sc',
      waiting: [],
    });
    expect(ended).toMatchObject({ outcome: 'completed', held: ['c'] });
  });

  it('joins with whenAll, holding until every wired in has a value', async () => {
    const d = doc(
      [
        node('s', 'start'),
        node('c', 'check'),
        node('j', 'join'),
        node('e', 'end'),
      ],
      [
        edge('s1', 's', 'next', 'c'),
        edge('s2', 's', 'next', 'j', 'b'),
        edge('cj', 'c', 'yes', 'j', 'a'),
        edge('je', 'j', 'out', 'e'),
      ]
    );
    const got: unknown[] = [];
    const { events, ended } = await run(
      d,
      {
        ...BRANCH_HANDLERS,
        join: whenAll(({ values }) => {
          got.push(values);
          return { out: [values.a, values.b] };
        }),
      },
      { initial: 200 }
    );
    expect(got).toEqual([{ a: 200, b: 200 }]);
    expect(
      events
        .filter(e => e.type === 'step-held' || e.type === 'step-finished')
        .filter(e => 'step' in e && e.step === 'j')
        .map(e => e.type)
    ).toEqual(['step-held', 'step-finished']);
    expect(ended.outcome).toBe('completed');
    // Every edge into the join is passed when its own call ends.
    const marks = Object.assign({}, ...events.map(eventMarks));
    expect(marks).toMatchObject({
      s2: 'passed',
      cj: 'passed',
      j: 'done',
      je: 'passed',
      e: 'done',
    });
  });

  it('ends completed with a join whose branch never fires held', async () => {
    const d = doc(
      [
        node('s', 'start'),
        node('c', 'check'),
        node('j', 'join'),
        node('e', 'end'),
      ],
      [
        edge('sc', 's', 'next', 'c'),
        edge('cj', 'c', 'yes', 'j', 'a'),
        edge('cn', 'c', 'no', 'j', 'b'),
        edge('je', 'j', 'out', 'e'),
      ]
    );
    const { ended, events } = await run(
      d,
      {
        ...BRANCH_HANDLERS,
        join: whenAll(({ values }) => ({ out: values })),
      },
      { initial: 500 }
    );
    expect(ended).toMatchObject({ outcome: 'completed', held: ['j'] });
    expect(events.find(e => e.type === 'step-held')).toMatchObject({
      waiting: ['b'],
    });
  });

  it('says where it holds as a later run’s from, so a join keeps what reached it', async () => {
    // A check that waits for a person on one side of a join, the start
    // straight into the join on the other.
    const d = doc(
      [
        node('s', 'start'),
        node('c', 'check'),
        node('j', 'join'),
        node('e', 'end'),
      ],
      [
        edge('sc', 's', 'next', 'c'),
        edge('sj', 's', 'next', 'j', 'b'),
        edge('cj', 'c', 'yes', 'j', 'a'),
        edge('je', 'j', 'out', 'e'),
      ]
    );
    const joined: unknown[] = [];
    const handlers: Some = {
      ...BRANCH_HANDLERS,
      check: ({ resumed, values }) =>
        resumed ? { yes: `answer ${String(values.in)}` } : undefined,
      join: whenAll(({ values }) => {
        joined.push(values);
        return { out: null };
      }),
    };
    const first = await run(d, handlers, { initial: 5 });
    expect(first.ended).toMatchObject({ held: ['c', 'j'] });
    const from = first.r.resumeFrom();
    expect(from).toEqual([
      { step: 'c', port: 'in', value: 5 },
      { step: 'j', port: 'b', value: 5 },
    ]);
    const answered = [
      ...from.filter(f => f.step !== 'c'),
      { step: 'c', value: 'yes' },
    ];
    const second = await run(d, handlers, { from: answered });
    expect(joined).toEqual([{ a: 'answer yes', b: 5 }]);
    expect(second.ended).toMatchObject({ outcome: 'completed', held: [] });
    expect(second.r.resumeFrom()).toEqual([]);
    // A held start is given back with the initial it was called with.
    const start = await run(
      d,
      { ...handlers, start: () => {} },
      {
        initial: 'go',
      }
    );
    expect(start.r.resumeFrom()).toEqual([{ step: 's', value: 'go' }]);
  });

  it('takes a value for a held step while the run goes on', async () => {
    // A check that waits for a person, and a slow step beside it that
    // keeps the run going while the answer comes.
    const d = doc(
      [
        node('s', 'start'),
        node('c', 'check'),
        node('w', 'wait'),
        node('e', 'end'),
        node('f', 'end'),
      ],
      [
        edge('sc', 's', 'next', 'c'),
        edge('sw', 's', 'next', 'w'),
        edge('ce', 'c', 'yes', 'e'),
        edge('wf', 'w', 'next', 'f'),
      ]
    );
    const calls: unknown[] = [];
    let release!: () => void;
    const slow = new Promise<void>(resolve => {
      release = resolve;
    });
    const events: RunEvent[] = [];
    const r = runWorkflow(
      stepTypes,
      d,
      {
        ...BRANCH_HANDLERS,
        check: call => {
          calls.push([call.port, call.values, call.resumed, call.edge]);
          return call.values.in === 'yes' ? { yes: 1 } : undefined;
        },
        wait: async () => {
          await slow;
          return { next: null };
        },
      } as StepHandlers<K>,
      { initial: 5, onEvent: e => events.push(e) }
    );
    // Nothing is held before the run reaches the step.
    expect(r.arrive({ step: 'c', value: 'yes' })).toBe(false);
    await sleep(5);
    expect(events.at(-1)).toMatchObject({ type: 'step-held', step: 'c' });
    expect(r.arrive({ step: 'c', port: 'nowhere', value: 'yes' })).toBe(false);
    expect(r.arrive({ step: 'nobody', value: 'yes' })).toBe(false);
    expect(r.arrive({ step: 'c', value: 'yes' })).toBe(true);
    // Taken once: the step is no longer held.
    expect(r.arrive({ step: 'c', value: 'no' })).toBe(false);
    release();
    const ended = await r.ended;
    expect(calls).toEqual([
      ['in', { in: 5 }, false, 'sc'],
      ['in', { in: 'yes' }, false, undefined],
    ]);
    expect(events).toContainEqual(
      expect.objectContaining({ type: 'step-arrived', step: 'c', port: 'in' })
    );
    expect(ended).toMatchObject({ outcome: 'completed', held: [] });
    // Once the run is over, it takes nothing.
    expect(r.arrive({ step: 'c', value: 'yes' })).toBe(false);
  });

  it('tells an answer from a step put back with what it held', async () => {
    const d = doc(
      [node('s', 'start'), node('c', 'check'), node('e', 'end')],
      [edge('sc', 's', 'next', 'c'), edge('ce', 'c', 'yes', 'e')]
    );
    const calls: unknown[] = [];
    const handlers: Some = {
      ...BRANCH_HANDLERS,
      check: call => {
        calls.push([call.resumed, call.answered, call.answer, call.values]);
        return call.answered ? { yes: call.answer } : undefined;
      },
    };
    const first = await run(d, handlers, { initial: 5 });
    expect(first.ended).toMatchObject({ held: ['c'] });
    const second = await run(d, handlers, {
      from: [
        ...first.r.resumeFrom(),
        { step: 'c', value: 'approved', answer: true },
      ],
    });
    expect(second.ended).toMatchObject({ outcome: 'completed', held: [] });
    expect(calls).toEqual([
      [false, false, undefined, { in: 5 }],
      // Put back as it was, then answered: the answer is not a value.
      [true, false, undefined, { in: 5 }],
      [true, true, 'approved', { in: 5 }],
    ]);
    // An answer to a live run, and to a held start, which keeps the
    // initial it was called with.
    calls.length = 0;
    const starts: unknown[] = [];
    let release!: () => void;
    const slow = new Promise<void>(resolve => {
      release = resolve;
    });
    // One start holds, the other keeps the run going through a slow step.
    const live = doc(
      [
        node('s', 'start'),
        node('t', 'start'),
        node('w', 'wait'),
        node('c', 'check'),
      ],
      [edge('tw', 't', 'next', 'w'), edge('sc', 's', 'next', 'c')]
    );
    const r = runWorkflow(
      stepTypes,
      live,
      {
        ...BRANCH_HANDLERS,
        start: call => {
          if (call.step.id === 't') return { next: null };
          starts.push([call.answered, call.answer, call.initial]);
          return call.answered ? { next: call.answer } : undefined;
        },
        check: handlers.check,
        wait: async () => {
          await slow;
          return { next: null };
        },
      } as StepHandlers<K>,
      { initial: 'go' }
    );
    await sleep(5);
    expect(r.arrive({ step: 's', value: 'now', answer: true })).toBe(true);
    await sleep(5);
    release();
    await r.ended;
    expect(starts).toEqual([
      [false, undefined, 'go'],
      [true, 'now', 'go'],
    ]);
    expect(calls).toEqual([[false, false, undefined, { in: 'now' }]]);
  });

  it('queues arrivals at a step, so it never has two calls at once', async () => {
    const d = doc(
      [
        node('s1', 'start'),
        node('s2', 'start'),
        node('w', 'wait'),
        node('e', 'end'),
      ],
      [
        edge('a', 's1', 'next', 'w'),
        edge('b', 's2', 'next', 'w'),
        edge('we', 'w', 'next', 'e'),
      ]
    );
    let inside = 0;
    let most = 0;
    const order: unknown[] = [];
    const { ended } = await run(d, {
      start: ({ step }) => ({ next: step.id }),
      wait: async ({ values }) => {
        inside++;
        most = Math.max(most, inside);
        await sleep(5);
        order.push(values.in);
        inside--;
        return { next: values.in };
      },
      end: () => {},
    });
    expect(most).toBe(1);
    expect(order).toEqual(['s1', 's2']);
    expect(ended.started).toBe(6);
  });

  it('starts from entries in place of the starts, resumed', async () => {
    const calls: unknown[] = [];
    const handlers: Some = {
      ...BRANCH_HANDLERS,
      check: call => {
        calls.push([call.port, call.values, call.resumed, call.edge]);
        return { no: call.values.in };
      },
      start: () => {
        throw new Error('no start runs');
      },
    };
    const { ended } = await run(BRANCH, handlers, {
      from: [{ step: 'c', value: 7 }],
    });
    expect(ended.outcome).toBe('completed');
    const named = await run(BRANCH, handlers, {
      from: [{ step: 'c', port: 'in', value: 8 }],
    });
    expect(named.ended.outcome).toBe('completed');
    expect(calls).toEqual([
      ['in', { in: 7 }, true, undefined],
      ['in', { in: 8 }, true, undefined],
    ]);
  });

  it('calls an entry at a step with no ins as a start, its value as initial', async () => {
    const calls: unknown[] = [];
    const { events, ended } = await run(
      BRANCH,
      {
        ...BRANCH_HANDLERS,
        start: call => {
          calls.push([call.port, call.resumed, call.initial, call.values]);
          return { next: call.initial };
        },
        check: call => {
          calls.push([call.port, call.resumed, call.initial, call.values]);
          return { yes: call.values.in };
        },
      },
      { initial: 'run', from: [{ step: 's', value: 'entry' }] }
    );
    expect(calls).toEqual([
      [undefined, true, 'entry', {}],
      ['in', false, 'run', { in: 'entry' }],
    ]);
    expect(events[0]).toMatchObject({ type: 'step-started', step: 's' });
    expect(events[0] && 'port' in events[0]).toBe(false);
    expect(ended).toMatchObject({ outcome: 'completed', started: 3 });
  });

  it('follows a line by the side its end is on, and never one on a refused side', async () => {
    const sides = doc(
      [node('s', 'start'), node('a', 'end'), node('b', 'end')],
      [
        { id: 'on', from: 's', fromPort: 'right', to: 'a', toPort: 'left' },
        { id: 'back', from: 's', fromPort: 'left', to: 'b', toPort: 'in' },
      ]
    );
    const { events } = await run(sides, BRANCH_HANDLERS);
    expect(events.find(e => e.type === 'step-finished')).toMatchObject({
      step: 's',
      edges: ['on'],
    });
    expect(events.some(e => 'step' in e && e.step === 'b')).toBe(false);
  });

  it('gives every call the initial value', async () => {
    const initials: unknown[] = [];
    await run(
      BRANCH,
      {
        start: ({ initial }) => {
          initials.push(initial);
          return { next: 1 };
        },
        check: ({ initial }) => {
          initials.push(initial);
          return { no: 1 };
        },
        end: ({ initial }) => {
          initials.push(initial);
        },
      },
      { initial: { order: 3 } }
    );
    expect(initials).toEqual([{ order: 3 }, { order: 3 }, { order: 3 }]);
  });

  it('runs a loop until a handler leaves it, or the call limit', async () => {
    const loop = doc(
      [
        node('s', 'start'),
        node('c', 'check'),
        node('w', 'wait'),
        node('e', 'end'),
      ],
      [
        edge('sc', 's', 'next', 'c'),
        edge('cw', 'c', 'no', 'w'),
        edge('wc', 'w', 'next', 'c'),
        edge('ce', 'c', 'yes', 'e'),
      ]
    );
    let rounds = 0;
    const left = await run(loop, {
      start: () => ({ next: 0 }),
      check: () => (++rounds >= 3 ? { yes: rounds } : { no: rounds }),
      wait: ({ values }) => ({ next: values.in }),
      end: () => {},
    });
    expect(left.ended).toMatchObject({ outcome: 'completed', started: 7 });
    const never = await run(
      loop,
      {
        start: () => ({ next: 0 }),
        check: () => ({ no: 0 }),
        wait: () => ({ next: 0 }),
        end: () => {},
      },
      { maxStepRuns: 25 }
    );
    expect(never.ended).toEqual({
      runId: 'run',
      seq: never.events.length - 1,
      at: expect.any(Number),
      type: 'ended',
      outcome: 'limit',
      started: 25,
      held: [],
      limit: 25,
    });
    expect(MAX_STEP_RUNS).toBe(10_000);
  });

  it('fails on each reason, and a failure ends the run', async () => {
    const boom = new Error('the service did not answer');
    const threw = await run(BRANCH, {
      ...BRANCH_HANDLERS,
      check: () => {
        throw boom;
      },
    });
    const failed = threw.events.find(e => e.type === 'step-failed');
    expect(failed).toMatchObject({
      step: 'c',
      stepType: 'check',
      edge: 'sc',
      reason: 'threw',
      message: 'the service did not answer',
    });
    expect(failed && 'error' in failed && failed.error).toBe(boom);
    expect(threw.ended.outcome).toBe('failed');
    expect(types(threw.events).at(-2)).toBe('step-failed c');

    const port = await run(BRANCH, {
      ...BRANCH_HANDLERS,
      start: () => ({ onward: 1 }),
    });
    expect(port.events.find(e => e.type === 'step-failed')).toMatchObject({
      reason: 'no-port',
      message: expect.stringContaining('"onward"'),
    });
    const odd = await run(BRANCH, {
      ...BRANCH_HANDLERS,
      start: () => 5 as never,
    });
    expect(odd.events.find(e => e.type === 'step-failed')).toMatchObject({
      reason: 'no-port',
    });

    const missing = await run(BRANCH, { start: () => ({ next: 1 }) });
    expect(types(missing.events)).toEqual(['step-failed c', 'ended']);
    expect(missing.events[0]).toMatchObject({
      reason: 'no-handler',
      stepType: 'check',
      message: 'No handler runs a step of type check or end.',
    });
    expect(missing.ended).toMatchObject({
      outcome: 'failed',
      started: 0,
      missing: ['check', 'end'],
    });

    const nowhere = await run(BRANCH, BRANCH_HANDLERS, {
      from: [{ step: 'gone' }],
    });
    expect(nowhere.events[0]).toMatchObject({
      type: 'step-failed',
      step: 'gone',
      reason: 'no-step',
    });
    expect(nowhere.events[0] && 'stepType' in nowhere.events[0]).toBe(false);
    expect(nowhere.ended.outcome).toBe('failed');
  });

  it('checks every handler at the start unless told not to, and fails a step reached without one', async () => {
    const some = { start: () => ({ next: 1 }), check: BRANCH_HANDLERS.check };
    const checked = await run(BRANCH, some);
    expect(checked.ended).toMatchObject({
      outcome: 'failed',
      started: 0,
      missing: ['end'],
    });

    const late = await run(BRANCH, some, { checkHandlers: false });
    expect(types(late.events)).toEqual([
      'step-started s',
      'step-finished s',
      'step-arrived c',
      'step-started c',
      'step-finished c',
      'step-arrived small',
      'step-started small',
      'step-failed small',
      'ended',
    ]);
    expect(late.events.at(-2)).toMatchObject({
      reason: 'no-handler',
      stepType: 'end',
      edge: 'cn',
      message: 'No handler runs a step of type end.',
    });
    expect(late.ended).toMatchObject({ outcome: 'failed', started: 3 });
    expect('missing' in late.ended).toBe(false);

    // A run that never reaches the step without a handler completes.
    const part = await run(
      BRANCH,
      { start: () => ({ next: 1 }) },
      { checkHandlers: false, from: [] }
    );
    expect(part.ended.outcome).toBe('completed');
  });

  it('waits for calls still running after a cancel, and drops their results', async () => {
    let r: ReturnType<typeof runWorkflow> | undefined;
    let aborted = false;
    let settled = false;
    const events2: RunEvent[] = [];
    r = runWorkflow(
      stepTypes,
      BRANCH,
      {
        ...BRANCH_HANDLERS,
        check: async ({ signal }) => {
          await sleep(10);
          aborted = signal.aborted;
          settled = true;
          return { yes: 1 };
        },
      } as StepHandlers<K>,
      {
        onEvent: e => {
          events2.push(e);
          if (e.type === 'step-started' && e.step === 'c') r?.cancel();
        },
      }
    );
    const done = await r.ended;
    expect(aborted).toBe(true);
    expect(settled).toBe(true);
    expect(done.outcome).toBe('cancelled');
    expect(types(events2)).toEqual([
      'step-started s',
      'step-finished s',
      'step-arrived c',
      'step-started c',
      'ended',
    ]);
  });

  it('waits for calls still running after a failure', async () => {
    const two = doc(
      [
        node('s1', 'start'),
        node('s2', 'start'),
        node('w', 'wait'),
        node('e', 'end'),
      ],
      [edge('a', 's1', 'next', 'w'), edge('b', 's2', 'next', 'e')]
    );
    let slowDone = false;
    const { events, ended } = await run(two, {
      start: async ({ step }) => {
        if (step.id === 's2') throw new Error('no');
        await sleep(10);
        slowDone = true;
        return { next: 1 };
      },
      wait: () => ({ next: 1 }),
      end: () => {},
    });
    expect(slowDone).toBe(true);
    expect(ended.outcome).toBe('failed');
    expect(events.at(-1)).toBe(ended);
    expect(types(events)).toEqual([
      'step-started s1',
      'step-started s2',
      'step-failed s2',
      'ended',
    ]);
  });

  it('goes on when onEvent throws', async () => {
    const { ended, events } = await run(BRANCH, BRANCH_HANDLERS, {
      initial: 1,
      onEvent: () => {
        throw new Error('listener');
      },
    });
    expect(ended.outcome).toBe('completed');
    expect(events.length).toBe(9);
  });

  it('holds ids and names in its events, never values', async () => {
    const { events } = await run(BRANCH, BRANCH_HANDLERS, {
      initial: { secret: 'value' },
    });
    const text = JSON.stringify(events);
    expect(JSON.parse(text)).toEqual(events);
    expect(text).not.toContain('secret');
  });
});

describe('marks', () => {
  it('come in a colour a host names, each keeping its weight and dash', () => {
    const marks = runMarks('indigo');
    expect(Object.keys(marks)).toEqual(Object.keys(RUN_MARKS));
    for (const [mark, style] of Object.entries(RUN_MARKS))
      expect(marks[mark as keyof typeof marks]).toEqual({
        ...style,
        color: 'indigo',
      });
    expect(runMarks('#336699').held).toEqual({ dash: true, color: '#336699' });
    // The plain marks are left as they were.
    expect(RUN_MARKS.held).toEqual({ dash: true });
  });

  it('sets the marks each event calls for', () => {
    const e = { runId: 'r', seq: 0, at: 0 };
    expect(
      eventMarks({ ...e, type: 'step-started', step: 'a', stepType: 'k' })
    ).toEqual({ a: 'running' });
    expect(
      eventMarks({
        ...e,
        type: 'step-finished',
        step: 'a',
        stepType: 'k',
        edge: 'in',
        outs: ['x'],
        edges: ['o1', 'o2'],
      })
    ).toEqual({ a: 'done', in: 'passed', o1: 'flowing', o2: 'flowing' });
    expect(
      eventMarks({
        ...e,
        type: 'step-held',
        step: 'a',
        stepType: 'k',
        edge: 'in',
        waiting: [],
      })
    ).toEqual({ a: 'held', in: 'passed' });
    expect(
      eventMarks({
        ...e,
        type: 'step-failed',
        step: 'a',
        reason: 'threw',
        message: '',
      })
    ).toEqual({ a: 'failed' });
    expect(
      eventMarks({
        ...e,
        type: 'step-arrived',
        step: 'a',
        stepType: 'k',
        port: 'p',
      })
    ).toEqual({});
    expect(
      eventMarks({
        ...e,
        type: 'ended',
        outcome: 'completed',
        started: 0,
        held: [],
      })
    ).toEqual({});
  });

  it('styles every mark without a colour', () => {
    expect(Object.keys(RUN_MARKS)).toEqual([
      'running',
      'held',
      'done',
      'failed',
      'flowing',
      'passed',
    ]);
    for (const style of Object.values(RUN_MARKS)) {
      expect(style).not.toHaveProperty('color');
      expect(style).not.toHaveProperty('fill');
      expect(style).not.toHaveProperty('textColor');
    }
  });
});

describe('the handlers’ types', () => {
  const every: StepHandlers<K> = {
    start: () => ({ next: 1 }),
    check: () => ({ yes: 1 }),
    join: () => ({ out: 1 }),
    wait: () => ({ next: 1 }),
    end: () => {},
  };

  it('take a handler for every step type', () => {
    const r = runWorkflow(stepTypes, BRANCH, every);
    r.cancel();
    expect(r.runId).toBe('run');
  });

  it('type a step’s settings by its type’s defaults, at no cost to the run', async () => {
    const typed = defineSteps({
      route: {
        ins: [{ name: 'in' }],
        outs: [{ name: 'out' }],
        settings: { limit: 5000, to: 'ops', urgent: false, tags: ['a'] },
      },
      end: { ins: [{ name: 'in' }] },
    });
    const seen: unknown[] = [];
    const r = runWorkflow(
      typed,
      doc(
        [
          { ...node('r', 'route'), meta: { settings: { limit: 10 } } },
          node('e', 'end'),
        ],
        [edge('re', 'r', 'out', 'e')]
      ),
      {
        route: ({ settings }) => {
          const limit: number = settings.limit;
          const to: string = settings.to;
          const urgent: boolean = settings.urgent;
          const tags: readonly string[] = settings.tags;
          // @ts-expect-error: a number is not a string
          const wrong: string = settings.limit;
          // A key the type does not declare is any JSON value.
          const other = settings.other;
          seen.push(limit + 1, to, urgent, tags, wrong, other);
          return { out: null };
        },
        end: ({ settings }) => {
          // A type with no settings has them all as JSON values.
          // @ts-expect-error: not known to be a number
          const n: number = settings.limit;
          seen.push(n);
        },
      },
      { from: [{ step: 'r', value: 1 }] }
    );
    await r.ended;
    expect(seen).toEqual([11, 'ops', false, ['a'], 10, undefined, undefined]);
  });

  it('refuse a handler for a step type there is not', () => {
    const r = runWorkflow(stepTypes, BRANCH, {
      ...every,
      // @ts-expect-error: no step type is named so
      nothing: () => {},
    });
    r.cancel();
    expect(r.runId).toBe('run');
  });

  it('refuse a set that misses a step type, or names one wrongly', () => {
    const { wait: _wait, ...withoutWait } = every;
    // @ts-expect-error: no handler for `wait`
    const missing: StepHandlers<K> = withoutWait;
    const misnamed = { ...withoutWait, wiat: () => ({ next: 1 }) };
    // @ts-expect-error: `wiat` is not `wait`, so `wait` has none
    const r = runWorkflow(stepTypes, BRANCH, misnamed);
    r.cancel();
    expect(missing).toBe(withoutWait);
  });

  it('take any set where the step types are known only when it runs', () => {
    const loose = stepTypes as unknown as StepTypes;
    const r = runWorkflow(loose, BRANCH, { start: () => ({ next: 1 }) });
    r.cancel();
    expect(r.runId).toBe('run');
  });
});

describe('missingHandlers', () => {
  it('names each step type a document uses with no handler, in order, once', () => {
    const d = doc(
      [
        node('s', 'start'),
        node('w1', 'wait'),
        node('c', 'check'),
        node('w2', 'wait'),
        node('note', 'rect'),
      ],
      []
    );
    expect(
      missingHandlers(stepTypes, d, { start: () => ({ next: 1 }) })
    ).toEqual(['wait', 'check']);
    expect(missingHandlers(stepTypes, d, BRANCH_HANDLERS)).toEqual(['wait']);
    expect(missingHandlers(stepTypes, BRANCH, BRANCH_HANDLERS)).toEqual([]);
    // a value that is not a function runs nothing
    expect(
      missingHandlers(stepTypes, BRANCH, {
        ...BRANCH_HANDLERS,
        end: 'end' as never,
      })
    ).toEqual(['end']);
  });
});
