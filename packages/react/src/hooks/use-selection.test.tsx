// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { doc, withStore } from './test-root';
import { useSelection } from './use-selection';

afterEach(cleanup);

const D = doc({
  nodes: [{ id: 'a', group: 'g' }, { id: 'b', group: 'g' }, { id: 'c' }],
  edges: [{ id: 'e', from: 'a', to: 'c' }],
  // Not drawn, so it selects as one; a drawn frame's members are clicked
  // one by one.
  groups: [{ id: 'g', frame: false }],
});

function setup() {
  const { store, wrapper } = withStore(D);
  const { result } = renderHook(() => useSelection(), { wrapper });
  return { store, result };
}

describe('useSelection', () => {
  it('starts empty', () => {
    const { result } = setup();
    expect(result.current.ids).toEqual([]);
    expect(result.current.entered).toBeNull();
  });

  it('selects ids, leaving out unknown ones', () => {
    const { result, store } = setup();
    act(() => result.current.select(['c', 'nope', 'e']));
    expect(result.current.ids).toEqual(['c', 'e']);
    expect(store.getState().selection).toEqual(['c', 'e']);
  });

  it('selects inside an entered group', () => {
    const { result } = setup();
    act(() => result.current.select(['a'], { entered: 'g' }));
    expect(result.current.ids).toEqual(['a']);
    expect(result.current.entered).toBe('g');
  });

  it('selects what a click selects, and toggles it', () => {
    const { result } = setup();
    act(() => result.current.selectUnit('a'));
    expect(result.current.ids).toEqual(['g']);
    act(() => result.current.toggle('c'));
    expect(result.current.ids).toEqual(['g', 'c']);
    act(() => result.current.toggle('b'));
    expect(result.current.ids).toEqual(['c']);
  });

  it('enters a group', () => {
    const { result } = setup();
    act(() => result.current.enter('a'));
    expect(result.current.ids).toEqual(['a']);
    expect(result.current.entered).toBe('g');
  });

  it('selects all and clears', () => {
    const { result } = setup();
    act(() => result.current.selectAll());
    expect(result.current.ids).toEqual(['g', 'c', 'e']);
    act(() => result.current.clear());
    expect(result.current.ids).toEqual([]);
  });

  it('keeps its actions across changes', () => {
    const { result } = setup();
    const { select, toggle } = result.current;
    act(() => result.current.select(['c']));
    expect(result.current.select).toBe(select);
    expect(result.current.toggle).toBe(toggle);
  });
});
