// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { doc, withStore } from './test-root';
import { useEdgeEnds } from './use-edge-ends';

afterEach(cleanup);

const D = doc({
  nodes: [
    { id: 'a', x: 0, y: 0 },
    { id: 'b', x: 300, y: 0 },
  ],
  groups: [{ id: 'g' }],
  edges: [
    {
      id: 'e',
      from: 'a',
      to: 'b',
      fromPort: 'right',
      fromAt: 0.3,
      waypoints: [{ x: 150, y: 20 }],
    },
    { id: 'f', from: 'a', to: 'g', locked: true },
  ],
});

function setup(props = {}) {
  const { store, wrapper } = withStore(D, props);
  const { result } = renderHook(() => useEdgeEnds(), { wrapper });
  return { store, result };
}

describe('useEdgeEnds', () => {
  it('says nothing unless one line is selected', () => {
    const { result, store } = setup();
    expect(result.current.id).toBeNull();
    act(() => store.select(['a']));
    expect(result.current.from).toBeNull();
  });

  it('gives each end as the document holds it, and the bends', () => {
    const { result, store } = setup();
    act(() => store.select(['e']));
    expect(result.current.from).toEqual({
      target: 'a',
      sided: true,
      port: 'right',
      at: 0.3,
      setting: 'fixed',
      ports: [],
      mergedWith: 0,
    });
    expect(result.current.to).toEqual(
      expect.objectContaining({ port: null, at: null, setting: 'automatic' })
    );
    expect(result.current.bends).toBe(1);
    expect(result.current.enabled).toBe(true);
  });

  it('sets a side, a place and gives them back, each one undo step', () => {
    const { result, store } = setup();
    act(() => store.select(['e']));
    act(() => result.current.setPlace('from', null));
    let e = store.getState().doc.edges[0];
    expect(e?.fromPort).toBe('right');
    expect(e?.fromAt).toBeUndefined();
    // The bends stay: the end is on the same node.
    expect(e?.waypoints).toHaveLength(1);
    act(() => result.current.setPort('to', 'top'));
    act(() => result.current.setPlace('to', 0.75));
    e = store.getState().doc.edges[0];
    expect(e?.toPort).toBe('top');
    expect(e?.toAt).toBe(0.75);
    expect(result.current.to?.setting).toBe('fixed');
    const steps = store.getState().history.undo.length;
    act(() => result.current.giveBack());
    e = store.getState().doc.edges[0];
    expect(e?.fromPort).toBeUndefined();
    expect(e?.toPort).toBeUndefined();
    expect(e?.toAt).toBeUndefined();
    expect(store.getState().history.undo.length).toBe(steps + 1);
    act(() => {
      store.undo();
    });
    expect(store.getState().doc.edges[0]?.toAt).toBe(0.75);
  });

  it('takes no place on an end with no side, and an end on a group has none', () => {
    const { result, store } = setup();
    act(() => store.select(['e']));
    act(() => result.current.setPlace('to', 0.5));
    expect(store.getState().doc.edges[0]?.toAt).toBeUndefined();
    act(() => store.select(['f']));
    expect(result.current.to?.sided).toBe(false);
    expect(result.current.enabled).toBe(false);
  });

  it('is off while connecting is', () => {
    const { result, store } = setup({ abilities: { connect: false } });
    act(() => store.select(['e']));
    expect(result.current.enabled).toBe(false);
  });
});

describe('the ends of a mind map line', () => {
  it('are null, since a mind map sets no side for them', () => {
    const { store, wrapper } = withStore(
      doc({
        kind: 'mindmap',
        nodes: [{ id: 'r' }, { id: 'c' }],
        edges: [{ id: 'rc', from: 'r', to: 'c' }],
      })
    );
    const { result } = renderHook(() => useEdgeEnds(), { wrapper });
    act(() => store.select(['rc']));
    expect(result.current.id).toBe('rc');
    expect(result.current.from).toBeNull();
    expect(result.current.to).toBeNull();
  });
});

describe('the ends of a message', () => {
  it('have no side, since a message always ends on its lifelines', () => {
    const { store, wrapper } = withStore(
      doc({
        kind: 'sequence',
        nodes: [
          { id: 'a', shape: 'lifeline' },
          { id: 'b', shape: 'lifeline' },
        ],
        edges: [{ id: 'm', from: 'a', to: 'b', variant: 'message' }],
      })
    );
    const { result } = renderHook(() => useEdgeEnds(), { wrapper });
    act(() => store.select(['m']));
    expect(result.current.from?.sided).toBe(false);
    expect(result.current.to?.sided).toBe(false);
  });
});
