import { describe, expect, it } from 'vitest';
import * as C from '../commands';
import { fromMermaid } from '../mermaid';
import type { DiagramDoc, Id } from '../model/types';
import { createDiagramStore, type OpenStep } from '../store/store';
import { mergeArriving, type StreamBase, startBase } from './merge';
import { mergeRowList, mergeRows } from './rows';

// Rows merged as lists, part by part, and the two history rules the
// writing of rows and boards rests on: undo keeps a box's rows one by
// one, and an element put back goes after the neighbour it had.

describe('one part’s rows', () => {
  it('gives theirs when ours is the base', () => {
    for (const [base, theirs] of [
      [[], ['a']],
      [
        ['a', 'b'],
        ['a', 'x', 'b', 'y'],
      ],
      [
        ['a', 'b', 'c'],
        ['c', 'a'],
      ],
      [
        ['a', 'a', 'b'],
        ['a', 'b', 'a'],
      ],
      [['a', 'b'], []],
    ] as string[][][])
      expect(
        mergeRowList(base as string[], base as string[], theirs as string[])
      ).toEqual(theirs);
  });

  it('keeps a row ours deleted deleted, and adds what theirs added', () => {
    expect(
      mergeRowList(['a', 'b', 'c'], ['a', 'c'], ['a', 'b', 'c', 'd', 'e'])
    ).toEqual(['a', 'c', 'd', 'e']);
  });

  it('keeps a row ours changed, and puts what theirs adds after it', () => {
    expect(mergeRowList(['a', 'b'], ['a', 'B'], ['a', 'b', 'c'])).toEqual([
      'a',
      'B',
      'c',
    ]);
  });

  it('keeps a row ours added among its neighbours', () => {
    expect(mergeRowList(['a', 'b'], ['a', 'p', 'b'], ['a', 'x', 'b'])).toEqual([
      'a',
      'p',
      'x',
      'b',
    ]);
    expect(mergeRowList(['a'], ['p', 'a'], ['x', 'a'])).toEqual([
      'p',
      'x',
      'a',
    ]);
  });

  it('puts what theirs adds after a row ours dropped after the row before it', () => {
    expect(mergeRowList(['a', 'b'], ['a'], ['a', 'b', 'c'])).toEqual([
      'a',
      'c',
    ]);
  });
});

describe('a box’s parts', () => {
  it('matches parts by their rows when ours took one away', () => {
    // The attributes went with their last row; a method arrives.
    expect(
      mergeRows([['x'], ['m', 'n']], [['m', 'n']], [['x'], ['m', 'n', 'o']])
    ).toEqual([['m', 'n', 'o']]);
    // An attribute arrives: the part comes back with it alone.
    expect(mergeRows([['x'], ['m']], [['m']], [['x', 'y'], ['m']])).toEqual([
      ['y'],
      ['m'],
    ]);
  });

  it('gives theirs when ours is the base, a part added or taken', () => {
    expect(mergeRows([['a']], [['a']], [['a'], ['m']])).toEqual([['a'], ['m']]);
    expect(mergeRows([['a'], ['m']], [['a'], ['m']], [['a']])).toEqual([['a']]);
    expect(mergeRows([['a'], ['m']], [['a'], ['m']], [])).toEqual([]);
    expect(mergeRows(undefined, undefined, [['a'], []])).toEqual([['a'], []]);
  });
});

function read(text: string): DiagramDoc {
  const r = fromMermaid(text, { streaming: true });
  if (r.status !== 'ok') throw new Error(r.status);
  return r.doc;
}

/** A store with a writing open on it, into which texts are merged. */
function writingStore(
  start: DiagramDoc = { version: 1, nodes: [], edges: [] }
) {
  const store = createDiagramStore({ doc: start });
  let base: StreamBase = startBase(start);
  let w: OpenStep | null = null;
  return {
    store,
    get base() {
      return base;
    },
    write(text: string, held: ReadonlySet<Id> = new Set()) {
      const r = mergeArriving(store.getState().doc, read(text), base, {
        held,
        named: w?.named() ?? new Set(),
      });
      base = r.base;
      if (r.ops.length === 0) return r;
      w ??= store.stream();
      expect(w.apply(r.ops).ok).toBe(true);
      return r;
    },
    end() {
      w?.end();
    },
  };
}

const rowsOf = (doc: DiagramDoc, id: Id) =>
  doc.nodes.find(n => n.id === id)?.compartments;

const CLASS = `classDiagram
class Order {
  +id: string
  +total: number
  +place()
}
`;

