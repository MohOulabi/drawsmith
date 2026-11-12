/*
 * Overlap removal for boxes: each box moves the least it can, along one
 * axis at a time, so that no two overlap and a gap is kept between them.
 *
 * Ported from the rectangle overlap removal in WebCola (src/rectangle.ts,
 * `removeOverlaps` and `generateConstraints`, version 3.4.0,
 * https://github.com/tgdwyer/WebCola), copyright (c) 2013 Tim Dwyer, used
 * under the MIT licence (see THIRD-PARTY-NOTICES.md in this package).
 *
 * A sweep along y keeps the boxes whose y extents meet in a line ordered
 * by x; each box gets a constraint to its neighbours along that line, so
 * left stays left of right by half their widths and the gap. A pair that
 * overlaps more along x than along y gets no x constraint: it is cheaper
 * to part them along y, which the second sweep does, over the boxes that
 * still meet along x.
 *
 * What changed from WebCola: the line is a sorted array where WebCola uses
 * a red-black tree; boxes are widened by the gap before the sweep, so
 * boxes that come within the gap count as touching; which side a box is on
 * comes from where it was before the change (so a box that grew pushes its
 * neighbours away instead of jumping over them); two boxes that were
 * already closer than the gap may stay as close as they were; and fixed
 * boxes never move.
 */

import type { Rect } from './types';
import {
  type Con,
  constraint,
  position,
  solve,
  type Var,
  variable,
} from './vpsc';

/** One box to keep apart from the others. */
export interface Item {
  /** Where it is; moved in place. */
  r: Rect;
  /** Where it was before this change. Order and existing closeness are
   *  read from here. Absent: a new box, ordered by where it is now. */
  old?: Rect | undefined;
  /** Never moves. */
  fixed: boolean;
  /** The one axis (0 for x, 1 for y) along which this box is parted from
   *  the boxes it overlaps, whichever way would be cheaper. */
  along?: number | undefined;
  /** Where it counts as being for order, when that is neither where it
   *  was nor where it is. */
  order?: Rect | undefined;
}

interface Node {
  it: Item;
  i: number;
  prev: Set<Node>;
  next: Set<Node>;
}

function lo(r: Rect, a: number): number {
  return a ? r.y : r.x;
}

function size(r: Rect, a: number): number {
  return a ? r.h : r.w;
}

/** Where a box sits along an axis, for ordering: the middle of where it
 *  was, or of where it is when it is new. */
function key(it: Item, a: number): number {
  const r = it.order ?? it.old ?? it.r;
  return lo(r, a) + size(r, a) / 2;
}

/** How far two boxes, each widened by half the gap, overlap along an axis,
 *  counted from the side each is on. */
function overlap(u: Item, v: Item, a: number, g: number): number {
  const ku = key(u, a);
  const kv = key(v, a);
  const u0 = lo(u.r, a) - g / 2;
  const u1 = u0 + size(u.r, a) + g;
  const v0 = lo(v.r, a) - g / 2;
  const v1 = v0 + size(v.r, a) + g;
  if (ku <= kv && v0 < u1) return u1 - v0;
  if (kv <= ku && u0 < v1) return v1 - u0;
  return 0;
}

/** The gap to keep between two boxes along an axis: the full gap, or less
 *  when they were already closer than that and apart along it before. */
function gapBetween(u: Item, v: Item, a: number, gap: number): number {
  const d = u.old && v.old ? apart(u.old, v.old, a) : -1;
  return d >= 0 && d < gap ? d : gap;
}

/** How far apart two boxes are along an axis; negative when they meet. */
function apart(p: Rect, q: Rect, a: number): number {
  return Math.max(
    lo(q, a) - lo(p, a) - size(p, a),
    lo(p, a) - lo(q, a) - size(q, a)
  );
}

/** How two boxes stood before the change: 0 side by side (apart along x,
 *  level along y), 1 one above the other, -1 otherwise or unknown. Boxes
 *  that stood side by side are parted along x even when y would be
 *  cheaper, so a box that grew wider pushes its neighbours sideways. */
function wasApart(u: Item, v: Item): number {
  if (!u.old || !v.old) return -1;
  const dx = apart(u.old, v.old, 0);
  const dy = apart(u.old, v.old, 1);
  return dx >= 0 && dy < 0 ? 0 : dy >= 0 && dx < 0 ? 1 : -1;
}

function before(a: Node, b: Node, ax: number): boolean {
  const ka = key(a.it, ax);
  const kb = key(b.it, ax);
  return ka < kb || (ka === kb && a.i < b.i);
}

