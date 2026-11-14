import { describe, expect, it } from 'vitest';
import { apartOffsets, shareMiddle } from './ports';
import { routeEdges } from './router';
import type { EdgeRequest, Point, RouteInput } from './types';

/* A hub with three lines out of the middle of its bottom side, each to a
   node of its own below, the lines' tails drawing `width` across. */
function hub(widths: readonly number[]): RouteInput {
  return {
    obstacles: [
      { id: 'hub', x: 0, y: 0, w: 240, h: 60 },
      ...widths.map((_, i) => ({
        id: `n${i}`,
        x: i * 200 - 160,
        y: 300,
        w: 120,
        h: 50,
      })),
    ],
    edges: widths.map(
      (width, i): EdgeRequest => ({
        id: `e${i}`,
        from: { id: 'hub', sides: ['bottom'], middle: true, width },
        to: { id: `n${i}`, sides: ['top'], middle: true },
      })
    ),
  };
}

describe('shareMiddle', () => {
  it('is where the router puts ends sharing the middle of a side', () => {
    for (const widths of [
      [0, 0, 0],
      [9, 9, 9],
      [24, 0, 24],
    ]) {
      const routes = routeEdges(hub(widths));
      const at = routes.map(r => (r.points[0] as Point).x);
      expect(at).toEqual(shareMiddle(0, 240, widths, 8));
    }
  });

  it('keeps the ends about the middle, in order, inside the side', () => {
    const at = shareMiddle(0, 100, [10, 30, 10], 8);
    expect(at[0]).toBeLessThan(at[1] as number);
    expect(at[1]).toBeLessThan(at[2] as number);
    expect(((at[0] as number) + (at[2] as number)) / 2).toBeCloseTo(50, 6);
    expect(shareMiddle(0, 100, [12], 8)).toEqual([50]);
  });

  it('falls back to the plain gap where the side is too short', () => {
    expect(apartOffsets([40, 40], 10, 8, 60)).toEqual([0, 38]);
    expect(apartOffsets([40, 40], 10, 8, 40)).toEqual([0, 0]);
  });
});
