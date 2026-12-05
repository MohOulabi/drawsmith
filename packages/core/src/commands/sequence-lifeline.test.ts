import { describe, expect, it } from 'vitest';
import type { DiagramDoc, DiagramNode } from '../model/types';
import { createDiagramStore } from '../store/store';
import { align, distribute } from './geometry';
import { moveLifeline } from './sequence';
import {
  alignLifelineTops,
  setCreatedBy,
  setDestroyedBy,
  spaceLifelines,
} from './sequence-lifeline';
import { doc, pure, refusedWith, undoable } from './test-commands';

const life = (id: string, extra: Partial<DiagramNode> = {}): DiagramNode => ({
  id,
  label: id,
  shape: 'lifeline',
  ...extra,
});
const msg = (id: string, from: string, to: string) => ({
  id,
  from,
  to,
  variant: 'message' as const,
  label: id,
});

/* Four lifelines; c is created by m1 and d is destroyed by m3. */
const SEQ: DiagramDoc = doc({
  kind: 'sequence',
  nodes: [life('a'), life('b'), life('c'), life('d')],
  edges: [
    msg('m0', 'a', 'b'),
    msg('m1', 'b', 'c'),
    msg('m2', 'c', 'd'),
    msg('m3', 'a', 'd'),
  ],
});

const node = (d: DiagramDoc, id: string) =>
  d.nodes.find(n => n.id === id) as DiagramNode;
const order = (d: DiagramDoc) => d.nodes.map(n => n.id);

describe('moveLifeline with others', () => {
  it('moves several lifelines to their places as one step', () => {
    const out = undoable(SEQ, moveLifeline, {
      id: 'a',
      index: 3,
      others: [{ id: 'b', index: 3 }],
    });
    expect(order(out.doc)).toEqual(['c', 'd', 'a', 'b']);
  });

  it('drops the others’ headers, leaving a locked one as it is', () => {
    const locked = doc({
      ...SEQ,
      nodes: SEQ.nodes.map(n => (n.id === 'c' ? { ...n, locked: true } : n)),
    });
    const out = pure(locked, moveLifeline, {
      id: 'b',
      drop: 30,
      rooms: { b: 40, d: 10 },
      others: [
        { id: 'c', index: 0, drop: 30 },
        { id: 'd', drop: 30 },
      ],
    });
    expect(order(out.doc)).toEqual(order(SEQ));
    expect(node(out.doc, 'b')).toMatchObject({ room: 40, drop: 30 });
    expect(node(out.doc, 'c')).not.toHaveProperty('drop');
    expect(node(out.doc, 'd')).toMatchObject({ room: 10, drop: 30 });
  });

  it('is one step named by every lifeline it moved', () => {
    const store = createDiagramStore({ doc: SEQ });
    store.run(moveLifeline, {
      id: 'a',
      index: 3,
      others: [{ id: 'b', index: 3 }],
    });
    store.run(moveLifeline, {
      id: 'c',
      drop: 20,
      others: [{ id: 'd', drop: 20 }],
    });
    expect(store.getState().history.undo.map(s => s.name)).toEqual([
      {
        command: 'moveLifeline',
        ids: ['c', 'd'],
        names: ['c', 'd'],
        value: 'kept',
      },
      { command: 'moveLifeline', ids: ['a', 'b'], names: ['a', 'b'] },
    ]);
  });

  it('is governed by move, through the store', () => {
    const store = createDiagramStore({
      doc: SEQ,
      abilities: { move: false },
    });
    const out = store.run(moveLifeline, {
      id: 'a',
      index: 2,
      others: [{ id: 'b', index: 0 }],
    });
    expect(out).toMatchObject({ ok: true, changed: false });
  });
});

describe('spaceLifelines', () => {
  it('spaces the tails between the first and last evenly, the others staying', () => {
    // Drawn at 0, 100, 140 and 300 with no room: the layout's own places.
    const stems = { a: 0, b: 100, c: 140, d: 300 };
    const out = undoable(
      SEQ,
      spaceLifelines,
      { ids: ['a', 'b', 'c', 'd'], stems },
      []
    );
    // Wanted 0, 100, 200, 300: c moves by 60, and nothing after it does.
    expect(node(out.doc, 'b')).not.toHaveProperty('room');
    expect(node(out.doc, 'c')).toMatchObject({ room: 60 });
    expect(node(out.doc, 'd')).toMatchObject({ room: -60 });
  });

  it('counts the room the lifelines hold already', () => {
    const spaced = doc({
      ...SEQ,
      nodes: SEQ.nodes.map(n => (n.id === 'b' ? { ...n, room: 20 } : n)),
    });
    // b's layout place is 130, so with its room it is drawn at 150.
    const out = pure(spaced, spaceLifelines, {
      ids: ['a', 'b', 'c'],
      stems: { a: 0, b: 150, c: 200, d: 300 },
    });
    // Wanted at 100, 50 less than drawn: its room falls by 50, and c
    // takes the 50 back so it stays where it is drawn.
    expect(node(out.doc, 'b')).toMatchObject({ room: -30 });
    expect(node(out.doc, 'c')).toMatchObject({ room: 50 });
  });

  it('needs three lifelines and every tail', () => {
    expect(
      pure(SEQ, spaceLifelines, {
        ids: ['a', 'b'],
        stems: { a: 0, b: 10, c: 20, d: 30 },
      }).ops
    ).toEqual([]);
    expect(
      pure(SEQ, spaceLifelines, {
        ids: ['a', 'b', 'c'],
        stems: { a: 0, b: 10 },
      }).ops
    ).toEqual([]);
  });
});