/** Moves the boxes along axis `a` (0 for x, 1 for y). */
function pass(items: Item[], a: number, gap: number): void {
  const b = 1 - a;
  const nodes: Node[] = items.map((it, i) => ({
    it,
    i,
    prev: new Set(),
    next: new Set(),
  }));
  // Opening and closing events along the other axis; opens first on a tie.
  const events: [number, number, Node][] = [];
  for (const n of nodes) {
    const s = lo(n.it.r, b) - gap / 2;
    events.push([s, 0, n], [s + size(n.it.r, b) + gap, 1, n]);
  }
  events.sort((p, q) => p[0] - q[0] || p[1] - q[1] || p[2].i - q[2].i);

  const vars: Var[] = items.map(it =>
    variable(lo(it.r, a) + size(it.r, a) / 2, it.fixed)
  );
  const cons: Con[] = [];
  const line: Node[] = [];
  const link = (v: Node, u: Node, dir: number) => {
    (dir > 0 ? v.next : v.prev).add(u);
    (dir > 0 ? u.prev : u.next).add(v);
  };
  const make = (l: Node, r: Node) => {
    const sep =
      (size(l.it.r, a) + size(r.it.r, a)) / 2 + gapBetween(l.it, r.it, a, gap);
    cons.push(constraint(vars[l.i] as Var, vars[r.i] as Var, sep));
  };
  for (const [, close, v] of events) {
    if (close) {
      line.splice(line.indexOf(v), 1);
      for (const u of v.prev) {
        make(u, v);
        u.next.delete(v);
      }
      for (const u of v.next) {
        make(v, u);
        u.prev.delete(v);
      }
      continue;
    }
    let at = 0;
    let hi = line.length;
    while (at < hi) {
      const mid = (at + hi) >> 1;
      if (before(line[mid] as Node, v, a)) at = mid + 1;
      else hi = mid;
    }
    line.splice(at, 0, v);
    for (const dir of [1, -1]) {
      for (let j = at + dir; j >= 0 && j < line.length; j += dir) {
        const u = line[j] as Node;
        if (a) {
          // Along y only the nearest box either side, if they are closer
          // along x than they may be.
          if (apart(u.it.r, v.it.r, 0) < gapBetween(u.it, v.it, 0, gap))
            link(v, u, dir);
          break;
        }
        const o = overlap(u.it, v.it, 0, gap);
        const was = u.it.along ?? v.it.along ?? wasApart(u.it, v.it);
        if (
          o <= 0 ||
          was === 0 ||
          (was !== 1 && o <= overlap(u.it, v.it, 1, gap))
        )
          link(v, u, dir);
        if (o <= 0) break;
      }
    }
  }

  solve(vars, cons);
  items.forEach((it, i) => {
    if (it.fixed) return;
    const to = position(vars[i] as Var) - size(it.r, a) / 2;
    const from = lo(it.r, a);
    // Leave a box that did not really move exactly where it was.
    if (Math.abs(to - from) > 1e-7) {
      if (a) it.r.y = to;
      else it.r.x = to;
    }
  });
}

/** Pairs of boxes (by index) that still overlap. */
export function overlapping(items: Item[]): [number, number][] {
  const order = items.map((_, i) => i);
  const r = (i: number) => (items[i] as Item).r;
  order.sort((p, q) => r(p).x - r(q).x || p - q);
  const out: [number, number][] = [];
  const open: number[] = [];
  for (const i of order) {
    const a = r(i);
    for (let k = open.length - 1; k >= 0; k--) {
      const j = open[k] as number;
      const b = r(j);
      if (b.x + b.w <= a.x + 1e-6) open.splice(k, 1);
      else if (a.y < b.y + b.h - 1e-6 && b.y < a.y + a.h - 1e-6)
        out.push(i < j ? [i, j] : [j, i]);
    }
    open.push(i);
  }
  return out.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
}

/** Moves the boxes that are not fixed so that none overlap, each as little
 *  as it can, keeping their order along each axis and `gap` between them.
 *  Returns the pairs that still overlap: only boxes whose fixed neighbours
 *  leave them no room. */
export function separate(items: Item[], gap: number): [number, number][] {
  let left: [number, number][] = [];
  for (let round = 0; round < 3; round++) {
    pass(items, 0, gap);
    pass(items, 1, gap);
    left = overlapping(items);
    if (left.length === 0) break;
  }
  return left;
}
