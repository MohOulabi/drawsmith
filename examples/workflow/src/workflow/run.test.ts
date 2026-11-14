import type { DiagramDoc } from '@drawsmith/core';
import { describe, expect, it } from 'vitest';
import { WORDS } from '../words';
import { eventMarks } from './player';
import {
  type RunEvent,
  type RunOptions,
  runWorkflow,
  type StepHandlers,
} from './run';
import { type LogLine, logLines, START_LINE } from './run-log';
import { largeWorkflow, sampleWorkflow } from './sample';
import { createSimClock, simulatedHandlers } from './simulate';

/** Runs `doc` to its end and gives every event and the log. */
async function run(
  doc: DiagramDoc,
  handlers: StepHandlers,
  options: RunOptions = {}
) {
  const events: RunEvent[] = [];
  const log: LogLine[] = [START_LINE];
  const done = await runWorkflow(doc, handlers, {
    ...options,
    onEvent: e => {
      events.push(e);
      log.push(...logLines(doc, e));
    },
  }).done;
  return { events, log, done };
}

/** A simulated run of `doc` with `seed`, as fast as it goes. */
function simulated(doc: DiagramDoc, seed: number, options: RunOptions = {}) {
  const clock = createSimClock(0);
  return run(doc, simulatedHandlers(seed, clock), {
    now: clock.now,
    ...options,
  });
}

/** The sample with its condition always taking `chance` and a wait of
 *  `seconds`. */
function sample(chance: number): DiagramDoc {
  const doc = structuredClone(sampleWorkflow('en'));
  for (const n of doc.nodes)
    if (n.id === 'stock')
      n.meta = { settings: { question: 'In stock?', chance } };
  return doc;
}

const words = (log: LogLine[]) =>
  log.map(l => `${WORDS.en.seconds(l.at)} ${WORDS.en.line(l)}`);

