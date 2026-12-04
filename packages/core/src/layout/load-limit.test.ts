import { afterEach, describe, expect, it, vi } from 'vitest';

import type { DiagramDoc } from '../model/types';
import type { LayoutWorker } from './elk-runner';
import { layoutDoc } from './layout-doc';
import { PART_LOAD_LIMIT_MS, withinLoadLimit } from './load-limit';
import { testSizes } from './test-sizes';

/* In a page, a part layout loads on demand can fail to arrive and never
   fail either: its file is refused by a server that leaves the request
   open, or the worker's file never loads. Layout must then end, after the
   load limit, as a failure that says what to do, and never wait for ever.
   Here the tree layout's file never settles, and the worker never says
   anything. */
vi.mock('./tree', () => new Promise(() => {}));

afterEach(() => {
  vi.useRealTimers();
});

describe('a part loaded on demand that never arrives', () => {
  it('rejects once the limit passes, and not before', async () => {
    vi.useFakeTimers();
    let settled: string | undefined;
    withinLoadLimit(new Promise(() => {}), 'it').then(
      () => {
        settled = 'resolved';
      },
      (error: Error) => {
        settled = error.message;
      }
    );
    await vi.advanceTimersByTimeAsync(PART_LOAD_LIMIT_MS - 1);
    expect(settled).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toBe('it did not arrive within 20 seconds');
  });

  it('passes on what arrives in time, and clears its timer', async () => {
    vi.useFakeTimers();
    await expect(withinLoadLimit(Promise.resolve(3), 'it')).resolves.toBe(3);
    await expect(
      withinLoadLimit(Promise.reject(new Error('refused')), 'it')
    ).rejects.toThrow('refused');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('ends a tree as a failed layout that says what to do', async () => {
    vi.useFakeTimers();
    const d: DiagramDoc = {
      version: 1,
      layout: 'tree',
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ id: 'ab', from: 'a', to: 'b' }],
    };
    const out = layoutDoc(d, testSizes(d));
    await vi.advanceTimersByTimeAsync(PART_LOAD_LIMIT_MS);
    const result = await out;
    expect(result).toMatchObject({ ok: false, reason: 'failed' });
    expect(result.notes.map(n => n.code)).toEqual(['engine-failed']);
    expect(result.notes[0]?.message).toBe(
      'The tree layout could not be loaded (it did not arrive within 20 seconds). Reload the page; if it happens again, check that the page can load its own script files.'
    );
  });

  it('runs ELK in this thread when the worker never says it started', async () => {
    const d: DiagramDoc = {
      version: 1,
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ id: 'ab', from: 'a', to: 'b' }],
    };
    // Loaded once beforehand, so the only thing the clock waits on is the
    // worker.
    await layoutDoc(d, testSizes(d), { worker: false, routes: 'elk' });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const workers: { terminated: boolean }[] = [];
    const silent = (): LayoutWorker => {
      const w = {
        terminated: false,
        postMessage() {},
        terminate() {
          w.terminated = true;
        },
        addEventListener() {},
      };
      workers.push(w);
      return w;
    };
    const out = layoutDoc(d, testSizes(d), { worker: silent, routes: 'elk' });
    await vi.advanceTimersByTimeAsync(PART_LOAD_LIMIT_MS);
    vi.useRealTimers();
    const result = await out;
    expect(result).toMatchObject({ ok: true, method: 'layered' });
    expect(result.notes.map(n => n.code)).toEqual(['main-thread']);
    expect(workers.map(w => w.terminated)).toEqual([true]);
  });
});
