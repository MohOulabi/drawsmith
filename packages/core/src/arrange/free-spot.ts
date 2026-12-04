/* The search for the free spot nearest a wanted one, which the keeper
   gives every new box and every box left overlapping, and which an editor
   uses for a node added with no place. */

import type { Rect } from './types';

/* A binary heap of spots to try, cheapest first, then by y and x. */
type Spot = [cost: number, y: number, x: number];

function less(a: Spot, b: Spot): boolean {
  return (
    a[0] < b[0] ||
    (a[0] === b[0] && (a[1] < b[1] || (a[1] === b[1] && a[2] < b[2])))
  );
}

function push(heap: Spot[], s: Spot): void {
  let i = heap.push(s) - 1;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (!less(heap[i] as Spot, heap[p] as Spot)) break;
    [heap[i], heap[p]] = [heap[p] as Spot, heap[i] as Spot];
    i = p;
  }
}

function pop(heap: Spot[]): Spot {
  const top = heap[0] as Spot;
  const last = heap.pop() as Spot;
  if (heap.length > 0) {
    heap[0] = last;
    for (let i = 0; ; ) {
      let m = i;
      for (const c of [2 * i + 1, 2 * i + 2])
        if (c < heap.length && less(heap[c] as Spot, heap[m] as Spot)) m = c;
      if (m === i) break;
      [heap[i], heap[m]] = [heap[m] as Spot, heap[i] as Spot];
      i = m;
    }
  }
  return top;
}

/**
 * The free spot nearest `want`: spots are tried cheapest first, where a
 * step along x costs `wx` and along y `wy`, and a spot that is blocked
 * leads to the four spots that just clear what blocks it, `gap` away.
 * `blocked` gives what takes a spot, or undefined when it is free.
 * Undefined when nothing free is found within a few thousand tries.
 */
export function freeSpot(
  want: Rect,
  blocked: (r: Rect) => Rect | undefined,
  wx: number,
  wy: number,
  gap: number
): Rect | undefined {
  const heap: Spot[] = [[0, want.y, want.x]];
  const seen = new Set<string>();
  for (let tries = 0; heap.length > 0 && tries < 3000; tries++) {
    const [, y, x] = pop(heap);
    const k = `${x} ${y}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const r = { x, y, w: want.w, h: want.h };
    const o = blocked(r);
    if (!o) return r;
    for (const [nx, ny] of [
      [o.x - gap - want.w, y],
      [o.x + o.w + gap, y],
      [x, o.y - gap - want.h],
      [x, o.y + o.h + gap],
    ] as [number, number][])
      if (!seen.has(`${nx} ${ny}`))
        push(heap, [
          wx * Math.abs(nx - want.x) + wy * Math.abs(ny - want.y),
          ny,
          nx,
        ]);
  }
  return undefined;
}
