import { describe, expect, it } from 'vitest';

import { createSnap } from './snap';
import type { SnapBox, SnapRect } from './types';

/* The bar: snapping one box among 2,000 takes under 2 ms a move. Times are
   the CPU time this process spends, the fastest of several runs, so that a
   busy machine running other test files does not fail it. This module keeps
   its own clock, since it may import nothing from outside its folder. */

interface Usage {
  user: number;
  system: number;
}

const proc = (globalThis as unknown as { process?: { cpuUsage(): Usage } })
  .process;
const wall = (globalThis as unknown as { performance: { now(): number } })
  .performance;

function cpuNow(): number {
  if (!proc) return wall.now();
  const u = proc.cpuUsage();
  return (u.user + u.system) / 1000;
}

/* The CPU time of the fastest of several calls of f, after one untimed
   call, stopping early once two seconds of wall-clock time have gone. */
function fastest(f: () => unknown, runs = 7): number {
  f();
  let best = Number.POSITIVE_INFINITY;
  const start = wall.now();
  for (let r = 0; r < runs; r++) {
    if (r > 0 && wall.now() - start > 2_000) break;
    const t = cpuNow();
    f();
    best = Math.min(best, cpuNow() - t);
  }
  return best;
}

/* 2,000 boxes in rows and columns of mixed sizes, nudged off the lines
   now and then as a hand-made diagram is, so that alignments, gaps and
   rows are all there to be found. */
function diagram(): SnapBox[] {
  const boxes: SnapBox[] = [];
  let seed = 1;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < 2000; i++) {
    const col = i % 50;
    const row = (i / 50) | 0;
    const nudge = rand() < 0.3 ? Math.floor(rand() * 20) - 10 : 0;
    boxes.push({
      id: `n${i}`,
      x: col * 180 + nudge,
      y: row * 120 + (rand() < 0.2 ? nudge : 0),
      w: 80 + Math.floor(rand() * 4) * 20,
      h: 40 + Math.floor(rand() * 3) * 20,
    });
  }
  return boxes;
}

describe('time', () => {
  const still = diagram();
  const moving: SnapRect[] = [{ x: 4000, y: 2000, w: 100, h: 60 }];
  /* A drag of 60 frames, 7 across and 5 down each, through the middle of
     the diagram. */
  const FRAMES = 60;

  it('snaps one box among 2,000 in under 2 ms a move', () => {
    const setUp = fastest(() => createSnap(still));
    const snap = createSnap(still);
    let snapped = 0;
    const drag = fastest(() => {
      snapped = 0;
      for (let f = 1; f <= FRAMES; f++) {
        const out = snap.move(moving, f * 7, f * 5);
        if (out.x || out.y) snapped++;
      }
    });
    // A fresh session pays for the neighbour lookups as it goes.
    const firstDrag = fastest(() => {
      const fresh = createSnap(still);
      for (let f = 1; f <= FRAMES; f++) fresh.move(moving, f * 7, f * 5);
    });
    const perMove = drag / FRAMES;
    console.log(
      `snap, 2,000 boxes: set-up ${setUp.toFixed(2)} ms, ` +
        `${perMove.toFixed(4)} ms a move, ` +
        `${firstDrag.toFixed(2)} ms for set-up and a first drag of ` +
        `${FRAMES} moves; ${snapped} of ${FRAMES} moves snapped`
    );
    expect(snapped).toBeGreaterThan(FRAMES / 4);
    expect(perMove).toBeLessThan(2);
    expect(setUp).toBeLessThan(50);
  });
});
