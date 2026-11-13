import { describe, expect, it } from 'vitest';

import type { EdgePath, Rect } from '../geometry/types';
import type { Id, Point } from '../model/types';
import { type ClearInput, clearOfFrames } from './clear-frames';

const FRAME: Rect = { x: 100, y: 0, w: 200, h: 200 };

function path(id: Id, points: [number, number][]): EdgePath {
  return { id, points: points.map(([x, y]) => ({ x, y })) };
}

function input(paths: EdgePath[], more: Partial<ClearInput> = {}): ClearInput {
  const ends = new Map<Id, readonly [Id, Id]>();
  for (const p of paths) ends.set(p.id, ['a', 'b']);
  return {
    paths,
    orthogonal: new Set(paths.map(p => p.id)),
    frames: [FRAME],
    nodes: new Map([
      ['a', { x: 0, y: 80, w: 40, h: 40 }],
      ['b', { x: 400, y: 280, w: 40, h: 40 }],
    ]),
    ends,
    groups: new Map(),
    ...more,
  };
}

const xs = (p: EdgePath) => p.points.map((q: Point) => [q.x, q.y]);

describe('routes kept off frame borders', () => {
  it('slides a stretch that runs beside a border out to the clearance', () => {
    // Down 6 outside the frame's left border.
    const p = path('e', [
      [40, 100],
      [94, 100],
      [94, 300],
      [400, 300],
    ]);
    const out = clearOfFrames(input([p]));
    expect(xs(p)).toEqual([
      [40, 100],
      [88, 100],
      [88, 300],
      [400, 300],
    ]);
    expect(out.slides.get('e')).toEqual([
      { horizontal: false, from: 94, to: 88, lo: 100, hi: 300 },
    ]);
  });

  it('leaves a stretch where a slide would cross another edge', () => {
    const p = path('e', [
      [40, 100],
      [94, 100],
      [94, 300],
      [400, 300],
    ]);
    // A line down at 90, between the stretch and where it would go, and one
    // across it at 91 to 89 would be crossed.
    const q = path('f', [
      [60, 150],
      [91, 150],
    ]);
    const r = path('g', [
      [80, 120],
      [80, 250],
    ]);
    clearOfFrames(input([p, q, r]));
    expect(xs(p)[1]).toEqual([94, 100]);
  });

  it('moves a bundle of parallel stretches together', () => {
    const p = path('e', [
      [40, 100],
      [94, 100],
      [94, 300],
      [400, 300],
    ]);
    // Its neighbour 8 further out, in the way of the slide.
    const q = path('f', [
      [40, 110],
      [86, 110],
      [86, 290],
      [400, 290],
    ]);
    clearOfFrames(input([p, q]));
    expect(xs(p)[1]).toEqual([88, 100]);
    expect(xs(q)[1]).toEqual([80, 110]);
  });

  it('slides an end along a straight side its node allows', () => {
    // Down from a and into b's top, the last stretch 4 from the border.
    const p = path('e', [
      [40, 100],
      [304, 100],
      [304, 280],
    ]);
    const nodes = new Map([
      ['a', { x: 0, y: 80, w: 40, h: 40 }],
      ['b', { x: 280, y: 280, w: 80, h: 40 }],
    ]);
    clearOfFrames(
      input([p], {
        nodes,
        endAt: (_e, end, at) => end === 1 && at.y === 280,
      })
    );
    expect(xs(p)).toEqual([
      [40, 100],
      [312, 100],
      [312, 280],
    ]);
  });

  it('drops a step along the border from a route that leaves a frame', () => {
    // From the frame's right border, 3 in, down beside it, then left into
    // a member.
    const p = path('e', [
      [300, 40],
      [297, 40],
      [297, 150],
      [260, 150],
    ]);
    clearOfFrames(
      input([p], {
        ends: new Map([['e', ['g', 'm']]]),
        groups: new Map([['g', FRAME]]),
        nodes: new Map([['m', { x: 200, y: 130, w: 60, h: 40 }]]),
      })
    );
    expect(xs(p)).toEqual([
      [300, 150],
      [260, 150],
    ]);
  });
});