describe('rows written while a person edits them', () => {
  it('brings back a deleted row on undo, and keeps the two the text added', () => {
    const w = writingStore();
    w.write(CLASS);
    const { store } = w;
    // The person deletes the second attribute.
    store.run(C.removeRow, { id: 'Order', compartment: 0, row: 1 });
    expect(rowsOf(store.getState().doc, 'Order')).toEqual([
      ['+id: string'],
      ['+place()'],
    ]);
    // The text adds two attributes.
    w.write(`${CLASS}Order : +status: string\nOrder : +paid: boolean\n`);
    const both = [
      ['+id: string', '+status: string', '+paid: boolean'],
      ['+place()'],
    ];
    expect(rowsOf(store.getState().doc, 'Order')).toEqual(both);
    // Undo: the row is back, in its place, and the two stay.
    expect(store.undo()).toBe(true);
    expect(rowsOf(store.getState().doc, 'Order')).toEqual([
      ['+id: string', '+total: number', '+status: string', '+paid: boolean'],
      ['+place()'],
    ]);
    // Redo takes that row alone again.
    expect(store.redo()).toBe(true);
    expect(rowsOf(store.getState().doc, 'Order')).toEqual(both);
    w.end();
  });

  it('keeps a changed row and puts what the text adds after the rows of its part', () => {
    const w = writingStore();
    w.write(CLASS);
    const { store } = w;
    store.run(C.setRow, {
      id: 'Order',
      compartment: 0,
      row: 0,
      text: '+orderId: string',
    });
    w.write(`${CLASS}Order : +cancel()\nOrder : +status: string\n`);
    expect(rowsOf(store.getState().doc, 'Order')).toEqual([
      ['+orderId: string', '+total: number', '+status: string'],
      ['+place()', '+cancel()'],
    ]);
    // Undo the rename: the old words come back and the new rows stay.
    expect(store.undo()).toBe(true);
    expect(rowsOf(store.getState().doc, 'Order')).toEqual([
      ['+id: string', '+total: number', '+status: string'],
      ['+place()', '+cancel()'],
    ]);
    w.end();
  });

  it('holds a box with a selected row, and adds the row once it is let go', () => {
    const w = writingStore();
    w.write(CLASS);
    const { store } = w;
    store.select(['Order'], {
      row: { id: 'Order', compartment: 0, row: 1 },
    });
    // A row arrives in the middle of the box, ahead of the selected one's
    // part's end: the box waits, so the selected row stays the one picked.
    const later = `${CLASS}Order : +status: string\n`;
    const r = w.write(later, new Set([store.getState().row?.id as Id]));
    expect(r.waiting).toEqual(['Order']);
    expect(rowsOf(store.getState().doc, 'Order')?.[0]).toEqual([
      '+id: string',
      '+total: number',
    ]);
    expect(store.getState().row).toMatchObject({ compartment: 0, row: 1 });
    store.select([]);
    w.write(later);
    expect(rowsOf(store.getState().doc, 'Order')?.[0]).toEqual([
      '+id: string',
      '+total: number',
      '+status: string',
    ]);
    w.end();
  });
});

const BOARD = `kanban
  todo[To do]
    a[First]
    b[Second]
    c[Third]
    d[Fourth]
`;

describe('a card put back by undo', () => {
  it('goes after the neighbour it had, not to its old place', () => {
    const w = writingStore();
    w.write(BOARD);
    const { store } = w;
    const cards = () => store.getState().doc.nodes.map(n => n.id);
    expect(cards()).toEqual(['a', 'b', 'c', 'd']);
    // The person deletes the third card.
    store.run(C.deleteElements, { ids: ['c'] });
    // The text writes a card above it, before its neighbour.
    w.write(BOARD.replace('    b[Second]', '    n[New]\n    b[Second]'));
    expect(cards()).toEqual(['a', 'n', 'b', 'd']);
    // Undo: the card comes back after b, which it followed.
    expect(store.undo()).toBe(true);
    expect(cards()).toEqual(['a', 'n', 'b', 'c', 'd']);
    expect(store.redo()).toBe(true);
    expect(cards()).toEqual(['a', 'n', 'b', 'd']);
    w.end();
  });

  it('goes back to its place in the text when the writing put something next to its neighbour meanwhile', () => {
    const MORNING =
      'timeline\n  title Day\n  08:00 : Doors\n  section Morning\n    10:30 : Talk\n    11:45 : Lunch\n';
    const DAY = `${MORNING}  section Afternoon\n    13:30 : Stories\n`;
    const w = writingStore();
    w.write(MORNING);
    const { store } = w;
    const ids = () => {
      const { doc } = store.getState();
      return [...(doc.groups ?? []), ...doc.nodes].map(n => n.id);
    };
    // The person deletes the first period of the morning.
    store.run(C.deleteElements, { ids: ['period:1'] });
    // The text lists the new section straight after the first.
    w.write(DAY);
    expect(ids().indexOf('section:1')).toBe(ids().indexOf('section:0') + 1);
    // Undo puts the period back after the section it followed, and the
    // writing, merged again, takes it to its place in the text.
    expect(store.undo()).toBe(true);
    w.write(DAY);
    const whole = read(DAY);
    expect(ids()).toEqual(
      [...(whole.groups ?? []), ...whole.nodes].map(n => n.id)
    );
    w.end();
  });

  it('goes to its old place when its neighbour is gone, else at the end', () => {
    const w = writingStore();
    w.write(BOARD);
    const { store } = w;
    const cards = () => store.getState().doc.nodes.map(n => n.id);
    store.run(C.deleteElements, { ids: ['c'] });
    store.run(C.deleteElements, { ids: ['b'] });
    store.run(C.deleteElements, { ids: ['a'] });
    expect(store.undo()).toBe(true);
    expect(cards()).toEqual(['a', 'd']);
    expect(store.undo()).toBe(true);
    expect(cards()).toEqual(['a', 'b', 'd']);
    expect(store.undo()).toBe(true);
    expect(cards()).toEqual(['a', 'b', 'c', 'd']);
    w.end();
  });
});
