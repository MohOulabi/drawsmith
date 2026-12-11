import ELK from 'elkjs/lib/elk.bundled.js';
import { describe, expect, it, vi } from 'vitest';

import type { DiagramDoc } from '../model/types';
import {
  inViteDevCache,
  type LayoutWorker,
  mainThreadNote,
  VITE_WORKER_ADVICE,
} from './elk-runner';
import type { ElkWorkerReply, ElkWorkerRequest } from './elk-worker';
import { layoutDoc } from './layout-doc';
import { controller, later } from './test-runtime';
import { testSizes } from './test-sizes';

/* The worker protocol, with a stand-in worker that answers in this thread
   the way the real worker file does. Tests run in Node, which has no Web
   Worker; a real browser worker is checked outside these tests. */

const elk = new ELK();

interface FakeWorker extends LayoutWorker {
  terminated: boolean;
  posted: number;
}

type Listener = (event: { data?: unknown }) => void;

/** A worker that answers after `delay` ms, or fails to start. */
function fakeWorker(
  options: { delay?: number; broken?: boolean } = {}
): FakeWorker {
  const listeners: Record<string, Listener[]> = { message: [], error: [] };
  const w: FakeWorker = {
    terminated: false,
    posted: 0,
    postMessage(message) {
      w.posted++;
      const { id, graph } = message as ElkWorkerRequest;
      later(async () => {
        if (w.terminated) return;
        if (options.broken) {
          for (const l of listeners.error ?? []) l({});
          return;
        }
        const reply: ElkWorkerReply = {
          id,
          // Like postMessage, hand over a copy.
          graph: JSON.parse(JSON.stringify(await elk.layout(graph as never))),
        };
        for (const l of listeners.message ?? []) l({ data: reply });
      }, options.delay ?? 0);
    },
    terminate() {
      w.terminated = true;
    },
    addEventListener(type, listener) {
      listeners[type]?.push(listener);
    },
  };
  return w;
}

const DOC: DiagramDoc = {
  version: 1,
  nodes: [{ id: 'a', group: 'g' }, { id: 'b', group: 'g' }, { id: 'c' }],
  edges: [
    { id: 'ab', from: 'a', to: 'b', label: 'x' },
    { id: 'bc', from: 'b', to: 'c' },
    { id: 'ca', from: 'c', to: 'a' },
  ],
  groups: [{ id: 'g', label: 'G' }],
};
const SIZES = testSizes(DOC);

describe('layout in a worker', () => {
  it('gives the same geometry as layout in this thread', async () => {
    const workers: FakeWorker[] = [];
    const factory = () => {
      const w = fakeWorker();
      workers.push(w);
      return w;
    };
    const inWorker = await layoutDoc(DOC, SIZES, { worker: factory });
    const here = await layoutDoc(DOC, SIZES, { worker: false });
    expect(JSON.stringify(inWorker)).toBe(JSON.stringify(here));
    // A second layout reuses the worker.
    await layoutDoc(DOC, SIZES, { worker: factory });
    expect(workers).toHaveLength(1);
    expect(workers[0]?.posted).toBe(2);
  });

  it('ends the busy worker when its layout is cancelled, and starts afresh', async () => {
    const workers: FakeWorker[] = [];
    const factory = () => {
      const w = fakeWorker({ delay: 20 });
      workers.push(w);
      return w;
    };
    const c = controller();
    const first = layoutDoc(DOC, SIZES, { worker: factory, signal: c.signal });
    // Let the first layout reach the worker before cancelling it.
    await new Promise<void>(r => later(() => r(), 0));
    c.abort();
    const second = layoutDoc(DOC, SIZES, { worker: factory });
    expect(await first).toMatchObject({ ok: false, reason: 'aborted' });
    expect(await second).toMatchObject({ ok: true });
    expect(workers).toHaveLength(2);
    expect(workers[0]?.terminated).toBe(true);
  });

  it('runs in this thread, with a note, when the worker cannot start', async () => {
    const throwing = () => {
      throw new Error('blocked by the content security policy');
    };
    const out = await layoutDoc(DOC, SIZES, { worker: throwing });
    expect(out.ok).toBe(true);
    expect(out.notes.map(n => n.code)).toEqual(['main-thread']);

    let started = 0;
    const broken = () => {
      started++;
      return fakeWorker({ broken: true });
    };
    const first = await layoutDoc(DOC, SIZES, { worker: broken });
    const again = await layoutDoc(DOC, SIZES, { worker: broken });
    expect(first.ok && again.ok).toBe(true);
    expect(again.notes.map(n => n.code)).toEqual(['main-thread']);
    // A worker that failed before ever answering is not tried again.
    expect(started).toBe(1);
  });

  it('says nothing on the console when a worker of the host fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const laid = await layoutDoc(DOC, SIZES, {
        worker: () => fakeWorker({ broken: true }),
      });
      expect(laid.notes.map(n => n.message)).toEqual([
        'The layout worker could not start here, so the layout ran on the main thread. Pass a worker factory to keep it off the main thread.',
      ]);
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it("names Vite's two lines, once on the console, when its dev server moved the module", () => {
    const at =
      'http://localhost:5173/node_modules/.vite/deps/@drawsmith_core_internal_layout_layered.js?v=1';
    expect(inViteDevCache(at)).toBe(true);
    expect(inViteDevCache('http://localhost:5173/assets/layered-Bq3x.js')).toBe(
      false
    );
    expect(
      inViteDevCache(
        'file:///app/node_modules/@drawsmith/core/dist/layout/layered.js'
      )
    ).toBe(false);
    expect(inViteDevCache(undefined)).toBe(false);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const first = mainThreadNote(at);
      const again = mainThreadNote(at);
      expect(first.code).toBe('main-thread');
      expect(first.message).toBe(VITE_WORKER_ADVICE);
      expect(again.message).toBe(VITE_WORKER_ADVICE);
      expect(VITE_WORKER_ADVICE).toContain("exclude: ['@drawsmith/core']");
      expect(VITE_WORKER_ADVICE).toContain(
        "include: ['@drawsmith/core > elkjs/lib/elk.bundled.js']"
      );
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0]?.[0]).toBe(`drawsmith: ${VITE_WORKER_ADVICE}`);
      // Anywhere else it says what it always said, and nothing on the console.
      expect(mainThreadNote(undefined).message).not.toBe(VITE_WORKER_ADVICE);
      expect(warn).toHaveBeenCalledTimes(1);
    } finally {
      warn.mockRestore();
    }
  });

  it("knows Vite's cache in a folder of the host's own, and says it once per page", async () => {
    // A `cacheDir` outside node_modules: the files are still in `deps`,
    // served with Vite's print.
    const moved =
      'http://localhost:5173/@fs/app/.cache/vite/deps/@drawsmith_core_internal_layout_layered.js?v=1629e950';
    expect(inViteDevCache(moved)).toBe(true);
    expect(inViteDevCache('http://localhost:5173/deps/layered.js')).toBe(false);
    expect(mainThreadNote(moved).message, 'the note names the two lines').toBe(
      VITE_WORKER_ADVICE
    );
    // A second copy of the module in the same page says nothing again.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      vi.resetModules();
      const copy = await import('./elk-runner');
      expect(copy.mainThreadNote(moved).message).toBe(VITE_WORKER_ADVICE);
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });
});
