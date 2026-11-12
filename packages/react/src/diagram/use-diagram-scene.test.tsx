// @vitest-environment happy-dom
import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { drawDiagram } from './draw';
import {
  type DiagramSceneOptions,
  type DiagramState,
  useDiagramScene,
} from './use-diagram-scene';

function nodeIds(state: DiagramState): string[] {
  return state.status === 'ready'
    ? state.scene.items.filter(i => i.kind === 'node').map(i => i.id ?? '')
    : [];
}

/** Renders the hook and keeps every state it returned. */
function track(initial: DiagramSceneOptions) {
  const seen: DiagramState[] = [];
  const hook = renderHook(
    (options: DiagramSceneOptions) => {
      const state = useDiagramScene({ worker: false, ...options });
      seen.push(state);
      return state;
    },
    { initialProps: initial }
  );
  return { ...hook, seen };
}

describe('useDiagramScene', () => {
  it('starts loading and becomes ready', async () => {
    const { result, seen } = track({ source: 'flowchart LR\n  a --> b' });
    expect(seen[0]?.status).toBe('loading');
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(nodeIds(result.current)).toEqual(['a', 'b']);
    expect(result.current.pending).toBe(false);
  });

  it('gives each state for bad input without throwing', async () => {
    const cases: [DiagramSceneOptions, DiagramState['status']][] = [
      [{ source: 'pie title Pets\n  "Dogs" : 3' }, 'unsupported'],
      [{ source: '@@@ ### !!!' }, 'empty'],
      [{ source: '' }, 'empty'],
      [{ doc: '{not json' }, 'error'],
      [{ doc: 'null' }, 'error'],
      [{ doc: { nodes: [{ id: 'x', label: 'X' }] } }, 'ready'],
      [{}, 'empty'],
    ];
    for (const [options, status] of cases) {
      const { result } = track(options);
      await waitFor(() => expect(result.current.status).toBe(status));
    }
  });

  it('keeps the unsupported type and source for the host', async () => {
    const { result } = track({
      source: '```mermaid\ngantt\n  title Plan\n```',
    });
    await waitFor(() => expect(result.current.status).toBe('unsupported'));
    expect(result.current).toMatchObject({
      type: 'gantt',
      keyword: 'gantt',
      source: 'gantt\n  title Plan',
    });
  });

  it('keeps the previous diagram while a new one is drawn', async () => {
    const { result, rerender, seen } = track({
      source: 'flowchart LR\n  a --> b',
    });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    const before = seen.length;
    rerender({ source: 'flowchart LR\n  a --> b --> c' });
    await waitFor(() =>
      expect(nodeIds(result.current)).toEqual(['a', 'b', 'c'])
    );
    const between = seen.slice(before);
    // Never back to loading, never an empty picture on the way.
    expect(between.every(s => s.status === 'ready')).toBe(true);
    expect(between.some(s => s.pending)).toBe(true);
    expect(result.current.pending).toBe(false);
  });

  it('finishes the drawing in flight, skips a waiting input that a newer one replaced, and ends on the last', async () => {
    const { result, rerender, seen } = track({
      source: 'flowchart TD\n  a1 --> a2',
    });
    // The first drawing is in flight (the engine is still loading) when
    // the next two inputs arrive.
    rerender({ source: 'flowchart TD\n  b1 --> b2' });
    rerender({ source: 'flowchart TD\n  c1 --> c2 --> c3' });
    await waitFor(() =>
      expect(nodeIds(result.current)).toEqual(['c1', 'c2', 'c3'])
    );
    await new Promise(r => setTimeout(r, 100));
    const shown = [...new Set(seen.filter(s => s.status === 'ready'))].map(
      s => nodeIds(s)[0]
    );
    expect(shown).toEqual(['a1', 'c1']);
    // While the third waited, the first was on screen and marked pending.
    const first = seen.find(s => nodeIds(s)[0] === 'a1');
    expect(first?.pending).toBe(true);
    expect(result.current.pending).toBe(false);
  });

  it('does not draw an input again when it comes back while in flight', async () => {
    const a = 'flowchart TD\n  a1 --> a2';
    const { result, rerender, seen } = track({ source: a });
    rerender({ source: 'flowchart TD\n  b1 --> b2' });
    rerender({ source: a });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    await new Promise(r => setTimeout(r, 100));
    const shown = [...new Set(seen.filter(s => s.status === 'ready'))];
    expect(shown.map(s => nodeIds(s)[0])).toEqual(['a1']);
    expect(result.current.pending).toBe(false);
  });

  it('keeps up with a stream of inputs, one drawing at a time, in order', async () => {
    const text = (n: number) =>
      `flowchart LR\n${Array.from({ length: n }, (_, i) => `  k${i} --> k${i + 1}`).join('\n')}`;
    const { result, rerender, seen } = track({ source: text(1) });
    for (let n = 2; n <= 12; n++) {
      await new Promise(r => setTimeout(r, 5));
      rerender({ source: text(n) });
    }
    await waitFor(() => expect(nodeIds(result.current)).toHaveLength(13));
    const sizes = [...new Set(seen.filter(s => s.status === 'ready'))].map(
      s => nodeIds(s).length
    );
    // Never an older drawing after a newer one, and the last is the last.
    expect([...sizes].sort((x, y) => x - y)).toEqual(sizes);
    expect(sizes.at(-1)).toBe(13);
  });

  it('cancels the drawing in flight when it unmounts', async () => {
    const { unmount, seen } = track({ source: 'flowchart TD\n  a --> b' });
    unmount();
    await new Promise(r => setTimeout(r, 200));
    expect(seen.every(s => s.status === 'loading')).toBe(true);
  });

  it('does not draw again for an equal document in a new object', async () => {
    const make = () => ({ nodes: [{ id: 'a', label: 'A' }], edges: [] });
    const { result, rerender, seen } = track({ doc: make() });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    const scene =
      result.current.status === 'ready' ? result.current.scene : null;
    const before = seen.length;
    rerender({ doc: make() });
    await new Promise(r => setTimeout(r, 50));
    expect(seen.slice(before).every(s => !s.pending)).toBe(true);
    expect(result.current.status === 'ready' && result.current.scene).toBe(
      scene
    );
  });

  it('draws again for a new icon set, and not for the same one', async () => {
    const glyph = {
      viewBox: [0, 0, 24, 24] as const,
      paths: [{ d: 'M2 2h20v20H2z', paint: 'fill' as const }],
    };
    const set = () => ({ has: () => true, get: () => glyph });
    const doc = { nodes: [{ id: 'a', label: 'A', icon: 'x' }], edges: [] };
    const first = set();
    const { result, rerender } = track({ doc });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    const plain = result.current.status === 'ready' && result.current.scene;
    rerender({ doc, icons: first });
    await waitFor(() =>
      expect(
        result.current.status === 'ready' && result.current.scene
      ).not.toBe(plain)
    );
    const drawn = result.current.status === 'ready' && result.current.scene;
    expect(JSON.stringify(drawn)).toContain('ds-icon');
    rerender({ doc, icons: first });
    await new Promise(r => setTimeout(r, 50));
    expect(result.current.status === 'ready' && result.current.scene).toBe(
      drawn
    );
  });
});

