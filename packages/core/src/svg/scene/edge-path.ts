import { curvePieces } from '../../geometry/curve';
import type { Point, Routing } from '../../model/types';
import { fmtPoint } from '../format';

/** Path data a line draws on its stretch from point `seg` to the next,
 *  before running on to that point: its jumps. */
export type Between = (seg: number) => string;

/*
 * Edge lines through the points layout gives. Only square roots and
 * arithmetic are used (no trigonometry), so every engine computes the same
 * numbers.
 */

/** A unit vector. */
export interface Dir {
  x: number;
  y: number;
}

function unit(dx: number, dy: number): Dir | undefined {
  const len = Math.sqrt(dx * dx + dy * dy);
  return len > 1e-9 ? { x: dx / len, y: dy / len } : undefined;
}

function dist(a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return Math.sqrt(dx * dx + dy * dy);
}

/** Drops points that repeat the one before, so every segment has a
 *  length. */
export function cleanPoints(points: readonly Point[]): Point[] {
  const out: Point[] = [];
  for (const p of points)
    if (Number.isFinite(p.x) && Number.isFinite(p.y)) {
      const last = out[out.length - 1];
      if (!last || dist(last, p) > 0.01) out.push({ x: p.x, y: p.y });
    }
  return out;
}

/**
 * The direction the line travels as it arrives at its last point, and the
 * direction it travels as it leaves its first point, reversed (so both point
 * out of the line, into the node at that end). A curve through two points
 * leaves and arrives along the axis the two ends are furthest apart on.
 */
export function endDirections(
  points: readonly Point[],
  routing: Routing
): { start: Dir; end: Dir } {
  const a = points[0] as Point;
  const b = points[points.length - 1] as Point;
  if (routing === 'curved' && points.length === 2) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d =
      Math.abs(dx) >= Math.abs(dy)
        ? { x: Math.sign(dx) || 1, y: 0 }
        : { x: 0, y: Math.sign(dy) || 1 };
    return { start: { x: -d.x, y: -d.y }, end: d };
  }
  const second = points[1] as Point;
  const before = points[points.length - 2] as Point;
  return {
    start: unit(a.x - second.x, a.y - second.y) ?? { x: -1, y: 0 },
    end: unit(b.x - before.x, b.y - before.y) ?? { x: 1, y: 0 },
  };
}

/** The points with the first moved back along `start` by `startInset` and
 *  the last along `end` by `endInset`, never past the next point. */
export function insetEnds(
  points: readonly Point[],
  dirs: { start: Dir; end: Dir },
  startInset: number,
  endInset: number
): Point[] {
  const out = points.map(p => ({ ...p }));
  const n = out.length;
  const room =
    (dist(out[0] as Point, out[1] as Point) - 0.5) / (n === 2 ? 2 : 1);
  const s = Math.max(0, Math.min(startInset, room));
  const lastRoom =
    (dist(out[n - 2] as Point, out[n - 1] as Point) - 0.5) / (n === 2 ? 2 : 1);
  const e = Math.max(0, Math.min(endInset, lastRoom));
  const first = out[0] as Point;
  first.x -= dirs.start.x * s;
  first.y -= dirs.start.y * s;
  const last = out[n - 1] as Point;
  last.x -= dirs.end.x * e;
  last.y -= dirs.end.y * e;
  return out;
}

/** A polyline with sharp corners. */
function polyline(points: readonly Point[], between?: Between): string {
  return points
    .map(
      (p, i) =>
        `${i === 0 ? 'M' : `${between?.(i - 1) ?? ''} L`.trimStart()}${fmtPoint(p.x, p.y)}`
    )
    .join(' ');
}

/** A polyline whose corners are rounded with a quadratic curve of up to
 *  `radius`, never more than half of either segment at the corner. */
function rounded(
  points: readonly Point[],
  radius: number,
  between?: Between
): string {
  const first = points[0] as Point;
  let d = `M${fmtPoint(first.x, first.y)}`;
  for (let i = 1; i < points.length - 1; i++) {
    d += between?.(i - 1) ?? '';
    const a = points[i - 1] as Point;
    const p = points[i] as Point;
    const b = points[i + 1] as Point;
    const ua = unit(p.x - a.x, p.y - a.y);
    const ub = unit(b.x - p.x, b.y - p.y);
    const r = Math.min(radius, dist(a, p) / 2, dist(p, b) / 2);
    if (!ua || !ub || r < 0.5 || Math.abs(ua.x * ub.y - ua.y * ub.x) < 1e-6) {
      d += ` L${fmtPoint(p.x, p.y)}`;
      continue;
    }
    d +=
      ` L${fmtPoint(p.x - ua.x * r, p.y - ua.y * r)}` +
      ` Q${fmtPoint(p.x, p.y)} ${fmtPoint(p.x + ub.x * r, p.y + ub.y * r)}`;
  }
  const last = points[points.length - 1] as Point;
  return `${d}${between?.(points.length - 2) ?? ''} L${fmtPoint(last.x, last.y)}`;
}

