import { describe, expect, it } from 'vitest';
import { placesByHand } from '../model/editing';
import type { DiagramDoc } from '../model/types';
import { autoLayoutRequest } from './auto-layout';
import {
  addNode,
  align,
  autoLayout,
  bringToFront,
  distribute,
  frameSelection,
  matchSize,
  moveBy,
  resize,
  resizeBy,
  resizeParts,
  sendToBack,
  setGroup,
  setStack,
  stackStep,
  tidy,
  unitOf,
} from './index';
import { contextFor } from './model';
import { doc, pure, undoable } from './test-commands';
import { canTidy } from './tidy';

/* A board: a group that is not drawn stacking two columns across, each a
   frame stacking its cards down, and a loose node and a plain frame. No
   member has a place. */
const BOARD: DiagramDoc = doc({
  groups: [
    {
      id: 'board',
      frame: false,
      layout: { name: 'stack', axis: 'across', gap: 32 },
    },
    { id: 'todo', label: 'To do', group: 'board', layout: { name: 'stack' } },
    { id: 'done', label: 'Done', group: 'board', layout: { name: 'stack' } },
    { id: 'plain', label: 'Plain' },
  ],
  nodes: [
    { id: 'a', label: 'A', w: 240, group: 'todo' },
    { id: 'b', label: 'B', w: 240, group: 'todo' },
    { id: 'c', label: 'C', w: 240, group: 'todo' },
    { id: 'd', label: 'D', w: 240, group: 'done' },
    { id: 'x', label: 'X', x: 0, y: 600, w: 120, h: 60 },
    { id: 'p', label: 'P', x: 400, y: 600, w: 120, h: 60, group: 'plain' },
  ],
});

/** The boxes a view would draw the board with. */
const DRAWN = {
  board: { x: 0, y: 0, w: 640, h: 300 },
  todo: { x: 16, y: 16, w: 272, h: 260 },
  done: { x: 320, y: 16, w: 272, h: 100 },
  a: { x: 32, y: 47, w: 240, h: 56 },
  b: { x: 32, y: 119, w: 240, h: 56 },
  c: { x: 32, y: 191, w: 240, h: 56 },
  d: { x: 336, y: 47, w: 240, h: 56 },
  x: { x: 0, y: 600, w: 120, h: 60 },
  p: { x: 400, y: 600, w: 120, h: 60 },
  plain: { x: 384, y: 569, w: 152, h: 107 },
};

const ids = (d: DiagramDoc) => d.nodes.map(n => n.id);
const groupIds = (d: DiagramDoc) => (d.groups ?? []).map(g => g.id);
const node = (d: DiagramDoc, id: string) => d.nodes.find(n => n.id === id);

