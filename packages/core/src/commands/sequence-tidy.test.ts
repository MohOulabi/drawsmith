import { describe, expect, it } from 'vitest';
import type { DiagramDoc, DiagramEdge, DiagramNode } from '../model/types';
import { contextFor } from './model';
import { type TidySequenceArgs, tidySequence } from './sequence-tidy';
import { doc, pure, refusedWith, undoable } from './test-commands';
import { canTidy, tidy, tidySelection } from './tidy';

const life = (id: string, extra: Partial<DiagramNode> = {}): DiagramNode => ({
  id,
  label: id,
  shape: 'lifeline',
  ...extra,
});
const msg = (
  id: string,
  from: string,
  to: string,
  extra: Partial<DiagramEdge> = {}
): DiagramEdge => ({ id, from, to, variant: 'message', label: id, ...extra });

/* Spaced by hand: b pulled far closer to a than its words allow, c a
   little closer; m1 pulled up past its words, m2 nudged by 2, m3 pulled
   up a little after m2's room; b's header nearly on the top row, c's and
   d's nearly level. */
const SPACED: DiagramDoc = doc({
  kind: 'sequence',
  nodes: [
    life('a'),
    life('b', { room: -60, drop: 3 }),
    life('c', { room: -10, drop: 40 }),
    life('d', { drop: 43 }),
  ],
  edges: [
    msg('m0', 'a', 'b'),
    msg('m1', 'b', 'c', { room: -30 }),
    msg('m2', 'c', 'd', { room: 2 }),
    msg('m3', 'd', 'a', { room: -12 }),
  ],
});

const SLACK: TidySequenceArgs['slack'] = { b: 20, c: 20, m1: 10, m3: 20 };

const node = (d: DiagramDoc, id: string) =>
  d.nodes.find(n => n.id === id) as DiagramNode;
const edge = (d: DiagramDoc, id: string) =>
  d.edges.find(e => e.id === id) as DiagramEdge;

describe('tidySequence', () => {
  it('raises what is closer than its words allow by the least that clears, and keeps the rest', () => {
    const out = undoable(SPACED, tidySequence, { slack: SLACK });
    expect(node(out.doc, 'b').room).toBe(-20);
    expect(node(out.doc, 'c').room).toBe(-10);
    expect(edge(out.doc, 'm1').room).toBe(-10);
    expect(edge(out.doc, 'm3').room).toBe(-12);
  });

  it('gives back a room too small to see, unless the part after it stands close by it', () => {
    const out = pure(SPACED, tidySequence, { slack: SLACK }).doc;
    // m2's 2 stays: m3 after it stands closer than the layout's row.
    expect(edge(out, 'm2').room).toBe(2);
    const alone = doc({
      ...SPACED,
      edges: SPACED.edges.map(e => {
        if (e.id !== 'm3') return e;
        const { room: _room, ...rest } = e;
        return rest;
      }),
    });
    expect(edge(pure(alone, tidySequence, {}).doc, 'm2')).not.toHaveProperty(
      'room'
    );
  });

  it('puts headers nearly on one row on one row, and on the top row when nearly there', () => {
    const out = pure(SPACED, tidySequence, { slack: SLACK }).doc;
    expect(node(out, 'b')).not.toHaveProperty('drop');
    expect(node(out, 'c').drop).toBe(40);
    expect(node(out, 'd').drop).toBe(40);
  });

  it('raises a header that came down past the first message on its lifeline', () => {
    const low = doc({
      ...SPACED,
      nodes: [life('a'), life('b', { drop: 100 })],
      edges: [msg('m0', 'a', 'b')],
    });
    const out = pure(low, tidySequence, {
      boxes: { b: { x: 100, y: 120, w: 80, h: 40 } },
      lines: { m0: 140 },
    }).doc;
    // Its bottom at 160 must stand 8 above the line at 140: 28 higher.
    expect(node(out, 'b').drop).toBe(72);
  });

  it('changes nothing the second time', () => {
    const once = pure(SPACED, tidySequence, { slack: SLACK }).doc;
    expect(pure(once, tidySequence, { slack: SLACK }).ops).toEqual([]);
  });

  it('tidies only what ids names, and keeps locked parts as they are', () => {
    const only = pure(SPACED, tidySequence, { ids: ['b'], slack: SLACK }).doc;
    expect(node(only, 'b').room).toBe(-20);
    expect(edge(only, 'm1').room).toBe(-30);
    expect(node(only, 'd').drop).toBe(43);
    const locked = doc({
      ...SPACED,
      nodes: SPACED.nodes.map(n => (n.id === 'b' ? { ...n, locked: true } : n)),
    });
    const kept = pure(locked, tidySequence, { slack: SLACK }).doc;
    expect(node(kept, 'b')).toMatchObject({ room: -60, drop: 3 });
  });

  it('keeps order, sizes and what each part is pinned to', () => {
    const out = pure(SPACED, tidySequence, { slack: SLACK }).doc;
    expect(out.nodes.map(n => n.id)).toEqual(SPACED.nodes.map(n => n.id));
    expect(out.edges.map(e => [e.id, e.from, e.to])).toEqual(
      SPACED.edges.map(e => [e.id, e.from, e.to])
    );
  });

  it('is governed by move', () => {
    expect(refusedWith(SPACED, tidySequence, { slack: SLACK }, 'move')).toEqual(
      { by: 'ability', ability: 'move' }
    );
  });
});

describe('Tidy up on a sequence diagram', () => {
  it('tidies its spacing through tidySequence, reading the lines from the drawn boxes', () => {
    const boxes = {
      b: { x: 100, y: 120, w: 80, h: 40 },
      m0: { x: 0, y: 140, w: 100, h: 0 },
    };
    const low = doc({
      ...SPACED,
      nodes: [life('a'), life('b', { drop: 100 })],
      edges: [msg('m0', 'a', 'b')],
    });
    const out = undoable(low, tidy, { boxes });
    expect(out.doc).toEqual(
      pure(low, tidySequence, { boxes, lines: { m0: 140 } }).doc
    );
    expect(node(out.doc, 'b').drop).toBe(72);
  });

  it('keeps a person’s tight spacing up to the room the layout leaves round words', () => {
    const out = pure(SPACED, tidy, {}).doc;
    // b at -60 is raised to the 28 a message label's margins leave, c's
    // -10 kept; m1 at -30 is raised to the 14 below a row.
    expect(node(out, 'b').room).toBe(-28);
    expect(node(out, 'c').room).toBe(-10);
    expect(edge(out, 'm1').room).toBe(-14);
    expect(edge(out, 'm3').room).toBe(-12);
  });

  it('tidies only the selection with tidySelection', () => {
    const out = pure(SPACED, tidySelection, { ids: ['b'] }).doc;
    expect(node(out, 'b').room).toBe(-28);
    expect(edge(out, 'm1').room).toBe(-30);
  });

  it('is offered while a part holds spacing a person gave', () => {
    expect(canTidy(contextFor(SPACED), true)).toBe(true);
    expect(canTidy(contextFor(SPACED, { selection: ['m2'] }), false)).toBe(
      true
    );
    const plain = doc({
      kind: 'sequence',
      nodes: [life('a'), life('b')],
      edges: [msg('m0', 'a', 'b')],
    });
    expect(canTidy(contextFor(plain), true)).toBe(false);
    expect(
      canTidy(
        contextFor(SPACED, { policy: { abilities: { move: false } } }),
        true
      )
    ).toBe(false);
  });
});
