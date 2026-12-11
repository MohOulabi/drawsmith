/* A* over a sparse orthogonal grid.

   The grid's lines are only the places a good route can turn: just outside
   each obstacle (its border plus the margin), just inside and outside each
   frame border, the ports and the points before them, the middle of the
   gap between the two ends, waypoints, and the previous route. Between
   lines nothing changes, so a route never needs to turn there.

   A state is a grid point and the heading the route arrived with. A step
   costs its length, plus a bend when the heading changes, plus a toll for
   every other edge it crosses and every frame border it passes; with a
   `border` cost, a step that runs alongside a frame border, nearer to it
   than the margin, costs that much more for each unit of its length, so a
   route keeps clear of a border where it can; a step straight out of or
   into an end, on the line the end fixes, pays no more, since it is
   beside the border only because its end is (unless that line is on the
   border itself). The
   estimate still to go is the Manhattan distance plus the fewest bends and
   frame borders the goal still needs, which never overestimates, so the
   route found is the cheapest one (on very large grids the distance part
   is weighted, which trades a few bends for far fewer steps).

   All search tables are typed arrays kept between searches; a stamp per
   search marks which entries are current, so nothing is cleared. */

import { crossCount, DX, DY } from './geom';
import type { Box, Point } from './types';

/** A place a route can start or end. */
export interface Terminal {
  /** Where the route ends: on the outline, a frame's border or a waypoint. */
  port: Point;
  /** The point the straight run reaches; the search starts or ends here. */
  stub: Point;
  /** Heading from port to stub, or -1 for a waypoint (any heading). */
  d: number;
  /** Cost of choosing this terminal over the others. */
  extra: number;
}

/** A rectangle routes keep clear of, with its own clearance. */
export interface Block extends Box {
  m: number;
}

export interface SearchSpec {
  win: Box;
  blocks: Block[];
  /** Frame boxes in the window, smallest first, at most 32. */
  frames: Box[];
  /** Other edges' segments in the window, as x1 y1 x2 y2 runs. */
  others: number[];
  starts: Terminal[];
  goals: Terminal[];
  /** Coordinates the grid must have besides the blocks' and frames'. */
  xs: number[];
  ys: number[];
  /** The previous route: steps along it cost less. */
  prev?: Point[];
  /** Points steps may reach even inside a clearance (waypoints). */
  free: Point[];
  /** Most states to expand before giving up. */
  limit?: number;
}

export interface Costs {
  margin: number;
  bend: number;
  crossing: number;
  frame: number;
  /** Cost of a unit of length run alongside a frame border, on top of
   *  the length. */
  border: number;
  hysteresis: number;
  /** Whether a terminal's straight run pays for the edges it crosses, as
   *  a step does. */
  runs: boolean;
  /** At least this weight on the distance estimate: above 1 trades a
   *  slightly longer route for a much shorter search. */
  greed: number;
}

export interface Found {
  points: Point[];
  cost: number;
  /** How many other edges the route crosses. */
  crossings: number;
}

/* Grid flags per point. */
const P_BLOCKED = 1;
const H_BLOCKED = 2; // the step to the next line on the right
const V_BLOCKED = 4; // the step to the next line below
const H_PREV = 8;
const V_PREV = 16;
const H_NEAR = 32; // the step to the right runs alongside a frame border
const V_NEAR = 64; // the step down runs alongside a frame border

/** Most grid points one search may use. */
const MAX_POINTS = 1_500_000;
/** Most states one search may expand. */
const MAX_EXPANSIONS = 400_000;
/** Grids larger than this weight the distance estimate. */
const GREEDY_ABOVE = 4_000;

function lines(fixed: number[], lo: number, hi: number): Float64Array {
  const a = new Float64Array(fixed.length);
  let n = 0;
  for (const v of fixed) if (v >= lo && v <= hi) a[n++] = v;
  const s = a.subarray(0, n).sort();
  let k = 0;
  for (let i = 0; i < n; i++)
    if (i === 0 || s[i] !== s[k - 1]) s[k++] = s[i] as number;
  return s.subarray(0, k);
}