describe('setGroup with a stack', () => {
  it('moves a member to its turn within its stack', () => {
    const r = pure(BOARD, setGroup, { ids: ['c'], group: 'todo', index: 0 });
    expect(ids(r.doc)).toEqual(['c', 'a', 'b', 'd', 'x', 'p']);
    const last = pure(BOARD, setGroup, { ids: ['a'], group: 'todo' });
    expect(ids(last.doc)).toEqual(['b', 'c', 'a', 'd', 'x', 'p']);
    const same = pure(BOARD, setGroup, { ids: ['a'], group: 'todo', index: 0 });
    expect(same.ops).toEqual([]);
    undoable(BOARD, setGroup, { ids: ['c'], group: 'todo', index: 1 });
  });

  it('moves a card to another column at its turn', () => {
    const r = pure(BOARD, setGroup, { ids: ['b'], group: 'done', index: 0 });
    expect(node(r.doc, 'b')?.group).toBe('done');
    expect(ids(r.doc)).toEqual(['a', 'c', 'b', 'd', 'x', 'p']);
    const after = pure(BOARD, setGroup, { ids: ['b'], group: 'done' });
    expect(ids(after.doc)).toEqual(['a', 'c', 'd', 'b', 'x', 'p']);
  });

  it('moves several together in their document order', () => {
    const r = pure(BOARD, setGroup, {
      ids: ['c', 'a'],
      group: 'done',
      index: 1,
    });
    expect(ids(r.doc)).toEqual(['b', 'd', 'a', 'c', 'x', 'p']);
    expect(r.doc.nodes.filter(n => n.group === 'done').map(n => n.id)).toEqual([
      'd',
      'a',
      'c',
    ]);
  });

  it('takes the place of what goes into a stack', () => {
    const r = pure(BOARD, setGroup, { ids: ['x'], group: 'todo', index: 1 });
    expect(node(r.doc, 'x')).toEqual({
      id: 'x',
      label: 'X',
      w: 120,
      h: 60,
      group: 'todo',
    });
    expect(ids(r.doc)).toEqual(['a', 'x', 'b', 'c', 'd', 'p']);
    undoable(BOARD, setGroup, { ids: ['x'], group: 'todo', index: 1 });
  });

  it('gives what leaves a stack the place it is drawn at', () => {
    const out = pure(BOARD, setGroup, {
      ids: ['b'],
      group: null,
      boxes: { ...DRAWN, b: { x: 700.4, y: 80.6, w: 240, h: 56 } },
    });
    expect(node(out.doc, 'b')).toEqual({
      id: 'b',
      label: 'B',
      w: 240,
      x: 700,
      y: 81,
    });
    const plain = pure(BOARD, setGroup, {
      ids: ['b'],
      group: 'plain',
      boxes: DRAWN,
    });
    expect(node(plain.doc, 'b')).toMatchObject({ x: 32, y: 119 });
    // A column taken off the board keeps where it is drawn as its bounds.
    const column = pure(BOARD, setGroup, {
      ids: ['done'],
      group: null,
      boxes: DRAWN,
    });
    expect(column.doc.groups?.find(g => g.id === 'done')).toEqual({
      id: 'done',
      label: 'Done',
      layout: { name: 'stack' },
      x: 320,
      y: 16,
      w: 272,
      h: 100,
    });
    // Its cards still have no place of their own.
    expect(node(column.doc, 'd')).not.toHaveProperty('x');
  });

  it('orders columns among the board, after its nodes', () => {
    const r = pure(BOARD, setGroup, {
      ids: ['done'],
      group: 'board',
      index: 0,
    });
    expect(groupIds(r.doc)).toEqual(['board', 'done', 'todo', 'plain']);
    // A frame joining the board loses its bounds.
    const bounded = doc({
      ...BOARD,
      groups: [
        ...(BOARD.groups ?? []).slice(0, 3),
        { id: 'plain', label: 'Plain', x: 0, y: 0, w: 300, h: 300 },
      ],
    });
    const joined = pure(bounded, setGroup, { ids: ['plain'], group: 'board' });
    expect(joined.doc.groups?.at(-1)).toEqual({
      id: 'plain',
      label: 'Plain',
      group: 'board',
    });
  });

  it('leaves a locked member its turn', () => {
    const locked = doc({
      ...BOARD,
      nodes: BOARD.nodes.map(n => (n.id === 'c' ? { ...n, locked: true } : n)),
    });
    expect(
      pure(locked, setGroup, { ids: ['c'], group: 'todo', index: 0 }).ops
    ).toEqual([]);
  });

  it('changes nothing for a group that does not stack', () => {
    const r = pure(BOARD, setGroup, { ids: ['x'], group: 'plain', index: 0 });
    expect(r.ops).toEqual([{ op: 'update', id: 'x', set: { group: 'plain' } }]);
  });
});

