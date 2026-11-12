// @vitest-environment happy-dom
import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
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
