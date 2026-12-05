import { createDiagramStore } from '@drawsmith/core/edit';
import type { EditorSession } from '@drawsmith/dom/edit';
import type { StreamState } from '@drawsmith/dom/stream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createEditorSlot } from '../hooks/editor-slot';
import {
  createRootStreaming,
  type StreamingEndInfo,
  type StreamingProps,
} from './stream';

// The root's writings, row by row through the table of what `source` and
// `streaming` mean on the editor, over a stand-in for `createStream` that
// records what it is told.

interface Made {
  session: EditorSession;
  read: unknown;
  settle: unknown;
  extend: unknown;
  opening: unknown;
  sources: string[];
  calls: string[];
  state: StreamState;
  listeners: Set<() => void>;
}

function setUp(options: { session?: boolean } = {}) {
  const store = createDiagramStore();
  const editors = createEditorSlot();
  const session = { id: 'one' } as unknown as EditorSession;
  if (options.session !== false) editors.join(session);
  const made: Made[] = [];
  const ends: StreamingEndInfo[] = [];
  const order: string[] = [];
  let loads = 0;
  const module = {
    createStream(
      s: EditorSession,
      o: {
        read?: unknown;
        settle?: unknown;
        extend?: unknown;
        opening?: unknown;
      }
    ) {
      const m: Made = {
        session: s,
        read: o.read,
        settle: o.settle,
        extend: o.extend,
        opening: o.opening,
        sources: [],
        calls: [],
        state: {
          status: 'idle',
          streaming: true,
          warnings: [],
          added: { nodes: 0, edges: 0, groups: 0 },
        },
        listeners: new Set(),
      };
      made.push(m);
      const set = (next: Partial<StreamState>) => {
        m.state = { ...m.state, ...next };
        for (const fn of [...m.listeners]) fn();
      };
      return {
        setSource(text: string) {
          if (m.state.ended) return;
          m.sources.push(text);
          set({
            status: 'ok',
            added: { nodes: m.sources.length, edges: 0, groups: 0 },
          });
        },
        end() {
          m.calls.push('end');
          if (!m.state.ended) set({ streaming: false, ended: 'complete' });
        },
        stop() {
          m.calls.push('stop');
          if (!m.state.ended) set({ streaming: false, ended: 'stopped' });
        },
        getState: () => m.state,
        subscribe(fn: () => void) {
          m.listeners.add(fn);
          return () => m.listeners.delete(fn);
        },
      };
    },
  };
  const streams = createRootStreaming(
    () => store,
    editors,
    () => ({
      onStreamingEnd: (_doc, info) => {
        order.push(`end:${info.ended}`);
        ends.push(info);
      },
      onStopStreaming: () => order.push('stop'),
    }),
    () => {
      loads++;
      return Promise.resolve(module as never);
    }
  );
  const render = (source: unknown, streaming: boolean, read?: unknown) =>
    streams.update({ source, streaming, read } as StreamingProps);
  return {
    store,
    editors,
    session,
    streams,
    made,
    ends,
    order,
    render,
    loads: () => loads,
  };
}

/** Lets the module's promise and what follows it run. */
const loaded = () => new Promise(r => setTimeout(r, 0));

afterEach(() => {
  vi.restoreAllMocks();
});