describe('commands that place things leave stack members alone', () => {
  it('moves, nudges and aligns no member', () => {
    expect(
      pure(BOARD, moveBy, { ids: ['a', 'todo'], by: { x: 5, y: 0 } }).ops
    ).toEqual([]);
    expect(
      pure(BOARD, align, { ids: ['a', 'd', 'x'], edge: 'left', boxes: DRAWN })
        .ops
    ).toEqual([]);
    const two = pure(BOARD, align, {
      ids: ['a', 'x', 'p'],
      edge: 'top',
      boxes: DRAWN,
    });
    expect(node(two.doc, 'a')).not.toHaveProperty('x');
    expect(
      pure(BOARD, distribute, {
        ids: ['a', 'b', 'c', 'x'],
        axis: 'v',
        boxes: DRAWN,
      }).ops
    ).toEqual([]);
  });

  it('moves a stack that no stack holds by its corner alone', () => {
    // The board has no bounds yet: the first move gives it the box it is
    // drawn at, moved.
    const first = pure(BOARD, moveBy, {
      ids: ['board'],
      by: { x: 10, y: 20 },
      boxes: DRAWN,
    });
    expect(first.doc.groups?.[0]).toMatchObject({
      x: 10,
      y: 20,
      w: 640,
      h: 300,
    });
    expect(first.doc.nodes).toEqual(BOARD.nodes);
    expect(first.doc.groups?.slice(1)).toEqual(BOARD.groups?.slice(1));
    // Without a drawn box it has nothing to start from.
    expect(
      pure(BOARD, moveBy, { ids: ['board'], by: { x: 1, y: 0 } }).ops
    ).toEqual([]);
    // A free column with bounds moves its corner, its cards untouched.
    const free = doc({
      groups: [
        {
          id: 'col',
          label: 'Col',
          layout: { name: 'stack' },
          x: 0,
          y: 0,
          w: 272,
          h: 100,
        },
      ],
      nodes: [{ id: 'k', label: 'K', w: 240, group: 'col' }],
    });
    const moved = pure(free, moveBy, { ids: ['col'], by: { x: 5, y: -5 } });
    expect(moved.doc.groups?.[0]).toMatchObject({
      x: 5,
      y: -5,
      w: 272,
      h: 100,
    });
    expect(moved.doc.nodes).toEqual(free.nodes);
    undoable(free, moveBy, { ids: ['col'], by: { x: 5, y: -5 } });
    undoable(BOARD, moveBy, {
      ids: ['board'],
      by: { x: 3, y: 0 },
      boxes: DRAWN,
    });
    // A member is still never moved, nor a locked stack.
    expect(
      pure(BOARD, moveBy, { ids: ['todo'], by: { x: 5, y: 0 } }).ops
    ).toEqual([]);
    const locked = doc({
      groups: [
        {
          id: 'col',
          layout: { name: 'stack' },
          locked: true,
          x: 0,
          y: 0,
          w: 9,
          h: 9,
        },
      ],
      nodes: [],
    });
    expect(
      pure(locked, moveBy, { ids: ['col'], by: { x: 5, y: 0 } }).ops
    ).toEqual([]);
  });

  it('sizes no stack and no member', () => {
    for (const id of ['a', 'todo', 'board'])
      expect(
        pure(BOARD, resize, { id, box: { x: 0, y: 0, w: 400, h: 400 } }).ops
      ).toEqual([]);
    expect(
      pure(BOARD, resizeBy, { ids: ['a'], by: { x: 10, y: 0 }, boxes: DRAWN })
        .ops
    ).toEqual([]);
    expect(
      pure(BOARD, matchSize, { ids: ['x', 'a'], boxes: DRAWN }).ops
    ).toEqual([]);
    expect(resizeParts(BOARD, ['a', 'todo', 'board', 'x'])).toEqual({
      units: ['x'],
      scaled: ['x'],
      fitted: [],
    });
  });

  it('tidies round the board without moving what it holds', () => {
    const r = pure(BOARD, tidy, { boxes: DRAWN });
    for (const op of r.ops)
      expect(['a', 'b', 'c', 'd', 'todo', 'done', 'board']).not.toContain(
        'id' in op ? op.id : ''
      );
  });

  it('writes no laid out place into a member', () => {
    const places = { a: { x: 9, y: 9 }, x: { x: 10, y: 600 } };
    const r = pure(BOARD, autoLayout, { places });
    expect(r.ops).toEqual([{ op: 'update', id: 'x', set: { x: 10, y: 600 } }]);
  });

  it('keeps a member its turn when the paint order changes', () => {
    expect(pure(BOARD, bringToFront, { ids: ['a'] }).ops).toEqual([]);
    expect(pure(BOARD, sendToBack, { ids: ['done'] }).ops).toEqual([]);
  });
});

describe('selecting in a stack', () => {
  it('stops at a group that stacks, drawn or not', () => {
    expect(unitOf(BOARD, 'todo', null)).toBe('todo');
    expect(unitOf(BOARD, 'a', null)).toBe('a');
    const loose = doc({
      groups: [{ id: 'u', frame: false }],
      nodes: [{ id: 'n', x: 0, y: 0, group: 'u' }],
    });
    expect(unitOf(loose, 'n', null)).toBe('u');
  });
});

