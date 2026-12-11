/* Small geometry shared by the router's passes. Only arithmetic that gives
   the same bits in every JavaScript engine: + - * /, comparisons, abs, min,
   max, floor. No square roots, no trigonometry. */

import type { Box, Point, Side } from './types';

/** Headings: 0 right, 1 down, 2 left, 3 up. A side's heading points away
 *  from the box. */
export const DX: readonly number[] = [1, 0, -1, 0];
export const DY: readonly number[] = [0, 1, 0, -1];
export const SIDES: readonly Side[] = ['right', 'bottom', 'left', 'top'];

/** The heading that leaves a box through `s`. */
export function headingOf(s: Side): number {
  return SIDES.indexOf(s);
}

/** Whether two boxes overlap by more than nothing, the first grown by m. */
export function overlaps(a: Box, b: Box, m = 0): boolean {
  return (
    a.x - m < b.x + b.w &&
    b.x < a.x + a.w + m &&
    a.y - m < b.y + b.h &&
    b.y < a.y + a.h + m
  );
}

/** The box of the segment from a to b. */
export function segBox(a: Point, b: Point): Box {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x, b.x) - x, h: Math.max(a.y, b.y) - y };
}

/** The points without repeats and without corners that do not turn. A
 *  point where the route doubles back on itself (at a waypoint) stays. */
export function simplify(pts: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of pts) {
    const n = out.length;
    const b = out[n - 1];
    if (b && b.x === p.x && b.y === p.y) continue;
    const a = out[n - 2];
    if (
      a &&
      b &&
      ((a.x === b.x && b.x === p.x) || (a.y === b.y && b.y === p.y)) &&
      (b.x - a.x) * (p.x - b.x) + (b.y - a.y) * (p.y - b.y) > 0
    )
      out[n - 1] = { x: p.x, y: p.y };
    else out.push({ x: p.x, y: p.y });
  }
  return out;
}

/** How many times the route doubles back on itself. */
export function backs(q: Point[]): number {
  let n = 0;
  for (let i = 2; i < q.length; i++) {
    const a = q[i - 2] as Point;
    const b = q[i - 1] as Point;
    const c = q[i] as Point;
    if ((b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y) < 0) n++;
  }
  return n;
}

/** Route length, summed per segment. */
export function lengthOf(pts: Point[]): number {
  let s = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1] as Point;
    const b = pts[i] as Point;
    s += Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  }
  return s;
}

/**
 * Where a line entering a box through side `s` at position `t` along that
 * side first meets the outline. Undefined when the line misses it.
 */
export function outlineHit(
  polys: Point[][],
  s: number,
  t: number
): Point | undefined {
  const horizontal = DX[s] !== 0;
  let best: number | undefined;
  for (const poly of polys)
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i] as Point;
      const q = poly[(i + 1) % poly.length] as Point;
      // The edge's span across the line, half open so a shared corner
      // counts once.
      const pa = horizontal ? p.y : p.x;
      const qa = horizontal ? q.y : q.x;
      if (pa === qa || t < pa === t < qa) continue;
      const pb = horizontal ? p.x : p.y;
      const qb = horizontal ? q.x : q.y;
      const v = pb + ((t - pa) * (qb - pb)) / (qa - pa);
      // Keep the crossing furthest out in the side's heading.
      const out = horizontal ? DX[s] : DY[s];
      if (best === undefined || (v - best) * (out as number) > 0) best = v;
    }
  if (best === undefined) return undefined;
  return horizontal ? { x: best, y: t } : { x: t, y: best };
}

const CELL = 256;
const cell = (v: number): number => Math.floor(v / CELL);

/** A box that touches more cells than this is kept in a list beside the
 *  grid, so filing it costs one entry however far it reaches. */
const WIDE = 256;

/** The cells a box touches, as inclusive ranges of cell numbers. */
interface Span {
  i0: number;
  i1: number;
  j0: number;
  j1: number;
}

function spanOf(b: Box): Span {
  return {
    i0: cell(b.x),
    i1: cell(b.x + b.w),
    j0: cell(b.y),
    j1: cell(b.y + b.h),
  };
}

/** How many cells a span touches. */
function cellsOf(s: Span): number {
  return (s.i1 - s.i0 + 1) * (s.j1 - s.j0 + 1);
}

/** Whether two spans share a cell. */
function meet(a: Span, b: Span): boolean {
  return a.i0 <= b.i1 && b.i0 <= a.i1 && a.j0 <= b.j1 && b.j0 <= a.j1;
}

/** One cell's key. Exact for cell numbers within a million either way,
 *  which is far beyond any coordinate a document may hold. */
const key = (i: number, j: number): number =>
  i * 4_294_967_296 + j + 2_147_483_648;

