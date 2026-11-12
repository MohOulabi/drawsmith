// @vitest-environment happy-dom
import type { DiagramDoc } from '@drawsmith/core';
import { fromMermaid } from '@drawsmith/core/mermaid';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { doc, withStore } from './test-root';
import { useImportDoc } from './use-import';

afterEach(cleanup);

const DOC: DiagramDoc = doc({
  direction: 'LR',
  nodes: [
    { id: 'a', label: 'Start', x: 0, y: 0, w: 120, h: 60 },
    { id: 'b', label: 'End', x: 280, y: 0, w: 120, h: 60 },
  ],
  edges: [{ id: 'e', from: 'a', to: 'b' }],
});

function mermaid(text: string): DiagramDoc {
  const read = fromMermaid(text);
  if (read.status !== 'ok') throw new Error('not read');
  return read.doc;
}

describe('useImportDoc', () => {
  it('adds a document beside the diagram, clear of it, as one undo step', async () => {
    const { store, wrapper } = withStore(DOC);
    const { result } = renderHook(() => useImportDoc(), { wrapper });
    const before = JSON.stringify(store.getState().doc);
    let out: Awaited<ReturnType<typeof result.current.beside>> | undefined;
    await act(async () => {
      out = await result.current.beside(mermaid('flowchart TD\n  a --> c'));
    });
    expect(out).toMatchObject({ status: 'done', nodes: 2, edges: 1 });
    const now = store.getState().doc;
    const added = now.nodes.slice(2);
    // `a` is taken, so the new one is renamed.
    expect(added.map(n => n.id)).not.toContain('a');
    expect(added).toHaveLength(2);
    for (const n of added) expect(n.x).toBeGreaterThanOrEqual(400 + 80);
    expect(Math.min(...added.map(n => n.y as number))).toBe(0);
    expect([...store.getState().selection].sort()).toEqual(
      added.map(n => n.id).sort()
    );
    act(() => {
      store.undo();
    });
    expect(JSON.stringify(store.getState().doc)).toBe(before);
  });

  it('replaces the diagram as one undo step, laying it out first', async () => {
    const { store, wrapper } = withStore(DOC);
    const { result } = renderHook(() => useImportDoc(), { wrapper });
    const before = JSON.stringify(store.getState().doc);
    await act(async () => {
      await result.current.replace(
        mermaid('sequenceDiagram\n  Alice->>Bob: Hello')
      );
    });
    const now = store.getState().doc;
    expect(now.kind).toBe('sequence');
    expect(now.direction).toBeUndefined();
    expect(now.nodes.map(n => n.id).sort()).toEqual(['Alice', 'Bob']);
    expect(now.nodes.every(n => n.x !== undefined)).toBe(true);
    expect(now.edges).toHaveLength(1);
    act(() => {
      store.undo();
    });
    expect(JSON.stringify(store.getState().doc)).toBe(before);
  });

  it('replaces with a placed document as it is', async () => {
    const { store, wrapper } = withStore(DOC);
    const { result } = renderHook(() => useImportDoc(), { wrapper });
    const next = doc({
      nodes: [{ id: 'z', label: 'Only', x: 10, y: 20 }],
    });
    await act(async () => {
      await result.current.replace(next);
    });
    expect(store.getState().doc.nodes).toEqual(next.nodes);
    expect(store.getState().doc.edges).toEqual([]);
  });
});