describe('adding into a stack', () => {
  it('adds a node at its turn among the members, with no place', () => {
    const r = pure(BOARD, addNode, {
      node: { id: 'n', label: 'N', group: 'todo', x: 5, y: 5 },
      at: { x: 9, y: 9 },
      index: 1,
    });
    expect(r.ops).toHaveLength(1);
    expect(ids(r.doc)).toEqual(['a', 'n', 'b', 'c', 'd', 'x', 'p']);
    expect(node(r.doc, 'n')).toEqual({
      id: 'n',
      label: 'N',
      w: 240,
      group: 'todo',
    });
    expect(r.select).toEqual(['n']);
    undoable(BOARD, addNode, { node: { group: 'todo' }, index: 0 });
  });

  it('adds after the last node member when no index is given', () => {
    const end = pure(BOARD, addNode, { node: { id: 'n', group: 'todo' } });
    expect(ids(end.doc)).toEqual(['a', 'b', 'c', 'n', 'd', 'x', 'p']);
    const past = pure(BOARD, addNode, {
      node: { id: 'n', group: 'done' },
      index: 9,
    });
    expect(ids(past.doc)).toEqual(['a', 'b', 'c', 'd', 'n', 'x', 'p']);
    const empty = doc({
      groups: [{ id: 's', layout: { name: 'stack' } }],
      nodes: [{ id: 'x', x: 0, y: 0 }],
    });
    const first = pure(empty, addNode, { node: { id: 'n', group: 's' } });
    expect(ids(first.doc)).toEqual(['x', 'n']);
  });

  it('takes the width and alignment of the member it goes after', () => {
    const cards = doc({
      groups: [{ id: 's', layout: { name: 'stack' } }],
      nodes: [
        { id: 'a', w: 240, group: 's', style: { align: 'left' } },
        { id: 'b', w: 300, group: 's', style: { align: 'right' } },
      ],
    });
    const addedAt = (index?: number, extra = {}) =>
      node(
        pure(cards, addNode, { node: { id: 'n', group: 's', ...extra }, index })
          .doc,
        'n'
      );
    expect(addedAt(1)).toMatchObject({ w: 240, style: { align: 'left' } });
    expect(addedAt(2)).toMatchObject({ w: 300, style: { align: 'right' } });
    expect(addedAt()).toMatchObject({ w: 300, style: { align: 'right' } });
    // Going first, it looks like the first member.
    expect(addedAt(0)).toMatchObject({ w: 240, style: { align: 'left' } });
    // What it gives itself it keeps.
    expect(
      addedAt(1, { w: 100, style: { align: 'center', color: 'rose' } })
    ).toMatchObject({ w: 100, style: { align: 'center', color: 'rose' } });
    expect(addedAt(1, { style: { color: 'rose' } })).toMatchObject({
      w: 240,
      style: { align: 'left', color: 'rose' },
    });
    // An empty stack gives nothing.
    const empty = doc({
      groups: [{ id: 's', layout: { name: 'stack' } }],
      nodes: [],
    });
    expect(
      node(pure(empty, addNode, { node: { id: 'n', group: 's' } }).doc, 'n')
    ).toEqual({ id: 'n', group: 's' });
  });

  it('keeps the place of a node added into a frame that does not stack', () => {
    const r = pure(BOARD, addNode, {
      node: { id: 'n', group: 'plain' },
      at: { x: 420, y: 620 },
      index: 0,
    });
    expect(node(r.doc, 'n')).toMatchObject({ x: 420, y: 620 });
    expect(ids(r.doc).at(-1)).toBe('n');
  });
});

describe('a new column', () => {
  it('adds an empty stacking frame after the selected column', () => {
    const r = pure(BOARD, frameSelection, {}, { selection: ['todo'] });
    expect(r.ops).toHaveLength(1);
    expect(groupIds(r.doc)).toEqual([
      'board',
      'todo',
      r.select?.[0],
      'done',
      'plain',
    ]);
    const added = r.doc.groups?.[2];
    expect(added).toMatchObject({
      label: '',
      group: 'board',
      layout: { name: 'stack' },
    });
    expect(added?.x).toBeUndefined();
    undoable(BOARD, frameSelection, {}, ['done']);
  });

  it('frames as before what is not a column of a row', () => {
    const card = pure(BOARD, frameSelection, {}, { selection: ['a'] });
    expect(card.ops[0]).toMatchObject({ op: 'group', ids: ['a'] });
    const plain = pure(BOARD, frameSelection, {}, { selection: ['plain'] });
    expect(plain.ops[0]).toMatchObject({ op: 'group', ids: ['plain'] });
  });
});

