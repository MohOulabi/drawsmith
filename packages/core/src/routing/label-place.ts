/* Where a middle label set by hand is drawn: the one rule every drawer
   uses for an edge's `labelAt` and `labelOffset`, and its inverse for a
   pointer dragging the label.

   - The centre is at `at` of the line's drawn length, from the `from`
     end, moved `offset` units square to the stretch that holds that point,
     positive to the left of the direction of travel. A curved line is
     measured along the curve as drawn; every other line along its points.
   - The label's box is kept `END_ROOM` clear of each end along the line,
     so a place at 0 or 1 sits just off the head rather than over it and
     its node. On a line too short for that, the centre is the middle.
   - Where the box would cover a node, it is drawn at the same fraction
     further to one side of the line: the side, and the least distance,
     that clears every node. When nothing within reach clears them, it is
     drawn as given.

   The stored values are never changed by any of that. Only + - * / and
   square roots are used, so every engine agrees. */

import { curvePieces } from '../geometry/curve';
import type { Rect, Size } from '../geometry/types';
import type { Point, Routing } from '../model/types';

/** A middle label's place set by hand, as the document's `labelAt` and
 *  `labelOffset` give it. */
export interface LabelPlace {
  /** Where along the line, by length: 0 at the `from` end, 1 at `to`. */
  at: number;
  /** How far to the side of the line, positive to the left of the
   *  direction of travel. Absent: on the line. */
  offset?: number;
}

/** How far, along the line, a set label's box keeps from either end: about
 *  an arrowhead's length. */
export const END_ROOM = 10;
/** How many straight pieces each cubic of a curve is measured as. */
const CURVE_STEPS = 16;
/** The steps by which a label covering a node is moved further aside. */
const ASIDE_STEP = 2;
/** How far aside a label covering a node may be moved, at most. */
const ASIDE_MAX = 240;

function dist(a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return Math.sqrt(dx * dx + dy * dy);
}

/** The line as drawn, as straight pieces: a curve flattened, every other
 *  line as its points, without repeats. */
export function drawnLine(points: readonly Point[], routing: Routing): Point[] {
  const out: Point[] = [];
  const push = (p: Point) => {
    const last = out[out.length - 1];
    if (!last || dist(last, p) > 1e-9) out.push(p);
  };
  if (routing !== 'curved' || points.length < 2) {
    for (const p of points) push({ x: p.x, y: p.y });
    return out;
  }
  let from = points[0] as Point;
  push({ x: from.x, y: from.y });
  for (const { c1, c2, to } of curvePieces(points)) {
    for (let k = 1; k <= CURVE_STEPS; k++) {
      const t = k / CURVE_STEPS;
      const u = 1 - t;
      const a = u * u * u;
      const b = 3 * u * u * t;
      const c = 3 * u * t * t;
      const d = t * t * t;
      push({
        x: a * from.x + b * c1.x + c * c2.x + d * to.x,
        y: a * from.y + b * c1.y + c * c2.y + d * to.y,
      });
    }
    from = to;
  }
  return out;
}

function lengthOf(line: readonly Point[]): number {
  let total = 0;
  for (let i = 1; i < line.length; i++)
    total += dist(line[i - 1] as Point, line[i] as Point);
  return total;
}

/** The point `d` along a line, and the unit direction of the stretch that
 *  holds it (the earlier stretch at a corner). */
function pointAlong(
  line: readonly Point[],
  d: number
): { p: Point; ux: number; uy: number } {
  let left = Math.max(0, d);
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1] as Point;
    const b = line[i] as Point;
    const len = dist(a, b);
    if (left <= len || i === line.length - 1) {
      const t = len > 0 ? Math.min(1, left / len) : 0;
      return {
        p: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t },
        ux: len > 0 ? (b.x - a.x) / len : 1,
        uy: len > 0 ? (b.y - a.y) / len : 0,
      };
    }
    left -= len;
  }
  const p = (line[0] as Point | undefined) ?? { x: 0, y: 0 };
  return { p: { x: p.x, y: p.y }, ux: 1, uy: 0 };
}

/** Half a box's extent along a unit direction. */
function halfAlong(ux: number, uy: number, size: Size): number {
  return Math.abs(ux) * (size.w / 2) + Math.abs(uy) * (size.h / 2);
}

function covers(c: Point, size: Size, r: Rect): boolean {
  const x = c.x - size.w / 2;
  const y = c.y - size.h / 2;
  return x < r.x + r.w && r.x < x + size.w && y < r.y + r.h && r.y < y + size.h;
}

/**
 * The centre of a middle label of `size` set at `place` on a line drawn
 * through `points` with `routing`, kept clear of the ends and, by moving
 * further aside, of `nodes`. The rule every drawer uses for `labelAt` and
 * `labelOffset`.
 */
export function labelCentre(
  points: readonly Point[],
  routing: Routing,
  place: LabelPlace,
  size: Size,
  nodes: readonly Rect[] = []
): Point {
  const line = drawnLine(points, routing);
  if (line.length < 2) {
    const p = (line[0] as Point | undefined) ?? { x: 0, y: 0 };
    return { x: p.x, y: p.y };
  }
  const total = lengthOf(line);
  const first = pointAlong(line, 0);
  const last = pointAlong(line, total);
  const lo = halfAlong(first.ux, first.uy, size) + END_ROOM;
  const hi = total - halfAlong(last.ux, last.uy, size) - END_ROOM;
  const at = Math.max(0, Math.min(1, place.at));
  const d = lo > hi ? total / 2 : Math.max(lo, Math.min(hi, at * total));
  const { p, ux, uy } = pointAlong(line, d);
  // To the left of the direction of travel, on a page whose y runs down.
  const nx = uy;
  const ny = -ux;
  const offset = place.offset ?? 0;
  const shifted = (o: number): Point => ({ x: p.x + nx * o, y: p.y + ny * o });
  const clear = (c: Point) => !nodes.some(r => covers(c, size, r));
  const given = shifted(offset);
  if (clear(given)) return given;
  for (let s = ASIDE_STEP; s <= ASIDE_MAX; s += ASIDE_STEP) {
    // The side it already leans to first, on the line the left.
    const first = offset < 0 ? -s : s;
    if (clear(shifted(offset + first))) return shifted(offset + first);
    if (clear(shifted(offset - first))) return shifted(offset - first);
  }
  return given;
}

/**
 * The place, as `labelAt` and `labelOffset`, of a label whose centre is at
 * `p`: the fraction of the drawn length at the nearest point of the line,
 * and the distance from there to `p`, positive to the left of the direction
 * of travel. The inverse of `labelCentre` away from the ends and nodes.
 */
export function labelPlaceAt(
  points: readonly Point[],
  routing: Routing,
  p: Point
): LabelPlace {
  const line = drawnLine(points, routing);
  const total = lengthOf(line);
  if (line.length < 2 || total === 0) return { at: 0.5, offset: 0 };
  let best = Number.POSITIVE_INFINITY;
  let at = 0;
  let offset = 0;
  let run = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1] as Point;
    const b = line[i] as Point;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len === 0) continue;
    const t = Math.max(
      0,
      Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (len * len))
    );
    const qx = a.x + dx * t;
    const qy = a.y + dy * t;
    const ex = p.x - qx;
    const ey = p.y - qy;
    const far = ex * ex + ey * ey;
    if (far < best) {
      best = far;
      at = (run + len * t) / total;
      // Left of travel is (uy, -ux).
      offset = (ex * dy - ey * dx) / len;
    }
    run += len;
  }
  return { at, offset };
}
