/* The end of one of ELK's routes on a group, moved onto the group's frame
   as fitted round its members. ELK ended the route on its own, larger box
   for the group, which is not drawn, so the route is cut where it crosses
   the fitted frame or carried on to it along its last segment. Either way
   it leaves the frame square to the border. When neither works the route
   cannot be kept, and layout routes the diagram with the edge router. */

import type { Rect } from '../geometry/types';
import type { Point } from '../model/types';

function inside(p: Point, r: Rect): boolean {
  return p.x > r.x && p.x < r.x + r.w && p.y > r.y && p.y < r.y + r.h;
}

/** Where the segment from a to b crosses the border of r, from a. */
function crossings(a: Point, b: Point, r: Rect): { t: number; p: Point }[] {
  const out: { t: number; p: Point }[] = [];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const at = (t: number) => ({ x: a.x + dx * t, y: a.y + dy * t });
  for (const x of [r.x, r.x + r.w])
    if (dx !== 0) {
      const t = (x - a.x) / dx;
      const p = at(t);
      if (t >= 0 && t <= 1 && p.y >= r.y && p.y <= r.y + r.h)
        out.push({ t, p: { x, y: p.y } });
    }
  for (const y of [r.y, r.y + r.h])
    if (dy !== 0) {
      const t = (y - a.y) / dy;
      const p = at(t);
      if (t >= 0 && t <= 1 && p.x >= r.x && p.x <= r.x + r.w)
        out.push({ t, p: { x: p.x, y } });
    }
  return out.sort((u, v) => u.t - v.t);
}

/**
 * `points` with the end at `start` (else the last) on the border of
 * `frame`, or undefined when that cannot be done square to the border.
 * `outward` says the other end lies outside the frame: the route then
 * leaves from where it last crosses out of the frame; otherwise it begins
 * where it first crosses in. A route that never crosses is carried on
 * along its end segment to the frame.
 */
export function endOnFrame(
  points: Point[],
  start: boolean,
  frame: Rect,
  outward: boolean
): Point[] | undefined {
  const pts = start ? [...points] : [...points].reverse();
  const n = pts.length;
  let cut: { i: number; p: Point } | undefined;
  for (let i = 0; i + 1 < n; i++) {
    const a = pts[i] as Point;
    const b = pts[i + 1] as Point;
    for (const c of crossings(a, b, frame)) {
      const near = (t: number) => ({
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
      });
      const before = inside(near(c.t - 1e-6), frame);
      const after = inside(near(c.t + 1e-6), frame);
      if (outward ? before && !after : after && !before) {
        if (outward || !cut) cut = { i, p: c.p };
      }
    }
  }
  let out: Point[] | undefined;
  if (cut) out = [cut.p, ...pts.slice(cut.i + 1)];
  else {
    const p = pts[0] as Point;
    const q = pts[1] as Point;
    const far = {
      x: p.x + (p.x - q.x) * 1e6,
      y: p.y + (p.y - q.y) * 1e6,
    };
    const c = crossings(p, far, frame)[0];
    if (c) out = [c.p, ...pts.slice(1)];
  }
  if (!out) return undefined;
  while (out.length > 2 && same(out[0] as Point, out[1] as Point))
    out.splice(1, 1);
  if (out.length < 2) return undefined;
  const a = out[0] as Point;
  const b = out[1] as Point;
  // Square to the border it is on.
  const onSide =
    Math.abs(a.x - frame.x) < 0.01 || Math.abs(a.x - frame.x - frame.w) < 0.01;
  const square = onSide
    ? Math.abs(a.y - b.y) < 0.01 && Math.abs(a.x - b.x) >= 0.01
    : Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) >= 0.01;
  if (!square) return undefined;
  return start ? out : out.reverse();
}

function same(a: Point, b: Point): boolean {
  return Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01;
}