/* A plain frame holding three placed nodes out of their drawn order, and
   a frame inside it. */
const PLAIN: DiagramDoc = doc({
  groups: [
    { id: 'f', label: 'F' },
    { id: 'inner', label: 'Inner', group: 'f', x: 0, y: 400, w: 160, h: 80 },
  ],
  nodes: [
    { id: 'm', label: 'M', x: 200, y: 120, w: 120, h: 60, group: 'f' },
    { id: 't', label: 'T', x: 40, y: 20, w: 120, h: 60, group: 'f' },
    { id: 'b', label: 'B', x: 100, y: 240, w: 120, h: 60, group: 'f' },
    { id: 'q', label: 'Q', x: 10, y: 420, w: 60, h: 40, group: 'inner' },
    { id: 'out', label: 'Out', x: 600, y: 0, w: 120, h: 60 },
  ],
});

/** The boxes a view would draw `PLAIN` with. */
const PLAIN_DRAWN = {
  f: { x: 24, y: -11, w: 312, h: 507 },
  inner: { x: 0, y: 400, w: 160, h: 80 },
  m: { x: 200, y: 120, w: 120, h: 60 },
  t: { x: 40, y: 20, w: 120, h: 60 },
  b: { x: 100, y: 240, w: 120, h: 60 },
  q: { x: 10, y: 420, w: 60, h: 40 },
  out: { x: 600, y: 0, w: 120, h: 60 },
};

const group = (d: DiagramDoc, id: string) => d.groups?.find(g => g.id === id);

