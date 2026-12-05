import { describe, expect, it } from 'vitest';

import { readRows } from '../model/rows';
import type { DiagramDoc } from '../model/types';
import { createDiagramStore } from '../store/store';
import { addRow, moveRow, removeRow, setRow } from './document';
import { patch } from './elements';
import { doc, pure, undoable } from './test-commands';

const TABLE = doc({
  kind: 'er',
  nodes: [
    {
      id: 't',
      label: 'Orders',
      h: 100,
      compartments: [
        ['PK\tid\tbigint', '\temail\ttext', 'FK\tuser_id\tbigint'],
      ],
    },
  ],
});

const PADDED = doc({
  kind: 'er',
  nodes: [
    {
      id: 't',
      label: 'Orders',
      compartments: [['PK  id     bigint', '    email  text']],
    },
  ],
});

const CLASS = doc({
  kind: 'class',
  nodes: [
    {
      id: 'c',
      label: 'Order',
      compartments: [['+id: int', '-total: float'], ['+save()']],
    },
  ],
});

function rowsOf(d: DiagramDoc, at = 0): readonly string[] | undefined {
  return d.nodes[0]?.compartments?.[at];
}

describe('setRow', () => {
  it('writes the text as given', () => {
    const r = pure(TABLE, setRow, {
      id: 't',
      compartment: 0,
      row: 1,
      text: 'UK\temail\tvarchar',
    });
    expect(rowsOf(r.doc)?.[1]).toBe('UK\temail\tvarchar');
    expect(r.row).toBeUndefined();
  });

  it('writes cells in tab form, changing only that row', () => {
    const r = pure(TABLE, setRow, {
      id: 't',
      compartment: 0,
      row: 1,
      cells: ['', 'e mail  address', '', 'the  login'],
    });
    expect(rowsOf(r.doc)).toEqual([
      'PK\tid\tbigint',
      '\te mail  address\t\tthe  login',
      'FK\tuser_id\tbigint',
    ]);
  });

  it('writes a compartment in the older space form again in tab form', () => {
    const r = pure(PADDED, setRow, {
      id: 't',
      compartment: 0,
      row: 0,
      cells: ['PK', 'id', 'uuid'],
    });
    expect(rowsOf(r.doc)).toEqual(['PK\tid\tuuid', '\temail\ttext']);
  });

  it('keeps an empty middle cell, and the columns after it', () => {
    const r = pure(TABLE, setRow, {
      id: 't',
      compartment: 0,
      row: 0,
      cells: ['PK', 'id', '', 'the key'],
    });
    const read = readRows(rowsOf(r.doc) ?? [], 'er');
    expect(read.cells[0]).toEqual(['PK', 'id', '', 'the key']);
    expect(read.cells[1]).toEqual(['', 'email', 'text', '']);
  });

  it('keeps a list a list, and makes it a table when a cell says so', () => {
    const member = pure(CLASS, setRow, {
      id: 'c',
      compartment: 0,
      row: 1,
      cells: ['-total:  double'],
    });
    expect(rowsOf(member.doc)).toEqual(['+id: int', '-total: double']);
    const entity = doc({
      kind: 'er',
      nodes: [{ id: 't', label: 'T', compartments: [['id', 'name']] }],
    });
    const named = pure(entity, setRow, {
      id: 't',
      compartment: 0,
      row: 1,
      cells: ['', 'name', 'text'],
    });
    expect(rowsOf(named.doc)).toEqual(['\tid', '\tname\ttext']);
  });

  it('acts on the selected row when no row is named', () => {
    const r = pure(
      TABLE,
      setRow,
      { cells: ['UK', 'email', 'text'] },
      { selection: ['t'], row: { id: 't', compartment: 0, row: 1 } }
    );
    expect(rowsOf(r.doc)?.[1]).toBe('UK\temail\ttext');
    expect(
      pure(TABLE, setRow, { text: 'x' }, { selection: ['t'] }).ops
    ).toEqual([]);
  });

  it('gives nothing when the row is the same or not there', () => {
    expect(
      pure(TABLE, setRow, {
        id: 't',
        compartment: 0,
        row: 0,
        text: 'PK\tid\tbigint',
      }).ops
    ).toEqual([]);
    expect(
      pure(TABLE, setRow, { id: 't', compartment: 0, row: 9, text: 'x' }).ops
    ).toEqual([]);
    expect(
      pure(TABLE, setRow, { id: 't', compartment: 3, row: 0, text: 'x' }).ops
    ).toEqual([]);
  });
});

