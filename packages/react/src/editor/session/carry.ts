// Edges carried along with what they connect, for diagrams too large to
// route while they are edited. An edge whose two ends moved together is
// moved whole; one with a single moved end keeps its shape, with the end
// and the corner before it shifted so every stretch stays level or
// upright, as the router would leave it. Nothing is routed, so this is
// cheap at any size; the line may cross a node until the next layout.

import type { EdgePath, Point, Rect } from '@drawsmith/core';
import { round2 } from '@drawsmith/core/svg';

function shift(p: Point, dx: number, dy: number): Point {
  return { x: round2(p.x + dx), y: round2(p.y + dy) };
}

function shiftRect(r: Rect, dx: number, dy: number): Rect {
  return { ...r, x: round2(r.x + dx), y: round2(r.y + dy) };
}

/** Moves the first point of `points` by (dx, dy), and the point after it
 *  along with it where they share a line, so that stretch keeps its
 *  direction. */
function moveEnd(points: Point[], dx: number, dy: number): void {
  const a = points[0];
  const b = points[1];
  if (!a) return;
  points[0] = shift(a, dx, dy);
  // A two-point line is the whole edge: its other end stays put.
  if (!b || points.length < 3) return;
  if (a.x === b.x) points[1] = { x: round2(b.x + dx), y: b.y };
  else if (a.y === b.y) points[1] = { x: b.x, y: round2(b.y + dy) };
}

/**
 * The path of an edge after its `from` end moved by `from` and its `to`
 * end by `to` (either may be null: that end stayed). Labels move by the
 * mean of the two.
 */
export function carryPath(
  path: EdgePath,
  from: Point | null,
  to: Point | null
): EdgePath {
  const f = from ?? { x: 0, y: 0 };
  const t = to ?? { x: 0, y: 0 };
  let points: Point[];
  if (f.x === t.x && f.y === t.y)
    points = path.points.map(p => shift(p, f.x, f.y));
  else {
    points = path.points.slice();
    if (from) moveEnd(points, f.x, f.y);
    if (to) {
      points.reverse();
      moveEnd(points, t.x, t.y);
      points.reverse();
    }
  }
  const mx = (f.x + t.x) / 2;
  const my = (f.y + t.y) / 2;
  const out: EdgePath = { id: path.id, points };
  if (path.label) out.label = shiftRect(path.label, mx, my);
  if (path.fromLabel) out.fromLabel = shiftRect(path.fromLabel, f.x, f.y);
  if (path.toLabel) out.toLabel = shiftRect(path.toLabel, t.x, t.y);
  return out;
}

/** Where the line from the centre of `box` towards `p` leaves the box. */
function exitPoint(box: Rect, p: Point): Point {
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const dx = p.x - cx;
  const dy = p.y - cy;
  if (dx === 0 && dy === 0) return { x: cx, y: cy };
  const sx = dx === 0 ? Number.POSITIVE_INFINITY : box.w / 2 / Math.abs(dx);
  const sy = dy === 0 ? Number.POSITIVE_INFINITY : box.h / 2 / Math.abs(dy);
  const s = Math.min(sx, sy);
  return { x: round2(cx + dx * s), y: round2(cy + dy * s) };
}

/** A straight line between two boxes, from edge to edge, for an edge
 *  that has no path yet in a diagram that is not routed. */
export function straightPath(id: string, a: Rect, b: Rect): EdgePath {
  const ca = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
  const cb = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  return { id, points: [exitPoint(a, cb), exitPoint(b, ca)] };
}