describe('what source means on the editor', () => {
  it('loads nothing while streaming is never true', async () => {
    const t = setUp();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    t.render(undefined, false);
    t.render('flowchart TD\n  A --> B\n', false);
    t.render(null, false);
    await loaded();
    expect(t.loads()).toBe(0);
    expect(t.made).toHaveLength(0);
    expect(t.streams.getState().status).toBe('idle');
  });

  it('says once that a source without streaming writes nothing', () => {
    const t = setUp();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    t.render('flowchart TD\n', false);
    t.render('flowchart TD\n  A\n', false);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain('defaultDoc');
  });

  it('waits with no text: loading, nothing written, no stream made', async () => {
    const t = setUp();
    t.render(undefined, true);
    await loaded();
    expect(t.streams.getState()).toMatchObject({
      status: 'loading',
      streaming: true,
    });
    expect(t.made).toHaveLength(0);
  });

  it('writes once when text follows half a second of waiting', async () => {
    const t = setUp();
    t.render(undefined, true);
    t.render('', true);
    t.render('   ', true);
    await loaded();
    t.render('flowchart TD\n  A', true);
    await loaded();
    t.render('flowchart TD\n  A --> B', true);
    expect(t.made).toHaveLength(1);
    expect(t.made[0]?.sources).toEqual([
      'flowchart TD\n  A',
      'flowchart TD\n  A --> B',
    ]);
  });

  it('opens with the first value when streaming turns true with text', async () => {
    const t = setUp();
    t.render('flowchart TD\n  A', true);
    await loaded();
    expect(t.made[0]?.sources).toEqual(['flowchart TD\n  A']);
    expect(t.streams.getState().streaming).toBe(true);
  });

  it('keeps the last text through an absent source', async () => {
    const t = setUp();
    t.render('flowchart TD\n  A', true);
    await loaded();
    t.render(undefined, true);
    t.render('', true);
    expect(t.made[0]?.calls).toEqual([]);
    expect(t.streams.getState().streaming).toBe(true);
  });

  it('ends as complete from the last text read when the host clears it in the false render', async () => {
    const t = setUp();
    t.render('flowchart TD\n  A --> B', true);
    await loaded();
    t.render(undefined, false);
    expect(t.made[0]?.calls).toEqual(['end']);
    expect(t.ends).toEqual([expect.objectContaining({ ended: 'complete' })]);
  });

  it('reads the value in the false render once more as complete', async () => {
    const t = setUp();
    t.render('flowchart TD\n  A', true);
    await loaded();
    t.render('flowchart TD\n  A --> B', false);
    expect(t.made[0]?.sources.at(-1)).toBe('flowchart TD\n  A --> B');
    expect(t.made[0]?.calls).toEqual(['end']);
  });

  it('ends as complete with nothing written when no text ever came', async () => {
    const t = setUp();
    t.render(undefined, true);
    t.render(undefined, false);
    await loaded();
    expect(t.made).toHaveLength(0);
    expect(t.ends).toEqual([
      {
        ended: 'complete',
        status: 'empty',
        added: { nodes: 0, edges: 0, groups: 0 },
        warnings: [],
      },
    ]);
    expect(t.streams.getState()).toMatchObject({
      ended: 'complete',
      status: 'empty',
      streaming: false,
    });
  });

  it('stops with null in the false render, leaving the last line out', async () => {
    const t = setUp();
    t.render('flowchart TD\n  A --> B', true);
    await loaded();
    t.render(null, false);
    expect(t.made[0]?.calls).toEqual(['stop']);
    expect(t.ends.map(e => e.ended)).toEqual(['stopped']);
    // Released at once: the next answer opens.
    t.render('flowchart TD\n  X', true);
    await loaded();
    expect(t.made).toHaveLength(2);
  });

  it('ends as complete when streaming turns false a render before null', async () => {
    const t = setUp();
    t.render('flowchart TD\n  A --> B', true);
    await loaded();
    t.render('flowchart TD\n  A --> B', false);
    t.render(null, false);
    expect(t.made[0]?.calls).toEqual(['end']);
    expect(t.ends.map(e => e.ended)).toEqual(['complete']);
  });

  it('stops with null while waiting, before any text', async () => {
    const t = setUp();
    t.render(undefined, true);
    t.render(null, true);
    await loaded();
    expect(t.made).toHaveLength(0);
    expect(t.ends.map(e => e.ended)).toEqual(['stopped']);
    expect(t.streams.getState()).toMatchObject({
      streaming: false,
      ended: 'stopped',
    });
  });

  it('ignores the rest of an answer after a stop until streaming has been false', async () => {
    const t = setUp();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    t.render('flowchart TD\n  A', true);
    await loaded();
    t.render(null, true);
    t.render('flowchart TD\n  A --> B', true);
    t.render('flowchart TD\n  A --> B --> C', true);
    expect(t.made[0]?.sources).toEqual(['flowchart TD\n  A']);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(t.streams.getState()).toMatchObject({
      streaming: false,
      ended: 'stopped',
    });
    // The false render releases it, and reads nothing.
    t.render('flowchart TD\n  A --> B --> C', false);
    await loaded();
    expect(t.made).toHaveLength(1);
    expect(t.ends).toHaveLength(1);
  });

  it('writes nothing when the host is slow to end its request after Stop', async () => {
    const t = setUp();
    t.render('flowchart TD\n  A', true);
    await loaded();
    expect(t.streams.stop()).toBe(true);
    expect(t.order).toEqual(['stop', 'end:stopped']);
    for (let i = 0; i < 5; i++) t.render(`flowchart TD\n  A --> B${i}`, true);
    t.render(undefined, false);
    await loaded();
    expect(t.made).toHaveLength(1);
    expect(t.made[0]?.sources).toEqual(['flowchart TD\n  A']);
    expect(t.ends).toHaveLength(1);
  });

  it('writes nothing after a writing ends as stopped from inside, as by a load', async () => {
    const t = setUp();
    t.render('flowchart TD\n  A', true);
    await loaded();
    // The stream ends itself, as it does on a load or a trip beneath it.
    const m = t.made[0];
    if (!m) throw new Error('no stream');
    m.state = { ...m.state, streaming: false, ended: 'stopped' };
    for (const fn of [...m.listeners]) fn();
    t.render('flowchart TD\n  A --> B', true);
    t.render(undefined, false);
    expect(t.made).toHaveLength(1);
    expect(t.ends.map(e => e.ended)).toEqual(['stopped']);
  });

  it('offers no stop with nothing open', () => {
    const t = setUp();
    expect(t.streams.stop()).toBe(false);
    expect(t.order).toEqual([]);
  });

  it('makes a second answer a writing of its own after one false render', async () => {
    const t = setUp();
    t.render('flowchart TD\n  A', true);
    await loaded();
    t.render('flowchart TD\n  A', false);
    t.render('flowchart TD\n  X', true);
    await loaded();
    expect(t.made).toHaveLength(2);
    expect(t.made[1]?.sources).toEqual(['flowchart TD\n  X']);
    expect(t.ends.map(e => e.ended)).toEqual(['complete']);
  });

  it('reads a second answer with no false render between as the same writing', async () => {
    const t = setUp();
    t.render('flowchart TD\n  A', true);
    await loaded();
    t.render('flowchart TD\n  X', true);
    expect(t.made).toHaveLength(1);
    expect(t.made[0]?.sources).toEqual([
      'flowchart TD\n  A',
      'flowchart TD\n  X',
    ]);
  });

  it('waits for a canvas, then writes through the first', async () => {
    const t = setUp({ session: false });
    t.render('flowchart TD\n  A', true);
    await loaded();
    expect(t.made).toHaveLength(0);
    expect(t.streams.getState().status).toBe('loading');
    const first = { id: 'first' } as unknown as EditorSession;
    const second = { id: 'second' } as unknown as EditorSession;
    t.editors.join(first);
    t.editors.join(second);
    t.editors.focus(second);
    await loaded();
    expect(t.made).toHaveLength(1);
    expect(t.made[0]?.session).toBe(first);
  });

  it('ends as stopped when its canvas leaves', async () => {
    const t = setUp({ session: false });
    const only = { id: 'only' } as unknown as EditorSession;
    const leave = t.editors.join(only);
    t.render('flowchart TD\n  A', true);
    await loaded();
    leave();
    expect(t.made[0]?.calls).toEqual(['stop']);
    expect(t.ends.map(e => e.ended)).toEqual(['stopped']);
  });

  it('ends with nothing called when the root leaves, and opens clean again', async () => {
    const t = setUp();
    t.render('flowchart TD\n  A', true);
    t.streams.detach();
    await loaded();
    // Left before the module came: nothing was made for it.
    expect(t.made).toHaveLength(0);
    t.render('flowchart TD\n  A', true);
    await loaded();
    expect(t.made).toHaveLength(1);
    t.streams.detach();
    expect(t.made[0]?.calls).toEqual(['stop']);
    expect(t.ends).toEqual([]);
    expect(t.streams.getState().status).toBe('idle');
  });

  it('reads a document handed over as a value', async () => {
    const t = setUp();
    const doc = { version: 1, nodes: [{ id: 'a', label: 'A' }], edges: [] };
    t.render(doc, true);
    await loaded();
    const m = t.made[0];
    expect(m?.sources).toEqual([JSON.stringify(doc)]);
    const read = m?.read as (text: string) => unknown;
    expect(read(JSON.stringify(doc))).toEqual({ doc });
    expect(read('{"version":1,"no')).toBeNull();
  });

  it('gives the writing the reader it is given', async () => {
    const t = setUp();
    const read = () => null;
    t.render('timeline:\n', true, read);
    await loaded();
    expect(t.made[0]?.read).toBe(read);
  });

  it('gives the writing the settle it has when it opens, and none when absent', async () => {
    const t = setUp();
    t.streams.update({
      source: 'flowchart TD\n  A\n',
      streaming: true,
      read: undefined,
      settle: 'keep',
    });
    await loaded();
    expect(t.made[0]?.settle).toBe('keep');
    // Changed while it is open: read at the next writing.
    t.streams.update({
      source: 'flowchart TD\n  A\n  B\n',
      streaming: true,
      read: undefined,
      settle: 'fresh',
    });
    t.render('', false);
    t.render('flowchart TD\n  C\n', true);
    await loaded();
    expect(t.made[1]?.settle).toBeUndefined();
  });

  it('gives a writing that extends the canvas as it was when streaming turned true', async () => {
    const t = setUp({ session: false });
    const names = { 'node:3': 'node_3' };
    const opening = t.store.getState().doc;
    t.streams.update({
      source: undefined,
      streaming: true,
      read: undefined,
      extend: { names },
    });
    // The person edits while the answer is awaited.
    t.store.apply([{ op: 'add', node: { id: 'mine' } }]);
    t.render('flowchart TD\n  A\n', true);
    t.editors.join(t.session);
    await loaded();
    expect(t.made[0]?.extend).toEqual({ names });
    expect(t.made[0]?.opening).toBe(opening);
    // Without it, the next writing does not extend.
    t.render('', false);
    t.render('flowchart TD\n  C\n', true);
    await loaded();
    expect(t.made[1]).toMatchObject({ extend: undefined, opening: undefined });
  });

  it('reports loading until the text holds a diagram, then what was written', async () => {
    const t = setUp();
    const seen: string[] = [];
    t.streams.subscribe(() => seen.push(t.streams.getState().status));
    t.render(undefined, true);
    t.render('flowchart TD\n  A', true);
    await loaded();
    expect(seen[0]).toBe('loading');
    expect(t.streams.getState()).toMatchObject({
      status: 'ok',
      added: { nodes: 1 },
    });
  });
});
