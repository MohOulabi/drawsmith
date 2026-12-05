// @vitest-environment happy-dom
import { createDiagramStore } from '@drawsmith/core/edit';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { doc, withStore } from './test-root';
import { useRows } from './use-rows';

afterEach(cleanup);

const ER = doc({
  kind: 'er',
  nodes: [
    {
      id: 'orders',
      label: 'Orders',

      x: 0,
      y: 0,
      compartments: [['PK\tid\tbigint', '\tuser_id\tbigint', '\tnote\ttext']],
    },
    {
      id: 'padded',
      label: 'Padded',

      x: 300,
      y: 0,
      compartments: [['PK  id     bigint', '    email  text']],
    },
    {
      id: 'kept',
      label: 'Kept',

      x: 600,
      y: 0,
      locked: true,
      compartments: [['PK\tid\tbigint']],
    },
    { id: 'plain', x: 0, y: 300 },
  ],
});

const CLASS = doc({
  kind: 'class',
  nodes: [
    {
      id: 'User',
      label: 'User',

      x: 0,
      y: 0,
      compartments: [['-name: String', '+age: int'], ['+login(): void']],
    },
  ],
});

function setup(d = ER, props = {}) {
  const { store, wrapper } = withStore(d, props);
  const { result } = renderHook(() => useRows(), { wrapper });
  return { store, result };
}

const rowsOf = (
  store: ReturnType<typeof setup>['store'],
  id: string
): readonly (readonly string[])[] | undefined =>
  store.getState().doc.nodes.find(n => n.id === id)?.compartments;