describe('runWorkflow', () => {
  it('walks the sample from its trigger by the outputs the handlers name', async () => {
    const { events, done } = await simulated(sample(100), 1);
    expect(done.end).toBe('finished');
    expect(
      events.filter(e => e.type === 'finished').map(e => [e.step, e.output])
    ).toEqual([
      ['placed', 'next'],
      ['stock', 'yes'],
      ['payment', expect.stringMatching(/^(done|failed)$/)],
      [expect.stringMatching(/^(shipped|cancelled)$/), undefined],
    ]);
    // Each step after the first is reached along its line.
    expect(
      events.filter(e => e.type === 'started').map(e => e.via ?? '')
    ).toEqual(['', 'placed-stock', 'stock-payment', expect.any(String)]);
  });

  it('gives the same log for the same seed, in words with times', async () => {
    const a = await simulated(sampleWorkflow('en'), 5);
    const b = await simulated(sampleWorkflow('en'), 5);
    expect(words(a.log)).toEqual(words(b.log));
    expect(words(a.log)[0]).toBe('0.0 s The run starts.');
    expect(words(a.log).at(-1)).toMatch(/The run is over\.$/);
  });

  it('refuses a workflow the rules find problems in, saying them', async () => {
    const doc = sampleWorkflow('en');
    doc.edges = doc.edges.filter(e => e.id !== 'stock-restock');
    let called = false;
    const { done, log } = await run(doc, {
      trigger: () => {
        called = true;
        return { output: 'next' };
      },
    });
    expect(called).toBe(false);
    expect(done.end).toBe('refused');
    expect(done.problems?.map(p => p.code).sort()).toEqual([
      'branch-missing',
      'unreached',
    ]);
    expect(words(log).slice(1)).toEqual([
      '0.0 s The run cannot start until these are put right:',
      '0.0 s Stock check has no line for no.',
      '0.0 s Nothing reaches Wait for stock.',
    ]);
    // And one with no trigger at all.
    const none = sampleWorkflow('en');
    none.nodes = none.nodes.filter(n => n.id !== 'placed');
    none.edges = none.edges.filter(e => e.from !== 'placed');
    expect((await run(none, {})).done.problems?.[0]?.code).toBe('no-trigger');
  });

  it('fails a step whose handler throws, and stops the run there', async () => {
    const { events, done, log } = await run(sample(100), {
      trigger: () => ({ output: 'next' }),
      condition: () => {
        throw new Error('the stock service did not answer');
      },
    });
    expect(done.end).toBe('failed');
    expect(events.filter(e => e.type === 'started').map(e => e.step)).toEqual([
      'placed',
      'stock',
    ]);
    expect(eventMarks(events.at(-2) as RunEvent)).toEqual({
      stock: 'failed',
      'placed-stock': 'passed',
    });
    expect(words(log).slice(-2)).toEqual([
      expect.stringMatching(
        /Stock check failed: the stock service did not answer$/
      ),
      expect.stringMatching(/The run stops at the failure\.$/),
    ]);
  });

  it('fails a step whose handler names an output it does not have', async () => {
    const { done, log } = await run(sample(100), {
      trigger: () => ({ output: 'onward' }),
    });
    expect(done.end).toBe('failed');
    expect(words(log)[1]).toMatch(
      /Order placed failed: it has no output named “onward”\.$/
    );
    // A kind with no handler fails too, and says so.
    const missing = await run(sample(100), {
      trigger: () => ({ output: 'next' }),
    });
    expect(words(missing.log)[2]).toMatch(
      /Stock check failed: nothing runs a step of its kind\.$/
    );
  });

  it('runs a loop until a handler leaves it, or the step limit, and says the limit', async () => {
    // Never in stock: round the wait for ever, until the limit.
    const never = await simulated(sample(0), 1, { maxSteps: 25 });
    expect(never.done.end).toBe('limit');
    expect(never.done.steps).toBe(25);
    expect(words(never.log).at(-1)).toMatch(
      /The run stopped after 25 steps, the most one run takes\.$/
    );
    // Seventy in a hundred: the loop is left once the answer is yes.
    const { events, done } = await simulated(sample(70), 3);
    expect(done.end).toBe('finished');
    const answers = events
      .filter(e => e.type === 'finished' && e.step === 'stock')
      .map(e => (e.type === 'finished' ? e.output : ''));
    expect(answers.at(-1)).toBe('yes');
    expect(answers.slice(0, -1).every(a => a === 'no')).toBe(true);
  });

  it('can be stopped, and nothing happens after', async () => {
    const clock = createSimClock(0);
    const events: RunEvent[] = [];
    const r = runWorkflow(sample(100), simulatedHandlers(1, clock), {
      now: clock.now,
      onEvent: e => {
        events.push(e);
        if (e.type === 'finished' && e.step === 'stock') r.stop();
      },
    });
    const done = await r.done;
    await new Promise(resolve => setTimeout(resolve, 30));
    expect(done.end).toBe('stopped');
    expect(events.at(-1)).toBe(done);
    expect(events.some(e => e.type === 'started' && e.step === 'payment')).toBe(
      false
    );
  });

  it('passes over a step that is off by its first output', async () => {
    const doc = sample(100);
    for (const n of doc.nodes)
      if (n.id === 'payment') n.meta = { ...n.meta, off: true };
    const { events, done } = await simulated(doc, 1);
    expect(done.end).toBe('finished');
    const skipped = events.find(e => e.type === 'skipped');
    expect(skipped).toMatchObject({
      step: 'payment',
      output: 'done',
      lines: ['payment-shipped'],
    });
  });

  it('runs every start side by side, the same way each time', async () => {
    const doc = largeWorkflow(3, 4);
    const a = await simulated(doc, 2);
    const b = await simulated(doc, 2);
    expect(a.done.end).toBe('finished');
    expect(a.done.steps).toBe(12);
    expect(words(a.log)).toEqual(words(b.log));
    // The three triggers finish together, before anything after them.
    expect(a.log.slice(1, 4).map(l => [l.at, l.step])).toEqual([
      [500, 's0-0'],
      [500, 's1-0'],
      [500, 's2-0'],
    ]);
  });
});
