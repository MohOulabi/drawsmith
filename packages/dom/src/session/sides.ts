// The four sides of a box as the editor reads them from points: which
// side a way out points along, which side faces a point, and the way out
// of each. The sides themselves, and whether a port names one, are
// core's (`SIDES`, `isSide`).

import type { Point, Rect, Side } from '@drawsmith/core';

/** The way out of each side, a unit vector. */
export const SIDE_OUT: Readonly<Record<Side, Point>> = {
  top: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
};

/** The side a way out `v` points along: across when it runs at least as
 *  far across as down. */
export function sideOf(v: Point): Side {
  if (Math.abs(v.x) >= Math.abs(v.y)) return v.x >= 0 ? 'right' : 'left';
  return v.y >= 0 ? 'bottom' : 'top';
}

/** The side of `box` that faces `p`, as the point in its middle and the
 *  way out. */
export function sideFacing(box: Rect, p: Point): { at: Point; out: Point } {
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const dx = (p.x - cx) / (box.w || 1);
  const dy = (p.y - cy) / (box.h || 1);
  if (Math.abs(dx) >= Math.abs(dy))
    return dx >= 0
      ? { at: { x: box.x + box.w, y: cy }, out: { x: 1, y: 0 } }
      : { at: { x: box.x, y: cy }, out: { x: -1, y: 0 } };
  return dy >= 0
    ? { at: { x: cx, y: box.y + box.h }, out: { x: 0, y: 1 } }
    : { at: { x: cx, y: box.y }, out: { x: 0, y: -1 } };
}
