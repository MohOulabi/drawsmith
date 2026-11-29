/* A mind map's branch: the curve from a parent to its child that the
   radial layout draws, kept here so the same curve is drawn when a mind
   map's nodes all have places of their own and its lines are routed over
   those places. Only addition, subtraction, multiplication and division
   are used, so the numbers are the same in every engine. */

import type { Rect } from '../geometry/types';
import type { Point } from '../model/types';
import { insideOutline, type OutlinePolygon } from '../shapes/outline';

/** Where along a branch's curve its points are taken: closer together at
 *  the ends, so the line the scene draws through them leaves and arrives
 *  along the curve's own direction there. */
const SAMPLES = [0, 0.08, 0.25, 0.5, 0.75, 0.92, 1];

/** Points on the cubic Bézier curve from `a` to `d` with control points
 *  `b` and `c`. */
function sampleCubic(a: Point, b: Point, c: Point, d: Point): Point[] {
  return SAMPLES.map(t => {
    const u = 1 - t;
    const k0 = u * u * u;
    const k1 = 3 * u * u * t;
    const k2 = 3 * u * t * t;
    const k3 = t * t * t;
    return {
      x: k0 * a.x + k1 * b.x + k2 * c.x + k3 * d.x,
      y: k0 * a.y + k1 * b.y + k2 * c.y + k3 * d.y,
    };
  });
}

/**
 * Points on a branch's curve from `start` to `level`, where it is level
 * with the child. It arrives horizontally. From the root it leaves along
 * the line towards `level`, so first-level branches spread out of the
 * root like spokes; from any other parent it leaves horizontally too.
 */
export function branchCurve(
  start: Point,
  level: Point,
  fromRoot: boolean
): Point[] {
  const dx = level.x - start.x;
  const c1 = fromRoot
    ? { x: start.x + dx / 2, y: start.y + (level.y - start.y) / 2 }
    : { x: start.x + dx / 2, y: start.y };
  const c2 = { x: level.x - dx / 2, y: level.y };
  return sampleCubic(start, c1, c2, level);
}

/**
 * The branch from the box `parent` to the box `child`, on the side of the
 * parent the child's middle is on (or on the right, `right`, when the
 * caller knows): from the root's middle, or from the middle of the
 * parent's side facing the child. It arrives at the middle of the child's
 * near side, horizontally, or at the near end of its bottom for a leaf
 * drawn on a line (`underline`). A child whose near side is not past
 * where the branch starts, as a topic placed right over or under the root
 * is, cannot be reached that way without the branch running back through
 * it: the branch arrives at the middle of its side facing the parent,
 * vertically. Ends are not yet on the outlines.
 */
export function branchBetween(
  parent: Rect,
  child: Rect,
  fromRoot: boolean,
  underline: boolean,
  right = child.x + child.w / 2 >= parent.x + parent.w / 2
): Point[] {
  const start = fromRoot
    ? { x: parent.x + parent.w / 2, y: parent.y + parent.h / 2 }
    : { x: right ? parent.x + parent.w : parent.x, y: parent.y + parent.h / 2 };
  const near = right ? child.x : child.x + child.w;
  const back = right ? near <= start.x : near >= start.x;
  if (back && !underline) {
    const below = child.y + child.h / 2 >= parent.y + parent.h / 2;
    const end = {
      x: child.x + child.w / 2,
      y: below ? child.y : child.y + child.h,
    };
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const c1 = fromRoot
      ? { x: start.x + dx / 2, y: start.y + dy / 2 }
      : { x: start.x + dx / 2, y: start.y };
    return sampleCubic(start, c1, { x: end.x, y: end.y - dy / 2 }, end);
  }
  const end = {
    x: near,
    y: underline ? child.y + child.h : child.y + child.h / 2,
  };
  return branchCurve(start, end, fromRoot);
}

/** How a mind map's branch leaves its parent and arrives at its child:
 *  from the root's middle or a parent's side, and at a leaf drawn on a
 *  line or at the middle of a node's near side. */
export interface Branch {
  /** Whether the parent is the root, which branches leave like spokes. */
  fromRoot: boolean;
  /** Whether the child is drawn as words on a line, which a branch meets
   *  at the line's near end. */
  underline: boolean;
}

/**
 * `points` without the points next to each end that fall inside that end's
 * outline, so the end is moved onto the outline along the part of the line
 * that crosses it. The ends themselves stay, and so do at least two points.
 */
export function trimInside(
  points: Point[],
  from: OutlinePolygon[] | undefined,
  to: OutlinePolygon[] | undefined
): Point[] {
  let a = 0;
  let b = points.length - 1;
  if (from)
    while (a + 1 < b && insideOutline(from, points[a + 1] as Point)) a++;
  if (to) while (b - 1 > a && insideOutline(to, points[b - 1] as Point)) b--;
  if (a === 0 && b === points.length - 1) return points;
  return [
    points[0] as Point,
    ...points.slice(a + 1, b),
    points[points.length - 1] as Point,
  ];
}
