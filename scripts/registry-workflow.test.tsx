// @vitest-environment happy-dom
/* The registry's workflow parts as a host's copy draws them: a section of
   the lists column scrolls by itself and takes the keyboard's focus, so a
   long list can be read without a pointer and passes axe's rule that a
   scrolling region be reachable. The runner holds a question a step puts
   and goes on with its answer, in the run still going or in a new one from
   where it held, and the log shows the question with its answers. */

import type { DiagramDoc } from '@drawsmith/core';
import type { MarkStore } from '@drawsmith/react';
import { defineSteps } from '@drawsmith/workflow';
import { whenAll } from '@drawsmith/workflow/run';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createRunner,
  ListSection,
  RunLog,
  type Runner,
} from '@/components/workflow/run-panel';

afterEach(cleanup);

const LINES = Array.from({ length: 40 }, (_, i) => `Line ${i}`);

describe('a section of the lists column', () => {
  it('scrolls in a body that takes the focus, named by its heading', () => {
    const { container } = render(
      <ListSection title='Log' data-list='log' className='flex-[3_1_0]'>
        <ol>
          {LINES.map(line => (
            <li key={line}>{line}</li>
          ))}
        </ol>
      </ListSection>
    );
    const outer = container.querySelector('[data-list=log]');
    const body = outer?.querySelector('section');
    const heading = outer?.querySelector('h2');
    expect(outer?.className).toContain('flex-[3_1_0]');
    expect(body?.tabIndex).toBe(0);
    expect(body?.className).toContain('overflow-y-auto');
    expect(heading?.textContent).toBe('Log');
    expect(body?.getAttribute('aria-labelledby')).toBe(heading?.id);
    expect(body?.querySelectorAll('li')).toHaveLength(40);
  });
});

const TYPES = defineSteps({
  start: { outs: [{ name: 'out' }] },
  approve: { ins: [{ name: 'in' }], outs: [{ name: 'out' }] },
  slow: { ins: [{ name: 'in' }], outs: [{ name: 'out' }] },
  join: { ins: [{ name: 'a' }, { name: 'b' }], outs: [{ name: 'out' }] },
  end: { ins: [{ name: 'in' }] },
});

/** A start into an approval and a slow step, both into a join. */
const FLOW: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  nodes: [
    { id: 's', shape: 'custom:start', label: 'Start' },
    { id: 'ok', shape: 'custom:approve', label: 'Approve' },
    { id: 'w', shape: 'custom:slow', label: 'Slow' },
    { id: 'j', shape: 'custom:join', label: 'Join' },
    { id: 'e', shape: 'custom:end', label: 'End' },
  ],
  edges: [
    { id: 'a', from: 's', fromPort: 'out', to: 'ok', toPort: 'in' },
    { id: 'b', from: 's', fromPort: 'out', to: 'w', toPort: 'in' },
    { id: 'c', from: 'ok', fromPort: 'out', to: 'j', toPort: 'a' },
    { id: 'd', from: 'w', fromPort: 'out', to: 'j', toPort: 'b' },
    { id: 'f', from: 'j', fromPort: 'out', to: 'e', toPort: 'in' },
  ],
};

const MARKS = { set() {}, update() {} } as unknown as MarkStore;
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

/** A runner over FLOW whose slow step waits for `release`, and whose
 *  approval asks and leaves with its answer. */
function approvalRunner() {
  let release = () => {};
  const asked: string[] = [];
  const runner = createRunner({
    stepTypes: TYPES,
    rules: [],
    handlers: ({ say }) => ({
      handlers: {
        start: () => ({ out: 1 }),
        approve: ({ answered, answer, resumed, step }) => {
          if (answered) return { out: answer };
          if (!resumed) asked.push(step.id);
          return undefined;
        },
        slow: () =>
          new Promise(resolve => {
            release = () => resolve({ out: 'slow' });
          }),
        join: whenAll(({ values }) => ({ out: values.a })),
        end: ({ values, step }) => {
          say({ key: 'result', step: step.id, detail: String(values.in) });
        },
      },
    }),
    ask: (_doc, step) =>
      TYPES.typeOf(step) === 'approve'
        ? {
            text: `Does ${step.label} pass?`,
            answers: [
              { value: 'yes', label: 'Yes' },
              { value: 'no', label: 'No' },
            ],
          }
        : undefined,
  });
  return { runner, asked, release: () => release() };
}