describe('addRow', () => {
  it('adds an empty row after the one named, and selects it', () => {
    const r = pure(TABLE, addRow, { id: 't', compartment: 0, row: 0 });
    expect(rowsOf(r.doc)?.[1]).toBe('');
    expect(r.row).toEqual({ id: 't', compartment: 0, row: 1 });
  });

  it('adds at the top with -1 and at the end with no row', () => {
    const top = pure(TABLE, addRow, {
      id: 't',
      compartment: 0,
      row: -1,
      cells: ['', 'created_at', 'timestamp'],
    });
    expect(rowsOf(top.doc)?.[0]).toBe('\tcreated_at\ttimestamp');
    const end = pure(TABLE, addRow, { id: 't', compartment: 0, text: 'x\t' });
    expect(rowsOf(end.doc)?.[3]).toBe('x\t');
    expect(end.row).toEqual({ id: 't', compartment: 0, row: 3 });
  });

  it('copies a row below itself', () => {
    const r = pure(TABLE, addRow, {
      id: 't',
      compartment: 0,
      row: 2,
      copy: true,
      text: 'not read',
    });
    expect(rowsOf(r.doc)?.slice(2)).toEqual([
      'FK\tuser_id\tbigint',
      'FK\tuser_id\tbigint',
    ]);
    expect(r.row).toEqual({ id: 't', compartment: 0, row: 3 });
  });

  it('adds below the selected row', () => {
    const r = pure(
      TABLE,
      addRow,
      { copy: true },
      { selection: ['t'], row: { id: 't', compartment: 0, row: 0, column: 2 } }
    );
    expect(rowsOf(r.doc)?.[1]).toBe('PK\tid\tbigint');
    expect(r.row).toEqual({ id: 't', compartment: 0, row: 1 });
  });

  it('makes a new compartment one past the last, and no further', () => {
    const r = pure(CLASS, addRow, {
      id: 'c',
      compartment: 2,
      cells: ['+name: String'],
    });
    expect(r.doc.nodes[0]?.compartments?.[2]).toEqual(['+name: String']);
    expect(
      pure(CLASS, addRow, { id: 'c', compartment: 4, text: 'x' }).ops
    ).toEqual([]);
  });

  it('grows a node with a height by the row height', () => {
    const r = pure(TABLE, addRow, {
      id: 't',
      compartment: 0,
      row: 0,
      rowHeight: 20,
    });
    expect(r.doc.nodes[0]?.h).toBe(120);
  });
});

describe('removeRow', () => {
  it('removes a row and selects the one that took its place', () => {
    const r = pure(TABLE, removeRow, { id: 't', compartment: 0, row: 1 });
    expect(rowsOf(r.doc)).toEqual(['PK\tid\tbigint', 'FK\tuser_id\tbigint']);
    expect(r.row).toEqual({ id: 't', compartment: 0, row: 1 });
  });

  it('selects the row before at the end, and none when the box is empty', () => {
    const end = pure(TABLE, removeRow, { id: 't', compartment: 0, row: 2 });
    expect(end.row).toEqual({ id: 't', compartment: 0, row: 1 });
    const all = pure(TABLE, removeRow, {
      id: 't',
      compartment: 0,
      row: 0,
      count: 3,
    });
    expect(rowsOf(all.doc)).toEqual([]);
    expect(all.row).toBeNull();
  });

  it('removes a part with its last row, and selects the next part', () => {
    const r = pure(CLASS, removeRow, {
      id: 'c',
      compartment: 0,
      row: 0,
      count: 2,
    });
    expect(r.doc.nodes[0]?.compartments).toEqual([['+save()']]);
    expect(r.row).toEqual({ id: 'c', compartment: 0, row: 0 });
  });

  it('removes the selected row when none is named', () => {
    const r = pure(
      CLASS,
      removeRow,
      {},
      { selection: ['c'], row: { id: 'c', compartment: 1, row: 0 } }
    );
    expect(r.doc.nodes[0]?.compartments).toEqual([
      ['+id: int', '-total: float'],
    ]);
    expect(r.row).toEqual({ id: 'c', compartment: 0, row: 1 });
  });

  it('shrinks a node with a height by the rows taken', () => {
    const r = pure(TABLE, removeRow, {
      id: 't',
      compartment: 0,
      row: 0,
      count: 2,
      rowHeight: 20,
    });
    expect(r.doc.nodes[0]?.h).toBe(60);
  });
});