/** First index whose value is at least v. */
function lower(a: Float64Array, v: number): number {
  let lo = 0;
  let hi = a.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((a[mid] as number) < v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function popcount(v: number): number {
  let n = v - ((v >>> 1) & 0x55555555);
  n = (n & 0x33333333) + ((n >>> 2) & 0x33333333);
  return (((n + (n >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

/** One searcher, whose tables grow as needed and are reused. */
export class Searcher {
  private flags = new Uint8Array(0);
  private hCross = new Uint8Array(0);
  private vCross = new Uint8Array(0);
  private mask = new Uint32Array(0);
  private g = new Float64Array(0);
  private parent = new Int32Array(0);
  private seen = new Uint32Array(0);
  private stamp = 0;
  private hf = new Float64Array(1024);
  private hv = new Int32Array(1024);
  private hn = 0;
  /** Work done so far, in expanded states, for callers that budget it. */
  work = 0;

  costs: Costs;

  constructor(costs: Costs) {
    this.costs = costs;
  }

  private grow(n: number): void {
    if (this.flags.length >= n) return;
    const size = Math.max(n, this.flags.length * 2);
    this.flags = new Uint8Array(size);
    this.hCross = new Uint8Array(size);
    this.vCross = new Uint8Array(size);
    this.mask = new Uint32Array(size);
    this.g = new Float64Array(size * 4);
    this.parent = new Int32Array(size * 4);
    this.seen = new Uint32Array(size * 4);
    this.stamp = 0;
  }

  private push(f: number, v: number): void {
    if (this.hn === this.hf.length) {
      const f2 = new Float64Array(this.hn * 2);
      const v2 = new Int32Array(this.hn * 2);
      f2.set(this.hf);
      v2.set(this.hv);
      this.hf = f2;
      this.hv = v2;
    }
    const hf = this.hf;
    const hv = this.hv;
    let i = this.hn++;
    while (i > 0) {
      const u = (i - 1) >> 1;
      if ((hf[u] as number) <= f) break;
      hf[i] = hf[u] as number;
      hv[i] = hv[u] as number;
      i = u;
    }
    hf[i] = f;
    hv[i] = v;
  }

  private pop(): number {
    const hf = this.hf;
    const hv = this.hv;
    const top = hv[0] as number;
    const n = --this.hn;
    const lf = hf[n] as number;
    const lv = hv[n] as number;
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= n) break;
      if (c + 1 < n && (hf[c + 1] as number) < (hf[c] as number)) c++;
      if ((hf[c] as number) >= lf) break;
      hf[i] = hf[c] as number;
      hv[i] = hv[c] as number;
      i = c;
    }
    hf[i] = lf;
    hv[i] = lv;
    return top;
  }

  /** The cheapest route from one of the starts to one of the goals. */
  find(s: SearchSpec): Found | null {
    const { win } = s;
    const xf = [win.x, win.x + win.w, ...s.xs];
    const yf = [win.y, win.y + win.h, ...s.ys];
    for (const b of s.blocks) {
      xf.push(b.x - b.m, b.x + b.w + b.m);
      yf.push(b.y - b.m, b.y + b.h + b.m);
    }
    const m = this.costs.margin;
    for (const f of s.frames) {
      xf.push(f.x - m, f.x + m, f.x + f.w - m, f.x + f.w + m);
      yf.push(f.y - m, f.y + m, f.y + f.h - m, f.y + f.h + m);
    }
    for (const p of s.prev ?? []) {
      xf.push(p.x);
      yf.push(p.y);
    }
    const xs = lines(xf, win.x, win.x + win.w);
    const ys = lines(yf, win.y, win.y + win.h);
    const nx = xs.length;
    const ny = ys.length;
    const N = nx * ny;
    if (N > MAX_POINTS) return null;
    this.grow(N);
    const flags = this.flags;
    const hC = this.hCross;
    const vC = this.vCross;
    const mask = this.mask;
    flags.fill(0, 0, N);
    hC.fill(0, 0, N);
    vC.fill(0, 0, N);
    mask.fill(0, 0, N);

    for (const b of s.blocks) {
      const x0 = b.x - b.m;
      const x1 = b.x + b.w + b.m;
      const y0 = b.y - b.m;
      const y1 = b.y + b.h + b.m;
      const i0 = lower(xs, x0);
      const i1 = lower(xs, x1 + 1e-9) - 1;
      const j0 = lower(ys, y0);
      const j1 = lower(ys, y1 + 1e-9) - 1;
      for (let i = i0; i <= i1; i++) {
        const inX = (xs[i] as number) > x0 && (xs[i] as number) < x1;
        for (let j = j0; j <= j1; j++) {
          const inY = (ys[j] as number) > y0 && (ys[j] as number) < y1;
          const k = i * ny + j;
          let f = flags[k] as number;
          if (inX && inY) f |= P_BLOCKED;
          if (inY && i < i1) f |= H_BLOCKED;
          if (inX && j < j1) f |= V_BLOCKED;
          flags[k] = f;
        }
      }
    }
    for (let fi = 0; fi < s.frames.length; fi++) {
      const f = s.frames[fi] as Box;
      const bit = 1 << fi;
      const i0 = lower(xs, f.x + 1e-9);
      const i1 = lower(xs, f.x + f.w) - 1;
      const j0 = lower(ys, f.y + 1e-9);
      const j1 = lower(ys, f.y + f.h) - 1;
      for (let i = i0; i <= i1; i++)
        for (let j = j0; j <= j1; j++) mask[i * ny + j] |= bit;
      // Steps along the frame's span on lines nearer a border than the
      // margin, when they cost more.
      if (this.costs.border <= 0) continue;
      const near = m - 0.5;
      const s0 = lower(xs, f.x) - 1;
      const s1 = lower(xs, f.x + f.w);
      const t0 = lower(ys, f.y) - 1;
      const t1 = lower(ys, f.y + f.h);
      for (const edge of [f.y, f.y + f.h])
        for (
          let j = lower(ys, edge - near + 1e-9);
          j < ny && (ys[j] as number) < edge + near;
          j++
        )
          for (let i = Math.max(0, s0); i < Math.min(nx - 1, s1); i++)
            flags[i * ny + j] |= H_NEAR;
      for (const edge of [f.x, f.x + f.w])
        for (
          let i = lower(xs, edge - near + 1e-9);
          i < nx && (xs[i] as number) < edge + near;
          i++
        )
          for (let j = Math.max(0, t0); j < Math.min(ny - 1, t1); j++)
            flags[i * ny + j] |= V_NEAR;
    }
    // Other edges: a step that crosses one carries its toll.
    const o = s.others;
    for (let q = 0; q < o.length; q += 4) {
      const ax = o[q] as number;
      const ay = o[q + 1] as number;
      const bx = o[q + 2] as number;
      const by = o[q + 3] as number;
      if (ax === bx) {
        const i = lower(xs, ax) - 1;
        if (i < 0 || i >= nx - 1) continue;
        const j0 = lower(ys, Math.min(ay, by) + 1e-9);
        const j1 = lower(ys, Math.max(ay, by)) - 1;
        for (let j = j0; j <= j1; j++) {
          const k = i * ny + j;
          if ((hC[k] as number) < 255) hC[k] = (hC[k] as number) + 1;
        }
      } else if (ay === by) {
        const j = lower(ys, ay) - 1;
        if (j < 0 || j >= ny - 1) continue;
        const i0 = lower(xs, Math.min(ax, bx) + 1e-9);
        const i1 = lower(xs, Math.max(ax, bx)) - 1;
        for (let i = i0; i <= i1; i++) {
          const k = i * ny + j;
          if ((vC[k] as number) < 255) vC[k] = (vC[k] as number) + 1;
        }
      }
    }
    // The previous route: steps along it are cheaper.
    const prev = s.prev ?? [];
    for (let q = 1; q < prev.length; q++) {
      const a = prev[q - 1] as Point;
      const b = prev[q] as Point;
      if (a.y === b.y) {
        const j = lower(ys, a.y);
        const i0 = lower(xs, Math.min(a.x, b.x));
        const i1 = lower(xs, Math.max(a.x, b.x));
        if (ys[j] === a.y)
          for (let i = i0; i < i1; i++) flags[i * ny + j] |= H_PREV;
      } else if (a.x === b.x) {
        const i = lower(xs, a.x);
        const j0 = lower(ys, Math.min(a.y, b.y));
        const j1 = lower(ys, Math.max(a.y, b.y));
        if (xs[i] === a.x)
          for (let j = j0; j < j1; j++) flags[i * ny + j] |= V_PREV;
      }
    }
    const at = (p: Point): number => {
      const i = lower(xs, p.x);
      const j = lower(ys, p.y);
      return xs[i] === p.x && ys[j] === p.y ? i * ny + j : -1;
    };
    const free = new Set<number>();
    for (const p of s.free) {
      const k = at(p);
      if (k >= 0) {
        free.add(k);
        flags[k] = (flags[k] as number) & ~P_BLOCKED;
      }
    }

    const { bend, crossing, frame } = this.costs;
    /* How many other edges a terminal's straight run, from its port to
       its stub, crosses: the search never steps along it, so it pays for
       them as part of choosing the terminal. */
    const runCrossings = (t: Terminal): number => {
      let n = 0;
      if (crossing && this.costs.runs)
        for (let k = 0; k < o.length; k += 4)
          n += crossCount(
            [t.port, t.stub],
            [
              { x: o[k] as number, y: o[k + 1] as number },
              { x: o[k + 2] as number, y: o[k + 3] as number },
            ]
          );
      return n;
    };
    const cheap = 1 - this.costs.hysteresis;
    const greed = Math.max(
      this.costs.greed,
      N > 60_000 ? 2 : N > GREEDY_ABOVE ? 1.3 : 1
    );
    const goals = s.goals
      .map(q => ({ q, k: at(q.stub), a: q.d < 0 ? -1 : (q.d + 2) & 3 }))
      .filter(q => q.k >= 0)
      .map(q => {
        const rc = runCrossings(q.q);
        return { ...q, rc, extra: q.q.extra + rc * crossing };
      });
    if (goals.length === 0) return null;
    const goalMask = goals.map(q => mask[q.k] as number);
    /* The ends whose line runs beside a border and not on one: a step
       straight out of such a start or straight into such a goal, on the
       line its end fixes, lies beside the border only because its end
       does, so it pays no border toll. A line on a border would read as
       the border, and still pays. */
    const onBorder = (p: Point, d: number): boolean =>
      s.frames.some(f =>
        DX[d]
          ? Math.abs(p.y - f.y) < 0.5 || Math.abs(p.y - f.y - f.h) < 0.5
          : Math.abs(p.x - f.x) < 0.5 || Math.abs(p.x - f.x - f.w) < 0.5
      );
    const outOf =
      this.costs.border > 0
        ? s.starts.filter(t => t.d >= 0 && !onBorder(t.stub, t.d))
        : [];
    const into =
      this.costs.border > 0
        ? goals.filter(g => g.a >= 0 && !onBorder(g.q.stub, g.a))
        : [];
    const endLine = (
      x0: number,
      y0: number,
      x1: number,
      y1: number,
      d: number
    ): boolean => {
      const dx = DX[d] as number;
      const dy = DY[d] as number;
      for (const t of outOf)
        if (
          t.d === d &&
          (dx ? y0 === t.stub.y : x0 === t.stub.x) &&
          (x0 - t.stub.x) * dx + (y0 - t.stub.y) * dy >= 0
        )
          return true;
      for (const { q, a } of into)
        if (
          a === d &&
          (dx ? y1 === q.stub.y : x1 === q.stub.x) &&
          (q.stub.x - x1) * dx + (q.stub.y - y1) * dy >= 0
        )
          return true;
      return false;
    };
    const h = (x: number, y: number, d: number, mk: number): number => {
      let best = Number.POSITIVE_INFINITY;
      for (let n = 0; n < goals.length; n++) {
        const { q, a } = goals[n] as (typeof goals)[number];
        const dx = q.stub.x - x;
        const dy = q.stub.y - y;
        let nb: number;
        if (a < 0) nb = dx !== 0 && dy !== 0 ? 1 : 0;
        else if (d === a) {
          const ahead = DX[d]
            ? dy === 0 && dx * (DX[d] as number) >= 0
            : dx === 0 && dy * (DY[d] as number) >= 0;
          nb = ahead ? 0 : 2;
        } else nb = d === ((a + 2) & 3) ? 2 : 1;
        const v =
          greed * (Math.abs(dx) + Math.abs(dy)) +
          nb * bend +
          (mk !== goalMask[n] ? frame : 0);
        if (v < best) best = v;
      }
      return best;
    };

    if (++this.stamp === 0xffffffff) {
      this.seen.fill(0);
      this.stamp = 1;
    }
    const stamp = this.stamp;
    const g = this.g;
    const parent = this.parent;
    const seen = this.seen;
    this.hn = 0;
    const startOf = new Map<number, { port: Point; rc: number }>();
    for (const t of s.starts) {
      const k = at(t.stub);
      if (k < 0 || (flags[k] as number) & P_BLOCKED) continue;
      const rc = runCrossings(t);
      const extra = t.extra + rc * crossing;
      for (let d = 0; d < 4; d++) {
        if (t.d >= 0 && d !== t.d) continue;
        const st = k * 4 + d;
        if (seen[st] === stamp && (g[st] as number) <= extra) continue;
        seen[st] = stamp;
        g[st] = extra;
        parent[st] = -1;
        startOf.set(st, { port: t.port, rc });
        this.push(extra + h(t.stub.x, t.stub.y, d, mask[k] as number), st);
      }
    }

    let budget = s.limit ?? MAX_EXPANSIONS;
    while (this.hn > 0 && budget-- > 0) {
      const st = this.pop();
      this.work++;
      const d = st & 3;
      const k = st >> 2;
      const gs = g[st] as number;
      const i = (k / ny) | 0;
      const j = k - i * ny;
      for (const goal of goals)
        if (goal.k === k && (goal.a < 0 || goal.a === d)) {
          const pts: Point[] = [goal.q.port];
          let cur = st;
          let crossings = goal.rc;
          for (;;) {
            const ck = cur >> 2;
            const ci = (ck / ny) | 0;
            pts.push({ x: xs[ci] as number, y: ys[ck - ci * ny] as number });
            const pr = parent[cur] as number;
            if (pr < 0) break;
            const step = Math.abs(ck - (pr >> 2));
            if (step)
              crossings += (step === 1 ? vC : hC)[
                Math.min(ck, pr >> 2)
              ] as number;
            cur = pr;
          }
          const start = startOf.get(cur) as { port: Point; rc: number };
          pts.push(start.port);
          crossings += start.rc;
          return { points: pts.reverse(), cost: gs, crossings };
        }
      const x = xs[i] as number;
      const y = ys[j] as number;
      for (let nd = 0; nd < 4; nd++) {
        if (nd === ((d + 2) & 3)) continue;
        const ni = i + (DX[nd] as number);
        const nj = j + (DY[nd] as number);
        if (ni < 0 || nj < 0 || ni >= nx || nj >= ny) continue;
        const nk = ni * ny + nj;
        // The flags of a step live at its left or upper point.
        const sk = nd === 2 ? nk : nd === 3 ? nk : k;
        const sf = flags[sk] as number;
        const horizontal = nd === 0 || nd === 2;
        const touchesFree = free.size > 0 && (free.has(k) || free.has(nk));
        if (!touchesFree && sf & (horizontal ? H_BLOCKED : V_BLOCKED)) continue;
        if ((flags[nk] as number) & P_BLOCKED) {
          let isGoal = false;
          for (const goal of goals) if (goal.k === nk) isGoal = true;
          if (!isGoal) continue;
        }
        const nxv = xs[ni] as number;
        const nyv = ys[nj] as number;
        let len = Math.abs(nxv - x) + Math.abs(nyv - y);
        if (sf & (horizontal ? H_NEAR : V_NEAR) && !endLine(x, y, nxv, nyv, nd))
          len *= 1 + this.costs.border;
        if (sf & (horizontal ? H_PREV : V_PREV)) len *= cheap;
        let c = gs + len + (nd === d ? 0 : bend);
        const cr = horizontal ? (hC[sk] as number) : (vC[sk] as number);
        if (cr) c += cr * crossing;
        const nm = mask[nk] as number;
        const om = mask[k] as number;
        if (nm !== om) c += popcount(nm ^ om) * frame;
        for (const goal of goals) {
          if (goal.k !== nk) continue;
          if (goal.a < 0 || goal.a === nd) c += goal.extra;
          else if (nd !== ((goal.a + 2) & 3)) {
            // Arriving across the goal's line: turn there, into the port.
            const turned = c + bend + goal.extra;
            const ts = nk * 4 + goal.a;
            if (seen[ts] !== stamp || (g[ts] as number) > turned) {
              seen[ts] = stamp;
              g[ts] = turned;
              parent[ts] = st;
              this.push(turned - turned * 1e-9, ts);
            }
          }
        }
        const ns = nk * 4 + nd;
        if (seen[ns] === stamp && (g[ns] as number) <= c) continue;
        seen[ns] = stamp;
        g[ns] = c;
        parent[ns] = st;
        // Among equal estimates, the state furthest along goes first.
        this.push(c + h(nxv, nyv, nd, nm) - c * 1e-9, ns);
      }
    }
    return null;
  }
}
