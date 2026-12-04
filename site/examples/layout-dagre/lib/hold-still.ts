import type { Geometry } from '@drawsmith/core';

/** How far to move a fresh layout, across and down. */
export interface Shift {
  dx: number;
  dy: number;
}

/**
 * How far to move a fresh layout so that it stays where the drawing before
 * was.
 *
 * A layout library lays everything out again each time, from an origin of
 * its own. `places` are the boxes it gave, by node id, and `previous` is
 * the drawing before. The answer is the move that puts the nodes drawn
 * before back, on average, where they were. With no drawing before, or
 * none of its nodes left, nothing moves.
 */
// [!mark hold:18]
export function holdStill(
  places: ReadonlyMap<string, { x: number; y: number }>,
  previous: Geometry | undefined
): Shift {
  let dx = 0;
  let dy = 0;
  let count = 0;
  for (const was of previous?.nodes ?? []) {
    const now = places.get(was.id);
    if (!now) continue;
    dx += was.x - now.x;
    dy += was.y - now.y;
    count++;
  }
  return count === 0
    ? { dx: 0, dy: 0 }
    : { dx: Math.round(dx / count), dy: Math.round(dy / count) };
}