const FLOW =
  'flowchart LR\n  a[Start] --> b[Check]\n  b --> c[Done]\n  b --> d[Retry]\n  d --> b\n';

function geometryOf(state: DiagramState): string {
  return state.status === 'ready' ? JSON.stringify(state.geometry) : '';
}

async function freshGeometry(source: string): Promise<string> {
  const r = await drawDiagram({ source }, { worker: false });
  return r?.status === 'ready' ? JSON.stringify(r.geometry) : '';
}

describe('useDiagramScene with text still arriving', () => {
  it('shows loading, not empty, while the text is not a diagram yet', async () => {
    const reply = 'Here is the flow:\n\n```mermaid\nflowchart LR\n  a --> b';
    const { result, rerender, seen } = track({
      source: 'Here is',
      streaming: true,
    });
    for (const n of [12, 24, 36, reply.length]) {
      rerender({ source: reply.slice(0, n), streaming: true });
      await new Promise(r => setTimeout(r, 40));
    }
    await waitFor(() => expect(result.current.pending).toBe(false));
    expect(seen.every(s => s.status === 'loading')).toBe(true);
    expect(result.current.streaming).toBe(true);
    // The last line is complete once its newline arrives.
    rerender({ source: `${reply}\n`, streaming: true });
    await waitFor(() => expect(nodeIds(result.current)).toEqual(['a', 'b']));
  });

  it('shows empty once a closed fence held no diagram', async () => {
    const { result, rerender, seen } = track({
      source: 'Here is the flow:\n```mermaid\n',
      streaming: true,
    });
    await waitFor(() => expect(result.current.pending).toBe(false));
    expect(seen.every(s => s.status === 'loading')).toBe(true);
    rerender({
      source: 'Here is the flow:\n```mermaid\n```\nSorry, ',
      streaming: true,
    });
    await waitFor(() => expect(result.current.status).toBe('empty'));
  });

  it('says a type cannot be drawn as soon as its header is in', async () => {
    const { result } = track({ source: 'pie\n', streaming: true });
    await waitFor(() => expect(result.current.status).toBe('unsupported'));
  });

  it('grows from the drawing on screen, then lays the whole text out afresh', async () => {
    const lines = FLOW.split('\n');
    const { result, rerender, seen } = track({
      source: `${lines[0]}\n`,
      streaming: true,
    });
    for (let k = 2; k <= lines.length; k++) {
      rerender({
        source: `${lines.slice(0, k).join('\n')}\n`,
        streaming: true,
      });
      await waitFor(() => expect(result.current.pending).toBe(false));
    }
    const grown = seen.filter(s => s.status === 'ready' && s.grown);
    expect(grown.length).toBeGreaterThan(0);
    rerender({ source: FLOW, streaming: false });
    await waitFor(() =>
      expect(result.current.streaming || result.current.pending).toBe(false)
    );
    expect(
      result.current.status === 'ready' && result.current.grown
    ).toBeFalsy();
    expect(geometryOf(result.current)).toBe(await freshGeometry(FLOW));
  });

  it('keeps what grew when asked to', async () => {
    const { result, rerender } = track({
      source: 'flowchart LR\n  a --> b\n',
      streaming: true,
      settle: 'keep',
    });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    rerender({ source: FLOW, streaming: true, settle: 'keep' });
    await waitFor(() => expect(nodeIds(result.current)).toHaveLength(4));
    const grown = geometryOf(result.current);
    rerender({ source: FLOW, streaming: false, settle: 'keep' });
    await waitFor(() => expect(result.current.streaming).toBe(false));
    await waitFor(() => expect(result.current.pending).toBe(false));
    expect(geometryOf(result.current)).toBe(grown);
    // And lays it out afresh when the host asks.
    result.current.relayout();
    await waitFor(async () =>
      expect(geometryOf(result.current)).toBe(await freshGeometry(FLOW))
    );
  });

  it('infers a stream from text that grows at its end, and settles when it stops', async () => {
    const start = FLOW.slice(0, FLOW.indexOf('\n', 14) + 1);
    const { result, rerender } = track({ source: start, settleAfter: 400 });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.streaming).toBe(false);
    rerender({ source: FLOW, settleAfter: 400 });
    await waitFor(() => expect(result.current.streaming).toBe(true));
    await waitFor(() => expect(result.current.streaming).toBe(false), {
      timeout: 2000,
    });
    await waitFor(() => expect(result.current.pending).toBe(false));
    expect(geometryOf(result.current)).toBe(await freshGeometry(FLOW));
  });

  it('draws an edit that is not an append at once, without holding a line back', async () => {
    const { result, rerender } = track({ source: FLOW, settleAfter: 5000 });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    const edited = FLOW.replace('Start', 'Begin').trimEnd();
    rerender({ source: edited, settleAfter: 5000 });
    await waitFor(() =>
      expect(JSON.stringify(result.current)).toContain('Begin')
    );
    expect(result.current.streaming).toBe(false);
    expect(nodeIds(result.current)).toHaveLength(4);
  });
});

