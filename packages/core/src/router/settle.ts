/* After the search: fewer bends, and room between parallel edges.

   Staircases. On a sparse grid a long diagonal run can come out as many
   small steps of equal length. Any part of a route that only ever moves
   one way in x and one way in y can be drawn with a single corner instead,
   when that corner's two legs are clear.

   Nudging. Edges that share a corridor are found by their segments: those
   that run the same way, overlap along it and lie in the same channel (the
   free space between the nearest obstacles on either side). Each such set
   is spread `spacing` apart with the smallest total movement (pool adjacent
   violators), then held inside each segment's own channel; where the room
   is too narrow for that, evenly at the widest gap it leaves. The order
   across the corridor follows where each segment turns at its two ends,
   which avoids most crossings it could otherwise add. A segment never
   moves so far that the stretches either side of it get shorter than a
   corner's rounding (half the corner radius where that alone keeps the
   spacing), or an end's straight run shorter than it asked for.
   End segments and the segments at a waypoint stay where they are: ports
   are spread before this pass, and waypoints are where the user put them. */

import { type Buckets, backs, simplify } from './geom';
import type { Box, Point } from './types';

/** One route as the settle pass sees it. */
export interface Settling {
  pts: Point[];
  /** Straight run kept at the start and at the end. */
  runs: [number, number];
  /** Indices of points that must not move (waypoints). */
  fixed: number[];
  /** For each end, the range its end segment may slide in across its
   *  direction, or null when the end must stay where it is. */
  slide: ([number, number] | null)[];
  /** The obstacles at the two ends, which end segments may enter. */
  ends: number[];
  /** For each segment, by its index, the name of the kin it moves with:
   *  the leads of one bus, or its bars. Segments of one name are put on
   *  one line together, never spread apart; where their bounds share no
   *  line, the largest runs of them that do take one each (a staggered
   *  bus). A bar wishes to lie as near its node as the lead's run allows.
   *  Absent: no segment has kin. */
  kin?: (string | undefined)[];
}

export interface SettleContext {
  boxes: Box[];
  /** Frame boxes: staircase removal never makes a route cross more of
   *  their borders. */
  frames: Box[];
  index: Buckets;
  margin: number;
  spacing: number;
  radius: number;
}

/** Whether the segment from a to b keeps clear of every box, each grown by
 *  `m` except `skip`. */
export function clear(
  ctx: SettleContext,
  a: Point,
  b: Point,
  m: number,
  skip: number[]
): boolean {
  const s = {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(a.x - b.x),
    h: Math.abs(a.y - b.y),
  };
  const near = ctx.index.query({
    x: s.x - m,
    y: s.y - m,
    w: s.w + 2 * m,
    h: s.h + 2 * m,
  });
  for (const n of near) {
    if (skip.includes(n)) continue;
    const o = ctx.boxes[n] as Box;
    // Strictly inside the grown box: touching its border is fine.
    if (
      s.x < o.x + o.w + m &&
      s.x + s.w > o.x - m &&
      s.y < o.y + o.h + m &&
      s.y + s.h > o.y - m
    )
      return false;
  }
  return true;
}

/** How many frame borders the segment from a to b passes through. */
function borders(ctx: SettleContext, a: Point, b: Point): number {
  let n = 0;
  for (const f of ctx.frames) {
    const h = a.y === b.y;
    const c = h ? a.y : a.x;
    const lo = Math.min(h ? a.x : a.y, h ? b.x : b.y);
    const hi = Math.max(h ? a.x : a.y, h ? b.x : b.y);
    const [c0, c1, l0, l1] = h
      ? [f.y, f.y + f.h, f.x, f.x + f.w]
      : [f.x, f.x + f.w, f.y, f.y + f.h];
    if (c <= c0 || c >= c1) continue;
    if (l0 > lo && l0 < hi) n++;
    if (l1 > lo && l1 < hi) n++;
  }
  return n;
}

/** The route with monotone runs drawn with one corner where that is clear.
 *  The first and last two points and every fixed point stay. */