/** A bucket grid of numbered boxes: "what is near here" without a scan of
 *  everything. Boxes are filed under every cell they touch, except boxes
 *  too wide for that, which are kept in a list beside the grid. A query
 *  wider than everything filed reads the entries instead of its cells.
 *  Either way the work grows with how many boxes there are, never with
 *  how far apart they lie, and a number is found exactly when a cell it
 *  touches is one the query touches. */
export class Buckets {
  private cells = new Map<number, number[]>();
  /** Every entry with the cells it touches, wide or not. */
  private entries: { n: number; s: Span }[] = [];
  private wide: { n: number; s: Span }[] = [];
  private seen: Uint32Array = new Uint32Array(64);
  private stamp = 0;

  private each(s: Span, f: (k: number) => void): void {
    for (let i = s.i0; i <= s.i1; i++)
      for (let j = s.j0; j <= s.j1; j++) f(key(i, j));
  }

  add(n: number, b: Box): void {
    const s = spanOf(b);
    this.entries.push({ n, s });
    if (!(cellsOf(s) <= WIDE)) {
      this.wide.push({ n, s });
      return;
    }
    this.each(s, k => {
      const c = this.cells.get(k);
      if (c) c.push(n);
      else this.cells.set(k, [n]);
    });
  }

  remove(n: number, b: Box): void {
    const s = spanOf(b);
    const same = (e: { n: number; s: Span }) =>
      e.n === n &&
      e.s.i0 === s.i0 &&
      e.s.i1 === s.i1 &&
      e.s.j0 === s.j0 &&
      e.s.j1 === s.j1;
    const at = this.entries.findIndex(same);
    if (at >= 0) this.entries.splice(at, 1);
    if (!(cellsOf(s) <= WIDE)) {
      const w = this.wide.findIndex(same);
      if (w >= 0) this.wide.splice(w, 1);
      return;
    }
    this.each(s, k => {
      const c = this.cells.get(k);
      const i = c ? c.indexOf(n) : -1;
      if (c && i >= 0) c.splice(i, 1);
    });
  }

  /** Every number filed near `b`, each once, in ascending order. */
  query(b: Box): number[] {
    const out: number[] = [];
    if (++this.stamp === 0xffffffff) {
      this.seen.fill(0);
      this.stamp = 1;
    }
    const take = (n: number) => {
      if (n >= this.seen.length) {
        const grown = new Uint32Array(Math.max(n + 1, this.seen.length * 2));
        grown.set(this.seen);
        this.seen = grown;
      }
      if (this.seen[n] === this.stamp) return;
      this.seen[n] = this.stamp;
      out.push(n);
    };
    const q = spanOf(b);
    // A box with a coordinate that is not a number touches no cell.
    if (!(q.i0 <= q.i1 && q.j0 <= q.j1)) return out;
    if (!(cellsOf(q) <= this.entries.length)) {
      for (const e of this.entries) if (meet(e.s, q)) take(e.n);
    } else {
      this.each(q, k => {
        for (const n of this.cells.get(k) ?? []) take(n);
      });
      for (const e of this.wide) if (meet(e.s, q)) take(e.n);
    }
    return out.sort((a, b) => a - b);
  }
}

/** How many times two routes cross: a level stretch of one through an
 *  upright stretch of the other, away from both stretches' ends. */
export function crossCount(a: Point[], b: Point[]): number {
  let n = 0;
  for (let i = 1; i < a.length; i++)
    for (let j = 1; j < b.length; j++) {
      let [p, q, r, s] = [a[i - 1], a[i], b[j - 1], b[j]] as Point[];
      if (p.x === q.x) [p, q, r, s] = [r, s, p, q];
      if (
        p.y === q.y &&
        r.x === s.x &&
        (r.x - p.x) * (r.x - q.x) < 0 &&
        (p.y - r.y) * (p.y - s.y) < 0
      )
        n++;
    }
  return n;
}

/** Along a side: y for left and right, x for top and bottom. */
export function lat(p: Point, s: number): number {
  return s & 1 ? p.x : p.y;
}

/** `p` with its place along side `s` (see `lat`) set to `v`. */
export function withLat(p: Point, s: number, v: number): Point {
  return s & 1 ? { x: v, y: p.y } : { x: p.x, y: v };
}

/** Where side `s` of `b` is at position `t` along it. */
export function face(b: Box, s: number, t: number): Point {
  if (s === 0) return { x: b.x + b.w, y: t };
  if (s === 2) return { x: b.x, y: t };
  if (s === 1) return { x: t, y: b.y + b.h };
  return { x: t, y: b.y };
}

/** Where side `s` of `b` runs, from its low end to its high end. */
export function span(b: Box, s: number): [number, number] {
  return s & 1 ? [b.x, b.x + b.w] : [b.y, b.y + b.h];
}