describe('useDiagramScene with a document that changes', () => {
  const doc = (n: number) => ({
    nodes: Array.from({ length: n }, (_, i) => ({
      id: `n${i}`,
      label: `N${i}`,
    })),
    edges: Array.from({ length: n - 1 }, (_, i) => ({
      id: `e${i}`,
      from: `n${i}`,
      to: `n${i + 1}`,
    })),
  });

  it('keeps the nodes in place when most of them stay', async () => {
    const { result, rerender } = track({ doc: doc(6) });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    const before =
      result.current.status === 'ready' ? result.current.geometry.nodes : [];
    rerender({ doc: doc(7) });
    await waitFor(() => expect(nodeIds(result.current)).toHaveLength(7));
    const now = result.current;
    expect(now.status === 'ready' && now.grown).toBe(true);
    const after = new Map(
      (now.status === 'ready' ? now.geometry.nodes : []).map(n => [n.id, n])
    );
    for (const n of before)
      expect([after.get(n.id)?.x, after.get(n.id)?.y]).toEqual([n.x, n.y]);
  });

  it('lays a mostly new document out afresh', async () => {
    const { result, rerender } = track({ doc: doc(2) });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    rerender({ doc: doc(8) });
    await waitFor(() => expect(nodeIds(result.current)).toHaveLength(8));
    const now = result.current;
    expect(now.status === 'ready' && now.grown).toBeFalsy();
  });
});
