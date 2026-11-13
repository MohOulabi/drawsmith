// @vitest-environment happy-dom
import { addNode, createDiagramStore, relabel } from '@drawsmith/core/edit';
import { act, cleanup, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { EditorRoot } from '../parts/root';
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

  it('lists the steps both ways and goes to one in one change', () => {
    const { store, wrapper } = withStore(row(2));
    const { result } = renderHook(() => useHistory(), { wrapper });
    act(() => {
      store.run(relabel, { id: 'n0', label: 'A' });
      store.run(relabel, { id: 'n0', label: 'B' });
      store.run(relabel, { id: 'n0', label: 'C' });
    });
    expect(result.current.undoCount).toBe(3);
    const [, , first] = result.current.undoSteps;
    expect(first?.name).toMatchObject({ command: 'relabel', value: 'A' });
    let told = 0;
    store.subscribe(() => told++);
    act(() => {
      expect(result.current.goTo(first?.id ?? -1)).toBe(true);
    });
    expect(told).toBe(1);
    expect(store.getState().doc.nodes[0]?.label).toBe('A');
    expect(result.current.undoSteps).toEqual([first]);
    expect(result.current.redoCount).toBe(2);
    expect(result.current.redoSteps.map(s => s.name.value)).toEqual(['B', 'C']);
    expect(result.current.dropped).toBe(0);
  });

  it('re-renders a reader of canUndo or of the counts only when they change', () => {
    const store = createDiagramStore({ doc: row(2), historyLimit: 2 });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <EditorRoot store={store}>{children}</EditorRoot>
    );
    let flags = 0;
    let counts = 0;
    let steps = 0;
    renderHook(
      () => {
        flags++;
        return useHistory().canUndo;
      },
      { wrapper }
    );
    renderHook(
      () => {
        counts++;
        const h = useHistory();
        return h.undoCount + h.redoCount;
      },
      { wrapper }
    );
    renderHook(
      () => {
        steps++;
        return useHistory().undoSteps;
      },
      { wrapper }
    );
    const label = (l: string) =>
      act(() => {
        store.run(relabel, { id: 'n0', label: l });
      });
    label('a');
    label('b');
    expect([flags, counts, steps]).toEqual([2, 3, 3]);
    label('c');
    label('d');
    expect([flags, counts, steps]).toEqual([2, 3, 5]);
    expect(store.getState().history.dropped).toBe(2);
  });
});
