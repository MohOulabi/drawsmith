import { describe, expect, it } from 'vitest';

import { routeEdges } from './router';
import {
  closeParallels,
  crowdedEnds,
  endRuns,
  endsOff,
  nodeHits,
  overlapPairs,
  slanted,
} from './test-checks';
import type { EdgeRequest, Obstacle, RouteInput, Side } from './types';

/* Random diagrams: boxes scattered on a loose grid so they never touch,
   random edges between them, some with sides fixed, some self-loops. Each
   seed gives the same diagram every run. */

function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SIDES: Side[] = ['top', 'right', 'bottom', 'left'];

function diagram(seed: number): RouteInput {
  const r = random(seed);
  const cols = 3 + Math.floor(r() * 4);
  const rows = 3 + Math.floor(r() * 4);
  const cell = 160;
  const obstacles: Obstacle[] = [];
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++) {
      if (r() < 0.25) continue;
      const w = 40 + Math.floor(r() * 80);
      const h = 30 + Math.floor(r() * 50);
      obstacles.push({
        id: `n${i}-${j}`,
        x: i * cell + Math.floor(r() * (cell - w - 30)),
        y: j * cell + Math.floor(r() * (cell - h - 30)),
        w,
        h,
      });
    }
  const edges: EdgeRequest[] = [];
  const count = Math.floor(obstacles.length * (0.8 + r()));
  for (let k = 0; k < count && obstacles.length > 1; k++) {
    const a = obstacles[Math.floor(r() * obstacles.length)] as Obstacle;
    const loop = r() < 0.05;
    const b = loop
      ? a
      : (obstacles[Math.floor(r() * obstacles.length)] as Obstacle);
    const e: EdgeRequest = {
      id: `e${k}`,
      from: { id: a.id },
      to: { id: b.id },
    };
    if (loop) e.loopSide = SIDES[Math.floor(r() * 4)] as Side;
    else if (r() < 0.2) e.to.sides = [SIDES[Math.floor(r() * 4)] as Side];
    edges.push(e);
  }
  return { obstacles, edges };
}

/* Seeds whose boxes leave corridors or sides too narrow for the spacing,
   where nudging and spreading lay lines nearer each other than it rather
   than on one line, with how many pairs of edges they leave so. A count
   may fall; it may not rise. */
const CLOSE: Record<number, number> = {
  4: 6,
  5: 3,
  11: 5,
  23: 3,
  24: 12,
  26: 3,
  30: 14,
  31: 6,
  33: 5,
  35: 6,
  36: 5,
  38: 3,
  40: 12,
};
const CROWDED: Record<number, number> = { 5: 1 };

describe('random diagrams', () => {
  it.each(Array.from({ length: 40 }, (_, i) => i + 1))('seed %i', seed => {
    const input = diagram(seed);
    const routes = routeEdges(input);
    expect(routes.filter(x => x.failed).map(x => x.id)).toEqual([]);
    expect(nodeHits(input, routes)).toEqual([]);
    expect(slanted(routes)).toEqual([]);
    expect(endsOff(input, routes)).toEqual([]);
    expect(overlapPairs(routes)).toEqual([]);
    const close = closeParallels(routes);
    if (CLOSE[seed]) expect(close.length).toBeLessThanOrEqual(CLOSE[seed]);
    else expect(close).toEqual([]);
    const crowded = crowdedEnds(input, routes);
    if (CROWDED[seed])
      expect(crowded.length).toBeLessThanOrEqual(CROWDED[seed]);
    else expect(crowded).toEqual([]);
    // Every route keeps some straight run into its `to` end.
    for (const x of routes) expect(endRuns(x)[1]).toBeGreaterThan(0);
    // The same input gives the same bytes.
    expect(JSON.stringify(routeEdges(input))).toBe(JSON.stringify(routes));
  });
});
