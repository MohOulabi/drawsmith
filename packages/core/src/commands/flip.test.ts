import { describe, expect, it } from 'vitest';

import { rotatedBounds } from '../geometry/angle';
import { defineKind } from '../kinds/kind';
import type { DiagramDoc, DiagramEdge, DiagramNode } from '../model/types';
import { flip } from './flip';
import { ABILITY_COMMANDS, BEND_COMMANDS } from './policy';
import { doc, pure, refusedWith, undoable } from './test-commands';
import { random } from './test-tidy';

function nodeOf(d: DiagramDoc, id: string): DiagramNode | undefined {
  return d.nodes.find(n => n.id === id);
}

function edgeOf(d: DiagramDoc, id: string): DiagramEdge | undefined {
  return d.edges.find(e => e.id === id);
}

/** `v` with every object's keys sorted, so two documents compare by what
 *  they hold whatever order an op wrote their fields in. */
function sorted(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sorted);
  if (v && typeof v === 'object')
    return Object.fromEntries(
      Object.keys(v)
        .sort()
        .map(k => [k, sorted((v as Record<string, unknown>)[k])])
    );
  return v;
}

const PAIR = doc({
  nodes: [
    { id: 'a', x: 0, y: 0, w: 100, h: 50, label: 'A' },
    { id: 'b', x: 300, y: 100, w: 100, h: 50, label: 'B', angle: 30 },
  ],
  edges: [
    {
      id: 'ab',
      from: 'a',
      to: 'b',
      fromPort: 'right',
      fromAt: 0.25,
      waypoints: [
        { x: 200, y: 25 },
        { x: 200, y: 125 },
      ],
      labelAt: 0.5,
      labelOffset: 12,
    },
  ],
});

