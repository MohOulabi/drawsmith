import { describe, expect, it } from 'vitest';
import type { DiagramDoc, DiagramNode } from '../model/types';
import {
  addActivation,
  addNote,
  moveActivation,
  moveNote,
  resizeActivation,
} from './sequence-parts';
import { doc, pure, refusedWith, undoable } from './test-commands';

const life = (id: string): DiagramNode => ({
  id,
  label: id,
  shape: 'lifeline',
});
const msg = (id: string, from: string, to: string) => ({
  id,
  from,
  to,
  variant: 'message' as const,
  label: id,
});

/* Three lifelines and four messages, a bar on b over m1 and m2, and a
   note over a before m1. */
const SEQ: DiagramDoc = doc({
  kind: 'sequence',
  nodes: [
    life('a'),
    life('b'),
    life('c'),
    {
      id: 'bar',
      label: '',
      shape: 'rect',
      lifeline: 'b',
      messageRange: { from: 1, to: 2 },
    },
    {
      id: 'n',
      label: 'n',
      shape: 'note',
      lifeline: 'a',
      messageRange: { from: 0, to: 1 },
    },
  ],
  edges: [
    msg('m0', 'a', 'b'),
    msg('m1', 'b', 'c'),
    msg('m2', 'c', 'b'),
    msg('m3', 'b', 'a'),
  ],
});

/* The same diagram as a region of a free canvas, with a flowchart line
   before its messages, so the document's message indices and the
   diagram's turns agree only by counting messages alone. */
const REGION: DiagramDoc = doc({
  nodes: [
    ...SEQ.nodes.map(n => ({ ...n, group: 'seq' })),
    { id: 'x', label: 'x', x: 500, y: 0, w: 80, h: 40 },
    { id: 'y', label: 'y', x: 500, y: 100, w: 80, h: 40 },
  ],
  edges: [{ id: 'xy', from: 'x', to: 'y' }, ...SEQ.edges],
  groups: [
    {
      id: 'seq',
      frame: false,
      layout: { name: 'sequence' },
      x: 0,
      y: 0,
      w: 400,
      h: 300,
    },
  ],
});

const node = (d: DiagramDoc, id: string) =>
  d.nodes.find(n => n.id === id) as DiagramNode;

describe('addActivation', () => {
  it('adds a bar on a lifeline over the messages named, in either order, and selects it', () => {
    const out = undoable(SEQ, addActivation, {
      lifeline: 'c',
      from: 'm2',
      to: 'm1',
      id: 'act',
    });
    expect(node(out.doc, 'act')).toMatchObject({
      shape: 'rect',
      label: '',
      lifeline: 'c',
      messageRange: { from: 1, to: 2 },
    });
    expect(out.selection).toEqual(['act']);
  });

  it('covers one message when given one, and joins the region', () => {
    const out = pure(REGION, addActivation, {
      lifeline: 'a',
      from: 'm3',
      id: 'act',
    });
    expect(node(out.doc, 'act')).toMatchObject({
      group: 'seq',
      messageRange: { from: 3, to: 3 },
    });
  });

  it('does nothing for a message of no diagram, a node that is no lifeline, or a locked lifeline', () => {
    expect(
      pure(REGION, addActivation, { lifeline: 'a', from: 'xy' }).ops
    ).toEqual([]);
    expect(
      pure(REGION, addActivation, { lifeline: 'x', from: 'm0' }).ops
    ).toEqual([]);
    const locked = doc({
      ...SEQ,
      nodes: SEQ.nodes.map(n => (n.id === 'a' ? { ...n, locked: true } : n)),
    });
    expect(
      pure(locked, addActivation, { lifeline: 'a', from: 'm0' }).ops
    ).toEqual([]);
  });
});

describe('moveActivation', () => {
  it('slides a bar along its messages, keeping how many it covers', () => {
    const out = undoable(SEQ, moveActivation, { id: 'bar', from: 'm2' });
    expect(node(out.doc, 'bar').messageRange).toEqual({ from: 2, to: 3 });
  });

  it('holds as many as there are after the message it now starts at', () => {
    const out = pure(SEQ, moveActivation, { id: 'bar', from: 'm3' });
    expect(node(out.doc, 'bar').messageRange).toEqual({ from: 3, to: 3 });
  });

  it('moves a bar to another lifeline and along at once', () => {
    const out = pure(SEQ, moveActivation, {
      id: 'bar',
      lifeline: 'a',
      from: 'm0',
    });
    expect(node(out.doc, 'bar')).toMatchObject({
      lifeline: 'a',
      messageRange: { from: 0, to: 1 },
    });
  });

  it('counts the diagram’s messages in a region', () => {
    const out = pure(REGION, moveActivation, { id: 'bar', from: 'm0' });
    expect(node(out.doc, 'bar').messageRange).toEqual({ from: 0, to: 1 });
  });

  it('does nothing when move is off, for a note, or where it stands', () => {
    expect(
      refusedWith(SEQ, moveActivation, { id: 'bar', from: 'm2' }, 'move')
    ).toEqual({ by: 'ability', ability: 'move' });
    expect(pure(SEQ, moveActivation, { id: 'n', from: 'm2' }).ops).toEqual([]);
    expect(pure(SEQ, moveActivation, { id: 'bar', from: 'm1' }).ops).toEqual(
      []
    );
  });
});

