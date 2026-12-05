import { describe, expect, it } from 'vitest';

import { addRow, moveRow, removeRow, setRow } from '../commands/document';
import { deleteElements } from '../commands/elements';
import { doc } from '../commands/test-commands';
import type { RowRef } from '../model/rows';
import type { SelectionEvent } from './store';
import { createDiagramStore } from './store';

const TABLE = doc({
  kind: 'er',
  nodes: [
    {
      id: 't',
      label: 'Orders',
      compartments: [['PK\tid\tbigint', '\temail\ttext', '\tnote']],
    },
    { id: 'u', label: 'Users', compartments: [['PK\tid\tbigint']] },
  ],
});

const ROW: RowRef = { id: 't', compartment: 0, row: 1 };

describe('the selected row', () => {
  it('starts as none, and is set with the selection of its one node', () => {
    const store = createDiagramStore({ doc: TABLE });
    expect(store.getState().row).toBeNull();
    store.select(['t'], { row: { ...ROW, column: 1 } });
    expect(store.getState().row).toEqual({ ...ROW, column: 1 });
    store.select(['t']);
    expect(store.getState().row).toBeNull();
  });

  it('is kept only for exactly its node and a row it has', () => {
    const store = createDiagramStore({ doc: TABLE });
    store.select(['t', 'u'], { row: ROW });
    expect(store.getState().row).toBeNull();
    store.select(['u'], { row: ROW });
    expect(store.getState().row).toBeNull();
    store.select(['t'], { row: { ...ROW, row: 7 } });
    expect(store.getState().row).toBeNull();
    store.select(['t'], { row: { ...ROW, column: 9 } });
    expect(store.getState().row).toEqual(ROW);
  });

  it('goes with any other select', () => {
    const store = createDiagramStore({ doc: TABLE });
    store.select(['t'], { row: ROW });
    store.selectUnit('u');
    expect(store.getState().row).toBeNull();
    store.select(['t'], { row: ROW });
    store.clearSelection();
    expect(store.getState().row).toBeNull();
    store.select(['t'], { row: ROW });
    store.load(TABLE);
    expect(store.getState().row).toBeNull();
  });

  it('is told with the selection, and only when it changes', () => {
    const store = createDiagramStore({ doc: TABLE });
    const heard: SelectionEvent[] = [];
    store.onSelectionChange(e => heard.push(e));
    store.select(['t']);
    store.select(['t'], { row: ROW });
    store.select(['t'], { row: { ...ROW } });
    store.select(['t'], { row: { ...ROW, column: 2 } });
    expect(heard.map(e => e.row)).toEqual([null, ROW, { ...ROW, column: 2 }]);
  });

  it('goes when its node or its row goes', () => {
    const store = createDiagramStore({ doc: TABLE });
    store.select(['t'], { row: { id: 't', compartment: 0, row: 2 } });
    store.apply([
      {
        op: 'update',
        id: 't',
        set: { compartments: [['PK\tid\tbigint']] },
      },
    ]);
    expect(store.getState().row).toBeNull();
    store.select(['t'], { row: { id: 't', compartment: 0, row: 0 } });
    store.run(deleteElements, { ids: ['t'] });
    expect(store.getState().row).toBeNull();
  });

  it('is what a command acts on, and where it says the row is after', () => {
    const store = createDiagramStore({ doc: TABLE });
    store.select(['t'], { row: ROW });
    store.run(moveRow, { dir: 'before' });
    expect(store.getState().row).toEqual({ id: 't', compartment: 0, row: 0 });
    store.run(addRow, { copy: true });
    expect(store.getState().row).toEqual({ id: 't', compartment: 0, row: 1 });
    store.run(removeRow, {});
    expect(store.getState().row).toEqual({ id: 't', compartment: 0, row: 1 });
    store.run(setRow, { cells: ['UK', 'id', 'uuid'] });
    expect(store.getState().row).toEqual({ id: 't', compartment: 0, row: 1 });
    expect(store.getState().doc.nodes[0]?.compartments?.[0]).toEqual([
      '\temail\ttext',
      'UK\tid\tuuid',
      '\tnote',
    ]);
  });

  it('is put back by undo and redo, after a move too', () => {
    const store = createDiagramStore({ doc: TABLE });
    store.select(['t'], { row: { ...ROW, column: 1 } });
    store.run(moveRow, { dir: 'after' });
    const moved = { id: 't', compartment: 0, row: 2, column: 1 };
    expect(store.getState().row).toEqual(moved);
    store.undo();
    expect(store.getState().row).toEqual({ ...ROW, column: 1 });
    expect(store.getState().doc).toEqual(TABLE);
    store.redo();
    expect(store.getState().row).toEqual(moved);
    store.select(['t'], { row: { id: 't', compartment: 0, row: 0 } });
    store.run(removeRow, { count: 3 });
    expect(store.getState().row).toBeNull();
    store.undo();
    expect(store.getState().row).toEqual({ id: 't', compartment: 0, row: 0 });
  });

  it('is put back when a gesture is cancelled, and kept through one', () => {
    const store = createDiagramStore({ doc: TABLE });
    store.select(['t'], { row: ROW });
    const gesture = store.gesture();
    gesture.run(moveRow, { dir: 'after' });
    expect(store.getState().row).toEqual({ id: 't', compartment: 0, row: 2 });
    gesture.cancel();
    expect(store.getState().row).toEqual(ROW);
    const again = store.gesture();
    again.run(moveRow, { dir: 'before' });
    again.commit();
    expect(store.getState().row).toEqual({ id: 't', compartment: 0, row: 0 });
    store.undo();
    expect(store.getState().row).toEqual(ROW);
  });

  it('is not shared by two stores of one document', () => {
    const one = createDiagramStore({ doc: TABLE });
    const two = createDiagramStore({ doc: TABLE });
    one.select(['t'], { row: ROW });
    expect(two.getState().row).toBeNull();
    two.run(moveRow, { id: 't', compartment: 0, row: 0, dir: 'after' });
    expect(one.getState().row).toEqual(ROW);
    expect(two.getState().row).toBeNull();
  });

  it('is not an undo step of its own', () => {
    const store = createDiagramStore({ doc: TABLE });
    store.select(['t'], { row: ROW });
    expect(store.getState().canUndo).toBe(false);
  });
});
