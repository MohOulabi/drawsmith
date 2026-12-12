import type { DiagramDoc } from '@drawsmith/core';
import { runRules } from '@drawsmith/core';
import { describe, expect, it } from 'vitest';
import { compare, keepOnly } from './handlers';
import { createRunSession, type RunRecord, runJson } from './runs';
import { fill } from './stand-in-api';
import { automationStepTypes, KIND, summaryOf } from './step-types';
import { sampleWorkflows, type Workflow } from './workflows';

const TYPES = automationStepTypes();
const [ORDER, FOLLOW_UP, REPORT] = sampleWorkflows() as [
  Workflow,
  Workflow,
  Workflow,
];

/** Whether a line from `from`'s out to `to`'s in may be drawn. */
function connect(doc: DiagramDoc, from: string, fromPort: string, to: string) {
  return TYPES.canConnect({
    from: { id: from, port: fromPort },
    to: { id: to, port: 'in' },
    doc,
  } as Parameters<typeof TYPES.canConnect>[0]);
}

describe('the step types', () => {
  it('are kept under the app’s namespace', () => {
    expect(TYPES.kind.name).toBe(KIND);
    expect(TYPES.pack.shapes.map(s => s.name)).toContain(
      'custom:automations/approval'
    );
    expect(Object.keys(TYPES.kind.nodes ?? {})).toHaveLength(9);
    expect(TYPES.kind.nodes?.http?.label).toBe('HTTP request');
  });

  it('read each step’s settings over its type’s defaults', () => {
    const fetch = ORDER.doc.nodes.find(n => n.id === 'fetch');
    if (!fetch) throw new Error('no fetch step');
    expect(TYPES.typeOf(fetch)).toBe('http');
    expect(TYPES.settingsOf(fetch)).toMatchObject({
      method: 'GET',
      retries: 2,
    });
    expect(summaryOf(TYPES, fetch)).toBe('GET /v1/orders/{{order.id}}');
  });

  it('refuse data into a notify step, saying what to put between', () => {
    expect(connect(ORDER.doc, 'fetch', 'response', 'email')).toEqual({
      allowed: false,
      reason:
        'Email the receipt sends a message, and Fetch order gives data. Put a Compose message step between them.',
    });
    expect(connect(ORDER.doc, 'receipt', 'message', 'review')).toMatchObject({
      allowed: false,
      reason: 'Finance review needs data, and Receipt gives a message.',
    });
    expect(connect(ORDER.doc, 'fetch', 'response', 'placed')).toMatchObject({
      allowed: false,
      reason: 'Order placed is a trigger: runs start there.',
    });
  });

  it('take a message into a notify step', () => {
    expect(connect(ORDER.doc, 'hold', 'message', 'orders')).toBe(true);
  });

  it('find nothing wrong in the ready workflows', () => {
    for (const workflow of [ORDER, FOLLOW_UP, REPORT])
      expect(runRules(workflow.doc, [], { kinds: [TYPES.kind] })).toEqual([]);
  });

  it('find a branch left open', () => {
    const doc = {
      ...ORDER.doc,
      edges: ORDER.doc.edges.filter(e => e.id !== 'large-capture'),
    };
    const found = runRules(doc, [], { kinds: [TYPES.kind] });
    expect(found.map(f => f.message)).toContain(
      'Total over 1,000? has an output with no line.'
    );
  });
});

describe('the handlers’ helpers', () => {
  it('fill templates and keep only the fields named', () => {
    const record = { order: { id: 'A1', total: 12 }, extra: true };
    expect(fill('Order {{order.id}} for {{ order.total }}', record)).toBe(
      'Order A1 for 12'
    );
    expect(keepOnly(record, 'order.id, missing.field')).toEqual({
      order: { id: 'A1' },
    });
    expect(compare(1840, '>', 1000)).toBe(true);
    expect(compare('declined', '=', 'succeeded')).toBe(false);
  });
});

/** A session on a clock that moves only when a wait is asked for, so a
 *  whole run takes no time and its log is the same every time. */
function testSession(outcomes: Record<string, 'flaky' | 'fails'> = {}) {
  let clock = 1_700_000_000_000;
  return createRunSession({
    stepTypes: TYPES,
    now: () => clock,
    wait: async ms => {
      clock += ms;
    },
    outcomeOf: (_, step) => outcomes[step] ?? 'succeeds',
  });
}

