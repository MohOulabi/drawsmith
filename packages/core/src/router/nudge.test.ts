import { describe, expect, it } from 'vitest';

import { Buckets } from './geom';
import { nudge, type SettleContext, type Settling, widestGap } from './settle';
import type { Box, Point } from './types';

/* How nudging spreads the lines of one corridor: at the full spacing
   where the room allows it, else evenly at the widest gap it leaves. */

/** `n` lines down a corridor between two boxes, 40 wide with 24 of it
 *  more than the spacing off the boxes, each in from the left box and out
 *  to the right one, every middle stretch on x = 50. Where each middle
 *  stretch went once nudged, in order across. */
function corridor(n: number): number[] {
  const boxes: Box[] = [
    { x: -100, y: -800, w: 130, h: 1600 },
    { x: 70, y: -800, w: 130, h: 1600 },
  ];
  const index = new Buckets();
  boxes.forEach((b, i) => {
    index.add(i, b);
  });
  const ctx: SettleContext = {
    boxes,
    frames: [],
    index,
    margin: 12,
    spacing: 8,
    radius: 8,
  };
  const routes: Settling[] = Array.from({ length: n }, (_, i) => ({
    pts: [
      { x: 30, y: -8 * i },
      { x: 50, y: -8 * i },
      { x: 50, y: 100 + 8 * i },
      { x: 70, y: 100 + 8 * i },
    ],
    runs: [0, 0],
    fixed: [],
    slide: [null, null],
    ends: [],
  }));
  nudge(ctx, routes);
  return routes.map(r => (r.pts[1] as Point).x).sort((a, b) => a - b);
}

function gaps(xs: number[]): number[] {
  return xs.slice(1).map((x, i) => x - (xs[i] as number));
}

describe('nudging a corridor', () => {
  it('keeps the full spacing where there is room for it', () => {
    expect(corridor(3)).toEqual([42, 50, 58]);
  });

  it('spreads lines evenly at the widest gap the room allows', () => {
    // 24 across for five lines: 6 apart, where halving the spacing gave 4.
    expect(corridor(5)).toEqual([38, 44, 50, 56, 62]);
    // Forty lines are still spread evenly, under a tenth of the spacing.
    for (const g of gaps(corridor(40))) expect(g).toBeCloseTo(24 / 39, 9);
  });

  it('goes a sixteenth of the spacing apart only where nothing wider fits', () => {
    // 24 across holds 49 lines a sixteenth apart; of sixty, the rest are
    // held at the edge as well as they go.
    const xs = corridor(60);
    for (const g of gaps(xs)) expect([0, 0.5]).toContain(g);
    expect(new Set(xs).size).toBe(49);
  });
});

describe('the widest even gap', () => {
  it('is the narrowest stretch of the bounds shared out', () => {
    expect(widestGap([0, 0, 0], [100, 100, 100], 8)).toBe(8);
    expect(widestGap([0, 0, 0], [6, 6, 6], 8)).toBe(3);
    expect(widestGap([0, 10, 10], [0, 10, 11], 8)).toBe(1);
  });
});
