// @vitest-environment happy-dom
import { DEFAULT_LABELS, stepLabel } from '@drawsmith/dom/edit';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { doc, withStore } from './test-root';
import { useCommands } from './use-command';
import { useHistory } from './use-history';

afterEach(cleanup);

/* The two flips as a menu or a palette offers them: one command, two
   ways, named and turned on and off as the store would run them. */

const CALLS = [
  { name: 'flip', args: { axis: 'h' } },
  { name: 'flip', args: { axis: 'v' } },
];

const PICTURE = doc({
  nodes: [
    { id: 'a', label: 'A', shape: 'delay', x: 0, y: 0, w: 120, h: 60 },
    { id: 'b', label: 'B', x: 300, y: 100, w: 120, h: 60 },
    { id: 'bar', x: 0, y: 300, w: 120, h: 8, shape: 'bar' },
  ],
  edges: [{ id: 'e', from: 'a', to: 'b' }],
});

describe('flip as a control sees it', () => {
  it('is named Flip, on for nodes, and each press is one named step', () => {
    const { store, wrapper } = withStore(PICTURE);
    act(() => store.select(['a', 'b']));
    const { result } = renderHook(
      () => ({ values: useCommands(CALLS), history: useHistory() }),
      { wrapper }
    );
    expect(result.current.values.map(v => [v.label, v.enabled])).toEqual([
      ['Flip', true],
      ['Flip', true],
    ]);
    act(() => result.current.values[0]?.run());
    expect(store.getState().doc.nodes[0]).toMatchObject({ flipX: true });
    expect(result.current.history.undoCount).toBe(1);
    const step = result.current.history.undoSteps[0];
    expect(step && stepLabel(step.name, DEFAULT_LABELS)).toBe(
      'Flipped 2 elements'
    );
    act(() => result.current.values[1]?.run());
    expect(result.current.history.undoCount).toBe(2);
  });

  it('is off for a line alone and for a bar alone, which gets no flip', () => {
    const { store, wrapper } = withStore(PICTURE);
    act(() => store.select(['e']));
    const { result } = renderHook(() => useCommands(CALLS), { wrapper });
    expect(result.current.map(v => v.enabled)).toEqual([false, false]);
    act(() => store.select(['bar']));
    expect(result.current.map(v => v.enabled)).toEqual([false, false]);
  });

  it('is off while turning is switched off', () => {
    const { store, wrapper } = withStore(PICTURE, {
      abilities: { rotate: false },
    });
    act(() => store.select(['a']));
    const { result } = renderHook(() => useCommands(CALLS), { wrapper });
    expect(result.current.map(v => v.enabled)).toEqual([false, false]);
  });
});