describe('flip', () => {
  it('mirrors one node in place, giving and taking its flag', () => {
    const once = pure(PAIR, flip, { ids: ['a'], axis: 'h' });
    expect(nodeOf(once.doc, 'a')).toMatchObject({ x: 0, y: 0, flipX: true });
    const twice = pure(once.doc, flip, { ids: ['a'], axis: 'h' });
    expect(nodeOf(twice.doc, 'a')).not.toHaveProperty('flipX');
    const down = pure(PAIR, flip, { ids: ['a'], axis: 'v' });
    expect(nodeOf(down.doc, 'a')).toMatchObject({ flipY: true });
    expect(nodeOf(down.doc, 'a')).not.toHaveProperty('flipX');
  });

  it('negates a turn, so the picture is mirrored', () => {
    const out = pure(PAIR, flip, { ids: ['b'], axis: 'h' });
    expect(nodeOf(out.doc, 'b')).toMatchObject({ angle: 330, flipX: true });
    const down = pure(PAIR, flip, { ids: ['b'], axis: 'v' });
    expect(nodeOf(down.doc, 'b')).toMatchObject({ angle: 330, flipY: true });
  });

  it('mirrors a selection about the centre of the box round it', () => {
    const out = pure(PAIR, flip, { ids: ['a', 'b'], axis: 'h' });
    const a = nodeOf(out.doc, 'a') as DiagramNode;
    const b = nodeOf(out.doc, 'b') as DiagramNode;
    // The box round both runs from a's left edge to the right of b's
    // turned bounds, and each centre is mirrored across its middle.
    const turned = rotatedBounds({ x: 300, y: 100, w: 100, h: 50, angle: 30 });
    const c2 = turned.x + turned.w;
    const centre = (n: DiagramNode) => (n.x as number) + (n.w as number) / 2;
    expect(centre(a)).toBeCloseTo(c2 - 50, 1);
    expect(centre(b)).toBeCloseTo(c2 - 350, 1);
    expect(a.y).toBe(0);
    expect(b.y).toBe(100);
  });

  it('mirrors the bends and the label side of a line with both ends in', () => {
    const out = pure(PAIR, flip, { ids: ['a', 'b'], axis: 'h' });
    const e = edgeOf(out.doc, 'ab') as DiagramEdge;
    const a = nodeOf(out.doc, 'a') as DiagramNode;
    const c2 = (a.x as number) + (a.w as number) / 2 + 50;
    expect(e.waypoints?.map(p => p.x)).toEqual([c2 - 200, c2 - 200]);
    expect(e.waypoints?.map(p => p.y)).toEqual([25, 125]);
    expect(e.labelOffset).toBe(-12);
    expect(e.labelAt).toBe(0.5);
    // The end is on a flipped node: its side and place are the node's own.
    expect(e.fromPort).toBe('right');
    expect(e.fromAt).toBe(0.25);
  });

  it('keeps the bends a move keeps on a line with one end in', () => {
    const one = doc({
      nodes: [
        { id: 'a', x: 0, y: 0, w: 100, h: 50 },
        { id: 'b', x: 300, y: 0, w: 100, h: 50 },
        { id: 'c', x: 0, y: 300, w: 100, h: 50 },
      ],
      edges: [
        {
          id: 'ac',
          from: 'a',
          to: 'c',
          waypoints: [
            { x: 50, y: 150 },
            { x: 50, y: 200 },
          ],
        },
      ],
    });
    // Only a and b move: a crosses to where b stood, so the bends that
    // would now turn back go, as a move of a would drop them.
    const out = pure(one, flip, { ids: ['a', 'b'], axis: 'h' });
    expect(nodeOf(out.doc, 'a')?.x).toBe(300);
    const kept = edgeOf(out.doc, 'ac')?.waypoints;
    expect(kept).not.toEqual([
      { x: 350, y: 150 },
      { x: 350, y: 200 },
    ]);
    // A move of a alone by the same distance leaves the same bends.
    const near = pure(one, flip, { ids: ['a'], axis: 'h' });
    expect(edgeOf(near.doc, 'ac')?.waypoints).toEqual(one.edges[0]?.waypoints);
  });

  it('leaves locked nodes and members of a stack where they are', () => {
    const d = doc({
      nodes: [
        { id: 'a', x: 0, y: 0, w: 100, h: 50 },
        { id: 'l', x: 300, y: 0, w: 100, h: 50, locked: true },
        { id: 'm', w: 80, h: 30, group: 's' },
        { id: 'n', w: 80, h: 30, group: 's' },
      ],
      edges: [],
      groups: [
        { id: 's', x: 500, y: 0, w: 120, h: 100, layout: { name: 'stack' } },
      ],
    });
    const locked = pure(d, flip, { ids: ['a', 'l'], axis: 'h' });
    expect(nodeOf(locked.doc, 'l')).toEqual(nodeOf(d, 'l'));
    expect(nodeOf(locked.doc, 'a')).toMatchObject({ x: 0, flipX: true });
    const member = pure(d, flip, { ids: ['m'], axis: 'h' });
    expect(member.ops).toEqual([]);
    // A stack moves whole and its members get no flag.
    const whole = pure(d, flip, { ids: ['a', 's'], axis: 'h' });
    expect(whole.doc.groups?.find(g => g.id === 's')).toMatchObject({
      x: 0,
    });
    expect(nodeOf(whole.doc, 'a')).toMatchObject({ x: 520, flipX: true });
    expect(nodeOf(whole.doc, 'm')).not.toHaveProperty('flipX');
    // Locked for a person, a program's own edit still flips it.
    const own = pure(
      d,
      flip,
      { ids: ['l'], axis: 'h' },
      { ignorePolicy: true }
    );
    expect(nodeOf(own.doc, 'l')).toMatchObject({ flipX: true });
  });

  it('swaps the ends on frames and refused nodes, which get no flag', () => {
    const d = doc({
      nodes: [
        { id: 'a', x: 0, y: 0, w: 100, h: 50, group: 'f' },
        { id: 't', x: 300, y: 0, w: 100, h: 50, shape: 'text', label: 'T' },
        { id: 'bar', x: 300, y: 200, w: 120, h: 8, shape: 'bar' },
      ],
      edges: [
        {
          id: 'to-t',
          from: 'a',
          to: 't',
          fromPort: 'right',
          toPort: 'top',
          toAt: 0.25,
        },
        { id: 'to-f', from: 'bar', to: 'f', fromPort: 'left', toPort: 'right' },
        { id: 'loop', from: 't', to: 't' },
      ],
      groups: [{ id: 'f', label: 'F', x: -20, y: -40, w: 140, h: 110 }],
    });
    const out = pure(d, flip, { ids: ['f', 't', 'bar'], axis: 'h' });
    expect(nodeOf(out.doc, 't')).not.toHaveProperty('flipX');
    expect(nodeOf(out.doc, 'bar')).not.toHaveProperty('flipX');
    expect(nodeOf(out.doc, 'a')).toMatchObject({ flipX: true });
    expect(out.doc.groups?.[0]).not.toHaveProperty('flipX');
    const toT = edgeOf(out.doc, 'to-t') as DiagramEdge;
    // On the flipped node the side is its own; on the text it swaps.
    expect(toT.fromPort).toBe('right');
    expect(toT.toPort).toBe('top');
    expect(toT.toAt).toBe(0.75);
    const toF = edgeOf(out.doc, 'to-f') as DiagramEdge;
    expect(toF.fromPort).toBe('right');
    expect(toF.toPort).toBe('left');
    expect(edgeOf(out.doc, 'loop')?.loopSide).toBe('left');
    // Down, left and right stay, and a place along a side reverses.
    const down = pure(d, flip, { ids: ['f', 't', 'bar'], axis: 'v' });
    expect(edgeOf(down.doc, 'to-t')).toMatchObject({
      toPort: 'bottom',
      toAt: 0.25,
    });
    expect(edgeOf(down.doc, 'loop')).not.toHaveProperty('loopSide');
  });

  it("reads a kind's shape that says it is never mirrored", () => {
    const step = {
      name: 'custom:step',
      size: { w: 100, h: 50 },
      outline: (w: number, h: number) => `M0 0H${w}V${h}H0Z`,
      flips: false,
    };
    const kinds = [defineKind({ name: 'custom:steps', shapes: [step] })];
    const d = doc({
      nodes: [
        { id: 's', x: 0, y: 0, w: 100, h: 50, shape: 'custom:step' },
        { id: 'a', x: 300, y: 0, w: 100, h: 50 },
      ],
      edges: [{ id: 'sa', from: 's', to: 'a', fromPort: 'right' }],
    });
    const out = pure(d, flip, { ids: ['s', 'a'], axis: 'h' }, { kinds });
    expect(nodeOf(out.doc, 's')).not.toHaveProperty('flipX');
    expect(nodeOf(out.doc, 's')?.x).toBe(300);
    expect(edgeOf(out.doc, 'sa')?.fromPort).toBe('left');
    expect(nodeOf(out.doc, 'a')).toMatchObject({ x: 0, flipX: true });
  });

  it("reads a host's own shape that says it is never mirrored", () => {
    const shapes = [
      {
        name: 'custom:plate',
        size: { w: 100, h: 50 },
        outline: (w: number, h: number) => `M0 0H${w}V${h}H0Z`,
        flips: false,
      },
    ];
    const d = doc({
      nodes: [
        { id: 'p', x: 0, y: 0, w: 100, h: 50, shape: 'custom:plate' },
        { id: 'a', x: 300, y: 0, w: 100, h: 50 },
      ],
      edges: [{ id: 'pa', from: 'p', to: 'a', fromPort: 'right' }],
    });
    const out = pure(d, flip, { ids: ['p', 'a'], axis: 'h' }, { shapes });
    expect(nodeOf(out.doc, 'p')).not.toHaveProperty('flipX');
    expect(nodeOf(out.doc, 'p')?.x).toBe(300);
    expect(edgeOf(out.doc, 'pa')?.fromPort).toBe('left');
    expect(nodeOf(out.doc, 'a')).toMatchObject({ x: 0, flipX: true });
  });

  it('is one undo step and changes nothing for nothing it can flip', () => {
    undoable(PAIR, flip, { axis: 'h' }, ['a', 'b']);
    expect(pure(PAIR, flip, { ids: ['ab'], axis: 'h' }).ops).toEqual([]);
    expect(
      pure(PAIR, flip, { ids: ['a'], axis: 'x' as unknown as 'h' }).ops
    ).toEqual([]);
  });

  it('takes the rotate switch, and its steps count bends taken off', () => {
    expect(ABILITY_COMMANDS.rotate).toContain('flip');
    expect(BEND_COMMANDS.has('flip')).toBe(true);
    expect(
      refusedWith(PAIR, flip, { ids: ['a'], axis: 'h' }, 'rotate')
    ).not.toBe(null);
  });

  it('gives back the document it started from when run twice', () => {
    const shapes = ['rect', 'diamond', 'delay', 'text', 'bar', 'trapezoid'];
    const sides = ['top', 'right', 'bottom', 'left'] as const;
    for (let seed = 1; seed <= 60; seed++) {
      const r = random(seed);
      const pick = <T>(list: readonly T[]): T =>
        list[Math.floor(r() * list.length)] as T;
      const count = 2 + Math.floor(r() * 5);
      const nodes: Record<string, unknown>[] = [];
      for (let i = 0; i < count; i++) {
        const node: Record<string, unknown> = {
          id: `n${i}`,
          x: Math.round(r() * 600),
          y: Math.round(r() * 400),
          w: 40 + Math.round(r() * 80),
          h: 20 + Math.round(r() * 60),
          shape: pick(shapes),
        };
        if (r() < 0.4) node.angle = Math.round(r() * 359);
        if (r() < 0.3) node.flipX = true;
        if (r() < 0.3) node.flipY = true;
        if (r() < 0.15) node.locked = true;
        nodes.push(node);
      }
      const edges: Record<string, unknown>[] = [];
      for (let i = 0; i < count; i++) {
        const from = `n${Math.floor(r() * count)}`;
        const to = `n${Math.floor(r() * count)}`;
        const edge: Record<string, unknown> = { id: `e${i}`, from, to };
        if (r() < 0.5) edge.fromPort = pick(sides);
        if (edge.fromPort && r() < 0.5) edge.fromAt = Math.round(r() * 4) / 4;
        if (r() < 0.5) edge.toPort = pick(sides);
        if (r() < 0.5) {
          edge.labelAt = 0.5;
          edge.labelOffset = Math.round(r() * 40) - 20 || 5;
        }
        if (from === to && r() < 0.5) edge.loopSide = 'left';
        edges.push(edge);
      }
      const d = doc({ nodes, edges });
      // Lines at a locked node keep bends as a move would, which a second
      // flip need not give back; bends are tried where every end moves.
      for (const e of d.edges) {
        const ends = [e.from, e.to].map(id => nodeOf(d, id));
        if (ends.every(n => n && !n.locked) && r() < 0.5)
          e.waypoints = [
            { x: Math.round(r() * 600), y: Math.round(r() * 400) },
          ];
      }
      const ids = d.nodes.map(n => n.id);
      const axis = r() < 0.5 ? 'h' : 'v';
      const once = pure(d, flip, { ids, axis });
      const twice = pure(once.doc, flip, { ids, axis });
      expect(sorted(twice.doc), `seed ${seed}`).toEqual(sorted(d));
    }
  });
});