export function unstair(
  ctx: SettleContext,
  pts: Point[],
  fixed: number[]
): Point[] {
  let p = pts;
  const m = ctx.margin - 0.5;
  for (let i = 1; i + 3 < p.length; i++) {
    for (let k = Math.min(p.length - 2 - i, 8); k >= 2; k--) {
      const a = p[i] as Point;
      const b = p[i + k] as Point;
      let fx = false;
      for (const f of fixed) if (f > i && f < i + k) fx = true;
      if (fx) continue;
      let mono = true;
      for (let q = i + 1; q <= i + k && mono; q++) {
        const u = p[q - 1] as Point;
        const v = p[q] as Point;
        if ((v.x - u.x) * (b.x - a.x) < 0 || (v.y - u.y) * (b.y - a.y) < 0)
          mono = false;
      }
      if (!mono) continue;
      const before = p[i - 1] as Point;
      // Prefer the corner that carries on the way the route came in.
      const corners =
        before.y === a.y
          ? [
              { x: b.x, y: a.y },
              { x: a.x, y: b.y },
            ]
          : [
              { x: a.x, y: b.y },
              { x: b.x, y: a.y },
            ];
      for (const c of corners) {
        if (!clear(ctx, a, c, m, []) || !clear(ctx, c, b, m, [])) continue;
        let was = 0;
        for (let q = i; q < i + k; q++)
          was += borders(ctx, p[q] as Point, p[q + 1] as Point);
        if (borders(ctx, a, c) + borders(ctx, c, b) > was) continue;
        const next = simplify([...p.slice(0, i + 1), c, ...p.slice(i + k)]);
        if (next.length < p.length && keepsRuns(p, next)) {
          const moved = p.length - next.length;
          fixed = fixed.map(f => (f >= i + k ? f - moved : f));
          p = next;
          k = 0;
          break;
        }
      }
    }
  }
  return p;
}