describe('setStack', () => {
  it('stacks a frame down in the order its members are drawn', () => {
    const r = pure(PLAIN, setStack, {
      ids: ['f'],
      axis: 'down',
      boxes: PLAIN_DRAWN,
    });
    expect(group(r.doc, 'f')).toMatchObject({
      layout: { name: 'stack' },
      x: 24,
      y: -11,
      w: 312,
      h: 507,
    });
    expect(ids(r.doc)).toEqual(['t', 'm', 'b', 'q', 'out']);
    for (const id of ['t', 'm', 'b']) {
      expect(node(r.doc, id)?.x).toBeUndefined();
      expect(node(r.doc, id)?.y).toBeUndefined();
    }
    expect(group(r.doc, 'inner')?.x).toBeUndefined();
    expect(group(r.doc, 'inner')?.w).toBeUndefined();
    // What the frame inside holds keeps its place: it moves as one block.
    expect(node(r.doc, 'q')).toMatchObject({ x: 10, y: 420 });
    expect(node(r.doc, 'out')).toMatchObject({ x: 600, y: 0 });
    undoable(PLAIN, setStack, {
      ids: ['f'],
      axis: 'down',
      boxes: PLAIN_DRAWN,
    });
  });

  it('stacks across left to right, and right to left in an RL diagram', () => {
    const across = pure(PLAIN, setStack, {
      ids: ['f'],
      axis: 'across',
      boxes: PLAIN_DRAWN,
    });
    expect(group(across.doc, 'f')?.layout).toEqual({
      name: 'stack',
      axis: 'across',
    });
    expect(ids(across.doc)).toEqual(['t', 'b', 'm', 'q', 'out']);
    const rtl = pure({ ...PLAIN, direction: 'RL' }, setStack, {
      ids: ['f'],
      axis: 'across',
      boxes: PLAIN_DRAWN,
    });
    expect(ids(rtl.doc)).toEqual(['m', 'b', 't', 'q', 'out']);
  });

  it('acts on the selection and takes a gap in whole units', () => {
    const r = pure(
      PLAIN,
      setStack,
      { axis: 'down', gap: 24.4, boxes: PLAIN_DRAWN },
      { selection: ['f', 'out'] }
    );
    expect(group(r.doc, 'f')?.layout).toEqual({ name: 'stack', gap: 24 });
  });

  it('changes the axis and the gap without reading positions again', () => {
    const stacked = pure(PLAIN, setStack, {
      ids: ['f'],
      axis: 'down',
      boxes: PLAIN_DRAWN,
    }).doc;
    const turned = pure(stacked, setStack, { ids: ['f'], axis: 'across' });
    expect(turned.ops).toEqual([
      {
        op: 'update',
        id: 'f',
        set: { layout: { name: 'stack', axis: 'across' } },
      },
    ]);
    const gap = pure(turned.doc, setStack, { ids: ['f'], gap: 40 });
    expect(gap.ops).toEqual([
      {
        op: 'update',
        id: 'f',
        set: { layout: { name: 'stack', axis: 'across', gap: 40 } },
      },
    ]);
    const back = pure(gap.doc, setStack, { ids: ['f'], gap: null });
    expect(group(back.doc, 'f')?.layout).toEqual({
      name: 'stack',
      axis: 'across',
    });
    const huge = pure(gap.doc, setStack, { ids: ['f'], gap: 1e9 });
    expect(group(huge.doc, 'f')?.layout?.gap).toBe(10_000);
    expect(pure(gap.doc, setStack, { ids: ['f'], axis: 'across' }).ops).toEqual(
      []
    );
    expect(pure(PLAIN, setStack, { ids: ['f'], gap: 40 }).ops).toEqual([]);
    undoable(stacked, setStack, { ids: ['f'], axis: 'across' });
    undoable(turned.doc, setStack, { ids: ['f'], gap: 8 });
  });

  it('stops a stack, giving each member the place it is drawn at', () => {
    const r = pure(BOARD, setStack, {
      ids: ['todo'],
      axis: null,
      boxes: DRAWN,
    });
    expect(group(r.doc, 'todo')?.layout).toBeUndefined();
    expect(node(r.doc, 'a')).toMatchObject({ x: 32, y: 47 });
    expect(node(r.doc, 'b')).toMatchObject({ x: 32, y: 119 });
    expect(node(r.doc, 'c')).toMatchObject({ x: 32, y: 191 });
    expect(ids(r.doc)).toEqual(ids(BOARD));
    // Still a member of the board, which places it.
    expect(group(r.doc, 'todo')?.x).toBeUndefined();
    undoable(BOARD, setStack, { ids: ['todo'], axis: null, boxes: DRAWN });
  });

  it('fits a stack that stops round its members, or keeps an empty one', () => {
    const top = doc({
      groups: [
        {
          id: 's',
          label: 'S',
          x: 10,
          y: 10,
          w: 999,
          h: 999,
          layout: { name: 'stack' },
        },
        {
          id: 'e',
          label: 'E',
          x: 400,
          y: 10,
          w: 1,
          h: 1,
          layout: { name: 'stack' },
        },
      ],
      nodes: [{ id: 'n', label: 'N', w: 100, group: 's' }],
    });
    const boxes = {
      s: { x: 10, y: 10, w: 132, h: 87 },
      e: { x: 400, y: 10, w: 192, h: 79 },
      n: { x: 26, y: 41, w: 100, h: 40 },
    };
    const r = pure(top, setStack, { ids: ['s', 'e'], axis: null, boxes });
    expect(group(r.doc, 's')).toEqual({ id: 's', label: 'S' });
    expect(node(r.doc, 'n')).toMatchObject({ x: 26, y: 41 });
    expect(group(r.doc, 'e')).toEqual({
      id: 'e',
      label: 'E',
      x: 400,
      y: 10,
      w: 192,
      h: 79,
    });
  });

  it('stacks a stack inside a stack, and leaves locked groups alone', () => {
    const r = pure(BOARD, setStack, { ids: ['done'], axis: 'across' });
    expect(group(r.doc, 'done')?.layout).toEqual({
      name: 'stack',
      axis: 'across',
    });
    expect(group(r.doc, 'done')?.x).toBeUndefined();
    const plain = pure(BOARD, setStack, {
      ids: ['plain'],
      axis: 'down',
      boxes: DRAWN,
    });
    expect(group(plain.doc, 'plain')?.layout).toEqual({ name: 'stack' });
    expect(node(plain.doc, 'p')?.x).toBeUndefined();
    const locked = doc({
      ...PLAIN,
      groups: [
        { id: 'f', label: 'F', locked: true },
        { id: 'inner', label: 'Inner', group: 'f' },
      ],
    });
    expect(pure(locked, setStack, { ids: ['f'], axis: 'down' }).ops).toEqual(
      []
    );
  });

  it('does nothing where the layout sets every place itself', () => {
    const map = { ...PLAIN, kind: 'mindmap' } as DiagramDoc;
    expect(pure(map, setStack, { ids: ['f'], axis: 'down' }).ops).toEqual([]);
  });
});

