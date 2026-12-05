import type { Geometry } from '@drawsmith/core';
import { describe, expect, it } from 'vitest';
import { planGlide } from './glide';

const BOUNDS = { x: 0, y: 0, w: 0, h: 0 };

function geometry(
  nodes: [string, number, number][],
  edges: [string, number][] = []
): Geometry {
  return {
    nodes: nodes.map(([id, x, y]) => ({ id, x, y, w: 80, h: 40 })),
    groups: [],
    edges: edges.map(([id, y]) => ({
      id,
      points: [
        { x: 0, y },
        { x: 100, y },
      ],
    })),
    bounds: BOUNDS,
  };
}

describe('what glides', () => {
  it('after a tidy: every box that moved, and nothing when none did', () => {
    const before = geometry([
      ['a', 0, 0],
      ['b', 100, 0],
    ]);
    const after = geometry([
      ['a', 0, 0],
      ['b', 200, 0],
    ]);
    const g = planGlide(before, after, 1);
    expect([...(g?.from.keys() ?? [])]).toEqual(['b']);
    expect(planGlide(before, before, 2)).toBeNull();
  });

  it('after a growth: only the boxes the layout moved glide, and what arrived fades in', () => {
    const before = geometry(
      [
        ['a', 0, 0],
        ['dragged', 100, 0],
        ['room', 200, 0],
      ],
      [['old', 10]]
    );
    const after = geometry(
      [
        ['a', 0, 0],
        ['dragged', 140, 0],
        ['room', 300, 0],
        ['new', 200, 0],
      ],
      [
        ['old', 20],
        ['line', 30],
      ]
    );
    const g = planGlide(before, after, 3, {
      moved: new Set(['room']),
      lines: new Set(),
    });
    expect([...(g?.from.keys() ?? [])]).toEqual(['room']);
    expect([...(g?.added ?? [])]).toEqual(['new']);
    // A line drawn again for a box a person moved is not faded.
    expect([...(g?.redrawn ?? [])]).toEqual(['line']);
  });

  it('after a growth that added nothing and moved nothing: none', () => {
    const before = geometry([['a', 0, 0]]);
    expect(
      planGlide(before, before, 4, { moved: new Set(), lines: new Set() })
    ).toBeNull();
  });
});
