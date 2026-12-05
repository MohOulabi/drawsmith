import type {
  AlignGuide,
  GapGuide,
  SizeGuide,
  SnapBox,
  SnapGap,
  SnapGuide,
  SnapKind,
  SnapMove,
  SnapOptions,
  Snapper,
  SnapRect,
  SnapRef,
  SnapResize,
  SnapSessionOptions,
} from './types';

/* Lines closer than this are taken to be the same line: a guide is drawn
   for what holds after snapping, and sums of the same numbers taken in a
   different order may differ in the last bit. */
const EPS = 1e-6;
const SIDES = ['start', 'center', 'end'] as const;
const AXES = ['x', 'y'] as const;
const RANK: Record<SnapKind, number> = {
  align: 0,
  size: 1,
  spacing: 2,
  grid: 3,
};
const NONE: readonly SnapGuide[] = [];

/* Lines pair like with like: an edge (start or end) with an edge, a centre
   with a centre. A top meeting a neighbour's middle reads as a mistake. */
function like(k: number, ref: number): boolean {
  return (k === 1) === (ref % 3 === 1);
}

/* One axis of what is being snapped: where it starts and ends along the
   axis, where it lies across, and which of its three lines (start, centre,
   end) move. A move moves all three; a resize moves one edge. */
interface Span {
  s: number;
  e: number;
  c0: number;
  c1: number;
  m: readonly boolean[];
}

interface Choice {
  d: number;
  kind: SnapKind | null;
}

interface Spacing {
  d: number;
  size: number;
  gaps: SnapGap[];
}

/* Arrays of the still boxes along one axis: their starts and sizes, their
   three lines sorted by value (ties in id order, then side order) for the
   alignment search, and the boxes sorted by start with the largest size,
   which finds the boxes crossing a stretch of the axis without visiting
   the rest. */
interface Axis {
  s: Float64Array;
  z: Float64Array;
  keys: Float64Array;
  refs: Int32Array;
  order: Int32Array;
  starts: Float64Array;
  max: number;
  near: Int32Array[];
}

function byId(p: SnapBox, q: SnapBox): number {
  return p.id < q.id
    ? -1
    : p.id > q.id
      ? 1
      : p.x - q.x || p.y - q.y || p.w - q.w || p.h - q.h;
}