describe('a board alone', () => {
  /* The board without the loose node and the plain frame: every node is
     a card its column seats. */
  const ONLY: DiagramDoc = doc({
    ...BOARD,
    groups: BOARD.groups?.filter(g => g.id !== 'plain'),
    nodes: BOARD.nodes.filter(n => n.id !== 'x' && n.id !== 'p'),
  });

  it('has nothing to tidy or lay out afresh', () => {
    expect(placesByHand(ONLY)).toBe(false);
    expect(placesByHand(BOARD)).toBe(true);
    const ctx = contextFor(ONLY);
    expect(canTidy(ctx, true)).toBe(false);
    expect(canTidy(contextFor(ONLY, { selection: ['a', 'b'] }), false)).toBe(
      false
    );
    expect(autoLayoutRequest(ctx, true)).toBeNull();
    expect(canTidy(contextFor(BOARD), true)).toBe(true);
    expect(autoLayoutRequest(contextFor(BOARD), true)).not.toBeNull();
  });
});

describe('an arrow key on stack members', () => {
  const step = (d: DiagramDoc, by: { x: number; y: number }, sel: string[]) =>
    stackStep(contextFor(d, { selection: sel }), by);
  const run = (d: DiagramDoc, by: { x: number; y: number }, sel: string[]) => {
    const args = step(d, by, sel);
    if (!args) throw new Error('no step');
    return pure(d, setGroup, args).doc;
  };
  const column = (d: DiagramDoc, id: string) =>
    d.nodes.filter(n => n.group === id).map(n => n.id);

  it('moves a card a turn up or down its column, and stops at its ends', () => {
    expect(column(run(BOARD, { x: 0, y: 1 }, ['a']), 'todo')).toEqual([
      'b',
      'a',
      'c',
    ]);
    expect(column(run(BOARD, { x: 0, y: -10 }, ['c']), 'todo')).toEqual([
      'a',
      'c',
      'b',
    ]);
    expect(step(BOARD, { x: 0, y: -1 }, ['a'])).toBeUndefined();
    expect(step(BOARD, { x: 0, y: 1 }, ['c'])).toBeUndefined();
    undoable(BOARD, setGroup, step(BOARD, { x: 0, y: 1 }, ['a']) as never);
  });

  it('moves a card to the same turn in the next column, mirrored right to left', () => {
    const right = run(BOARD, { x: 1, y: 0 }, ['b']);
    expect(column(right, 'todo')).toEqual(['a', 'c']);
    expect(column(right, 'done')).toEqual(['d', 'b']);
    expect(step(BOARD, { x: -1, y: 0 }, ['b'])).toBeUndefined();
    const rtl = doc({ ...BOARD, direction: 'RL' });
    expect(column(run(rtl, { x: -1, y: 0 }, ['a']), 'done')).toEqual([
      'a',
      'd',
    ]);
    expect(step(rtl, { x: 1, y: 0 }, ['a'])).toBeUndefined();
  });

  it('moves a column along its board, and leaves what is not in one stack', () => {
    expect(groupIds(run(BOARD, { x: 1, y: 0 }, ['todo']))).toEqual([
      'board',
      'done',
      'todo',
      'plain',
    ]);
    expect(step(BOARD, { x: 0, y: 1 }, ['a', 'd'])).toBeUndefined();
    expect(step(BOARD, { x: 0, y: 1 }, ['x'])).toBeUndefined();
    const locked = doc({
      ...BOARD,
      nodes: BOARD.nodes.map(n => (n.id === 'a' ? { ...n, locked: true } : n)),
    });
    expect(step(locked, { x: 0, y: 1 }, ['a'])).toBeUndefined();
  });
});
