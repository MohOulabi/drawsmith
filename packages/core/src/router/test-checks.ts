/* The checks every set of routes must pass, shared by the router's tests
   and by the scripts that measure it. Nothing in the module's entry
   imports this. */

import type { Box, Point, RoutedEdge, RouteInput } from './types';

/** An edge that passes through the inside of a box that is not one of its
 *  ends, with half a unit of tolerance. */
export interface Hit {
  edge: string;
  node: string;
}

function crossesBox(a: Point, b: Point, o: Box, tol: number): boolean {
  const x0 = Math.min(a.x, b.x);
  const x1 = Math.max(a.x, b.x);
  const y0 = Math.min(a.y, b.y);
  const y1 = Math.max(a.y, b.y);
  return (
    x0 < o.x + o.w - tol &&
    x1 > o.x + tol &&
    y0 < o.y + o.h - tol &&
    y1 > o.y + tol
  );
}

/** Every edge that crosses an obstacle other than its own ends. */
export function nodeHits(input: RouteInput, routes: RoutedEdge[]): Hit[] {
  const ends = new Map(input.edges.map(e => [e.id, [e.from.id, e.to.id]]));
  const hits: Hit[] = [];
  for (const r of routes) {
    const own = ends.get(r.id) ?? [];
    for (const o of input.obstacles) {
      if (own.includes(o.id)) continue;
      for (let i = 1; i < r.points.length; i++)
        if (
          crossesBox(r.points[i - 1] as Point, r.points[i] as Point, o, 0.5)
        ) {
          hits.push({ edge: r.id, node: o.id });
          break;
        }
    }
  }
  return hits;
}

/** Edges with a segment that is neither horizontal nor vertical. */
export function slanted(routes: RoutedEdge[]): string[] {
  return routes
    .filter(r =>
      r.points.some((p, i) => {
        const q = r.points[i - 1];
        return q !== undefined && q.x !== p.x && q.y !== p.y;
      })
    )
    .map(r => r.id);
}

function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l = dx * dx + dy * dy;
  const t =
    l === 0
      ? 0
      : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l));
  const ex = a.x + t * dx - p.x;
  const ey = a.y + t * dy - p.y;
  return Math.sqrt(ex * ex + ey * ey);
}

function outlineOf(b: Box & { outline?: Point[][] }): Point[][] {
  return (
    b.outline ?? [
      [
        { x: b.x, y: b.y },
        { x: b.x + b.w, y: b.y },
        { x: b.x + b.w, y: b.y + b.h },
        { x: b.x, y: b.y + b.h },
      ],
    ]
  );
}

/** How far an end point is from its obstacle's outline (or frame border). */
export function endDistance(
  b: Box & { outline?: Point[][] },
  p: Point
): number {
  let best = Number.POSITIVE_INFINITY;
  for (const poly of outlineOf(b))
    for (let i = 0; i < poly.length; i++)
      best = Math.min(
        best,
        distToSegment(p, poly[i] as Point, poly[(i + 1) % poly.length] as Point)
      );
  return best;
}

/** Edges whose ends are not on their outline, within `tol`. */
export function endsOff(
  input: RouteInput,
  routes: RoutedEdge[],
  tol = 0.01
): string[] {
  const things = new Map<string, Box & { outline?: Point[][] }>();
  for (const o of input.obstacles) things.set(o.id, o);
  for (const f of input.frames ?? []) things.set(f.id, f);
  const reqs = new Map(input.edges.map(e => [e.id, e]));
  const out: string[] = [];
  for (const r of routes) {
    const e = reqs.get(r.id);
    if (!e) continue;
    const a = things.get(e.from.id);
    const b = things.get(e.to.id);
    const p0 = r.points[0] as Point;
    const p1 = r.points[r.points.length - 1] as Point;
    if (!a || !b || endDistance(a, p0) > tol || endDistance(b, p1) > tol)
      out.push(r.id);
  }
  return out;
}

function rounded(p: Point): Point {
  return { x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 };
}

/** Pairs of edges that share a stretch of line longer than `min`, once
 *  their points are rounded to 0.01 as a drawing rounds them. */
export function overlapPairs(
  routes: RoutedEdge[],
  min = 1
): [string, string][] {
  interface S {
    id: string;
    c: number;
    lo: number;
    hi: number;
  }
  const out = new Set<string>();
  for (const horiz of [true, false]) {
    const segs: S[] = [];
    for (const r of routes)
      for (let i = 1; i < r.points.length; i++) {
        // As drawn: every number rounded to 0.01.
        const a = rounded(r.points[i - 1] as Point);
        const b = rounded(r.points[i] as Point);
        if (horiz ? a.y !== b.y : a.x !== b.x) continue;
        const lo = horiz ? Math.min(a.x, b.x) : Math.min(a.y, b.y);
        const hi = horiz ? Math.max(a.x, b.x) : Math.max(a.y, b.y);
        if (hi > lo) segs.push({ id: r.id, c: horiz ? a.y : a.x, lo, hi });
      }
    segs.sort((s, t) => s.c - t.c || s.lo - t.lo);
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i] as S;
      for (let j = i + 1; j < segs.length; j++) {
        const t = segs[j] as S;
        // Lines a rounding apart are drawn as one.
        if (t.c - s.c > 0.02) break;
        if (t.id !== s.id && Math.min(s.hi, t.hi) - Math.max(s.lo, t.lo) > min)
          out.add(s.id < t.id ? `${s.id}\n${t.id}` : `${t.id}\n${s.id}`);
      }
    }
  }
  return [...out].sort().map(k => k.split('\n') as [string, string]);
}

/** Proper crossings between segments of different edges. */
export function crossings(routes: RoutedEdge[]): number {
  const h: [string, number, number, number][] = [];
  const v: [string, number, number, number][] = [];
  for (const r of routes)
    for (let i = 1; i < r.points.length; i++) {
      const a = r.points[i - 1] as Point;
      const b = r.points[i] as Point;
      if (a.y === b.y && a.x !== b.x)
        h.push([r.id, a.y, Math.min(a.x, b.x), Math.max(a.x, b.x)]);
      else if (a.x === b.x && a.y !== b.y)
        v.push([r.id, a.x, Math.min(a.y, b.y), Math.max(a.y, b.y)]);
    }
  let n = 0;
  for (const [hid, y, x0, x1] of h)
    for (const [vid, x, y0, y1] of v)
      if (hid !== vid && x > x0 && x < x1 && y > y0 && y < y1) n++;
  return n;
}

/** Corners per edge. */
export function bends(r: RoutedEdge): number {
  return Math.max(0, r.points.length - 2);
}

/** The straight run at each end of a route. */
export function endRuns(r: RoutedEdge): [number, number] {
  const p = r.points;
  const n = p.length;
  const len = (a: Point, b: Point): number =>
    Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  return [
    len(p[0] as Point, p[1] as Point),
    len(p[n - 2] as Point, p[n - 1] as Point),
  ];
}
