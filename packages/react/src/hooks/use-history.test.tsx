// @vitest-environment happy-dom
import { addNode } from '@drawsmith/core/edit';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { row, withStore } from './test-root';
import { useHistory } from './use-history';

afterEach(cleanup);

describe('useHistory', () => {
  it('says what can be undone and redone, and does it', () => {
    const { store, wrapper } = withStore(row(1));
    const { result } = renderHook(() => useHistory(), { wrapper });
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(false);
    expect(result.current.undo()).toBe(false);

    act(() => {
      store.run(addNode, {});
    });
    expect(result.current.canUndo).toBe(true);
    act(() => {
      expect(result.current.undo()).toBe(true);
    });
    expect(store.getState().doc.nodes).toHaveLength(1);
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(true);
    act(() => {
      expect(result.current.redo()).toBe(true);
    });
    expect(store.getState().doc.nodes).toHaveLength(2);
    expect(result.current.canRedo).toBe(false);
  });

  it('keeps its value while undo and redo stay as they were', () => {
    const { store, wrapper } = withStore(row(1));
    const { result } = renderHook(() => useHistory(), { wrapper });
    act(() => {
      store.run(addNode, {});
    });
    const before = result.current;
    act(() => {
      store.run(addNode, {});
    });
    act(() => store.select(['n0']));
    expect(result.current).toBe(before);
  });
});