describe('useRows', () => {
  it('says nothing unless one node with compartments is selected', () => {
    const { result, store } = setup();
    expect(result.current.id).toBeNull();
    expect(result.current.compartments).toEqual([]);
    act(() => store.select(['plain']));
    expect(result.current.id).toBeNull();
    act(() => store.select(['orders', 'padded']));
    expect(result.current.id).toBeNull();
    act(() => store.select(['orders']));
    expect(result.current.id).toBe('orders');
  });

  it('reads each compartment as cells, with the rows as stored', () => {
    const { result, store } = setup();
    act(() => store.select(['orders']));
    const [part] = result.current.compartments;
    expect(part?.form).toBe('table');
    expect(part?.columns).toEqual(['key', 'name', 'type', 'comment']);
    expect(part?.cells[1]).toEqual(['', 'user_id', 'bigint', '']);
    expect(part?.rows[0]).toBe('PK\tid\tbigint');
    expect(result.current.enabled).toBe(true);
  });

  it('sets one cell as one undo step, and undo gives it back', () => {
    const { result, store } = setup();
    act(() => store.select(['orders']));
    act(() =>
      result.current.setCell({ compartment: 0, row: 1, column: 2 }, 'int')
    );
    expect(rowsOf(store, 'orders')?.[0]?.[1]).toBe('\tuser_id\tint');
    expect(result.current.compartments[0]?.cells[1]?.[2]).toBe('int');
    act(() => store.undo());
    expect(rowsOf(store, 'orders')?.[0]?.[1]).toBe('\tuser_id\tbigint');
  });

  it('empties a middle cell and keeps the cells after it in place', () => {
    const { result, store } = setup();
    act(() => store.select(['orders']));
    act(() =>
      result.current.setCell({ compartment: 0, row: 0, column: 1 }, '')
    );
    expect(result.current.compartments[0]?.cells[0]).toEqual([
      'PK',
      '',
      'bigint',
      '',
    ]);
  });

  it('gives a key, and writes an older padded table in tab form', () => {
    const { result, store } = setup();
    act(() => store.select(['padded']));
    act(() =>
      result.current.setCell({ compartment: 0, row: 1, column: 0 }, 'FK')
    );
    expect(rowsOf(store, 'padded')).toEqual([
      ['PK\tid\tbigint', 'FK\temail\ttext'],
    ]);
  });

  it('adds, moves and removes rows, each one undo step', () => {
    const { result, store } = setup();
    act(() => store.select(['orders']));
    const steps = store.getState().history.undo.length;
    act(() => result.current.add({ compartment: 0, row: 0 }));
    expect(result.current.compartments[0]?.rows).toHaveLength(4);
    expect(result.current.compartments[0]?.cells[1]).toEqual(['', '', '', '']);
    act(() => result.current.remove({ compartment: 0, row: 1 }));
    act(() => result.current.move({ compartment: 0, row: 2 }, 'before'));
    expect(rowsOf(store, 'orders')?.[0]).toEqual([
      'PK\tid\tbigint',
      '\tnote\ttext',
      '\tuser_id\tbigint',
    ]);
    act(() => result.current.move({ compartment: 0, row: 0 }, { index: 2 }));
    expect(rowsOf(store, 'orders')?.[0]?.[2]).toBe('PK\tid\tbigint');
    expect(store.getState().history.undo.length).toBe(steps + 4);
  });

  it('adds a row at the top and starts a new compartment', () => {
    const { result, store } = setup();
    act(() => store.select(['orders']));
    act(() => result.current.add({ compartment: 0, row: -1 }));
    expect(rowsOf(store, 'orders')?.[0]?.[0]).toBe('\t');
    act(() => result.current.add({ compartment: 1, row: -1 }));
    expect(result.current.compartments).toHaveLength(2);
  });

  it('moves a member across into the next compartment', () => {
    const { result, store } = setup(CLASS);
    act(() => store.select(['User']));
    act(() => result.current.move({ compartment: 0, row: 1 }, 'after'));
    expect(rowsOf(store, 'User')).toEqual([
      ['-name: String'],
      ['+age: int', '+login(): void'],
    ]);
  });

  it('reads a class member as one cell', () => {
    const { result, store } = setup(CLASS);
    act(() => store.select(['User']));
    expect(result.current.compartments[0]?.form).toBe('list');
    act(() =>
      result.current.setCell({ compartment: 0, row: 0 }, '#name: String')
    );
    expect(rowsOf(store, 'User')?.[0]?.[0]).toBe('#name: String');
  });

  it('sets and takes away the stereotype', () => {
    const { result, store } = setup(CLASS);
    act(() => store.select(['User']));
    act(() => result.current.setStereotype(' interface '));
    expect(result.current.stereotype).toBe('interface');
    act(() => result.current.setStereotype(''));
    expect(store.getState().doc.nodes[0]?.stereotype).toBeUndefined();
  });

  it('selects a row, and lets it go when the node is no longer selected', () => {
    const { result, store } = setup();
    act(() => store.select(['orders']));
    expect(result.current.selected).toBeNull();
    act(() => result.current.select({ compartment: 0, row: 1, column: 2 }));
    expect(result.current.selected).toEqual({
      id: 'orders',
      compartment: 0,
      row: 1,
      column: 2,
    });
    act(() => result.current.select(null));
    expect(result.current.selected).toBeNull();
    act(() => result.current.select({ compartment: 0, row: 0 }));
    act(() => store.select(['padded']));
    expect(result.current.selected).toBeNull();
  });

  it('changes nothing in a locked node', () => {
    const { result, store } = setup();
    act(() => store.select(['kept']));
    expect(result.current.enabled).toBe(false);
    const before = store.getState().doc;
    act(() => result.current.setCell({ compartment: 0, row: 0 }, 'FK'));
    act(() => result.current.add({ compartment: 0, row: 0 }));
    act(() => result.current.remove({ compartment: 0, row: 0 }));
    expect(store.getState().doc).toBe(before);
  });

  it('changes nothing while text editing is off', () => {
    const { result, store } = setup(ER, {
      abilities: { editText: false },
    });
    act(() => store.select(['orders']));
    expect(result.current.enabled).toBe(false);
    const before = store.getState().doc;
    act(() => result.current.setCell({ compartment: 0, row: 0 }, 'FK'));
    act(() => result.current.move({ compartment: 0, row: 0 }, 'after'));
    expect(store.getState().doc).toBe(before);
  });

  it('keeps the selected row of one store from another', () => {
    const one = setup();
    const other = createDiagramStore({ doc: ER });
    const { wrapper } = withStore(ER);
    const two = renderHook(() => useRows(), { wrapper });
    act(() => one.store.select(['orders']));
    act(() => one.result.current.select({ compartment: 0, row: 1 }));
    expect(two.result.current.selected).toBeNull();
    expect(other.getState().selection).toEqual([]);
  });
});