/** Resolves once the run is in one of `states`. */
function until(
  session: ReturnType<typeof testSession>,
  id: string,
  states: RunRecord['state'][]
): Promise<RunRecord> {
  return new Promise(resolve => {
    const look = () => {
      const run = session.runs().find(r => r.id === id);
      if (run && states.includes(run.state)) {
        stop();
        resolve(run);
      }
    };
    const stop = session.subscribe(look);
    look();
  });
}

describe('a whole run', () => {
  it('holds a large order for review, then captures it once approved', async () => {
    const session = testSession({ capture: 'flaky' });
    const id = session.start(ORDER);
    const held = await until(session, id, ['waiting', 'failed']);
    expect(held.state).toBe('waiting');
    expect(held.marks.review).toBe('held');
    const review = held.rows.find(r => r.step === 'review');
    expect(review).toMatchObject({
      status: 'held',
      ask: { approver: 'Finance lead' },
    });
    expect(review?.input).toMatchObject({ order: { total: 1840 } });

    expect(session.answer(id, 'review', 'approved')).toBe(true);
    const run = await until(session, id, ['succeeded', 'failed']);
    expect(run.state).toBe('succeeded');
    expect(run.rows.map(r => [r.step, r.status])).toEqual([
      ['placed', 'done'],
      ['fetch', 'done'],
      ['large', 'done'],
      ['review', 'done'],
      ['capture', 'done'],
      ['receipt', 'done'],
      ['email', 'done'],
      ['orders', 'done'],
    ]);
    const capture = run.rows.find(r => r.step === 'capture');
    expect(capture?.tries).toEqual([
      {
        attempt: 1,
        error: 'POST /v1/payments/capture answered 503 Service Unavailable',
      },
      { attempt: 2 },
    ]);
    expect(run.rows.find(r => r.step === 'review')?.outs).toEqual(['approved']);
    expect(run.rows.find(r => r.step === 'email')?.output).toEqual({
      sent: true,
      channel: 'email',
      to: 'the customer',
      text: 'Thanks! Order ORD-20931 is paid: 1840 EUR.',
    });
    // The branch not taken is skipped; the path taken has passed.
    expect(run.marks.hold).toBe('skipped');
    expect(run.marks['review-capture']).toBe('passed');
    expect(run.events.at(-1)).toMatchObject({ type: 'ended', part: 2 });
    expect(JSON.parse(runJson(run)).steps).toHaveLength(8);
  });

  it('fails at a step asked to fail, with its message, and stops there', async () => {
    const session = testSession({ sales: 'fails' });
    const id = session.start(REPORT);
    const run = await until(session, id, ['failed', 'succeeded']);
    expect(run.state).toBe('failed');
    expect(run.failure).toEqual({
      step: 'sales',
      message:
        'GET /v1/reports/sales?range=7d answered 503 Service Unavailable, after 3 tries.',
    });
    expect(run.rows.find(r => r.step === 'sales')?.tries).toHaveLength(3);
    expect(run.marks.sales).toBe('failed');
    expect(run.marks.summary).toBe('skipped');
  });

  it('goes the other way when the person rejects', async () => {
    const session = testSession();
    const id = session.start(FOLLOW_UP);
    await until(session, id, ['waiting']);
    session.answer(id, 'ask', 'rejected');
    const run = await until(session, id, ['succeeded', 'failed']);
    expect(run.rows.map(r => r.step)).toEqual([
      'failed',
      'pick',
      'later',
      'retry',
      'paid',
      'ask',
      'remind',
      'text',
    ]);
    expect(run.rows.find(r => r.step === 'text')?.output).toMatchObject({
      text: 'Your Team plan renewal failed: card_expired. Please update your card.',
    });
  });

  it('cancels a run that waits for a person', async () => {
    const session = testSession();
    const id = session.start(ORDER);
    await until(session, id, ['waiting']);
    session.cancel(id);
    const run = session.runs().find(r => r.id === id);
    expect(run?.state).toBe('cancelled');
    expect(run?.rows.find(r => r.step === 'review')?.status).toBe('cancelled');
    expect(session.answer(id, 'review', 'approved')).toBe(false);
  });
});