describe('alignLifelineTops', () => {
  it('puts the headers on the row of the highest of them', () => {
    const dropped = doc({
      ...SEQ,
      nodes: SEQ.nodes.map(n =>
        n.id === 'b'
          ? { ...n, drop: 30 }
          : n.id === 'd'
            ? { ...n, drop: 12 }
            : n
      ),
    });
    const out = undoable(dropped, alignLifelineTops, { ids: ['b', 'd'] });
    expect(node(out.doc, 'b').drop).toBe(12);
    expect(node(out.doc, 'd').drop).toBe(12);
    const top = pure(dropped, alignLifelineTops, { ids: ['a', 'b', 'd'] });
    expect(node(top.doc, 'b')).not.toHaveProperty('drop');
    expect(node(top.doc, 'd')).not.toHaveProperty('drop');
  });

  it('leaves out a lifeline a message creates', () => {
    const created = doc({
      ...SEQ,
      nodes: SEQ.nodes.map(n =>
        n.id === 'c' ? { ...n, createAt: 1, drop: 5 } : n
      ),
    });
    expect(pure(created, alignLifelineTops, { ids: ['a', 'c'] }).ops).toEqual(
      []
    );
  });
});

describe('setCreatedBy and setDestroyedBy', () => {
  it('starts a lifeline at the message that arrives at it first', () => {
    const out = undoable(SEQ, setCreatedBy, { id: 'c', message: 'm1' });
    expect(node(out.doc, 'c').createAt).toBe(1);
    expect(
      node(pure(out.doc, setCreatedBy, { id: 'c', message: null }).doc, 'c')
    ).not.toHaveProperty('createAt');
  });

  it('refuses a message that leaves it, or one after its first', () => {
    expect(pure(SEQ, setCreatedBy, { id: 'c', message: 'm2' }).ops).toEqual([]);
    expect(pure(SEQ, setCreatedBy, { id: 'd', message: 'm3' }).ops).toEqual([]);
    expect(pure(SEQ, setCreatedBy, { id: 'd', message: 'm2' }).ops).not.toEqual(
      []
    );
  });

  it('ends a lifeline at its last message only', () => {
    const out = undoable(SEQ, setDestroyedBy, { id: 'd', message: 'm3' });
    expect(node(out.doc, 'd').destroyAt).toBe(3);
    expect(pure(SEQ, setDestroyedBy, { id: 'd', message: 'm2' }).ops).toEqual(
      []
    );
    expect(pure(SEQ, setDestroyedBy, { id: 'd', message: 'm0' }).ops).toEqual(
      []
    );
  });

  it('is governed by connect', () => {
    expect(
      refusedWith(SEQ, setDestroyedBy, { id: 'd', message: 'm3' }, 'connect')
    ).toEqual({ by: 'ability', ability: 'connect' });
  });
});

describe('Space evenly and Align tops on lifelines', () => {
  const boxes = {
    a: { x: -40, y: 0, w: 80, h: 40 },
    b: { x: 60, y: 0, w: 80, h: 40 },
    c: { x: 100, y: 0, w: 80, h: 40 },
    d: { x: 260, y: 0, w: 80, h: 40 },
    m0: { x: 0, y: 100, w: 100, h: 0 },
  };

  it('distributes lifelines across through spaceLifelines, by their drawn boxes', () => {
    const ids = ['a', 'b', 'c', 'd', 'm0'];
    expect(pure(SEQ, distribute, { ids, axis: 'h', boxes }).ops).toEqual(
      pure(SEQ, spaceLifelines, {
        ids: ['a', 'b', 'c', 'd'],
        stems: { a: 0, b: 100, c: 140, d: 300 },
      }).ops
    );
    expect(pure(SEQ, distribute, { ids, axis: 'v', boxes }).ops).toEqual([]);
  });

  it('aligns lifelines to the top through alignLifelineTops, and nothing else', () => {
    const dropped = doc({
      ...SEQ,
      nodes: SEQ.nodes.map(n => (n.id === 'b' ? { ...n, drop: 30 } : n)),
    });
    const top = pure(dropped, align, { ids: ['a', 'b'], edge: 'top', boxes });
    expect(top.ops).toEqual(
      pure(dropped, alignLifelineTops, { ids: ['a', 'b'] }).ops
    );
    expect(node(top.doc, 'b')).not.toHaveProperty('drop');
    expect(
      pure(dropped, align, { ids: ['a', 'b'], edge: 'left', boxes }).ops
    ).toEqual([]);
  });

  it('leaves a selection with other nodes in it to the boxes', () => {
    const mixed = doc({
      ...SEQ,
      kind: undefined,
      nodes: [
        ...SEQ.nodes.map(n => ({ ...n, group: 'seq' })),
        { id: 'x', label: 'x', x: 400, y: 0, w: 80, h: 40 },
        { id: 'y', label: 'y', x: 600, y: 20, w: 80, h: 40 },
      ],
      groups: [{ id: 'seq', frame: false, layout: { name: 'sequence' } }],
    });
    const out = pure(mixed, align, { ids: ['a', 'x', 'y'], edge: 'top' });
    expect(node(out.doc, 'y').y).toBe(0);
    expect(node(out.doc, 'a')).not.toHaveProperty('y');
  });
});
