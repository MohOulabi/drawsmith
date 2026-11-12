/* Small plane geometry for hit testing: distances to segments, lines and
   rounded boxes, and whether a segment or a polygon meets a rectangle.
   Plain arithmetic and square roots only, so every engine gives the same
   answer. */

import type { Point } from '../model/types';
import type { Rect } from './types';

/** How far `p` is from the segment from `a` to `b`. */
export function distanceToSegment(p: Point, a: Point, b: Point): number {
  const ex = b.x - a.x;
  const ey = b.y - a.y;
  const len = ex * ex + ey * ey;
  let t = len === 0 ? 0 : ((p.x - a.x) * ex + (p.y - a.y) * ey) / len;
  t = Math.max(0, Math.min(1, t));
  const dx = a.x + ex * t - p.x;
  const dy = a.y + ey * t - p.y;
  return Math.sqrt(dx * dx + dy * dy);
}

/** How far `p` is from an open line through `points`. */
export function distanceToLine(p: Point, points: readonly Point[]): number {
  if (points.length === 1) {
    const q = points[0] as Point;
    return Math.sqrt((q.x - p.x) ** 2 + (q.y - p.y) ** 2);
  }
  let best = Number.POSITIVE_INFINITY;
  for (let i = 1; i < points.length; i++) {
    const d = distanceToSegment(p, points[i - 1] as Point, points[i] as Point);
    if (d < best) best = d;
  }
  return best;
}

/**
 * The signed distance from `p` to a box with corners rounded by `radius`
 * (clamped to half the shorter side, as SVG clamps them): negative inside,
 * zero on the outline, positive outside.
 */
export function roundedBoxDistance(p: Point, box: Rect, radius = 0): number {
  const hw = box.w / 2;
  const hh = box.h / 2;
  const r = Math.max(0, Math.min(radius, hw, hh));
  const qx = Math.abs(p.x - (box.x + hw)) - (hw - r);
  const qy = Math.abs(p.y - (box.y + hh)) - (hh - r);
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  return Math.sqrt(ox * ox + oy * oy) + Math.min(Math.max(qx, qy), 0) - r;
}

/** Whether two boxes share at least a point. */
export function boxesTouch(a: Rect, b: Rect): boolean {
  return (
    a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h
  );
}

/** Whether `inner` lies wholly inside `outer`, edges included. */
export function boxInside(inner: Rect, outer: Rect): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.w <= outer.x + outer.w &&
    inner.y + inner.h <= outer.y + outer.h
  );
}

/** Whether `p` is in `box`, edges included. */
export function pointInBox(p: Point, box: Rect): boolean {
  return (
    p.x >= box.x && p.x <= box.x + box.w && p.y >= box.y && p.y <= box.y + box.h
  );
}

/** Whether the segment from `a` to `b` meets `box` (clipped against each
 *  side in turn, Liang and Barsky's way). */
export function segmentTouchesBox(a: Point, b: Point, box: Rect): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const sides: [number, number][] = [
    [-dx, a.x - box.x],
    [dx, box.x + box.w - a.x],
    [-dy, a.y - box.y],
    [dy, box.y + box.h - a.y],
  ];
  for (const [p, q] of sides) {
    if (p === 0) {
      if (q < 0) return false;
      continue;
    }
    const t = q / p;
    if (p < 0) {
      if (t > t1) return false;
      if (t > t0) t0 = t;
    } else {
      if (t < t0) return false;
      if (t < t1) t1 = t;
    }
  }
  return true;
}

/** Whether an open line through `points` meets `box`. */
export function lineTouchesBox(points: readonly Point[], box: Rect): boolean {
  if (points.length === 1) return pointInBox(points[0] as Point, box);
  for (let i = 1; i < points.length; i++)
    if (segmentTouchesBox(points[i - 1] as Point, points[i] as Point, box))
      return true;
  return false;
}
