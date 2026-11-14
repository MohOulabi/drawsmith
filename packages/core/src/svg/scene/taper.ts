/* A mind map's branch as a filled shape that thins along its length: the
   curve the line would be drawn as, offset to each side by half a width
   that runs from the width at its start to the width at its end, and
   closed. Each side is drawn as the same kind of smooth curve through its
   offset points, so the shape follows the line it stands for. */

import type { Point } from '../../model/types';
import { fmtPoint } from '../format';

/** The length of a step, with a square root (exact in every engine) and
 *  not `Math.hypot`, whose result engines may round differently. */
function length(dx: number, dy: number): number {
  return Math.sqrt(dx * dx + dy * dy);
}

/** Where a two-point branch's S-curve is sampled, closer together at the
 *  ends, as the radial layout samples its curves. */
const SAMPLES = [0, 0.08, 0.25, 0.5, 0.75, 0.92, 1];

/** The points of the S-curve a two-point curved line is drawn as. */
function sCurve(a: Point, b: Point): Point[] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const horizontal = Math.abs(dx) >= Math.abs(dy);
  const c1 = horizontal
    ? { x: a.x + dx / 2, y: a.y }
    : { x: a.x, y: a.y + dy / 2 };
  const c2 = horizontal
    ? { x: b.x - dx / 2, y: b.y }
    : { x: b.x, y: b.y - dy / 2 };
  return SAMPLES.map(t => {
    const u = 1 - t;
    const k0 = u * u * u;
    const k1 = 3 * u * u * t;
    const k2 = 3 * u * t * t;
    const k3 = t * t * t;
    return {
      x: k0 * a.x + k1 * c1.x + k2 * c2.x + k3 * b.x,
      y: k0 * a.y + k1 * c1.y + k2 * c2.y + k3 * b.y,
    };
  });
}

/** Cubic segments of a Catmull-Rom spline through `points`, from the
 *  first, as path commands with no move. */
function through(points: readonly Point[]): string {
  let d = '';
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

/**
 * The path data of a curved line through `points` drawn as a filled shape
 * `from` wide at its start and `to` wide at its end, the width changing
 * evenly along its length. Undefined when the line has no length.
 */
export function taperedPath(
  points: readonly Point[],
  from: number,
  to: number
): string | undefined {
  const line =
    points.length === 2
      ? sCurve(points[0] as Point, points[1] as Point)
      : [...points];
  const n = line.length;
  const along = [0];
  for (let i = 1; i < n; i++) {
    const a = line[i - 1] as Point;
    const b = line[i] as Point;
    along.push((along[i - 1] as number) + length(b.x - a.x, b.y - a.y));
  }
  const total = along[n - 1] as number;
  if (!(total > 0)) return undefined;
  const left: Point[] = [];
  const right: Point[] = [];
  for (let i = 0; i < n; i++) {
    const a = line[Math.max(0, i - 1)] as Point;
    const b = line[Math.min(n - 1, i + 1)] as Point;
    const len = length(b.x - a.x, b.y - a.y) || 1;
    const half = (from + (to - from) * ((along[i] as number) / total)) / 2;
    const nx = (-(b.y - a.y) / len) * half;
    const ny = ((b.x - a.x) / len) * half;
    const p = line[i] as Point;
    left.push({ x: p.x + nx, y: p.y + ny });
    right.push({ x: p.x - nx, y: p.y - ny });
  }
  right.reverse();
  const start = left[0] as Point;
  const turn = right[0] as Point;
  return `M${fmtPoint(start.x, start.y)}${through(left)} L${fmtPoint(turn.x, turn.y)}${through(right)} Z`;
}
