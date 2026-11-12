// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { doc, withStore } from './test-root';
import { type LayerItem, useLayers } from './use-layers';

afterEach(cleanup);

/* Two top-level groups, one nested in the other, nodes in and out of them,
   and two edges. */
const D = doc({
  nodes: [
    { id: 'a', label: 'A', group: 'inner' },
    { id: 'b', label: 'B' },
    { id: 'c', label: 'C', group: 'outer', name: 'Named C' },
    { id: 'd', label: 'D', group: 'side', hidden: true },
    { id: 'f' },
  ],
  edges: [
    { id: 'e1', from: 'a', to: 'b', label: 'go' },
    { id: 'e2', from: 'b', to: 'c', locked: true },
  ],
  groups: [
    { id: 'outer', label: 'Outer' },
    { id: 'side' },
    { id: 'inner', parent: 'outer', label: 'Inner' },
  ],
});

/** The tree as nested ids. */
function shape(items: readonly LayerItem[]): unknown[] {
  return items.map(i => (i.children.length ? [i.id, shape(i.children)] : i.id));
}

function setup() {
  const { store, wrapper } = withStore(D);
  const { result } = renderHook(() => useLayers(), { wrapper });
  return { store, result };
}

describe('useLayers', () => {
  it('lists the elements as a tree in paint order', () => {
    const { result } = setup();
    expect(shape(result.current.items)).toEqual([
      ['outer', [['inner', ['a']], 'c']],
      ['side', ['d']],
      'e1',
      'e2',
      'b',
      'f',
    ]);
  });

  it('gives each row its name, kind and flags', () => {
    const { result, store } = setup();
    act(() => store.select(['e1']));
    const [outer, side, e1, e2, b, f] = result.current.items;
    expect(outer).toMatchObject({ kind: 'group', name: 'Outer' });
    expect(outer?.children[1]).toMatchObject({
      id: 'c',
      name: 'Named C',
      label: 'C',
    });
    expect(side?.children[0]).toMatchObject({ id: 'd', hidden: true });
    expect(side?.name).toBe('side');
    expect(e1).toMatchObject({ kind: 'edge', name: 'go', selected: true });
    expect(e2).toMatchObject({ locked: true, selected: false });
    expect(b).toMatchObject({ kind: 'node', name: 'B', hidden: false });
    expect(f).toMatchObject({ name: 'f', label: undefined });
  });

  it('reorders and moves rows', () => {
    const { result, store } = setup();
    act(() => {
      result.current.reorder('f', 'b');
    });
    expect(shape(result.current.items).slice(-2)).toEqual(['f', 'b']);
    act(() => {
      result.current.move('e1', 'up');
    });
    expect(store.getState().doc.edges.map(e => e.id)).toEqual(['e2', 'e1']);
    act(() => {
      result.current.moveGroup('side', 'a');
    });
    expect(store.getState().doc.nodes.map(n => n.id)).toEqual([
      'd',
      'a',
      'f',
      'b',
      'c',
    ]);
  });

  it('hides, locks and renames', () => {
    const { result, store } = setup();
    act(() => {
      result.current.setHidden('b');
    });
    expect(result.current.items[4]?.hidden).toBe(true);
    act(() => {
      result.current.setHidden('b', false);
    });
    expect(result.current.items[4]?.hidden).toBe(false);
    act(() => {
      result.current.setLocked('b', true);
    });
    expect(result.current.items[4]?.locked).toBe(true);
    act(() => {
      result.current.setLocked('b', false);
    });
    expect(store.getState().doc.nodes[1]).toEqual({ id: 'b', label: 'B' });
    act(() => {
      result.current.rename('b', '  Start  ');
    });
    expect(result.current.items[4]?.name).toBe('Start');
    // The label, which is drawn, is left alone.
    expect(result.current.items[4]?.label).toBe('B');
    act(() => {
      result.current.rename('b', '');
    });
    expect(result.current.items[4]?.name).toBe('B');
    expect(store.getState().doc.nodes[1]).toEqual({ id: 'b', label: 'B' });
  });

  it('groups and ungroups, each one undo step', () => {
    const { result, store } = setup();
    act(() => {
      result.current.group(['b', 'f']);
    });
    const made = store.getState().selection[0] as string;
    expect(shape(result.current.items)).toContainEqual([made, ['b', 'f']]);
    act(() => {
      result.current.ungroup(made);
    });
    expect(shape(result.current.items).slice(-2)).toEqual(['b', 'f']);
    act(() => {
      store.undo();
      store.undo();
    });
    expect(JSON.stringify(store.getState().doc)).toBe(JSON.stringify(D));
  });

  it('selects a row, entering its group, and toggles rows', () => {
    const { result, store } = setup();
    act(() => result.current.select('a'));
    expect(store.getState().selection).toEqual(['a']);
    expect(store.getState().entered).toBe('inner');
    expect(result.current.items[0]?.children[0]?.children[0]?.selected).toBe(
      true
    );
    act(() => result.current.select('b'));
    expect(store.getState().entered).toBeNull();
    act(() => result.current.select('f', { toggle: true }));
    expect(store.getState().selection).toEqual(['b', 'f']);
    act(() => result.current.select('b', { toggle: true }));
    expect(store.getState().selection).toEqual(['f']);
  });

  it('keeps the same tree when nothing it shows changed', () => {
    const { result, store } = setup();
    const before = result.current.items;
    act(() => {
      store.apply([]);
    });
    expect(result.current.items).toBe(before);
  });
});
