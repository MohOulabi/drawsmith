/* The cubic pieces a curved line is drawn with, shared by the scene, which
   writes them as path data, and by whatever must find a point on the
   curve as drawn. Only + - * / are used, so every engine agrees. */

import type { Point } from '../model/types';

/** One cubic piece of a curve: from the end of the piece before (or the
 *  first point), through two control points, to `to`. */
export interface CurvePiece {
  c1: Point;
  c2: Point;
  to: Point;
}

/**
 * The cubic pieces of a smooth curve through every point (at least two): a
 * Catmull-Rom spline, or for two points an S-curve that leaves and arrives
 * along the axis the ends are furthest apart on.
 */
export function curvePieces(points: readonly Point[]): CurvePiece[] {
  const a = points[0] as Point;
  if (points.length === 2) {
    const b = points[1] as Point;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const horizontal = Math.abs(dx) >= Math.abs(dy);
    return [
      {
        c1: horizontal
          ? { x: a.x + dx / 2, y: a.y }
          : { x: a.x, y: a.y + dy / 2 },
        c2: horizontal
          ? { x: b.x - dx / 2, y: b.y }
          : { x: b.x, y: b.y - dy / 2 },
        to: b,
      },
    ];
  }
  const out: CurvePiece[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p1 = points[i] as Point;
    const p2 = points[i + 1] as Point;
    const p0 = points[i - 1] ?? p1;
    const p3 = points[i + 2] ?? p2;
    out.push({
      c1: { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 },
      c2: { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 },
      to: p2,
    });
  }
  return out;
}