function run(p: Point[], end: number): number {
  const a = p[end ? p.length - 1 : 0] as Point;
  const b = p[end ? p.length - 2 : 1] as Point;
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

/** Whether `next` keeps both of `p`'s straight runs at its ends and never
 *  doubles back on itself where `p` did not. */
function keepsRuns(p: Point[], next: Point[]): boolean {
  return (
    next.length >= 2 &&
    run(next, 0) >= run(p, 0) - 1e-9 &&
    run(next, 1) >= run(p, 1) - 1e-9 &&
    backs(next) <= backs(p)
  );
}

/** How far either side of a segment its channel can reach. */
export const CHANNEL = 240;

interface Seg {
  r: Settling;
  k: number;
  c: number;
  lo: number;
  hi: number;
  /** Channel: where the segment may go. */
  cLo: number;
  cHi: number;
  /** The far ends of the stretches before and after, with the length
   *  each must keep, and whether it is an end's run. */
  fars: [number, number, boolean][];
  /** Where an end segment may slide, when it may. */
  range: [number, number] | null;
  key: number;
  n: number;
  /** A segment that must not move. */
  pin: boolean;
}

/** Spreads overlapping parallel segments of one orientation apart. */
function nudgeAxis(
  ctx: SettleContext,
  routes: Settling[],
  horiz: boolean
): void {
  const { spacing: sep, radius } = ctx;
  const R = CHANNEL;
  const co = (p: Point): number => (horiz ? p.y : p.x);
  const along = (p: Point): number => (horiz ? p.x : p.y);
  const segs: Seg[] = [];
  let n = 0;
  for (const r of routes) {
    const pts = r.pts;
    const last = pts.length - 1;
    for (let k = 0; k < last; k++) {
      const a = pts[k] as Point;
      const b = pts[k + 1] as Point;
      if (co(a) !== co(b) || along(a) === along(b)) continue;
      const c = co(a);
      const lo = Math.min(along(a), along(b));
      const hi = Math.max(along(a), along(b));
      let cLo = c - R;
      let cHi = c + R;
      let pin = r.fixed.includes(k) || r.fixed.includes(k + 1);
      // A segment that stays needs no channel of its own.
      const q: Box = horiz
        ? { x: lo, y: c - R, w: hi - lo, h: 2 * R }
        : { x: c - R, y: lo, w: 2 * R, h: hi - lo };
      for (const i of pin ? [] : ctx.index.query(q)) {
        const o = ctx.boxes[i] as Box;
        const oLo = horiz ? o.x : o.y;
        const oHi = horiz ? o.x + o.w : o.y + o.h;
        if (oHi <= lo || oLo >= hi) continue;
        const o0 = horiz ? o.y : o.x;
        const o1 = horiz ? o.y + o.h : o.x + o.w;
        if (o1 <= c) cLo = Math.max(cLo, o1);
        else if (o0 >= c) cHi = Math.min(cHi, o0);
      }
      let range: [number, number] | null = null;
      for (const [end, at] of [
        [0, k === 0],
        [1, k + 1 === last],
      ] as const) {
        if (!at) continue;
        const own = r.slide[end];
        if (!own) pin = true;
        else
          range = range
            ? [Math.max(range[0], own[0]), Math.min(range[1], own[1])]
            : [own[0], own[1]];
      }
      // The stretches before and after must keep their direction and their
      // length for a rounded corner, or for the end's run.
      const fars: [number, number, boolean][] = [];
      for (const [far, isEnd, run] of [
        [k - 1, k - 1 === 0, r.runs[0]],
        [k + 2, k + 2 === last, r.runs[1]],
      ] as const)
        if (far >= 0 && far <= last)
          fars.push([co(pts[far] as Point), isEnd ? run : 2 * radius, isEnd]);
      // Ties are ordered by where the segment turns at its two ends: -1
      // turning towards smaller values, +1 towards larger. A segment whose
      // later end turns that way sits on that side, so they do not cross.
      const first = along(a) < along(b) ? k : k + 1;
      const tl = Math.sign(co(pts[first === k ? k - 1 : k + 2] ?? a) - c);
      const tr = Math.sign(co(pts[first === k ? k + 2 : k - 1] ?? a) - c);
      const key = tl * 4 + tr * 2 + (tl * lo - tr * hi) * 1e-7;
      segs.push({
        r,
        k,
        c,
        lo,
        hi,
        cLo,
        cHi,
        fars,
        range,
        key,
        n: n++,
        pin,
      });
    }
  }
  // Kin go together: one unit for the segments of one name whose lines
  // lie near each other, which takes one value. Units of different names
  // are never one, even on one line.
  interface Unit {
    segs: Seg[];
    c: number;
    lo: number;
    hi: number;
    cLo: number;
    cHi: number;
    key: number;
    n: number;
  }
  const unitOf = (list: Seg[]): Unit => {
    const first = list[0] as Seg;
    const u: Unit = {
      segs: list,
      c: first.c,
      lo: first.lo,
      hi: first.hi,
      cLo: first.cLo,
      cHi: first.cHi,
      key: first.key,
      n: first.n,
    };
    for (const t of list) {
      u.lo = Math.min(u.lo, t.lo);
      u.hi = Math.max(u.hi, t.hi);
      u.cLo = Math.min(u.cLo, t.cLo);
      u.cHi = Math.max(u.cHi, t.cHi);
      u.n = Math.min(u.n, t.n);
    }
    return u;
  };
  const units: Unit[] = [];
  const byKin = new Map<string, Seg[]>();
  for (const t of segs) {
    const kin = t.r.kin?.[t.k];
    if (kin === undefined) units.push(unitOf([t]));
    else {
      const list = byKin.get(kin);
      if (list) list.push(t);
      else byKin.set(kin, [t]);
    }
  }
  for (const list of byKin.values()) units.push(unitOf(list));
  units.sort((s, t) => s.c - t.c || s.key - t.key || s.n - t.n);
  const shares = (s: Unit, t: Unit): boolean => {
    for (const a of s.segs)
      for (const b of t.segs) if (a.r === b.r) return true;
    return false;
  };
  const up = units.map((_, i) => i);
  const find = (i: number): number => {
    while (up[i] !== i) {
      up[i] = up[up[i] as number] as number;
      i = up[i] as number;
    }
    return i;
  };
  for (let i = 0; i < units.length; i++) {
    const s = units[i] as Unit;
    for (let j = i + 1; j < units.length; j++) {
      const t = units[j] as Unit;
      if (t.c >= s.cHi && t.c - s.c >= 0.5) break;
      const same = t.c - s.c < 0.5;
      // A route that doubles back on itself at a waypoint is left alone.
      if (
        t.lo < s.hi - 0.5 &&
        s.lo < t.hi - 0.5 &&
        (same || (s.c > t.cLo && t.c <= s.cHi)) &&
        !shares(s, t)
      )
        up[find(j)] = find(i);
    }
  }
  const comps = new Map<number, Unit[]>();
  for (let i = 0; i < units.length; i++) {
    const root = find(i);
    const list = comps.get(root);
    if (list) list.push(units[i] as Unit);
    else comps.set(root, [units[i] as Unit]);
  }
  for (const comp of comps.values()) {
    const lone = (comp[0] as Unit).segs[0] as Seg;
    if (
      comp.length < 2 &&
      (comp[0] as Unit).segs.length < 2 &&
      !lone.r.kin?.[lone.k]?.includes('\nbar')
    )
      continue;
    // Each segment's own bounds: inside its channel, a little off the
    // obstacles, and within what keeps its corners. When that leaves no
    // room at the full spacing, corners may get tighter (down to half the
    // radius, never turning back) while ends still slide; when even that
    // leaves none, the ends stay where spreading put them. Only when none
    // of those fits the full spacing do the lines go closer, and evenly,
    // at the widest gap their bounds allow: first with the ends held, so
    // that ends spread along a small box are not drawn together, then
    // with them sliding. All of that keeps the order that avoids
    // crossings. Last, that order may not fit the bounds at all; the order
    // of the bounds themselves might, at the full spacing or else at the
    // widest gap, taken as well as it goes.
    let v: number[] | undefined;
    let entries: Entry[] = [];
    let order: number[] = [];
    // Seven tries, by mode and whether at the full spacing: modes 0, 1
    // and 2 at the full spacing, modes 2 and 1 at the widest even gap
    // (mode 0 there would only bring the lines closer where tighter
    // corners keep them apart), then mode 2 in the order of the bounds,
    // at the full spacing and at the widest gap.
    for (let pass = 0; pass < 7; pass++) {
      const mode = [0, 1, 2, 2, 1, 2, 2][pass] as number;
      const full = pass < 3 || pass === 5;
      const bounds = new Map<Seg, [number, number]>();
      for (const u of comp)
        for (const t of u.segs) {
          const room = t.cHi > t.cLo ? Math.min(sep, (t.cHi - t.cLo) / 2) : 0;
          let l = t.cLo + room;
          let h = t.cHi - room;
          if (t.pin || (mode === 2 && t.range)) l = h = t.c;
          else {
            if (t.range) {
              l = Math.max(l, t.range[0]);
              h = Math.min(h, t.range[1]);
            }
            for (const [far, need, isRun] of t.fars) {
              // Corners may get tighter, to half the corner radius (a
              // shorter stretch between two corners reads as one notch) or
              // as they are; an end's run, which may hold an arrowhead,
              // never.
              const keep = mode && !isRun ? Math.min(need, radius / 2) : need;
              if (far < t.c) l = Math.max(l, far + keep);
              else h = Math.min(h, far - keep);
            }
          }
          bounds.set(t, [Math.min(t.c, l), Math.max(t.c, h)]);
        }
      entries = comp.flatMap(u => entriesOf(u.segs, bounds));
      entries.sort((s, t) => s.c - t.c || s.key - t.key || s.n - t.n);
      order = entries.map((_, i) => i);
      const lo = entries.map(e => e.l);
      const hi = entries.map(e => e.h);
      // The entries `ids` in that order, at the full spacing or at the
      // widest even gap their bounds allow.
      const tryAt = (ids: number[], force?: boolean) => {
        const l = ids.map(i => lo[i] as number);
        const h = ids.map(i => hi[i] as number);
        return place(
          ids.map(i => (entries[i] as Entry).c),
          l,
          h,
          full ? sep : widestGap(l, h, sep),
          force,
          undefined,
          [1]
        );
      };
      if (pass > 4)
        order.sort(
          (a, b) =>
            (lo[a] as number) +
              (hi[a] as number) -
              ((lo[b] as number) + (hi[b] as number)) || a - b
        );
      v = tryAt(order, pass === 6);
      if (v) break;
    }
    if (!v) continue;
    for (let j = 0; j < entries.length; j++) {
      const e = entries[order[j] as number] as Entry;
      for (const t of e.segs)
        for (const p of [t.r.pts[t.k] as Point, t.r.pts[t.k + 1] as Point])
          if (horiz) p.y = v[j] as number;
          else p.x = v[j] as number;
    }
  }
}

/** Whether segment `k` of `pts` runs across the page. */
function horizOf(pts: Point[], k: number): boolean {
  return (pts[k] as Point).y === (pts[k + 1] as Point).y;
}

/** What one value is placed for: a segment alone, or kin together, with
 *  the bounds they share. */
interface Entry {
  segs: Seg[];
  c: number;
  l: number;
  h: number;
  key: number;
  n: number;
}

/** The entries kin make: one, with the bounds every member allows, at a
 *  pinned member's line, else at their mean; where their bounds share
 *  nothing, the largest runs of them that share some, taken in the order
 *  of their bounds, so that what is left over staggers cleanly. */
function entriesOf(
  segs: Seg[],
  bounds: ReadonlyMap<Seg, [number, number]>
): Entry[] {
  const sorted =
    segs.length < 2
      ? segs
      : [...segs].sort((s, t) => {
          const a = bounds.get(s) as [number, number];
          const b = bounds.get(t) as [number, number];
          return a[0] + a[1] - (b[0] + b[1]) || s.n - t.n;
        });
  const out: Entry[] = [];
  let cur: Seg[] = [];
  let l = Number.NEGATIVE_INFINITY;
  let h = Number.POSITIVE_INFINITY;
  const close = (): void => {
    if (!cur.length) return;
    const pinned = cur.find(
      t =>
        (bounds.get(t) as [number, number])[0] ===
        (bounds.get(t) as [number, number])[1]
    );
    const first = cur[0] as Seg;
    let c = 0;
    for (const t of cur) c += t.c;
    c = pinned ? pinned.c : c / cur.length;
    // A bar wishes to sit as near its node as its lead's run allows, so
    // the lead is as long as the run and no longer.
    const kin = first.r.kin?.[first.k] ?? '';
    const bar = kin.endsWith('<') ? 0 : kin.endsWith('>') ? 1 : -1;
    if (!pinned && bar >= 0) {
      const p = first.r.pts;
      const node = p[bar ? first.k + 2 : first.k - 1];
      if (node) c = (horizOf(p, first.k) ? node.y : node.x) < first.c ? l : h;
    }
    let n = first.n;
    for (const t of cur) n = Math.min(n, t.n);
    out.push({
      segs: cur,
      c: Math.min(h, Math.max(l, c)),
      l,
      h,
      key: first.key,
      n,
    });
  };
  for (const t of sorted) {
    const [a, b] = bounds.get(t) as [number, number];
    const nl = Math.max(l, a);
    const nh = Math.min(h, b);
    if (cur.length && nl > nh + 1e-9) {
      close();
      cur = [];
      l = a;
      h = b;
    } else {
      l = nl;
      h = nh;
    }
    cur.push(t);
  }
  close();
  return out;
}

/** Positions for values in order (one corridor's segments, or one side's
 *  ports), as close to where each wants to be as the spacing allows (least
 *  squares weighted by `weight`, by pooling adjacent violators), within
 *  each one's bounds. Tries the spacing divided by each of `steps` in turn
 *  (half the spacing, a quarter and a sixteenth when the room is narrow);
 *  undefined when even the last does not fit, unless `force`, which gives
 *  them as near to it as the bounds let them be. */
export function place(
  want: number[],
  lo: number[],
  hi: number[],
  sep: number,
  force?: boolean,
  weight?: number[],
  steps = [1, 2, 4, 16]
): number[] | undefined {
  const cn = want.length;
  for (const d of steps) {
    const gap = sep / d;
    const blocks: { start: number; sum: number; w: number; n: number }[] = [];
    for (let i = 0; i < cn; i++) {
      const w = weight?.[i] ?? 1;
      blocks.push({
        start: i,
        sum: ((want[i] as number) - i * gap) * w,
        w,
        n: 1,
      });
      while (blocks.length > 1) {
        const b = blocks[blocks.length - 1] as (typeof blocks)[number];
        const a = blocks[blocks.length - 2] as (typeof blocks)[number];
        if (a.sum / a.w < b.sum / b.w) break;
        a.sum += b.sum;
        a.w += b.w;
        a.n += b.n;
        blocks.pop();
      }
    }
    const v: number[] = [];
    for (const b of blocks)
      for (let i = 0; i < b.n; i++) v.push(b.sum / b.w + (b.start + i) * gap);
    // Into each one's bounds, keeping the order and the gaps where the
    // bounds leave room, so that holding them in never lays two on one
    // line where they need not be.
    for (let i = 0; i < cn; i++)
      v[i] = Math.min(
        hi[i] as number,
        Math.max(
          v[i] as number,
          lo[i] as number,
          i ? (v[i - 1] as number) + gap : Number.NEGATIVE_INFINITY
        )
      );
    for (let i = cn - 1; i >= 0; i--)
      v[i] = Math.max(
        lo[i] as number,
        Math.min(
          v[i] as number,
          i < cn - 1 ? (v[i + 1] as number) - gap : Number.POSITIVE_INFINITY
        )
      );
    let ok = true;
    for (let i = 1; i < cn; i++)
      if ((v[i] as number) - (v[i - 1] as number) < gap - 1e-9) ok = false;
    if (ok || (force && d === steps[steps.length - 1])) return v;
  }
  return undefined;
}

/** The widest even gap, up to `sep`, at which values in order fit their
 *  bounds (each `lo[i]` at most `hi[i]`): the least, over every pair i < j,
 *  of `(hi[j] - lo[i]) / (j - i)`, and never less than a sixteenth of
 *  `sep`. Only subtraction, division and comparison, so it gives the same
 *  bits in every engine. */
export function widestGap(lo: number[], hi: number[], sep: number): number {
  let most = sep;
  for (let j = 1; j < hi.length; j++)
    for (let i = 0; i < j; i++)
      most = Math.min(most, ((hi[j] as number) - (lo[i] as number)) / (j - i));
  return Math.max(most, sep / 16);
}

/** Nudges the routes in place: vertical runs, horizontal ones, then the
 *  vertical ones again. */
export function nudge(ctx: SettleContext, routes: Settling[]): void {
  nudgeAxis(ctx, routes, false);
  nudgeAxis(ctx, routes, true);
  // Moving horizontal runs lengthens or shortens the vertical ones, which
  // can make two of them overlap that did not before; one more pass
  // separates those.
  nudgeAxis(ctx, routes, false);
  for (const r of routes) r.pts = simplify(r.pts);
  const lines = linesOf(routes);
  for (const r of routes) unjog(ctx, r, lines);
}

/** A stretch of a route on a line: its extent along the line, and the
 *  route. */
type Span = [number, number, Settling];

/** Every stretch of one orientation, by the coordinate of its line, with
 *  those coordinates in order. */
interface Line {
  at: Map<number, Span[]>;
  keys: number[];
}

/** Every stretch of every route: horizontal ones, then vertical ones. */
type Lines = [Line, Line];

/** The first index in `keys` (sorted) whose value is not below `c`. */
function lowerBound(keys: number[], c: number): number {
  let lo = 0;
  let hi = keys.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((keys[mid] as number) < c) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Adds or removes every stretch of `r`'s route `pts`. */
function enter(lines: Lines, r: Settling, pts: Point[], add: boolean): void {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1] as Point;
    const b = pts[i] as Point;
    const horiz = a.y === b.y;
    const line = lines[horiz ? 0 : 1];
    const c = horiz ? a.y : a.x;
    let list = line.at.get(c);
    if (!add) {
      const left = list?.filter(s => s[2] !== r);
      if (left) line.at.set(c, left);
      continue;
    }
    if (!list) {
      list = [];
      line.at.set(c, list);
      line.keys.splice(lowerBound(line.keys, c), 0, c);
    }
    list.push(
      horiz
        ? [Math.min(a.x, b.x), Math.max(a.x, b.x), r]
        : [Math.min(a.y, b.y), Math.max(a.y, b.y), r]
    );
  }
}