/** A smooth curve through every point: a Catmull-Rom spline as cubic
 *  Béziers, or for two points an S-curve that leaves and arrives along the
 *  axis the ends are furthest apart on. */
function curve(points: readonly Point[]): string {
  const a = points[0] as Point;
  let d = `M${fmtPoint(a.x, a.y)}`;
  for (const { c1, c2, to } of curvePieces(points))
    d += ` C${fmtPoint(c1.x, c1.y)} ${fmtPoint(c2.x, c2.y)} ${fmtPoint(to.x, to.y)}`;
  return d;
}

/** Path data for an edge through `points` (at least two) drawn the way its
 *  routing says, with what `between` adds on each stretch (never on a
 *  curve). */
export function edgePathData(
  points: readonly Point[],
  routing: Routing,
  cornerRadius: number,
  between?: Between
): string {
  if (routing === 'curved') return curve(points);
  if (routing === 'orthogonal') return rounded(points, cornerRadius, between);
  return polyline(points, between);
}

/* Five-point Gauss-Legendre nodes on [0, 1] and their weights: enough
   for the length of a corner's quadratic or a curve's cubic to well under
   a hundredth of a unit. Square roots and arithmetic only. */
const GAUSS: readonly (readonly [number, number])[] = [
  [0.04691007703066802, 0.11846344252809454],
  [0.23076534494715845, 0.23931433524968324],
  [0.5, 0.28444444444444444],
  [0.7692346550528415, 0.23931433524968324],
  [0.9530899229693319, 0.11846344252809454],
];

/* The length of the curve whose velocity at t is `speed(t)`, t from 0 to
   1. */
function integrate(speed: (t: number) => Point): number {
  let sum = 0;
  for (const [t, w] of GAUSS) {
    const v = speed(t);
    sum += w * Math.sqrt(v.x * v.x + v.y * v.y);
  }
  return sum;
}

/** How long the line `edgePathData` draws through the same points is:
 *  its straight stretches, its rounded corners and its curves, as a dash
 *  pattern runs along it. */
export function edgePathLength(
  points: readonly Point[],
  routing: Routing,
  cornerRadius: number
): number {
  if (routing === 'curved') {
    let from = points[0] as Point;
    let total = 0;
    for (const { c1, c2, to } of curvePieces(points)) {
      const a = from;
      total += integrate(t => {
        const u = 1 - t;
        return {
          x:
            3 * u * u * (c1.x - a.x) +
            6 * u * t * (c2.x - c1.x) +
            3 * t * t * (to.x - c2.x),
          y:
            3 * u * u * (c1.y - a.y) +
            6 * u * t * (c2.y - c1.y) +
            3 * t * t * (to.y - c2.y),
        };
      });
      from = to;
    }
    return total;
  }
  let total = 0;
  for (let i = 1; i < points.length; i++)
    total += dist(points[i - 1] as Point, points[i] as Point);
  if (routing !== 'orthogonal') return total;
  // Each rounded corner leaves its two straight stretches `r` short of the
  // corner and joins them with a quadratic through it, as `rounded` draws.
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1] as Point;
    const p = points[i] as Point;
    const b = points[i + 1] as Point;
    const ua = unit(p.x - a.x, p.y - a.y);
    const ub = unit(b.x - p.x, b.y - p.y);
    const r = Math.min(cornerRadius, dist(a, p) / 2, dist(p, b) / 2);
    if (!ua || !ub || r < 0.5 || Math.abs(ua.x * ub.y - ua.y * ub.x) < 1e-6)
      continue;
    // From p - ua r through p to p + ub r: its velocity is
    // 2 (1 - t) ua r + 2 t ub r.
    total +=
      integrate(t => ({
        x: 2 * r * ((1 - t) * ua.x + t * ub.x),
        y: 2 * r * ((1 - t) * ua.y + t * ub.y),
      })) -
      2 * r;
  }
  return total;
}

/** The point halfway along a polyline, and the direction there. */
export function midpoint(points: readonly Point[]): { p: Point; dir: Dir } {
  let total = 0;
  for (let i = 1; i < points.length; i++)
    total += dist(points[i - 1] as Point, points[i] as Point);
  return along(points, total / 2);
}

/** The point `at` along a polyline from its first point, and the direction
 *  there. */
export function along(
  points: readonly Point[],
  at: number
): { p: Point; dir: Dir } {
  let left = Math.max(0, at);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as Point;
    const b = points[i] as Point;
    const len = dist(a, b);
    if (left <= len || i === points.length - 1) {
      const t = len > 0 ? Math.min(1, left / len) : 0;
      return {
        p: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t },
        dir: unit(b.x - a.x, b.y - a.y) ?? { x: 1, y: 0 },
      };
    }
    left -= len;
  }
  const p = points[0] as Point;
  return { p, dir: { x: 1, y: 0 } };
}