describe('resizeActivation', () => {
  it('moves one end to another message', () => {
    expect(
      node(undoable(SEQ, resizeActivation, { id: 'bar', to: 'm3' }).doc, 'bar')
        .messageRange
    ).toEqual({ from: 1, to: 3 });
    expect(
      node(pure(SEQ, resizeActivation, { id: 'bar', from: 'm0' }).doc, 'bar')
        .messageRange
    ).toEqual({ from: 0, to: 2 });
  });

  it('stops an end taken past the other at it', () => {
    expect(
      node(pure(SEQ, resizeActivation, { id: 'bar', from: 'm3' }).doc, 'bar')
        .messageRange
    ).toEqual({ from: 2, to: 2 });
    expect(
      node(pure(SEQ, resizeActivation, { id: 'bar', to: 'm0' }).doc, 'bar')
        .messageRange
    ).toEqual({ from: 1, to: 1 });
  });

  it('is governed by resize', () => {
    expect(
      refusedWith(SEQ, resizeActivation, { id: 'bar', to: 'm3' }, 'resize')
    ).toEqual({ by: 'ability', ability: 'resize' });
  });
});

describe('addNote', () => {
  it('adds a note over a lifeline at a place in time, sharing the fragments of the message before it', () => {
    const out = undoable(SEQ, addNote, {
      lifeline: 'b',
      index: 2,
      label: 'hi',
      id: 'k',
    });
    expect(node(out.doc, 'k')).toMatchObject({
      shape: 'note',
      label: 'hi',
      lifeline: 'b',
      messageRange: { from: 1, to: 2 },
    });
    expect(out.selection).toEqual(['k']);
  });

  it('shares the message after it when asked, and goes after the last when no place is given', () => {
    expect(
      node(
        pure(SEQ, addNote, { lifeline: 'b', index: 2, joins: 'after', id: 'k' })
          .doc,
        'k'
      ).messageRange
    ).toEqual({ from: 2, to: 2 });
    expect(
      node(pure(SEQ, addNote, { lifeline: 'b', id: 'k' }).doc, 'k').messageRange
    ).toEqual({ from: 3, to: 4 });
    expect(
      node(pure(SEQ, addNote, { lifeline: 'b', index: 0, id: 'k' }).doc, 'k')
        .messageRange
    ).toEqual({ from: 0, to: 0 });
  });

  it('sits beside a lifeline, or over two, never both', () => {
    expect(
      node(
        pure(SEQ, addNote, { lifeline: 'a', side: 'left', id: 'k' }).doc,
        'k'
      )
    ).toMatchObject({ noteSide: 'left' });
    const over = node(
      pure(SEQ, addNote, {
        lifeline: 'a',
        lifelineTo: 'c',
        side: 'left',
        id: 'k',
      }).doc,
      'k'
    );
    expect(over.lifelineTo).toBe('c');
    expect(over.noteSide).toBeUndefined();
  });

  it('does nothing over a lifeline of another diagram or the same one twice', () => {
    expect(pure(SEQ, addNote, { lifeline: 'a', lifelineTo: 'a' }).ops).toEqual(
      []
    );
    expect(
      pure(REGION, addNote, { lifeline: 'a', lifelineTo: 'x' }).ops
    ).toEqual([]);
  });
});

describe('moveNote', () => {
  it('moves a note to another lifeline, side and place in time as one step', () => {
    const out = undoable(SEQ, moveNote, {
      id: 'n',
      lifeline: 'c',
      side: 'right',
      index: 3,
    });
    expect(node(out.doc, 'n')).toMatchObject({
      lifeline: 'c',
      noteSide: 'right',
      messageRange: { from: 2, to: 3 },
    });
  });

  it('puts a note over its lifeline again, and stretches it over two', () => {
    const beside = pure(SEQ, moveNote, { id: 'n', side: 'left' }).doc;
    expect(
      node(pure(beside, moveNote, { id: 'n', side: null }).doc, 'n')
    ).not.toHaveProperty('noteSide');
    const wide = pure(beside, moveNote, { id: 'n', lifelineTo: 'b' }).doc;
    expect(node(wide, 'n')).toMatchObject({ lifelineTo: 'b' });
    expect(node(wide, 'n')).not.toHaveProperty('noteSide');
    expect(
      node(pure(wide, moveNote, { id: 'n', lifelineTo: null }).doc, 'n')
    ).not.toHaveProperty('lifelineTo');
  });

  it('takes it back to one lifeline when moved onto its second', () => {
    const wide = pure(SEQ, moveNote, { id: 'n', lifelineTo: 'b' }).doc;
    const out = node(pure(wide, moveNote, { id: 'n', lifeline: 'b' }).doc, 'n');
    expect(out.lifeline).toBe('b');
    expect(out).not.toHaveProperty('lifelineTo');
  });

  it('does nothing when move is off, or when nothing changes', () => {
    expect(
      refusedWith(SEQ, moveNote, { id: 'n', lifeline: 'b' }, 'move')
    ).toEqual({ by: 'ability', ability: 'move' });
    expect(pure(SEQ, moveNote, { id: 'n', lifeline: 'a' }).ops).toEqual([]);
    expect(pure(SEQ, moveNote, { id: 'bar', lifeline: 'a' }).ops).toEqual([]);
  });
});
