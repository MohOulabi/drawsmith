// @vitest-environment happy-dom
import { PALETTE_KEYS } from '@drawsmith/core';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { doc, withStore } from './test-root';
import { MIXED, useStyle } from './use-style';

afterEach(cleanup);

const D = doc({
  nodes: [
    { id: 'a', style: { fill: 'teal', color: 'rose' } },
    { id: 'b', style: { fill: 'teal' } },
    { id: 'c', style: { fill: 'amber' }, locked: true },
    { id: 'd', group: 'g', style: { fill: 'teal', textColor: 'slate' } },
    { id: 'l', shape: 'lifeline' },
  ],
  edges: [
    { id: 'e', from: 'a', to: 'b', toHead: 'none', style: { color: 'rose' } },
  ],
  groups: [{ id: 'g', style: { fill: 'teal' } }],
});

function setup(selection: string[] = []) {
  const { store, wrapper } = withStore(D);
  store.select(selection);
  const { result } = renderHook(() => useStyle(), { wrapper });
  return { store, result };
}

describe('useStyle', () => {
  it('reports nothing with nothing selected, and the palette', () => {
    const { result } = setup();
    expect(result.current.values).toEqual({});
    expect(result.current.count).toBe(0);
    expect(result.current.palette).toEqual(PALETTE_KEYS);
  });

  it('gives a shared value, null for unset, and MIXED where they differ', () => {
    const { result } = setup(['a', 'b']);
    expect(result.current.count).toBe(2);
    expect(result.current.values.fill).toBe('teal');
    expect(result.current.values.color).toBe(MIXED);
    expect(result.current.values.textColor).toBeNull();
    expect(result.current.values.icon).toBeNull();
    // Edge fields do not apply to nodes.
    expect('toHead' in result.current.values).toBe(false);
  });

  it('reads a group as what it holds, without locked elements', () => {
    const { result } = setup(['g', 'c']);
    // The group and its node `d`; `c` is locked, so a change leaves it.
    expect(result.current.count).toBe(2);
    expect(result.current.values.fill).toBe('teal');
    expect(result.current.values.textColor).toBe(MIXED);
  });

  it('mixes the fields nodes and edges share, and keeps the others', () => {
    const { result } = setup(['a', 'e']);
    expect(result.current.values.color).toBe('rose');
    expect(result.current.values.fill).toBe('teal');
    expect(result.current.values.toHead).toBe('none');
    expect(result.current.values.dash).toBeNull();
    expect(result.current.values.shape).toBeNull();
  });

  it('shows no shape for a lifeline, which keeps its own', () => {
    const { result } = setup(['l']);
    expect('shape' in result.current.values).toBe(false);
    expect(result.current.values.icon).toBeNull();
  });

  it('sets a patch on the selection as one undo step', () => {
    const { result, store } = setup(['a', 'b']);
    act(() => {
      result.current.set({ color: 'indigo', textColor: '#ff0000' });
    });
    expect(result.current.values.color).toBe('indigo');
    expect(result.current.values.textColor).toBe('#ff0000');
    act(() => {
      result.current.set({ fill: null });
    });
    expect(result.current.values.fill).toBeNull();
    act(() => {
      store.undo();
      store.undo();
    });
    expect(result.current.values.color).toBe(MIXED);
    expect(result.current.values.fill).toBe('teal');
  });

  it('keeps its value when an unrelated element changes', () => {
    const { result, store } = setup(['a']);
    const before = result.current;
    act(() => {
      store.apply([{ op: 'update', id: 'b', set: { label: 'x' } }]);
    });
    expect(result.current).toBe(before);
  });
});