describe('moveRow', () => {
  it('moves a row one place up and down', () => {
    const up = pure(TABLE, moveRow, {
      id: 't',
      compartment: 0,
      row: 2,
      dir: 'before',
    });
    expect(rowsOf(up.doc)).toEqual([
      'PK\tid\tbigint',
      'FK\tuser_id\tbigint',
      '\temail\ttext',
    ]);
    expect(up.row).toEqual({ id: 't', compartment: 0, row: 1 });
    const down = pure(TABLE, moveRow, {
      id: 't',
      compartment: 0,
      row: 0,
      dir: 'after',
    });
    expect(rowsOf(down.doc)?.slice(0, 2)).toEqual([
      '\temail\ttext',
      'PK\tid\tbigint',
    ]);
  });

  it('crosses into the next part at an end, and stops at the ends', () => {
    const down = pure(CLASS, moveRow, {
      id: 'c',
      compartment: 0,
      row: 1,
      dir: 'after',
    });
    expect(down.doc.nodes[0]?.compartments).toEqual([
      ['+id: int'],
      ['-total: float', '+save()'],
    ]);
    expect(down.row).toEqual({ id: 'c', compartment: 1, row: 0 });
    const up = pure(CLASS, moveRow, {
      id: 'c',
      compartment: 1,
      row: 0,
      dir: 'before',
    });
    expect(up.doc.nodes[0]?.compartments).toEqual([
      ['+id: int', '-total: float', '+save()'],
      [],
    ]);
    expect(
      pure(CLASS, moveRow, { id: 'c', compartment: 0, row: 0, dir: 'before' })
        .ops
    ).toEqual([]);
    expect(
      pure(CLASS, moveRow, { id: 'c', compartment: 1, row: 0, dir: 'after' })
        .ops
    ).toEqual([]);
  });

  it('moves to an index among the rows without it', () => {
    const r = pure(TABLE, moveRow, {
      id: 't',
      compartment: 0,
      row: 0,
      index: 2,
    });
    expect(rowsOf(r.doc)?.[2]).toBe('PK\tid\tbigint');
    expect(r.row).toEqual({ id: 't', compartment: 0, row: 2 });
    const other = pure(CLASS, moveRow, {
      id: 'c',
      compartment: 1,
      row: 0,
      index: 1,
      toCompartment: 0,
    });
    expect(other.doc.nodes[0]?.compartments).toEqual([
      ['+id: int', '+save()', '-total: float'],
      [],
    ]);
    expect(
      pure(TABLE, moveRow, { id: 't', compartment: 0, row: 1, index: 1 }).ops
    ).toEqual([]);
    expect(
      pure(TABLE, moveRow, {
        id: 't',
        compartment: 0,
        row: 1,
        index: 0,
        toCompartment: 5,
      }).ops
    ).toEqual([]);
    expect(
      pure(TABLE, moveRow, { id: 't', compartment: 0, row: 1 }).ops
    ).toEqual([]);
  });

  it('writes a row as cells when it crosses into a table written another way', () => {
    const mixed = doc({
      kind: 'er',
      nodes: [
        {
          id: 't',
          label: 'T',
          compartments: [
            ['PK\tid\tbigint'],
            ['PK  code  text', '    name  text'],
          ],
        },
      ],
    });
    const r = pure(mixed, moveRow, {
      id: 't',
      compartment: 0,
      row: 0,
      dir: 'after',
    });
    expect(r.doc.nodes[0]?.compartments).toEqual([
      [],
      ['PK\tid\tbigint', 'PK\tcode\ttext', '\tname\ttext'],
    ]);
  });

  it('moves the selected row and keeps its cell', () => {
    const r = pure(
      TABLE,
      moveRow,
      { dir: 'before' },
      { selection: ['t'], row: { id: 't', compartment: 0, row: 1, column: 2 } }
    );
    expect(rowsOf(r.doc)?.[0]).toBe('\temail\ttext');
    expect(r.row).toEqual({ id: 't', compartment: 0, row: 0, column: 2 });
  });
});

describe('the row commands and what keeps them', () => {
  const locked = doc({
    kind: 'er',
    groups: [{ id: 'g', label: 'G', locked: true }],
    nodes: [
      {
        id: 'own',
        label: 'Own',
        locked: true,
        compartments: [['a\t', 'b\t']],
      },
      { id: 'in', label: 'In', group: 'g', compartments: [['a\t', 'b\t']] },
    ],
  });
  const calls = [
    [setRow, { compartment: 0, row: 0, text: 'x' }],
    [addRow, { compartment: 0, row: 0 }],
    [removeRow, { compartment: 0, row: 0 }],
    [moveRow, { compartment: 0, row: 0, dir: 'after' }],
  ] as const;

  it('change nothing on a locked node or one in a locked group', () => {
    for (const [command, args] of calls)
      for (const id of ['own', 'in']) {
        const run = command as (
          ...a: Parameters<typeof moveRow>
        ) => ReturnType<typeof moveRow>;
        expect(pure(locked, run, { id, ...args }).ops).toEqual([]);
        expect(
          pure(locked, run, { id, ...args }, { ignorePolicy: true }).ops
        ).toHaveLength(1);
      }
  });

  it('change nothing while editText is off', () => {
    const store = createDiagramStore({
      doc: TABLE,
      abilities: { editText: false },
    });
    for (const [command, args] of calls) {
      const run = command as typeof moveRow;
      expect(store.run(run, { id: 't', ...args })).toMatchObject({
        changed: false,
      });
    }
    const stereotype = store.run(patch, {
      id: 't',
      set: { stereotype: 'table' },
    });
    expect(stereotype).toMatchObject({ changed: false });
    expect(store.getState().doc).toBe(TABLE);
  });

  it('undo and redo every one', () => {
    for (const [command, args] of calls)
      undoable(TABLE, command as typeof moveRow, { id: 't', ...args });
  });
});
