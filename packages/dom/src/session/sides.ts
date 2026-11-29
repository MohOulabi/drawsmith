// The four sides of a box as the editor reads them from points: which
// side a way out points along, which side faces a point, and the way out
// of each. The sides themselves, and whether a port names one, are
// core's (`SIDES`, `isSide`). A turned node's sides are its own: they are
// read on its box before turning, and turned with it onto the page.

import type { Point, Rect, Side } from '@drawsmith/core';
import { type Rotated, toOwn, toPage, turnedWay } from '@drawsmith/core/svg';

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

/** `box` before turning, with no angle: the frame a turned node's own
 *  sides, places and ports are read in. */
export function ownFrame(box: Rotated): Rect {
  return { x: box.x, y: box.y, w: box.w, h: box.h };
}

/** The side of `box` that faces `p`, as the point in its middle and the
 *  way out, both on the page. On a turned box, the own side that faces
 *  the point, turned with the box. */
export function sideFacing(box: Rotated, p: Point): { at: Point; out: Point } {
  if (box.angle) {
    const s = flatSideFacing(ownFrame(box), toOwn(box, p));
    return { at: toPage(box, s.at), out: turnedWay(box, s.out) };
  }
  return flatSideFacing(box, p);
}

function flatSideFacing(box: Rect, p: Point): { at: Point; out: Point } {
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
