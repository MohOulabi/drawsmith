import { describe, expect, it } from 'vitest';
import type { DiagramDoc } from '../model/types';
import { policyRefusal } from '../store/gate';
import { connect } from './elements';
import { contextFor } from './model';
import { addMessage, moveLifeline, moveMessage, sequenceOf } from './sequence';
import { doc, pure, undoable } from './test-commands';

/* A sequence diagram with a bar over the first two messages, an alt
   fragment over messages 1 and 2 with a section at 2, a note tied to the
   last message, and a lifeline created by message 1. */
const SEQ: DiagramDoc = doc({
  kind: 'sequence',
  nodes: [
    { id: 'a', shape: 'lifeline', label: 'A' },
    { id: 'b', shape: 'lifeline', label: 'B' },
    { id: 'c', shape: 'lifeline', label: 'C', createAt: 1 },
    { id: 'bar', lifeline: 'b', messageRange: { from: 0, to: 1 } },
    {
      id: 'alt',
      shape: 'fragment',
      label: 'alt',
      messageRange: { from: 1, to: 2 },
      branches: [{ at: 2, label: 'else' }],
    },
    {
      id: 'note',
      shape: 'note',
      label: 'later',
      lifeline: 'a',
      messageRange: { from: 3, to: 3 },
    },
  ],
  edges: [
    { id: 'm0', from: 'a', to: 'b', variant: 'message', label: 'ask' },
    { id: 'm1', from: 'b', to: 'c', variant: 'message', label: 'make' },
    { id: 'm2', from: 'b', to: 'a', variant: 'message', label: 'no' },
    { id: 'm3', from: 'a', to: 'a', variant: 'message', label: 'think' },
  ],
});

/* The same diagram as a region beside a box, with a line from the box to
   a lifeline that is not a message. */
const CANVAS: DiagramDoc = {
  ...SEQ,
  kind: 'free',
  groups: [{ id: 'seq', frame: false, layout: { name: 'sequence' } }],
  nodes: [
    { id: 'box', label: 'Box', x: -300, y: 0 },
    ...SEQ.nodes.map(n => ({ ...n, group: 'seq' })),
  ],
  edges: [{ id: 'plain', from: 'box', to: 'a' }, ...SEQ.edges],
};

const node = (d: DiagramDoc, id: string) => d.nodes.find(n => n.id === id);
const order = (d: DiagramDoc) =>
  d.edges.filter(e => e.variant === 'message').map(e => e.id);

describe('sequenceOf', () => {
  it('reads the whole document, or the region an element is in', () => {
    expect(sequenceOf(SEQ, 'm2')?.region).toBe(null);
    expect(sequenceOf(SEQ, 'bar')?.lifelines.map(n => n.id)).toEqual([
      'a',
      'b',
      'c',
    ]);
    const r = sequenceOf(CANVAS, 'b');
    expect(r?.region).toBe('seq');
    expect(r?.messages.map(e => e.id)).toEqual(['m0', 'm1', 'm2', 'm3']);
    expect(sequenceOf(CANVAS, 'box')).toBeUndefined();
  });
});

describe('addMessage', () => {
  it('adds a message at its place in time, and the ranges follow the rule', () => {
    const r = pure(SEQ, addMessage, { from: 'a', to: 'c', index: 2 });
    const id = r.select?.[0] as string;
    expect(order(r.doc)).toEqual(['m0', 'm1', id, 'm2', 'm3']);
    expect(r.doc.edges.find(e => e.id === id)).toMatchObject({
      from: 'a',
      to: 'c',
      variant: 'message',
    });
    // No kind of its own: the format's default, a call.
    expect(r.doc.edges.find(e => e.id === id)?.messageType).toBeUndefined();
    // After the fragment's first message: inside it. The bar ended before.
    expect(node(r.doc, 'alt')?.messageRange).toEqual({ from: 1, to: 3 });
    expect(node(r.doc, 'bar')?.messageRange).toEqual({ from: 0, to: 1 });
    expect(node(r.doc, 'note')?.messageRange).toEqual({ from: 4, to: 4 });
    undoable(SEQ, addMessage, { from: 'a', to: 'c', index: 2 });
  });

  it('goes after the last message without a place, and loops on one lifeline', () => {
    const r = pure(SEQ, addMessage, { from: 'b', to: 'b' });
    expect(order(r.doc).at(-1)).toBe(r.select?.[0]);
    const first = pure(SEQ, addMessage, { from: 'b', to: 'a', index: 0 });
    expect(order(first.doc)[0]).toBe(first.select?.[0]);
    expect(node(first.doc, 'c')?.createAt).toBe(2);
  });

  it('counts places within a region, and refuses lifelines of two diagrams', () => {
    const r = pure(CANVAS, addMessage, { from: 'c', to: 'a', index: 4 });
    expect(order(r.doc)).toEqual(['m0', 'm1', 'm2', 'm3', r.select?.[0]]);
    expect(r.doc.edges[0]?.id).toBe('plain');
    expect(pure(CANVAS, addMessage, { from: 'box', to: 'a' }).ops).toEqual([]);
    expect(pure(SEQ, addMessage, { from: 'a', to: 'bar' }).ops).toEqual([]);
  });

  it('is what connect does between two lifelines of one diagram', () => {
    const r = pure(CANVAS, connect, { from: 'b', to: 'c' });
    expect(order(r.doc)).toEqual(['m0', 'm1', 'm2', 'm3', r.select?.[0]]);
    expect(r.doc.edges.at(-1)?.id).toBe(r.select?.[0]);
    expect(r.doc.edges.find(e => e.id === r.select?.[0])?.variant).toBe(
      'message'
    );
  });

  it('adds nothing at a locked lifeline or in a locked region', () => {
    const locked = {
      ...SEQ,
      nodes: SEQ.nodes.map(n => (n.id === 'b' ? { ...n, locked: true } : n)),
    };
    expect(pure(locked, addMessage, { from: 'a', to: 'b' }).ops).toEqual([]);
    const region = {
      ...CANVAS,
      groups: [
        { id: 'seq', frame: false, locked: true, layout: { name: 'sequence' } },
      ],
    } as DiagramDoc;
    expect(pure(region, addMessage, { from: 'a', to: 'c' }).ops).toEqual([]);
  });

  it('is a connection to the policy: the switch and the host are asked', () => {
    const off = contextFor(SEQ, { policy: { abilities: { connect: false } } });
    expect(
      policyRefusal(off, addMessage, { from: 'a', to: 'b' })
    ).toMatchObject({ by: 'ability', ability: 'connect' });
    const host = contextFor(SEQ, {
      policy: {
        canConnect: q =>
          q.to.id === 'c'
            ? { allowed: false, reason: 'C takes nothing' }
            : true,
      },
    });
    expect(
      policyRefusal(host, addMessage, { from: 'a', to: 'c' })
    ).toMatchObject({ by: 'canConnect', reason: 'C takes nothing' });
    expect(policyRefusal(host, addMessage, { from: 'a', to: 'b' })).toBe(null);
  });
});

