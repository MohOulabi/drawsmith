// @vitest-environment happy-dom

import { patch } from '@drawsmith/core/edit';
import type { ElementListItem } from '@drawsmith/dom/edit';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { doc, withStore } from './test-root';
import { useElementList } from './use-element-list';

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
    { id: 'inner', group: 'outer', label: 'Inner' },
  ],
});

/** The tree as nested ids. */
function shape(items: readonly ElementListItem[]): unknown[] {
  return items.map(i => (i.children.length ? [i.id, shape(i.children)] : i.id));
}

function setup() {
  const { store, wrapper } = withStore(D);
  const { result } = renderHook(() => useElementList(), { wrapper });
  return { store, result };
}

describe('useElementList', () => {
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

  it('says which groups are drawn as frames', () => {
    const { store, wrapper } = withStore(
      doc({
        nodes: [
          { id: 'a', group: 'drawn' },
          { id: 'b', group: 'plain' },
        ],
        groups: [{ id: 'drawn' }, { id: 'plain', frame: false }],
      })
    );
    const { result } = renderHook(() => useElementList(), { wrapper });
    const [drawn, plain, a] = result.current.items;
    expect(drawn).toMatchObject({ id: 'drawn', frame: true });
    expect(plain).toMatchObject({ id: 'plain', frame: false });
    expect(drawn?.children[0]).toMatchObject({ id: 'a', frame: false });
    const before = result.current.items[0];
    act(() => {
      store.apply([{ op: 'update', id: 'drawn', set: { frame: false } }]);
    });
    expect(result.current.items[0]).not.toBe(before);
    expect(result.current.items[0]?.frame).toBe(false);
    expect(a).toBeUndefined();
  });

  it('reorders and moves rows', () => {
    const { result, store } = setup();
    act(() => {
      result.current.reorder('f', 'b');
    });
    expect(shape(result.current.items).slice(-2)).toEqual(['f', 'b']);
    act(() => {
      result.current.reorderByOne('e1', 'up');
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
      result.current.setLocked('b');
    });
    expect(result.current.items[4]?.locked).toBe(true);
    act(() => {
      result.current.setLocked('b');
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

  it("names an unlabelled edge by its ends, in the editor's words", () => {
    const { result } = setup();
    const e2 = result.current.items[3];
    expect(e2).toMatchObject({
      id: 'e2',
      name: 'B to Named C',
      ownName: false,
    });
    const { wrapper } = withStore(D, {
      labels: { lineName: (from, to) => `${from} → ${to}` },
    });
    const other = renderHook(() => useElementList(), { wrapper });
    expect(other.result.current.items[3]?.name).toBe('B → Named C');
  });

  it("says whether a name is the element's own, and gives a node its shape", () => {
    const { result } = setup();
    const [outer, , e1, , b] = result.current.items;
    expect(outer?.children[1]).toMatchObject({ ownName: true, shape: 'rect' });
    expect(outer).toMatchObject({ ownName: false, shape: undefined });
    expect(e1).toMatchObject({ ownName: false, shape: undefined });
    expect(b).toMatchObject({ ownName: false, shape: 'rect' });
  });

  it('keeps every row that did not change, so rows compare by identity', () => {
    const { result, store } = setup();
    const before = result.current.items;
    act(() => {
      store.run(patch, { id: 'b', set: { label: 'Bee' } });
    });
    const after = result.current.items;
    expect(after).not.toBe(before);
    // The outer group, the hidden group and the edge that does not end at
    // b are the same objects; b and the edge named after it are not.
    expect(after[0]).toBe(before[0]);
    expect(after[1]).toBe(before[1]);
    expect(after[2]).toBe(before[2]);
    expect(after[3]).not.toBe(before[3]);
    expect(after[3]?.name).toBe('Bee to Named C');
    expect(after[4]).not.toBe(before[4]);
    expect(after[5]).toBe(before[5]);
    act(() => store.select(['a']));
    const selected = result.current.items;
    // a sits in inner, in outer: those three change, the rest stay.
    expect(selected[0]).not.toBe(after[0]);
    expect(selected[0]?.children[1]).toBe(after[0]?.children[1]);
    expect(selected[1]).toBe(after[1]);
    expect(selected[4]).toBe(after[4]);
  });
});

describe('useElementList and backdrops', () => {
  it('lists backdrops first, back to front as they are painted', () => {
    const { store, result } = setup();
    act(() => {
      store.run(patch, { id: 'f', set: { backdrop: true } });
      store.run(patch, { id: 'c', set: { backdrop: true } });
    });
    expect(shape(result.current.items)).toEqual([
      'f',
      ['outer', ['c', ['inner', ['a']]]],
      ['side', ['d']],
      'e1',
      'e2',
      'b',
    ]);
    const f = result.current.items[0];
    expect(f).toMatchObject({ id: 'f', backdrop: true });
    expect(result.current.items.at(-1)).toMatchObject({ backdrop: false });
  });

  it('sends a node behind the lines and back, one undo step each', () => {
    const { store, result } = setup();
    act(() => {
      result.current.setBackdrop('b');
    });
    expect(store.getState().doc.nodes.find(n => n.id === 'b')?.backdrop).toBe(
      true
    );
    act(() => {
      result.current.setBackdrop('b', false);
    });
    expect(
      store.getState().doc.nodes.find(n => n.id === 'b')?.backdrop
    ).toBeUndefined();
    act(() => {
      store.undo();
    });
    expect(result.current.items[0]).toMatchObject({ id: 'b', backdrop: true });
  });
});

describe('useElementList and stacks', () => {
  /* A board stacking two columns across, a column with a backdrop and a
     loose node beside the board. */
  const BOARD = doc({
    nodes: [
      { id: 'a', label: 'A', group: 'todo' },
      { id: 'b', label: 'B', group: 'todo' },
      { id: 'x', label: 'X', group: 'done' },
      { id: 'bg', label: 'Back', group: 'todo', backdrop: true },
      { id: 'c', label: 'C', group: 'todo' },
      { id: 'loose', label: 'Loose' },
    ],
    edges: [],
    groups: [
      {
        id: 'board',
        name: 'Board',
        frame: false,
        layout: { name: 'stack', axis: 'across' },
      },
      { id: 'todo', label: 'To do', group: 'board', layout: { name: 'stack' } },
      { id: 'done', label: 'Done', group: 'board', layout: { name: 'stack' } },
    ],
  });

  it("lists a stack's members first member first, its backdrops after", () => {
    const { wrapper } = withStore(BOARD);
    const { result } = renderHook(() => useElementList(), { wrapper });
    expect(shape(result.current.items)).toEqual([
      [
        'board',
        [
          ['todo', ['a', 'b', 'c', 'bg']],
          ['done', ['x']],
        ],
      ],
      'loose',
    ]);
    const board = result.current.items[0];
    expect(board?.stack).toBe(true);
    expect(board?.children[0]?.stack).toBe(true);
    expect(result.current.items[1]?.stack).toBe(false);
  });

  it('lists what an unnamed stack that is not drawn holds in its place', () => {
    const plain = (BOARD.groups ?? []).map(g =>
      g.id === 'board' ? { ...g, name: undefined } : g
    );
    const { wrapper } = withStore({ ...BOARD, groups: plain });
    const { result } = renderHook(() => useElementList(), { wrapper });
    // Back to front, as the top level is listed, so a panel showing the
    // front first reads the columns in turn.
    expect(shape(result.current.items)).toEqual([
      ['done', ['x']],
      ['todo', ['a', 'b', 'c', 'bg']],
      'loose',
    ]);
  });

  it('moves a member one turn among its stack, never past its ends', () => {
    const { store, wrapper } = withStore(BOARD);
    const { result } = renderHook(() => useElementList(), { wrapper });
    const todo = () =>
      store
        .getState()
        .doc.nodes.filter(n => n.group === 'todo' && !n.backdrop)
        .map(n => n.id);
    act(() => {
      result.current.reorderByOne('b', 'up');
    });
    // Past x and the backdrop, which are not members of this column.
    expect(todo()).toEqual(['a', 'c', 'b']);
    act(() => {
      result.current.reorderByOne('b', 'up');
    });
    expect(todo()).toEqual(['a', 'c', 'b']);
    act(() => {
      result.current.reorderByOne('a', 'down');
    });
    expect(todo()).toEqual(['a', 'c', 'b']);
    act(() => {
      result.current.reorderByOne('b', 'down');
    });
    expect(todo()).toEqual(['a', 'b', 'c']);
  });
});
