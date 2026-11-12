import type { Point, Routing } from '../../model/types';
import { fmtPoint } from '../format';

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
function polyline(points: readonly Point[]): string {
  return points
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${fmtPoint(p.x, p.y)}`)
    .join(' ');
}

/** A polyline whose corners are rounded with a quadratic curve of up to
 *  `radius`, never more than half of either segment at the corner. */
function rounded(points: readonly Point[], radius: number): string {
  const first = points[0] as Point;
  let d = `M${fmtPoint(first.x, first.y)}`;
  for (let i = 1; i < points.length - 1; i++) {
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
  return `${d} L${fmtPoint(last.x, last.y)}`;
}

/** A smooth curve through every point: a Catmull-Rom spline as cubic
 *  Béziers, or for two points an S-curve that leaves and arrives along the
 *  axis the ends are furthest apart on. */
function curve(points: readonly Point[]): string {
  const a = points[0] as Point;
  if (points.length === 2) {
    const b = points[1] as Point;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const horizontal = Math.abs(dx) >= Math.abs(dy);
    const c1 = horizontal
      ? { x: a.x + dx / 2, y: a.y }
      : { x: a.x, y: a.y + dy / 2 };
    const c2 = horizontal
      ? { x: b.x - dx / 2, y: b.y }
      : { x: b.x, y: b.y - dy / 2 };
    return `M${fmtPoint(a.x, a.y)} C${fmtPoint(c1.x, c1.y)} ${fmtPoint(c2.x, c2.y)} ${fmtPoint(b.x, b.y)}`;
  }
  let d = `M${fmtPoint(a.x, a.y)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p1 = points[i] as Point;
    const p2 = points[i + 1] as Point;
    const p0 = points[i - 1] ?? p1;
    const p3 = points[i + 2] ?? p2;
    d +=
      ` C${fmtPoint(p1.x + (p2.x - p0.x) / 6, p1.y + (p2.y - p0.y) / 6)}` +
      ` ${fmtPoint(p2.x - (p3.x - p1.x) / 6, p2.y - (p3.y - p1.y) / 6)}` +
      ` ${fmtPoint(p2.x, p2.y)}`;
  }
  return d;
}

/** Path data for an edge through `points` (at least two) drawn the way its
 *  routing says. */
export function edgePathData(
  points: readonly Point[],
  routing: Routing,
  cornerRadius: number
): string {
  if (routing === 'curved') return curve(points);
  if (routing === 'orthogonal') return rounded(points, cornerRadius);
  return polyline(points);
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