describe('moveMessage', () => {
  it('moves a message in time; a range keeps the messages it covered', () => {
    // m2 to the very start: it leaves the fragment, which keeps m1 alone.
    const r = pure(SEQ, moveMessage, { id: 'm2', index: 0 });
    expect(order(r.doc)).toEqual(['m2', 'm0', 'm1', 'm3']);
    expect(node(r.doc, 'alt')?.messageRange).toEqual({ from: 2, to: 2 });
    expect(node(r.doc, 'bar')?.messageRange).toEqual({ from: 1, to: 2 });
    expect(node(r.doc, 'c')?.createAt).toBe(2);
    undoable(SEQ, moveMessage, { id: 'm2', index: 0 });
  });

  it('takes a note that covered only that message with it', () => {
    const r = pure(SEQ, moveMessage, { id: 'm3', index: 0 });
    expect(order(r.doc)).toEqual(['m3', 'm0', 'm1', 'm2']);
    expect(node(r.doc, 'note')?.messageRange).toEqual({ from: 0, to: 0 });
  });

  it('joins a fragment when it lands inside its span', () => {
    const r = pure(SEQ, moveMessage, { id: 'm0', index: 1 });
    expect(order(r.doc)).toEqual(['m1', 'm0', 'm2', 'm3']);
    expect(node(r.doc, 'alt')?.messageRange).toEqual({ from: 0, to: 2 });
  });

  it('counts places within a region and keeps other lines where they are', () => {
    const r = pure(CANVAS, moveMessage, { id: 'm0', index: 3 });
    expect(r.doc.edges.map(e => e.id)).toEqual([
      'plain',
      'm1',
      'm2',
      'm3',
      'm0',
    ]);
  });

  it('does nothing at its own place, for a locked message, or for a plain line', () => {
    expect(pure(SEQ, moveMessage, { id: 'm1', index: 1 }).ops).toEqual([]);
    const locked = {
      ...SEQ,
      edges: SEQ.edges.map(e => (e.id === 'm1' ? { ...e, locked: true } : e)),
    };
    expect(pure(locked, moveMessage, { id: 'm1', index: 0 }).ops).toEqual([]);
    expect(pure(CANVAS, moveMessage, { id: 'plain', index: 0 }).ops).toEqual(
      []
    );
  });
});

describe('moveLifeline', () => {
  it('moves a lifeline among the lifelines, and nothing else', () => {
    const r = pure(SEQ, moveLifeline, { id: 'c', index: 0 });
    expect(r.doc.nodes.map(n => n.id)).toEqual([
      'c',
      'a',
      'b',
      'bar',
      'alt',
      'note',
    ]);
    expect(r.doc.edges).toEqual(SEQ.edges);
    const last = pure(SEQ, moveLifeline, { id: 'a', index: 9 });
    expect(last.doc.nodes.map(n => n.id).slice(0, 3)).toEqual(['b', 'c', 'a']);
    undoable(SEQ, moveLifeline, { id: 'c', index: 0 });
  });

  it('counts places within a region, refusing a locked lifeline', () => {
    const r = pure(CANVAS, moveLifeline, { id: 'a', index: 2 });
    expect(r.doc.nodes.map(n => n.id).slice(0, 4)).toEqual([
      'box',
      'b',
      'c',
      'a',
    ]);
    const locked = {
      ...SEQ,
      nodes: SEQ.nodes.map(n => (n.id === 'a' ? { ...n, locked: true } : n)),
    };
    expect(pure(locked, moveLifeline, { id: 'a', index: 1 }).ops).toEqual([]);
    expect(pure(SEQ, moveLifeline, { id: 'a', index: 0 }).ops).toEqual([]);
    expect(pure(CANVAS, moveLifeline, { id: 'box', index: 0 }).ops).toEqual([]);
  });

  it('is a move to the policy', () => {
    const off = contextFor(SEQ, { policy: { abilities: { move: false } } });
    expect(
      policyRefusal(off, moveLifeline, { id: 'c', index: 0 })
    ).toMatchObject({ by: 'ability', ability: 'move' });
    expect(
      policyRefusal(off, moveMessage, { id: 'm1', index: 0 })
    ).toMatchObject({ by: 'ability', ability: 'move' });
  });
});
