import { describe, expect, it } from 'vitest';
import type { DiagramDoc, DiagramEdge, DiagramNode } from '../model/types';
import { keepDrawnSpacing } from './sequence-room';
import { doc, pure, refusedWith, undoable } from './test-commands';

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

/* Three lifelines and two messages, every one placed. */
const PLACED: DiagramDoc = doc({
  kind: 'sequence',
  nodes: [
    life('a', { x: 0, y: 0 }),
    life('b', { x: 200, y: 0 }),
    life('c', { x: 500, y: 30 }),
  ],
  edges: [msg('m0', 'a', 'b', { y: 100 }), msg('m1', 'b', 'c', { y: 200 })],
});

/* Where the layout puts each part with no places: tails 150 apart, lines
   50 apart. */
const AUTO = { a: 40, b: 190, c: 340 };
const AUTO_LINES = { m0: 90, m1: 140 };

const node = (d: DiagramDoc, id: string) =>
  d.nodes.find(n => n.id === id) as DiagramNode;
const edge = (d: DiagramDoc, id: string) =>
  d.edges.find(e => e.id === id) as DiagramEdge;

describe('keepDrawnSpacing', () => {
  it('takes the places away and gives each part the room that keeps it where it is drawn', () => {
    const out = undoable(PLACED, keepDrawnSpacing, {
      id: 'a',
      stems: { a: 40, b: 240, c: 540 },
      auto: AUTO,
      drops: { c: 30 },
      lines: { m0: 100, m1: 200 },
      autoLines: AUTO_LINES,
    }).doc;
    expect(node(out, 'a')).toEqual(life('a'));
    expect(node(out, 'b')).toEqual(life('b', { room: 50 }));
    expect(node(out, 'c')).toEqual(life('c', { room: 150, drop: 30 }));
    expect(edge(out, 'm0')).toEqual(msg('m0', 'a', 'b', { room: 10 }));
    expect(edge(out, 'm1')).toEqual(msg('m1', 'b', 'c', { room: 50 }));
  });

  it('gives the messages back to the layout without their lines', () => {
    const out = pure(PLACED, keepDrawnSpacing, {
      id: 'm0',
      stems: { a: 40, b: 190, c: 340 },
      auto: AUTO,
    }).doc;
    expect(out.nodes).toEqual([life('a'), life('b'), life('c')]);
    expect(out.edges).toEqual([msg('m0', 'a', 'b'), msg('m1', 'b', 'c')]);
  });

  it('reads a diagram drawn right to left and one in a region', () => {
    const rtl = doc({ ...PLACED, direction: 'RL' });
    const out = pure(rtl, keepDrawnSpacing, {
      id: 'a',
      stems: { a: 540, b: 340, c: 40 },
      auto: { a: 340, b: 190, c: 40 },
    }).doc;
    expect(node(out, 'a')).not.toHaveProperty('room');
    expect(node(out, 'b').room).toBe(50);
    expect(node(out, 'c').room).toBe(150);
    const region = doc({
      nodes: PLACED.nodes.map(n => ({ ...n, group: 'seq' })),
      edges: PLACED.edges,
      groups: [{ id: 'seq', frame: false, layout: { name: 'sequence' } }],
    });
    const inside = pure(region, keepDrawnSpacing, {
      id: 'seq',
      stems: { a: 40, b: 240, c: 340 },
      auto: AUTO,
    }).doc;
    expect(node(inside, 'b').room).toBe(50);
    expect(node(inside, 'a')).not.toHaveProperty('x');
  });

  it('does nothing for a diagram that does not hold every place, or a tail not given', () => {
    const loose = doc({
      ...PLACED,
      edges: [msg('m0', 'a', 'b'), PLACED.edges[1] as DiagramEdge],
    });
    expect(
      pure(loose, keepDrawnSpacing, { id: 'a', stems: AUTO, auto: AUTO }).ops
    ).toEqual([]);
    expect(
      pure(PLACED, keepDrawnSpacing, {
        id: 'a',
        stems: { a: 40, b: 190 },
        auto: AUTO,
      }).ops
    ).toEqual([]);
  });

  it('is governed by move', () => {
    expect(
      refusedWith(
        PLACED,
        keepDrawnSpacing,
        { id: 'a', stems: AUTO, auto: AUTO },
        'move'
      )
    ).toEqual({ by: 'ability', ability: 'move' });
  });
});