/* The first index whose value is not below v. */
function lowerBound(values: Float64Array, v: number): number {
  let lo = 0;
  let hi = values.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((values[mid] as number) < v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function span(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  a: number,
  m: readonly boolean[]
): Span {
  return a
    ? { s: y0, e: y1, c0: x0, c1: x1, m }
    : { s: x0, e: x1, c0: y0, c1: y1, m };
}

function line(sp: Span, k: number): number {
  return k === 0 ? sp.s : k === 1 ? (sp.s + sp.e) / 2 : sp.e;
}

/**
 * Starts a snapping session over the boxes that stay still, to be kept for
 * one drag or resize. The boxes are indexed once here, so each pointer move
 * costs only what lies near the moving set. `still` must not hold the boxes
 * being moved or resized; its order does not matter, since the boxes are
 * read in id order.
 */
export function createSnap(
  still: readonly SnapBox[],
  options: SnapSessionOptions = {}
): Snapper {
  const v = options.view;
  const boxes = v
    ? still.filter(
        b =>
          b.x + b.w >= v.x - v.w / 2 &&
          b.x <= v.x + v.w + v.w / 2 &&
          b.y + b.h >= v.y - v.h / 2 &&
          b.y <= v.y + v.h + v.h / 2
      )
    : [...still];
  boxes.sort(byId);
  const n = boxes.length;
  const ids = boxes.map(b => b.id);
  const ax: Axis[] = [0, 1].map(a => {
    const s = new Float64Array(n);
    const z = new Float64Array(n);
    const values = new Float64Array(3 * n);
    let max = 0;
    boxes.forEach((b, i) => {
      s[i] = a ? b.y : b.x;
      z[i] = a ? b.h : b.w;
      if (z[i] > max) max = z[i];
      // The centre is worked out as line() works out the moving one's.
      values[3 * i] = s[i];
      values[3 * i + 1] = (s[i] + (s[i] + z[i])) / 2;
      values[3 * i + 2] = s[i] + z[i];
    });
    const refs = Int32Array.from(values.keys()).sort(
      (p, q) => (values[p] as number) - (values[q] as number) || p - q
    );
    const order = Int32Array.from(s.keys()).sort(
      (p, q) => (s[p] as number) - (s[q] as number) || p - q
    );
    return {
      s,
      z,
      keys: Float64Array.from(refs, r => values[r] as number),
      refs,
      order,
      starts: Float64Array.from(order, i => s[i] as number),
      max,
      near: [new Int32Array(n).fill(-2), new Int32Array(n).fill(-2)],
    };
  });

  function end(a: number, i: number): number {
    const A = ax[a] as Axis;
    return (A.s[i] as number) + (A.z[i] as number);
  }

  /* Calls f for every still box whose stretch of axis b overlaps the open
     stretch (lo, hi). */
  function across(
    b: number,
    lo: number,
    hi: number,
    f: (i: number) => void
  ): void {
    const B = ax[b] as Axis;
    for (
      let j = lowerBound(B.starts, hi) - 1;
      j >= 0 && (B.starts[j] as number) + B.max > lo;
      j--
    ) {
      const i = B.order[j] as number;
      if (end(b, i) > lo) f(i);
    }
  }

  /* The nearest still box before (dir 0) or after (dir 1) box i along axis
     a, among those beside it across; -1 when there is none. Kept for the
     session, since a drag asks about the same few boxes every frame. */
  function next(a: number, dir: number, i: number): number {
    const A = ax[a] as Axis;
    const cache = A.near[dir] as Int32Array;
    if (cache[i] === -2) {
      const b = 1 - a;
      const s = A.s[i] as number;
      const e = end(a, i);
      let best = -1;
      across(b, ax[b]?.s[i] as number, end(b, i), j => {
        if (j === i) return;
        const k = dir ? (A.s[j] as number) : end(a, j);
        const kb = best < 0 ? 0 : dir ? (A.s[best] as number) : end(a, best);
        if (
          (dir ? k >= e : k <= s) &&
          (best < 0 || (dir ? k < kb : k > kb) || (k === kb && j < best))
        )
          best = j;
      });
      cache[i] = best;
    }
    return cache[i] as number;
  }

  function gap(
    a: number,
    sp: Span,
    p: number,
    q: number,
    start: number,
    stop: number
  ): SnapGap {
    const b = 1 - a;
    const lo = (i: number) => (i < 0 ? sp.c0 : (ax[b]?.s[i] as number));
    const hi = (i: number) => (i < 0 ? sp.c1 : end(b, i));
    return {
      before: p < 0 ? null : (ids[p] as string),
      after: q < 0 ? null : (ids[q] as string),
      start,
      end: stop,
      at: (Math.max(lo(p), lo(q)) + Math.min(hi(p), hi(q))) / 2,
    };
  }

  /* Places for the moving lines that make a gap equal to its neighbour's:
     after the nearest box before, continuing its gap to the box before it;
     before the nearest box after, likewise; and halfway between the two,
     with equal gaps on both sides. Gaps are listed only when asked for. */
  function spacing(a: number, sp: Span, r: number, list: boolean): Spacing[] {
    const A = ax[a] as Axis;
    const { s, e, m } = sp;
    const ms = m[0];
    const me = m[2];
    let p = -1;
    let q = -1;
    across(1 - a, sp.c0, sp.c1, i => {
      const is = A.s[i] as number;
      const ie = end(a, i);
      if (is < s && ie <= s + r) {
        const pe = p < 0 ? 0 : end(a, p);
        if (p < 0 || ie > pe || (ie === pe && i < p)) p = i;
      }
      if (ie > e && is >= e - r) {
        const qs = q < 0 ? 0 : (A.s[q] as number);
        if (q < 0 || is < qs || (is === qs && i < q)) q = i;
      }
    });
    const out: Spacing[] = [];
    const pe = p < 0 ? 0 : end(a, p);
    const qs = q < 0 ? 0 : (A.s[q] as number);
    if (ms && p >= 0) {
      const o = next(a, 0, p);
      if (o >= 0) {
        const g = (A.s[p] as number) - end(a, o);
        const s2 = pe + g;
        const gaps: SnapGap[] = [];
        if (list) {
          for (let x = p, y = o; y >= 0; x = y, y = next(a, 0, x)) {
            const at = A.s[x] as number;
            if (Math.abs(at - end(a, y) - g) > EPS) break;
            gaps.unshift(gap(a, sp, y, x, end(a, y), at));
          }
          gaps.push(gap(a, sp, p, -1, pe, s2));
        }
        out.push({ d: s2 - s, size: g, gaps });
      }
    }
    if (me && q >= 0) {
      const o = next(a, 1, q);
      if (o >= 0) {
        const g = (A.s[o] as number) - end(a, q);
        const e2 = qs - g;
        const gaps: SnapGap[] = [];
        if (list) {
          gaps.push(gap(a, sp, -1, q, e2, qs));
          for (let x = q, y = o; y >= 0; x = y, y = next(a, 1, x)) {
            const at = A.s[y] as number;
            if (Math.abs(at - end(a, x) - g) > EPS) break;
            gaps.push(gap(a, sp, x, y, end(a, x), at));
          }
        }
        out.push({ d: e2 - e, size: g, gaps });
      }
    }
    if (p >= 0 && q >= 0) {
      // Moving both edges shares the room equally; moving one edge makes
      // its gap equal the gap at the edge that holds.
      const d = (pe + qs - e - s) / (ms && me ? 2 : 1);
      const s2 = ms ? s + d : s;
      const e2 = me ? e + d : e;
      if (s2 - pe >= -EPS)
        out.push({
          d,
          size: s2 - pe,
          gaps: list
            ? [gap(a, sp, p, -1, pe, s2), gap(a, sp, -1, q, e2, qs)]
            : [],
        });
    }
    return out;
  }

  /* Calls f with the index into the sorted lines of every still line within
     r of v along axis a. */
  function hits(a: number, v: number, r: number, f: (j: number) => void) {
    const A = ax[a] as Axis;
    for (
      let j = lowerBound(A.keys, v - r);
      j < A.keys.length && (A.keys[j] as number) <= v + r;
      j++
    )
      f(j);
  }

  /* Calls f for every still box in line with the stretch q of a resized
     box: in its row for a width (the boxes beside it, overlapping it down
     the page) or in its column (those above and below, overlapping it
     across), and the other way round for a height. Overlaps are of open
     stretches, as `across` reads them. q is the box the pointer asked
     for, so which boxes are in line can change as the edge is dragged: a
     box above comes into the column once the edge passes under it. f is
     told whether the box is beside (true) or above or below; a box that
     overlaps the resized one is told twice. */
  function inLine(
    a: number,
    q: Span,
    f: (i: number, beside: boolean) => void
  ): void {
    across(1 - a, q.c0, q.c1, i => f(i, true));
    across(a, q.s, q.e, i => f(i, false));
  }

  /* The nearest snap along axis a within r: the smallest movement, then
     alignment before size before spacing, then the movement towards lower
     values. The grid is tried only when no other snap is in reach. `own`
     is the asked stretch of a box resized alone, whose moving edge may
     take the size of a box in line with it. */
  function choose(
    a: number,
    sp: Span,
    r: number,
    o: SnapOptions,
    own?: Span
  ): Choice {
    const { s, e, m } = sp;
    const ms = m[0];
    const me = m[2];
    let best: Choice = { d: 0, kind: null };
    const offer = (d: number, kind: SnapKind) => {
      const ad = Math.abs(d);
      const bd = Math.abs(best.d);
      if (
        ad <= r &&
        (ms === me || (me ? e + d : e) - (ms ? s + d : s) > 0) &&
        (!best.kind ||
          ad < bd ||
          (ad === bd &&
            (RANK[kind] < RANK[best.kind] ||
              (RANK[kind] === RANK[best.kind] && d < best.d))))
      )
        best = { d, kind };
    };
    const A = ax[a] as Axis;
    if (o.align !== false)
      for (let k = 0; k < 3; k++) {
        if (!m[k]) continue;
        const v = line(sp, k);
        hits(a, v, r, j => {
          if (like(k, A.refs[j] as number))
            offer((A.keys[j] as number) - v, 'align');
        });
      }
    if (own && o.sameSize !== false)
      inLine(a, own, i => {
        const z = A.z[i] as number;
        offer(me ? s + z - e : e - z - s, 'size');
      });
    if (o.spacing !== false)
      for (const c of spacing(a, sp, r, false)) offer(c.d, 'spacing');
    const g = o.grid ?? 0;
    if (!best.kind && g > 0) {
      const v = ms ? s : e;
      offer(Math.floor(v / g + 0.5) * g - v, 'grid');
    }
    return best;
  }

  /* The size guide along axis a for a resized box at sp, if a box in line
     with `own` (see `inLine`) has its size: the resized box, and of the
     boxes that match only the nearest each way, since a tidy row and
     column can hold dozens. */
  function sized(a: number, sp: Span, own: Span, out: SnapGuide[]): void {
    const A = ax[a] as Axis;
    const b = 1 - a;
    const B = ax[b] as Axis;
    const size = sp.e - sp.s;
    // Before and after along the axis, then before and after across it.
    const best = [-1, -1, -1, -1];
    const far = [0, 0, 0, 0];
    const beside: number[] = [];
    inLine(a, own, (i, row) => {
      if (Math.abs((A.z[i] as number) - size) > EPS) return;
      if (row) beside.push(i);
      else if (beside.includes(i)) return;
      const X = row ? A : B;
      const lo = row ? sp.s : sp.c0;
      const hi = row ? sp.e : sp.c1;
      const is = X.s[i] as number;
      const ie = is + (X.z[i] as number);
      const after = is + ie >= lo + hi;
      const dir = (row ? 0 : 2) + (after ? 1 : 0);
      const d = after ? is - hi : lo - ie;
      const now = best[dir] as number;
      if (now < 0 || d < (far[dir] as number) || (d === far[dir] && i < now)) {
        best[dir] = i;
        far[dir] = d;
      }
    });
    const found = best.filter(i => i >= 0);
    if (!found.length) return;
    const guide: SizeGuide = {
      type: 'size',
      axis: AXES[a] as SizeGuide['axis'],
      size,
      boxes: [
        { id: null, start: sp.s, end: sp.e, at: sp.c1 },
        ...found.map(i => ({
          id: ids[i] as string,
          start: A.s[i] as number,
          end: end(a, i),
          at: end(b, i),
        })),
      ],
    };
    out.push(guide);
  }

  /* The guides that hold along axis a once everything is in place. */
  function guides(
    a: number,
    sp: Span,
    o: SnapOptions,
    out: SnapGuide[],
    own?: Span
  ) {
    const A = ax[a] as Axis;
    const b = 1 - a;
    if (o.align !== false)
      for (let k = 0; k < 3; k++) {
        if (!sp.m[k]) continue;
        // A moving set of no length has its end on its start: the end
        // line would be the start line again.
        if (k === 2 && sp.m[0] && sp.e === sp.s) continue;
        const found: number[] = [];
        let at = 0;
        hits(a, line(sp, k), EPS, j => {
          if (!like(k, A.refs[j] as number)) return;
          if (!found.length) at = A.keys[j] as number;
          found.push(A.refs[j] as number);
        });
        if (!found.length) continue;
        let from = sp.c0;
        let to = sp.c1;
        const refs: SnapRef[] = found
          .sort((p, q) => p - q)
          .map(h => {
            const i = (h / 3) | 0;
            from = Math.min(from, ax[b]?.s[i] as number);
            to = Math.max(to, end(b, i));
            return {
              id: ids[i] as string,
              side: SIDES[h % 3] as SnapRef['side'],
            };
          });
        const guide: AlignGuide = {
          type: 'align',
          axis: AXES[a] as AlignGuide['axis'],
          at,
          from,
          to,
          side: SIDES[k] as AlignGuide['side'],
          boxes: refs,
        };
        out.push(guide);
      }
    if (own && o.sameSize !== false) sized(a, sp, own, out);
    if (o.spacing === false) return;
    const groups: { size: number; gaps: SnapGap[] }[] = [];
    for (const c of spacing(a, sp, EPS, true)) {
      if (Math.abs(c.d) > EPS) continue;
      let group = groups.find(g => Math.abs(g.size - c.size) <= EPS);
      if (!group) {
        group = { size: c.size, gaps: [] };
        groups.push(group);
      }
      for (const x of c.gaps)
        if (
          !group.gaps.some(
            y =>
              y.before === x.before &&
              y.after === x.after &&
              y.start === x.start &&
              y.end === x.end
          )
        )
          group.gaps.push(x);
    }
    groups.sort((p, q) => p.size - q.size);
    for (const g of groups) {
      const guide: GapGuide = {
        type: 'gap',
        axis: AXES[a] as GapGuide['axis'],
        size: g.size,
        gaps: g.gaps.sort((p, q) => p.start - q.start || p.at - q.at),
      };
      out.push(guide);
    }
  }

  const ALL = [true, true, true];

  return {
    move(moving, dx, dy, call): SnapMove {
      const o = { ...options, ...call };
      if (o.off || !moving.length)
        return { dx, dy, x: null, y: null, guides: NONE };
      let x0 = Number.POSITIVE_INFINITY;
      let y0 = x0;
      let x1 = -x0;
      let y1 = -x0;
      for (const m of moving) {
        x0 = Math.min(x0, m.x);
        y0 = Math.min(y0, m.y);
        x1 = Math.max(x1, m.x + m.w);
        y1 = Math.max(y1, m.y + m.h);
      }
      const r = (o.distance ?? 6) / (o.zoom ?? 1);
      const at = (a: number, ex: number, ey: number) =>
        span(x0 + ex, y0 + ey, x1 + ex, y1 + ey, a, ALL);
      const cx = choose(0, at(0, dx, dy), r, o);
      const cy = choose(1, at(1, dx, dy), r, o);
      const fx = dx + cx.d;
      const fy = dy + cy.d;
      const out: SnapGuide[] = [];
      guides(0, at(0, fx, fy), o, out);
      guides(1, at(1, fx, fy), o, out);
      return { dx: fx, dy: fy, x: cx.kind, y: cy.kind, guides: out };
    },

    resize(box, handle, dx, dy, call): SnapResize {
      const o = { ...options, ...call };
      const mx = handle.includes('w') ? 0 : handle.includes('e') ? 2 : -1;
      const my = handle.includes('n') ? 0 : handle.includes('s') ? 2 : -1;
      let x0 = box.x + (mx === 0 ? dx : 0);
      let x1 = box.x + box.w + (mx === 2 ? dx : 0);
      let y0 = box.y + (my === 0 ? dy : 0);
      let y1 = box.y + box.h + (my === 2 ? dy : 0);
      const r = (o.distance ?? 6) / (o.zoom ?? 1);
      const kinds: (SnapKind | null)[] = [null, null];
      const moves = [mx, my];
      const out: SnapGuide[] = [];
      if (!o.off) {
        // The box as the pointer asked for it, before either edge snaps:
        // what is in line with it is what a size may be taken from.
        const asked = [0, 1].map(a => span(x0, y0, x1, y1, a, ALL));
        for (let a = 0; a < 2; a++) {
          const k = moves[a] as number;
          if (k < 0) continue;
          const c = choose(
            a,
            span(x0, y0, x1, y1, a, [!k, false, !!k]),
            r,
            o,
            asked[a]
          );
          kinds[a] = c.kind;
          if (!k) {
            if (a) y0 += c.d;
            else x0 += c.d;
          } else if (a) y1 += c.d;
          else x1 += c.d;
        }
        for (let a = 0; a < 2; a++) {
          const k = moves[a] as number;
          if (k >= 0)
            guides(
              a,
              span(x0, y0, x1, y1, a, [!k, false, !!k]),
              o,
              out,
              asked[a]
            );
        }
      }
      const rect: SnapRect = {
        x: mx === 0 ? x0 : box.x,
        y: my === 0 ? y0 : box.y,
        w: mx < 0 ? box.w : x1 - x0,
        h: my < 0 ? box.h : y1 - y0,
      };
      return {
        box: rect,
        x: kinds[0] ?? null,
        y: kinds[1] ?? null,
        guides: out,
      };
    },
  };
}
