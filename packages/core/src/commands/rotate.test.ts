import { describe, expect, it } from 'vitest';

import { rotatedBounds } from '../geometry/angle';
import type { LayoutEngine } from '../parts/layouts';
import { rotate } from './geometry';
import { BEND_COMMANDS } from './policy';
import { doc, pure, undoable } from './test-commands';

const PLAIN = doc({
  nodes: [
    { id: 'a', x: 0, y: 0, w: 120, h: 60, label: 'A' },
    { id: 'b', x: 200, y: 0, w: 100, h: 40, label: 'B', locked: true },
    { id: 'c', x: 400, y: 0, w: 120, h: 40, shape: 'bar' },
    { id: 'd', x: 10, y: 10, w: 80, h: 30, label: 'D', group: 's' },
  ],
  edges: [],
  groups: [{ id: 's', label: 'S', layout: { name: 'stack' } }],
});

function nodeOf(d: ReturnType<typeof doc>, id: string) {
  return d.nodes.find(n => n.id === id);
}

describe('rotate', () => {
  it('gives a node an angle about its own centre, keeping its box', () => {
    const out = pure(PLAIN, rotate, { ids: ['a'], angle: 30 });
    expect(nodeOf(out.doc, 'a')).toMatchObject({
      x: 0,
      y: 0,
      w: 120,
      h: 60,
      angle: 30,
    });
  });

  it('brings the angle into 0 up to but not 360, to 0.01', () => {
    expect(
      nodeOf(pure(PLAIN, rotate, { ids: ['a'], angle: -45 }).doc, 'a')?.angle
    ).toBe(315);
    expect(
      nodeOf(pure(PLAIN, rotate, { ids: ['a'], angle: 400.004 }).doc, 'a')
        ?.angle
    ).toBe(40);
  });

  it('takes the field away at 0, and does nothing for the angle a node has', () => {
    const turned = pure(PLAIN, rotate, { ids: ['a'], angle: 30 }).doc;
    const back = pure(turned, rotate, { ids: ['a'], angle: 360 });
    expect(nodeOf(back.doc, 'a')).not.toHaveProperty('angle');
    expect(pure(turned, rotate, { ids: ['a'], angle: 30 }).ops).toEqual([]);
    expect(pure(PLAIN, rotate, { ids: ['a'], angle: 0 }).ops).toEqual([]);
    expect(pure(PLAIN, rotate, { ids: ['a'], angle: Number.NaN }).ops).toEqual(
      []
    );
  });

  it('leaves locked nodes, bars, stack members and groups as they are', () => {
    const out = pure(PLAIN, rotate, {
      ids: ['b', 'c', 'd', 's'],
      angle: 30,
    });
    expect(out.ops).toEqual([]);
  });

  it('turns a node of a tree, which places nodes only when laid out', () => {
    const tree = doc({
      layout: 'tree',
      nodes: [{ id: 'r', x: 0, y: 0, w: 80, h: 40 }],
    });
    expect(pure(tree, rotate, { ids: ['r'], angle: 30 }).ops).toEqual([
      { op: 'update', id: 'r', set: { angle: 30 } },
    ]);
  });

  it('turns nothing in a diagram that places its own nodes', () => {
    const map = doc({
      kind: 'mindmap',
      nodes: [{ id: 'r', label: 'Root' }],
    });
    expect(pure(map, rotate, { ids: ['r'], angle: 30 }).ops).toEqual([]);
    const own: LayoutEngine = {
      name: 'custom:grid',
      editing: { byPosition: false },
      run: async d => ({ doc: d }),
    };
    const hosted = doc({
      layout: 'custom:grid',
      nodes: [{ id: 'r', x: 0, y: 0, w: 80, h: 40 }],
    });
    expect(
      pure(hosted, rotate, { ids: ['r'], angle: 30 }, { layouts: [own] }).ops
    ).toEqual([]);
    expect(
      pure(hosted, rotate, { ids: ['r'], angle: 30 }).ops.length
    ).toBeGreaterThan(0);
  });

  it('puts the box a quarter turn is drawn in on whole units', () => {
    // 121 by 60 turned a quarter: drawn 60 by 121 about (60.5, 30), from
    // x 30.5 and y -30.5, so the place is shifted half a unit.
    const odd = doc({ nodes: [{ id: 'a', x: 0, y: 0, w: 121, h: 60 }] });
    const out = pure(odd, rotate, { ids: ['a'], angle: 90 }).doc;
    const a = nodeOf(out, 'a') as {
      x: number;
      y: number;
      w: number;
      h: number;
    };
    const b = rotatedBounds({ ...a, angle: 90 });
    expect(Number.isInteger(b.x) && Number.isInteger(b.y)).toBe(true);
    expect(a).toMatchObject({ x: 0.5, y: 0.5, w: 121, h: 60, angle: 90 });
    // Turned back, the node stands on whole units again.
    const back = nodeOf(pure(out, rotate, { ids: ['a'], angle: 0 }).doc, 'a');
    expect(back).toMatchObject({ x: 0, y: 0 });
    expect(back).not.toHaveProperty('angle');
  });

  it('is one undo step, counted among the commands that may take bends off', () => {
    undoable(PLAIN, rotate, { ids: ['a'], angle: 30 });
    expect(BEND_COMMANDS.has('rotate')).toBe(true);
  });

  it('takes off the bends the box it is drawn in now covers', () => {
    const bent = doc({
      nodes: [
        { id: 'a', x: 0, y: 0, w: 200, h: 20 },
        { id: 'z', x: 0, y: 300, w: 80, h: 40 },
      ],
      edges: [
        {
          id: 'e',
          from: 'a',
          to: 'z',
          waypoints: [
            { x: 100, y: 70 },
            { x: 40, y: 70 },
          ],
        },
      ],
    });
    // Upright the bend at (100, 70) is clear; a quarter turn reaches
    // down to y 110 and covers it.
    const out = pure(bent, rotate, { ids: ['a'], angle: 90 }).doc;
    expect(out.edges[0]?.waypoints ?? []).not.toContainEqual({ x: 100, y: 70 });
  });
});