function linesOf(routes: Settling[]): Lines {
  const lines: Lines = [
    { at: new Map(), keys: [] },
    { at: new Map(), keys: [] },
  ];
  for (const r of routes) enter(lines, r, r.pts, true);
  return lines;
}

/** Whether a stretch of another route than `r` runs beside the stretch at
 *  `c` from `lo` to `hi`, overlapping it by more than half a unit, on its
 *  line or nearer than `d` to it. */
function beside(
  lines: Lines,
  r: Settling,
  horiz: boolean,
  c: number,
  lo: number,
  hi: number,
  d: number
): boolean {
  const line = lines[horiz ? 0 : 1];
  for (let i = lowerBound(line.keys, c - d); i < line.keys.length; i++) {
    const k = line.keys[i] as number;
    if (k - c >= d) break;
    if (c - k >= d) continue;
    for (const [l, h, o] of line.at.get(k) ?? [])
      if (o !== r && Math.min(h, hi) - Math.max(l, lo) > 0.5) return true;
  }
  return false;
}

/**
 * Removes small steps: a stretch shorter than a corner's rounding between
 * two parallel runs that go on the same way is taken out by moving one of
 * the runs onto the other's line, when that run is clear of obstacles and
 * keeps the spacing from other routes there (a step is better than two
 * lines drawn almost as one). Ends and waypoints stay.
 */
