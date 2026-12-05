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
    expect(out).toMatchObject({ status: 'ok', nodes: 2, edges: 1 });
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

  it('puts what it adds with its top left at a point given, as one undo step', async () => {
    const { store, wrapper } = withStore(DOC);
    const { result } = renderHook(() => useImportDoc(), { wrapper });
    const steps = store.getState().history.undo.length;
    const placed = doc({
      nodes: [
        { id: 'p', label: 'P', x: 40, y: 30, w: 100, h: 50 },
        { id: 'q', label: 'Q', x: 200, y: 90, w: 100, h: 50 },
      ],
      edges: [],
    });
    await act(async () => {
      await result.current.beside(placed, { at: { x: -300.4, y: 500.6 } });
    });
    const added = store.getState().doc.nodes.slice(2);
    expect(added.map(n => [n.x, n.y])).toEqual([
      [-300, 501],
      [-140, 561],
    ]);
    expect(store.getState().history.undo).toHaveLength(steps + 1);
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
    // A sequence diagram arrives as one region on a free canvas, as the
    // editor edits it: the region is placed, its lifelines are not.
    expect(now.kind).toBe('free');
    expect(now.direction).toBeUndefined();
    expect(now.notation).toEqual({ name: 'mermaid', type: 'sequence' });
    const region = now.groups?.find(g => g.layout?.name === 'sequence');
    expect(region?.x).toBeTypeOf('number');
    expect(now.nodes.map(n => n.id).sort()).toEqual(['Alice', 'Bob']);
    expect(now.nodes.every(n => n.x === undefined)).toBe(true);
    expect(now.nodes.every(n => n.group === region?.id)).toBe(true);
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

  it('takes where the document was read from, and clears it when there is none', async () => {
    const { store, wrapper } = withStore(DOC);
    const { result } = renderHook(() => useImportDoc(), { wrapper });
    const map = doc({
      kind: 'mindmap',
      notation: { name: 'mermaid', type: 'mindmap' },
      oneSided: true,
      nodes: [{ id: 'z', label: 'Only', x: 10, y: 20 }],
    });
    await act(async () => {
      await result.current.replace(map);
    });
    expect(store.getState().doc.notation).toEqual(map.notation);
    // A mind map arrives as one region, which carries its one side.
    expect(
      store.getState().doc.groups?.find(g => g.layout?.name === 'radial')
        ?.layout?.oneSided
    ).toBe(true);
    // A document added beside leaves the diagram's own as it is.
    await act(async () => {
      await result.current.beside(mermaid('flowchart TD\n  a --> c'));
    });
    expect(store.getState().doc.notation).toEqual(map.notation);
    await act(async () => {
      await result.current.replace(
        doc({ nodes: [{ id: 'y', label: 'Plain', x: 0, y: 0 }] })
      );
    });
    expect(store.getState().doc.notation).toBeUndefined();
    expect(store.getState().doc.oneSided).toBeUndefined();
  });

  it('names its undo step as a caller says, else as the paste it is', async () => {
    const { store, wrapper } = withStore(DOC);
    const { result } = renderHook(() => useImportDoc(), { wrapper });
    const newest = () => store.getState().history.undo[0]?.name;
    await act(async () => {
      await result.current.beside(mermaid('flowchart TD\n  a --> c'));
    });
    expect(newest()).toMatchObject({ command: 'paste' });
    await act(async () => {
      await result.current.beside(mermaid('flowchart TD\n  p --> q'), {
        step: { label: 'Added Flowchart' },
      });
    });
    expect(newest()).toEqual({ label: 'Added Flowchart' });
    await act(async () => {
      await result.current.replace(
        doc({ nodes: [{ id: 'z', label: 'Only', x: 0, y: 0 }] }),
        { step: { label: 'Started from Flowchart' } }
      );
    });
    expect(newest()).toEqual({ label: 'Started from Flowchart' });
    expect(store.getState().history.undo).toHaveLength(3);
  });
});

describe('useImportDoc under an onImport', () => {
  it("asks the root's onImport, the latest given, before anything changes", async () => {
    const seen: string[] = [];
    let answer: 'refuse' | 'rename' = 'refuse';
    const onImport = ({
      doc: d,
      format,
    }: {
      doc: DiagramDoc;
      format: string;
    }) => {
      seen.push(format);
      return answer === 'refuse'
        ? (false as const)
        : { ...d, nodes: d.nodes.map(n => ({ ...n, label: 'Renamed' })) };
    };
    const { store, wrapper } = withStore(DOC, { onImport });
    const { result } = renderHook(() => useImportDoc(), { wrapper });
    const incoming = doc({
      nodes: [{ id: 'n', label: 'N', x: 0, y: 0, w: 100, h: 50 }],
    });
    let out: Awaited<ReturnType<typeof result.current.beside>> | undefined;
    await act(async () => {
      out = await result.current.beside(incoming, { format: 'mermaid' });
    });
    expect(out).toEqual({ status: 'error', message: 'refused' });
    expect(store.getState().doc).toEqual(DOC);
    answer = 'rename';
    await act(async () => {
      out = await result.current.replace(incoming);
    });
    expect(out).toMatchObject({ status: 'ok' });
    expect(store.getState().doc.nodes.map(n => n.label)).toEqual(['Renamed']);
    expect(seen).toEqual(['mermaid', 'drawsmith']);
  });
});
