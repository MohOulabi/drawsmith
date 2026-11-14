/* Plain sums over boxes and points, shared by sizing, layout, routing,
   the index and the commands. The self-contained modules (the router and
   the layout keeper) keep their own copies, since they import nothing. */

import type { Point } from '../model/types';
import type { Rect } from './types';

/** The middle of `r`. */
export function centre(r: Rect): Point {
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
}

/** `r` with `by` added on every side (taken off when negative). */
export function grow(r: Rect, by: number): Rect {
  return { x: r.x - by, y: r.y - by, w: r.w + 2 * by, h: r.h + 2 * by };
}

/** The box round `a` and `b`. */
export function union(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    w: Math.max(a.x + a.w, b.x + b.w) - x,
    h: Math.max(a.y + a.h, b.y + b.h) - y,
  };
}

/** The box round every box of `rs`; infinite when there are none. */
export function unionAll(rs: Iterable<Rect>): Rect {
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  for (const r of rs) {
    x0 = Math.min(x0, r.x);
    y0 = Math.min(y0, r.y);
    x1 = Math.max(x1, r.x + r.w);
    y1 = Math.max(y1, r.y + r.h);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** The box round `points`; infinite when there are none. */
export function boundsOf(points: Iterable<Point>): Rect {
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  for (const p of points) {
    if (p.x < x0) x0 = p.x;
    if (p.y < y0) y0 = p.y;
    if (p.x > x1) x1 = p.x;
    if (p.y > y1) y1 = p.y;
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Whether `a` comes nearer than `room` to `b`; with no room, whether
 *  they overlap (touching is not overlapping). A negative room asks for
 *  that much overlap. */
export function overlaps(a: Rect, b: Rect, room = 0): boolean {
  return (
    a.x < b.x + b.w + room &&
    b.x < a.x + a.w + room &&
    a.y < b.y + b.h + room &&
    b.y < a.y + a.h + room
  );
}

/** Whether `inner` lies within `outer`, edges included. */
export function contains(outer: Rect, inner: Rect): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.w <= outer.x + outer.w &&
    inner.y + inner.h <= outer.y + outer.h
  );
}

/** Whether `p` is on `r` or inside it. */
export function holds(r: Rect, p: Point): boolean {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

/** Whether `p` is strictly inside `r` grown by `pad`. */
export function strictlyInside(r: Rect, p: Point, pad = 0): boolean {
  return (
    p.x > r.x - pad &&
    p.x < r.x + r.w + pad &&
    p.y > r.y - pad &&
    p.y < r.y + r.h + pad
  );
}