function unjog(ctx: SettleContext, r: Settling, lines: Lines): void {
  const m = ctx.margin - 1;
  // Nearer than this, two lines read as one.
  const near = ctx.spacing - 0.5;
  for (let k = 1; k + 2 < r.pts.length; k++) {
    const p = r.pts;
    const a = p[k] as Point;
    const b = p[k + 1] as Point;
    if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) >= 2 * ctx.radius) continue;
    // Move the run before onto the line of the run after, or the other
    // way round; never an end segment or a waypoint.
    for (const [from, to] of [
      [k - 1, k + 1],
      [k + 1, k - 1],
    ] as const) {
      if (r.fixed.includes(from) || r.fixed.includes(from + 1)) continue;
      const u = p[from] as Point;
      const v = p[from + 1] as Point;
      const horiz = u.y === v.y;
      const line = horiz ? (p[to] as Point).y : (p[to] as Point).x;
      // An end segment moves only along its side, as far as it may slide.
      const end = from === 0 ? 0 : from + 1 === p.length - 1 ? 1 : -1;
      const range = end < 0 ? undefined : r.slide[end];
      if (end >= 0 && (!range || line < range[0] || line > range[1])) continue;
      const nu = horiz ? { x: u.x, y: line } : { x: line, y: u.y };
      const nv = horiz ? { x: v.x, y: line } : { x: line, y: v.y };
      const lo = horiz ? Math.min(u.x, v.x) : Math.min(u.y, v.y);
      const hi = horiz ? Math.max(u.x, v.x) : Math.max(u.y, v.y);
      const next = [...p];
      next[from] = nu;
      next[from + 1] = nv;
      const out = simplify(next);
      if (
        out.length >= p.length ||
        backs(out) > backs(p) ||
        !clear(ctx, nu, nv, m, end < 0 ? [] : r.ends) ||
        beside(lines, r, horiz, line, lo, hi, near)
      )
        continue;
      // The stretches either side of the moved run change length too: they
      // must stay clear of obstacles, and what they gain must keep the
      // spacing from other routes.
      const before = p[from - 1];
      const after = p[from + 2];
      if (
        (before && !clear(ctx, before, nu, m, [])) ||
        (after && !clear(ctx, nv, after, m, [])) ||
        (before && gains(lines, r, before, u, nu, near)) ||
        (after && gains(lines, r, after, v, nv, near))
      )
        continue;
      enter(lines, r, p, false);
      r.pts = out;
      enter(lines, r, out, true);
      k = 0;
      break;
    }
  }
}

/** Whether the stretch from `fixed` to `was`, made to reach `now` instead,
 *  gains a part that runs beside another route's stretch nearer than `d`. */
function gains(
  lines: Lines,
  r: Settling,
  fixed: Point,
  was: Point,
  now: Point,
  d: number
): boolean {
  const horiz = fixed.y === was.y;
  const c = horiz ? fixed.y : fixed.x;
  const f = horiz ? fixed.x : fixed.y;
  const w = horiz ? was.x : was.y;
  const n = horiz ? now.x : now.y;
  // Only what lies beyond where the stretch reached before is new.
  if (Math.abs(n - f) <= Math.abs(w - f)) return false;
  return beside(lines, r, horiz, c, Math.min(w, n), Math.max(w, n), d);
}
