/* Label slots: the straight stretches of a route where a label of a given
   size can sit centred on the line. A stretch keeps clear of the corners'
   rounding and of the straight run at each end (where the arrowhead is),
   and a label there covers no obstacle. Choosing among the slots, and
   keeping labels off each other, is left to the caller. */

import type { SettleContext } from './settle';
import type { Box, LabelSlot, Point } from './types';

export function slotsOf(
  ctx: SettleContext,
  pts: Point[],
  label: { w: number; h: number },
  runs: [number, number]
): LabelSlot[] {
  const found: { s: LabelSlot; len: number; k: number }[] = [];
  const last = pts.length - 2;
  for (let k = 0; k <= last; k++) {
    const a = pts[k] as Point;
    const b = pts[k + 1] as Point;
    const horiz = a.y === b.y;
    const half = (horiz ? label.w : label.h) / 2;
    const side = (horiz ? label.h : label.w) / 2 + 2;
    const c = horiz ? a.y : a.x;
    const forward = horiz ? b.x >= a.x : b.y >= a.y;
    const pa = horiz ? a.x : a.y;
    const pb = horiz ? b.x : b.y;
    // Room kept at each end of the stretch: a corner's rounding, or the
    // end's run at the route's ends.
    const keepA = k === 0 ? runs[0] : ctx.radius;
    const keepB = k === last ? runs[1] : ctx.radius;
    let lo = (forward ? pa + keepA : pb + keepB) + half;
    const hi = (forward ? pb - keepB : pa - keepA) - half;
    if (lo > hi) continue;
    // Cut out where a label centred here would cover an obstacle.
    const cuts: [number, number][] = [];
    const q: Box = horiz
      ? { x: lo - half, y: c - side, w: hi - lo + 2 * half, h: 2 * side }
      : { x: c - side, y: lo - half, w: 2 * side, h: hi - lo + 2 * half };
    for (const i of ctx.index.query(q)) {
      const o = ctx.boxes[i] as Box;
      const o0 = horiz ? o.y : o.x;
      const o1 = horiz ? o.y + o.h : o.x + o.w;
      if (o1 <= c - side || o0 >= c + side) continue;
      const l0 = horiz ? o.x : o.y;
      const l1 = horiz ? o.x + o.w : o.y + o.h;
      cuts.push([l0 - half, l1 + half]);
    }
    cuts.sort((u, v) => u[0] - v[0]);
    const at = (v: number): Point => (horiz ? { x: v, y: c } : { x: c, y: v });
    for (const [c0, c1] of cuts) {
      if (c1 <= lo || c0 >= hi) continue;
      if (c0 > lo) found.push({ s: { a: at(lo), b: at(c0) }, len: c0 - lo, k });
      lo = Math.max(lo, c1);
    }
    if (lo <= hi) found.push({ s: { a: at(lo), b: at(hi) }, len: hi - lo, k });
  }
  found.sort((u, v) => v.len - u.len || u.k - v.k);
  return found.map(f => f.s);
}