const keys = (runner: Runner) =>
  runner.get().log.map(l => (l.detail ? `${l.key} ${l.detail}` : l.key));

describe('the runner', () => {
  it('takes an answer in the run still going', async () => {
    const { runner, asked, release } = approvalRunner();
    runner.start(FLOW, MARKS);
    await tick();
    expect(runner.get()).toMatchObject({
      running: true,
      asking: [{ step: 'ok', question: { text: 'Does Approve pass?' } }],
    });
    runner.answer('ok', 'no');
    expect(runner.get().asking).toEqual([]);
    release();
    await tick();
    await tick();
    expect(runner.get().running).toBe(false);
    expect(asked).toEqual(['ok']);
    expect(keys(runner)).toContain('result no');
    expect(keys(runner).at(-1)).toBe('ended completed');
    expect(keys(runner)).not.toContain('ended held');
  });

  it('holds when the run ends with a question, and goes on from there', async () => {
    const { runner, asked, release } = approvalRunner();
    runner.start(FLOW, MARKS);
    await tick();
    release();
    await tick();
    await tick();
    expect(runner.get()).toMatchObject({ running: false });
    expect(runner.get().asking).toHaveLength(1);
    expect(keys(runner).at(-1)).toBe('ended held');
    const heldAt = runner.get().log.at(-1)?.at ?? 0;
    runner.answer('ok', 'yes');
    expect(runner.get().running).toBe(true);
    await tick();
    await tick();
    // Put back as it was, the step asks nothing again; the join kept
    // what reached it, and the log goes on in time.
    expect(asked).toEqual(['ok']);
    expect(runner.get().asking).toEqual([]);
    expect(keys(runner).slice(-3)).toEqual([
      'result yes',
      'finished',
      'ended completed',
    ]);
    expect(runner.get().log.at(-1)?.at).toBeGreaterThanOrEqual(heldAt);
    expect(runner.get().log.find(l => l.key === 'result')?.name).toBe('End');
  });

  it('drops the questions when stopped while held', async () => {
    const { runner, release } = approvalRunner();
    runner.start(FLOW, MARKS);
    await tick();
    release();
    await tick();
    await tick();
    runner.stop();
    expect(runner.get()).toMatchObject({ running: false, asking: [] });
    expect(keys(runner).at(-1)).toBe('ended cancelled');
    // An answer after that is not taken.
    runner.answer('ok', 'yes');
    expect(runner.get().running).toBe(false);
  });
});

describe('the run log', () => {
  it('shows a question with a button for each answer', async () => {
    const { runner } = approvalRunner();
    const words = {
      log: 'Log',
      logEmpty: 'Nothing yet.',
      seconds: (ms: number) => `${ms} ms`,
      line: (l: { key: string }) => l.key,
    };
    const { container } = render(<RunLog runner={runner} words={words} />);
    const log = () => container.querySelector('[data-list=log]');
    expect(log()?.getAttribute('data-phase')).toBe('idle');
    await act(async () => {
      runner.start(FLOW, MARKS);
      await tick();
    });
    const card = container.querySelector('[data-asking=ok]');
    expect(card?.querySelector('p')?.textContent).toBe('Does Approve pass?');
    const buttons = [...(card?.querySelectorAll('button') ?? [])];
    expect(buttons.map(b => [b.dataset.answer, b.textContent])).toEqual([
      ['yes', 'Yes'],
      ['no', 'No'],
    ]);
    await act(async () => {
      fireEvent.click(buttons[1] as HTMLButtonElement);
      await tick();
    });
    expect(container.querySelector('[data-asking]')).toBeNull();
    expect(log()?.getAttribute('data-phase')).toBe('running');
    runner.stop();
  });
});
