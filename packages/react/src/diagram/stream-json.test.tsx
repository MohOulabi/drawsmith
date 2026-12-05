// @vitest-environment happy-dom
// A document written as JSON text, given to the viewer as `source` while
// it is still being written.

import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { drawDiagram } from './draw';
import {
  type DiagramSceneOptions,
  type DiagramSceneState,
  useDiagramScene,
} from './use-diagram-scene';

const TEXT = JSON.stringify(
  {
    version: 1,
    kind: 'flowchart',
    direction: 'LR',
    nodes: [
      { id: 'ask', label: 'Ask' },
      { id: 'plan', label: 'Plan' },
      { id: 'draw', label: 'Draw' },
    ],
    edges: [
      { id: 'a', from: 'ask', to: 'plan' },
      { id: 'b', from: 'plan', to: 'draw' },
    ],
  },
  null,
  2
);

const cut = (after: string): string =>
  TEXT.slice(0, TEXT.indexOf(after) + after.length);

function nodeIds(state: DiagramSceneState): string[] {
  return state.status === 'ok' ? state.doc.nodes.map(n => n.id) : [];
}

function track(initial: DiagramSceneOptions) {
  const seen: DiagramSceneState[] = [];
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

describe('JSON text as the source', () => {
  it('is drawn whole as the same document given as doc', async () => {
    const fromSource = await drawDiagram({ source: TEXT }, { worker: false });
    const fromDoc = await drawDiagram({ doc: TEXT }, { worker: false });
    expect(fromSource?.status).toBe('ok');
    if (fromSource?.status !== 'ok' || fromDoc?.status !== 'ok') return;
    expect(fromSource.doc).toEqual(fromDoc.doc);
    expect(fromSource.geometry).toEqual(fromDoc.geometry);
  });

  it('is an error when it stops being JSON', async () => {
    const r = await drawDiagram(
      { source: '{"version":1,"nodes":[{"id":"a"},{"id":b}]}' },
      { worker: false }
    );
    expect(r).toMatchObject({ status: 'error' });
  });

  it('stays loading until an element is whole, then grows a box at a time', async () => {
    const { result, rerender, seen } = track({
      source: cut('"As'),
      streaming: true,
    });
    await waitFor(() => expect(result.current.pending).toBe(false));
    expect(seen.every(s => s.status === 'loading')).toBe(true);

    rerender({ source: cut('"Plan"'), streaming: true });
    await waitFor(() => expect(nodeIds(result.current)).toEqual(['ask']));

    rerender({ source: cut('"from": "plan"'), streaming: true });
    await waitFor(() =>
      expect(
        result.current.status === 'ok' && result.current.doc.edges
      ).toEqual([expect.objectContaining({ id: 'a' })])
    );
    expect(nodeIds(result.current)).toEqual(['ask', 'plan', 'draw']);
    // A drawing that grows from the one on screen.
    expect(result.current.status === 'ok' && result.current.grown).toBe(true);
    expect(result.current.streaming).toBe(true);

    rerender({ source: TEXT, streaming: false });
    await waitFor(() =>
      expect(
        result.current.status === 'ok' && result.current.doc.edges.length
      ).toBe(2)
    );
    await waitFor(() => expect(result.current.pending).toBe(false));
    expect(result.current.streaming).toBe(false);
  });

  it('counts as arriving with no flag while it only grows at its end', async () => {
    const { result, rerender } = track({ source: cut('"Plan"') });
    await waitFor(() => expect(nodeIds(result.current)).toEqual(['ask']));
    rerender({ source: cut('"Draw"') });
    await waitFor(() => expect(result.current.streaming).toBe(true));
    await waitFor(() =>
      expect(nodeIds(result.current)).toEqual(['ask', 'plan'])
    );
  });
});
