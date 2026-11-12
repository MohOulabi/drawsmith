// @vitest-environment happy-dom
import { addNode, relabel } from '@drawsmith/core/edit';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { doc, withStore } from './test-root';
import {
  useDiagram,
  useDiagramStore,
  useEdge,
  useGroup,
  useNode,
} from './use-diagram';

afterEach(cleanup);

const D = doc({
  nodes: [
    { id: 'a', label: 'A', group: 'g' },
    { id: 'b', label: 'B' },
  ],
  edges: [{ id: 'e', from: 'a', to: 'b' }],
  groups: [{ id: 'g', label: 'G' }],
});

describe('useDiagramStore', () => {
  it('gives the store', () => {
    const { store, wrapper } = withStore(D);
    const { result } = renderHook(() => useDiagramStore(), { wrapper });
    expect(result.current).toBe(store);
  });
});

describe('useDiagram', () => {
  it('gives the document and its version, and follows changes', () => {
    const { store, wrapper } = withStore(D);
    const { result } = renderHook(() => useDiagram(), { wrapper });
    expect(result.current).toEqual({ doc: D, version: 0 });
    act(() => {
      store.run(addNode, { node: { id: 'c' } });
    });
    expect(result.current.doc.nodes.map(n => n.id)).toEqual(['a', 'b', 'c']);
    expect(result.current.version).toBe(store.getState().version);
    expect(result.current.version).not.toBe(0);
  });

  it('keeps the same value when only the selection changes', () => {
    const { store, wrapper } = withStore(D);
    const { result } = renderHook(() => useDiagram(), { wrapper });
    const before = result.current;
    act(() => store.select(['a']));
    expect(result.current).toBe(before);
  });
});

describe('useNode, useEdge and useGroup', () => {
  it('give the element of their kind, or undefined', () => {
    const { wrapper } = withStore(D);
    const { result } = renderHook(
      () => ({
        node: useNode('a'),
        edge: useEdge('e'),
        group: useGroup('g'),
        wrongKind: useNode('e'),
        missing: useEdge('zz'),
      }),
      { wrapper }
    );
    expect(result.current.node).toBe(D.nodes[0]);
    expect(result.current.edge).toBe(D.edges[0]);
    expect(result.current.group).toBe(D.groups?.[0]);
    expect(result.current.wrongKind).toBeUndefined();
    expect(result.current.missing).toBeUndefined();
  });

  it('follow their element and a new id', () => {
    const { store, wrapper } = withStore(D);
    const { result, rerender } = renderHook(({ id }) => useNode(id), {
      wrapper,
      initialProps: { id: 'a' },
    });
    act(() => {
      store.run(relabel, { id: 'a', label: 'Changed' });
    });
    expect(result.current?.label).toBe('Changed');
    rerender({ id: 'b' });
    expect(result.current?.label).toBe('B');
    act(() => {
      store.undo();
    });
    rerender({ id: 'a' });
    expect(result.current?.label).toBe('A');
  });

  it('turns undefined when the element is removed', () => {
    const { store, wrapper } = withStore(D);
    const { result } = renderHook(() => useEdge('e'), { wrapper });
    act(() => {
      store.apply([{ op: 'remove', id: 'e' }]);
    });
    expect(result.current).toBeUndefined();
  });
});
