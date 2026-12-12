// Edges carried along with what they connect, for diagrams too large to
// route while they are edited. An edge whose two ends moved together is
// moved whole; one with a single moved end keeps its shape, with the end
// and the corner before it shifted so every stretch stays level or
// upright, as the router would leave it. Nothing is routed, so this is
// cheap at any size; the line may cross a node until the next layout.

import type {
  DiagramDoc,
  DiagramEdge,
  DiagramNode,
  EdgePath,
  Point,
  Rect,
  ShapeRegistry,
} from '@drawsmith/core';
import { fixedEnd, labelCenter, routingOf } from '@drawsmith/core/routing/edit';
import {
  isTurned,
  type Rotated,
  round2,
  toOwn,
  toPage,
} from '@drawsmith/core/svg';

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
  if (path.dashFrom) out.dashFrom = path.dashFrom;
  return out;
}

/** `at`, a rule over an upright box, for `box` turned as it is drawn: the
 *  point is read in the box's own frame and given back on the page. */
function turnedRule(
  box: Rotated,
  p: Point,
  at: (own: Rect, q: Point) => Point
): Point {
  const own = { x: box.x, y: box.y, w: box.w, h: box.h };
  const q = toPage(box, at(own, toOwn(box, p)));
  return { x: round2(q.x), y: round2(q.y) };
}

/** Where the line from the centre of `box` towards `p` leaves the box,
 *  turned as it is drawn. */
export function exitPoint(box: Rotated, p: Point): Point {
  if (isTurned(box)) return turnedRule(box, p, exitPoint);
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

/** A straight line between two boxes, from edge to edge (a turned box's
 *  as drawn), for an edge that has no path yet in a diagram that is not
 *  routed. */
export function straightPath(id: string, a: Rotated, b: Rotated): EdgePath {
  const ca = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
  const cb = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  return { id, points: [exitPoint(a, cb), exitPoint(b, ca)] };
}

/** Where an edge meets `box` on its way to `p`: with `square`, in line
 *  with `p` on the side that faces it, when that side reaches across to
 *  it; else the middle of the side facing `p`, as the plain line between
 *  two boxes does. */
export function attachPoint(box: Rotated, p: Point, square: boolean): Point {
  // A turned box is met square to its own sides.
  if (isTurned(box))
    return turnedRule(box, p, (own, q) => attachPoint(own, q, square));
  const right = box.x + box.w;
  const bottom = box.y + box.h;
  if (square) {
    if (p.x > box.x && p.x < right && (p.y <= box.y || p.y >= bottom))
      return { x: p.x, y: p.y <= box.y ? box.y : bottom };
    if (p.y > box.y && p.y < bottom && (p.x <= box.x || p.x >= right))
      return { x: p.x <= box.x ? box.x : right, y: p.y };
  }
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const dx = (p.x - cx) / Math.max(box.w, 1);
  const dy = (p.y - cy) / Math.max(box.h, 1);
  if (Math.abs(dx) >= Math.abs(dy))
    return { x: dx >= 0 ? right : box.x, y: cy };
  return { x: cx, y: dy >= 0 ? bottom : box.y };
}

/** A line between two boxes through `waypoints`, for an edge in a diagram
 *  that is not routed; `square` keeps its ends square to the boxes where
 *  they can be. With no waypoints, the straight line. */
export function throughPath(
  id: string,
  a: Rotated,
  b: Rotated,
  waypoints: readonly Point[],
  square: boolean
): EdgePath {
  const first = waypoints[0];
  const last = waypoints.at(-1);
  if (!first || !last) return straightPath(id, a, b);
  return {
    id,
    points: [
      attachPoint(a, first, square),
      ...waypoints.map(p => ({ x: p.x, y: p.y })),
      attachPoint(b, last, square),
    ],
  };
}

/** The point halfway along a line. */
export function middleOf(points: readonly Point[]): Point {
  let total = 0;
  for (let i = 1; i < points.length; i++)
    total += Math.hypot(
      (points[i] as Point).x - (points[i - 1] as Point).x,
      (points[i] as Point).y - (points[i - 1] as Point).y
    );
  let left = total / 2;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as Point;
    const b = points[i] as Point;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (left <= len && len > 0) {
      const t = left / len;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    left -= len;
  }
  return points[0] ?? { x: 0, y: 0 };
}

/** `path` with its middle label, of size `size`, centred on its line. */
export function labeled(
  path: EdgePath,
  size: { w: number; h: number } | undefined
): EdgePath {
  if (!size) return path;
  const m = middleOf(path.points);
  return {
    ...path,
    label: {
      x: round2(m.x - size.w / 2),
      y: round2(m.y - size.h / 2),
      w: size.w,
      h: size.h,
    },
  };
}

/** `path` with its middle label put where every drawer puts a label set by
 *  hand (`labelCenter`) when `e` sets one (`labelAt`), clear of `nodes`;
 *  the path as it is otherwise. A carried line keeps its label at the
 *  same fraction of its new length. */
export function withSetLabel(
  path: EdgePath,
  doc: DiagramDoc,
  e: DiagramEdge,
  nodes: readonly Rect[]
): EdgePath {
  const l = path.label;
  if (e.labelAt === undefined || !l) return path;
  const c = labelCenter(
    path.points,
    routingOf(doc, e),
    {
      at: e.labelAt,
      ...(e.labelOffset !== undefined ? { offset: e.labelOffset } : {}),
    },
    { w: l.w, h: l.h },
    nodes
  );
  return {
    ...path,
    label: {
      x: round2(c.x - l.w / 2),
      y: round2(c.y - l.h / 2),
      w: l.w,
      h: l.h,
    },
  };
}

/**
 * How far the `end` of line `e`, drawn as `path`, must go to sit on its
 * fixed point (`fixedEnd`, the rule every drawer uses) at its node `node`
 * drawn in `box`. Null when the end is not fixed, so it goes as its node
 * does. The editor's carried lines, those of a picture drawn without
 * routing and the preview all move fixed ends by this one rule.
 */
export function fixedEndShift(
  shapes: ShapeRegistry,
  node: DiagramNode | undefined,
  box: Rect,
  e: DiagramEdge,
  path: EdgePath,
  end: 'from' | 'to'
): Point | null {
  const at = fixedEnd(
    shapes,
    node,
    box,
    end === 'from' ? e.fromPort : e.toPort,
    end === 'from' ? e.fromAt : e.toAt
  );
  const p = end === 'from' ? path.points[0] : path.points.at(-1);
  return at && p ? { x: at.x - p.x, y: at.y - p.y } : null;
}
