/*
 * The layout keeper: boxes that have a place keep it, new boxes are put
 * beside the boxes they connect to, and whatever overlaps afterwards is
 * pushed apart as little as it can be.
 *
 * In order:
 *
 * 1. Every frame is fitted round what it holds, once as things were before
 *    this change (to know what was next to what) and once as they are now.
 * 2. New boxes are placed one at a time: first those with a placed
 *    neighbour, in id order, round after round, so a chain of new boxes
 *    grows out from the boxes it hangs off. Each gets an ideal spot from
 *    its neighbours and the flow (see `ideal`) and then the nearest spot to
 *    it that is free (see `search`), where free also means its frames can
 *    grow to hold it without running into anything.
 * 3. Overlaps are removed inside each frame, innermost first, and then
 *    among the frames and boxes at the top, each frame moving as one piece
 *    with what it holds (see separate.ts). A box that grew holds still and
 *    pushes; a pinned box, and a frame holding one, never moves.
 *
 * Boxes are worked on in id order, so the answer does not depend on the
 * order they are given in. Only + - * / and comparisons are used, so it is
 * the same in every engine.
 */

import { type Item, overlapping, separate } from './separate';
import type {
  ArrangeInput,
  Arrangement,
  ArrangeOptions,
  Placed,
  Rect,
} from './types';

interface Node {
  id: string;
  frame: boolean;
  w: number;
  h: number;
  /** Where it is now. */
  r?: Rect | undefined;
  /** Where it was before this change. */
  old?: Rect | undefined;
  /** The position a box was given. */
  at?: { x: number; y: number };
  pinned: boolean;
  grown: boolean;
  parent?: Node;
  kids: Node[];
  pad: [number, number, number, number];
  minW: number;
  bounds?: Rect | undefined;
  /** The ids of the frames round it. */
  up: Set<string>;
  /** Never moves: pinned, or a frame holding something pinned. */
  pin: boolean;
  /** Holds still while overlaps are removed: pinned, grew, or a new box
   *  put in line between two others. */
  fix: boolean;
  /** For a new box put in line between two others: the axis (0 for x, 1
   *  for y) along which it pushes what is in its way. */
  along?: number | undefined;
  /** For a new box put in line between two others: where it counts as
   *  being for order, midway between them. */
  sortAt?: Rect | undefined;
  /** Its place in id order, for ties. */
  order: number;
  seen: number;
  cells: Set<string>;
}

type Get = (n: Node) => Rect | undefined;

function meets(a: Rect, b: Rect, gap: number): boolean {
  return (
    a.x < b.x + b.w + gap &&
    b.x < a.x + a.w + gap &&
    a.y < b.y + b.h + gap &&
    b.y < a.y + a.h + gap
  );
}

function union(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    w: Math.max(a.x + a.w, b.x + b.w) - x,
    h: Math.max(a.y + a.h, b.y + b.h) - y,
  };
}

/** A frame's box round what it holds, with its padding and bounds. */
function fitFrame(f: Node, get: Get): Rect | undefined {
  let out: Rect | undefined;
  for (const k of f.kids) {
    const r = get(k);
    if (r) out = out ? union(out, r) : r;
  }
  if (out) {
    const [t, r, b, l] = f.pad;
    out = { x: out.x - l, y: out.y - t, w: out.w + l + r, h: out.h + t + b };
  }
  if (f.bounds) out = out ? union(out, f.bounds) : { ...f.bounds };
  if (out && out.w < f.minW) out.w = f.minW;
  return out;
}

/* A binary heap of spots to try, cheapest first, then by y and x. */
type Spot = [cost: number, y: number, x: number];

function less(a: Spot, b: Spot): boolean {
  return (
    a[0] < b[0] ||
    (a[0] === b[0] && (a[1] < b[1] || (a[1] === b[1] && a[2] < b[2])))
  );
}

function push(heap: Spot[], s: Spot): void {
  let i = heap.push(s) - 1;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (!less(heap[i] as Spot, heap[p] as Spot)) break;
    [heap[i], heap[p]] = [heap[p] as Spot, heap[i] as Spot];
    i = p;
  }
}

function pop(heap: Spot[]): Spot {
  const top = heap[0] as Spot;
  const last = heap.pop() as Spot;
  if (heap.length > 0) {
    heap[0] = last;
    for (let i = 0; ; ) {
      let m = i;
      for (const c of [2 * i + 1, 2 * i + 2])
        if (c < heap.length && less(heap[c] as Spot, heap[m] as Spot)) m = c;
      if (m === i) break;
      [heap[i], heap[m]] = [heap[m] as Spot, heap[i] as Spot];
      i = m;
    }
  }
  return top;
}

/**
 * The free spot nearest `want`: spots are tried cheapest first, where a
 * step along x costs `wx` and along y `wy`, and a spot that is blocked
 * leads to the four spots that just clear what blocks it. Undefined when
 * nothing free is found within a few thousand tries.
 */
function search(
  want: Rect,
  blocked: (r: Rect) => Rect | undefined,
  wx: number,
  wy: number,
  gap: number
): Rect | undefined {
  const heap: Spot[] = [[0, want.y, want.x]];
  const seen = new Set<string>();
  for (let tries = 0; heap.length > 0 && tries < 3000; tries++) {
    const [, y, x] = pop(heap);
    const k = `${x} ${y}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const r = { x, y, w: want.w, h: want.h };
    const o = blocked(r);
    if (!o) return r;
    for (const [nx, ny] of [
      [o.x - gap - want.w, y],
      [o.x + o.w + gap, y],
      [x, o.y - gap - want.h],
      [x, o.y + o.h + gap],
    ] as [number, number][])
      if (!seen.has(`${nx} ${ny}`))
        push(heap, [
          wx * Math.abs(nx - want.x) + wy * Math.abs(ny - want.y),
          ny,
          nx,
        ]);
  }
  return undefined;
}

/** A spot past the right edge of everything, which is always free. */
function beyond(want: Rect, all: Rect[], gap: number): Rect {
  let x = want.x;
  for (const r of all) x = Math.max(x, r.x + r.w + gap);
  return { ...want, x };
}

/** The grid cells a box touches, as inclusive ranges of cell numbers. */
interface Span {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** A box touching more grid cells than this is kept beside the grid. */
const WIDE = 4096;

function area(s: Span): number {
  return (s.x1 - s.x0 + 1) * (s.y1 - s.y0 + 1);
}

/** Whether two spans share a cell. */
function meet(a: Span, b: Span): boolean {
  return a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1;
}

/**
 * Keeps boxes where they are and places the new ones: see the top of this
 * file for how. Never moves a pinned box and never changes its input.
 */
export function arrange(
  input: ArrangeInput,
  options: ArrangeOptions = {}
): Arrangement {
  const gap = options.gap ?? 40;
  const rankGap = options.rankGap ?? 56;
  const flow = input.flow ?? 'TB';
  const vert = flow === 'TB' || flow === 'BT';
  const sgn = flow === 'TB' || flow === 'LR' ? 1 : -1;
  const byId = (a: { id: string }, b: { id: string }) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

  const nodes = new Map<string, Node>();
  const make = (id: string, frame: boolean): Node => ({
    id,
    frame,
    w: 0,
    h: 0,
    pinned: false,
    grown: false,
    kids: [],
    pad: [0, 0, 0, 0],
    minW: 0,
    up: new Set(),
    pin: false,
    fix: false,
    order: nodes.size,
    seen: 0,
    cells: new Set(),
  });
  const root = make('', true);
  const frameIn = new Map<Node, string | undefined>();
  for (const f of [...(input.frames ?? [])].sort(byId)) {
    if (nodes.has(f.id)) continue;
    const n = make(f.id, true);
    if (f.pad) n.pad = f.pad;
    n.minW = f.minW ?? 0;
    n.bounds = f.bounds && { ...f.bounds };
    n.pinned = f.pinned === true;
    nodes.set(f.id, n);
    frameIn.set(n, f.frame);
  }
  const boxes: Node[] = [];
  for (const b of [...input.boxes].sort(byId)) {
    if (nodes.has(b.id)) continue;
    const n = make(b.id, false);
    n.w = b.w;
    n.h = b.h;
    if (b.x !== undefined && b.y !== undefined) {
      n.at = { x: b.x, y: b.y };
      n.r = { x: b.x, y: b.y, w: b.w, h: b.h };
      n.old = { x: b.x, y: b.y, w: b.was?.w ?? b.w, h: b.was?.h ?? b.h };
      n.pinned = b.pinned === true;
      n.grown = !!b.was && (b.w > b.was.w || b.h > b.was.h);
    }
    nodes.set(b.id, n);
    frameIn.set(n, b.frame);
    boxes.push(n);
  }

  // The tree of frames. A frame that would hold itself, or sit inside a
  // loop of frames, goes to the top instead.
  for (const [n, f] of frameIn) {
    const p = f === undefined ? undefined : nodes.get(f);
    n.parent = p?.frame && p !== n ? p : root;
  }
  for (const n of frameIn.keys()) {
    let p = n.parent;
    for (let d = 0; p && p !== root; p = p.parent, d++)
      if (p === n || d > nodes.size) {
        n.parent = root;
        break;
      }
  }
  for (const n of frameIn.keys()) (n.parent as Node).kids.push(n);
  const depth = (n: Node) => {
    let d = 0;
    for (let p = n.parent; p && p !== root; p = p.parent) {
      n.up.add(p.id);
      d++;
    }
    return d;
  };
  const frames = [...frameIn.keys()]
    .filter(n => n.frame)
    .map(n => [depth(n), n] as const)
    .sort((a, b) => b[0] - a[0] || a[1].order - b[1].order)
    .map(([, n]) => n);
  for (const b of boxes) depth(b);
  for (const f of frames) f.old = fitFrame(f, n => n.old);
  for (const f of frames) f.r = fitFrame(f, n => n.r);

  // A grid of everything with a place, for finding what a box would hit.
  let sum = 0;
  for (const b of boxes) sum += Math.max(b.w, b.h);
  const cell = Math.max(64, (2 * sum) / Math.max(1, boxes.length));
  const grid = new Map<string, Node[]>();
  // A box too wide to file cell by cell is kept in a list beside the grid,
  // and a search wider than everything filed reads that list instead of
  // its cells, so the work grows with how many boxes there are and never
  // with how far apart they lie.
  const spans: { n: Node; s: Span }[] = [];
  const wide: { n: Node; s: Span }[] = [];
  const spanOf = (r: Rect, g: number): Span => ({
    x0: Math.floor((r.x - g) / cell),
    x1: Math.floor((r.x + r.w + g) / cell),
    y0: Math.floor((r.y - g) / cell),
    y1: Math.floor((r.y + r.h + g) / cell),
  });
  const cellsOf = (s: Span, f: (k: string) => void) => {
    for (let x = s.x0; x <= s.x1; x++)
      for (let y = s.y0; y <= s.y1; y++) f(`${x} ${y}`);
  };
  const index = (n: Node) => {
    if (!n.r) return;
    const s = spanOf(n.r, 0);
    spans.push({ n, s });
    if (!(area(s) <= WIDE)) {
      wide.push({ n, s });
      return;
    }
    cellsOf(s, k => {
      if (n.cells.has(k)) return;
      n.cells.add(k);
      const list = grid.get(k);
      if (list) list.push(n);
      else grid.set(k, [n]);
    });
  };
  /** Calls `f` once for each box filed in a cell `r` grown by the gap
   *  touches. */
  const filed = (r: Rect, f: (n: Node) => void) => {
    const q = spanOf(r, gap);
    if (!(q.x0 <= q.x1 && q.y0 <= q.y1)) return;
    const visit = (n: Node) => {
      if (n.seen === stamp) return;
      n.seen = stamp;
      f(n);
    };
    if (!(area(q) <= Math.max(WIDE, spans.length))) {
      for (const e of spans) if (meet(e.s, q)) visit(e.n);
      return;
    }
    cellsOf(q, k => {
      for (const n of grid.get(k) ?? []) visit(n);
    });
    for (const e of wide) if (meet(e.s, q)) visit(e.n);
  };
  let stamp = 0;
  /** Everything within the gap of `r`, leaving out what `skip` says. */
  const hits = (r: Rect, skip: (n: Node) => boolean): Node[] => {
    stamp++;
    const out: Node[] = [];
    filed(r, n => {
      if (!skip(n) && meets(n.r as Rect, r, gap)) out.push(n);
    });
    return out;
  };
  /** The first thing (in id order) within the gap of `r`, leaving out
   *  what `skip` says. */
  const hit = (r: Rect, skip: (n: Node) => boolean): Node | undefined => {
    stamp++;
    let best: Node | undefined;
    filed(r, n => {
      if (
        !skip(n) &&
        meets(n.r as Rect, r, gap) &&
        (!best || n.order < best.order)
      )
        best = n;
    });
    return best;
  };
  for (const n of nodes.values()) index(n);
  for (const b of boxes) b.pin = b.pinned && !!b.at;
  for (const f of frames) f.pin = f.pinned || f.kids.some(k => k.pin);

  // Connections, both ways, between things that exist.
  const outs = new Map<string, string[]>();
  const ins = new Map<string, string[]>();
  const add = (m: Map<string, string[]>, a: string, b: string) => {
    const list = m.get(a);
    if (list) list.push(b);
    else m.set(a, [b]);
  };
  for (const l of input.links ?? [])
    if (l.from !== l.to && nodes.has(l.from) && nodes.has(l.to)) {
      add(outs, l.from, l.to);
      add(ins, l.to, l.from);
    }

  // Flow coordinates: along the flow (rank) and across it.
  const fl = (r: Rect): [number, number, number, number] => {
    const a0 = vert ? r.y : r.x;
    const a1 = a0 + (vert ? r.h : r.w);
    const c0 = vert ? r.x : r.y;
    const c1 = c0 + (vert ? r.w : r.h);
    return sgn > 0 ? [a0, a1, c0, c1] : [-a1, -a0, c0, c1];
  };
  const unfl = (r0: number, c0: number, w: number, h: number): Rect => {
    const a0 = sgn > 0 ? r0 : -(r0 + (vert ? h : w));
    return vert ? { x: c0, y: a0, w, h } : { x: a0, y: c0, w, h };
  };
  const max = (xs: number[]) => Math.max(...xs);
  const min = (xs: number[]) => Math.min(...xs);

  /** The placed things at the other end of `n`'s connections, leaving out
   *  the frames round `n`. */
  const near = (n: Node, m: Map<string, string[]>): Node[] => {
    const out: Node[] = [];
    for (const id of m.get(n.id) ?? []) {
      const o = nodes.get(id) as Node;
      if (o.r && o !== n && !n.up.has(id) && !out.includes(o)) out.push(o);
    }
    return out;
  };

  /**
   * Where a new box would ideally go. Between the things that point to it
   * and the things it points to when it has both; after the things that
   * point to it (or before the things it points to), beside the other
   * boxes they point to when there are some, else centred on them a rank
   * along; with no placed neighbour, beside what is already in its frame,
   * or beside the whole diagram. A box with neighbours is kept within its
   * frame.
   */
  const ideal = (n: Node): Rect => {
    const sr = vert ? n.h : n.w;
    const sc = vert ? n.w : n.h;
    const from = near(n, ins);
    const to = near(n, outs);
    const mid = (list: Node[]) => {
      let s = 0;
      for (const m of list) {
        const f = fl(m.r as Rect);
        s += (f[2] + f[3]) / 2;
      }
      return s / list.length;
    };
    const F = (list: Node[]) => list.map(m => fl(m.r as Rect));
    let r0: number;
    let c0: number;
    if (from.length > 0 && to.length > 0) {
      r0 =
        (max(F(from).map(f => f[1])) + min(F(to).map(f => f[0]))) / 2 - sr / 2;
      c0 = mid([...from, ...to]) - sc / 2;
    } else if (from.length + to.length > 0) {
      const after = from.length > 0;
      const ends = after ? from : to;
      const sibs: Node[] = [];
      for (const e of ends)
        for (const s of near(e, after ? outs : ins))
          if (!sibs.includes(s) && !n.up.has(s.id)) sibs.push(s);
      const fs = F(ends);
      r0 = after
        ? max(fs.map(f => f[1])) + rankGap
        : min(fs.map(f => f[0])) - rankGap - sr;
      c0 = mid(ends) - sc / 2;
      // Beside the sibling nearest that spot, level with it, on its far
      // side; a box with many siblings joins the ones close by.
      let best: [number, number, number, number] | undefined;
      let d = 0;
      for (const f of F(sibs)) {
        const e =
          Math.abs(f[0] - r0) + Math.abs((f[2] + f[3]) / 2 - c0 - sc / 2);
        if (!best || e < d) {
          best = f;
          d = e;
        }
      }
      if (best) {
        r0 = after ? best[0] : best[1] - sr;
        c0 = best[3] + gap;
      }
    } else {
      // Beside what is already in its frame; in a frame that holds
      // nothing yet, beside what is round that frame, and so on out.
      let p = n.parent as Node;
      let home = p.kids.filter(k => k.r && k !== n);
      while (home.length === 0 && !p.r && p !== root) {
        p = p.parent as Node;
        home = p.kids.filter(k => k.r);
      }
      if (home.length > 0) {
        const fs = F(home);
        r0 = min(fs.map(f => f[0]));
        c0 = max(fs.map(f => f[3])) + gap;
      } else if (p.r)
        return { x: p.r.x + p.pad[3], y: p.r.y + p.pad[0], w: n.w, h: n.h };
      else {
        r0 = 0;
        c0 = 0;
      }
    }
    const r = unfl(r0, c0, n.w, n.h);
    // A box with neighbours stays by its frame: within it when all of them
    // are outside it, else no further out than a rank beyond its edge.
    const p = n.parent as Node;
    if (from.length + to.length > 0 && p !== root && p.r) {
      const out = [...from, ...to].some(m => m.up.has(p.id))
        ? Math.max(n.w, n.h) + rankGap
        : 0;
      const [t, rt, b, l] = p.pad;
      r.x = Math.max(
        p.r.x + l - out,
        Math.min(r.x, p.r.x + p.r.w - rt + out - n.w)
      );
      r.y = Math.max(
        p.r.y + t - out,
        Math.min(r.y, p.r.y + p.r.h - b + out - n.h)
      );
    }
    return r;
  };

  const all = () => [...nodes.values()].filter(n => n.r).map(n => n.r as Rect);

  /**
   * Where a new box goes in line between the things that point to it and
   * the things it points to, when they are too close along the flow to
   * hold it and may all move: a rank after the first, centred on them all,
   * with what follows to be pushed along the flow (see `separate`). Also
   * gives where it counts as being for order: midway between them.
   * Undefined when there is room between them, when any of them is
   * pinned or in another frame, or when the push would reach a pinned box.
   */
  const between = (n: Node): [Rect, Rect] | undefined => {
    const from = near(n, ins);
    const to = near(n, outs);
    const ends = [...from, ...to];
    if (
      !from.length ||
      !to.length ||
      ends.some(m => m.pin || m.parent !== n.parent)
    )
      return undefined;
    const lo = max(from.map(m => fl(m.r as Rect)[1]));
    const hi = min(to.map(m => fl(m.r as Rect)[0]));
    const sr = vert ? n.h : n.w;
    if (hi <= lo || hi - lo >= sr + 2 * gap) return undefined;
    let mid = 0;
    for (const m of ends) {
      const f = fl(m.r as Rect);
      mid += (f[2] + f[3]) / 2;
    }
    const sc = vert ? n.w : n.h;
    const r0 = lo + rankGap;
    const c0 = mid / ends.length - sc / 2;
    // Follow the push downstream, as a band across the box: whatever
    // starts in the band moves to just past the box pushing it, and
    // pushes on in turn. A pinned box anywhere in it stops the plan.
    const skip = (m: Node) => m === n || n.up.has(m.id);
    if (hits(unfl(r0, c0, n.w, n.h), skip).some(m => m.pin)) return undefined;
    const moved = new Set<Node>();
    const queue: [number, number, number, number][] = [
      [r0, r0 + sr, c0, c0 + sc],
    ];
    for (let q = queue.shift(); q; q = queue.shift()) {
      const [a0, a1, b0, b1] = q;
      const band = unfl(a0, b0, 0, 0);
      const far = unfl(a1 + gap, b1, 0, 0);
      const strip = {
        x: Math.min(band.x, far.x),
        y: Math.min(band.y, far.y),
        w: Math.abs(far.x - band.x),
        h: Math.abs(far.y - band.y),
      };
      for (const m of hits(strip, x => skip(x) || moved.has(x))) {
        const f = fl(m.r as Rect);
        const push = a1 + gap - f[0];
        if (f[0] < a0 || push <= 0) continue;
        if (m.pin || moved.size > 2000) return undefined;
        moved.add(m);
        queue.push([f[0] + push, f[1] + push, f[2], f[3]]);
      }
    }
    return [unfl(r0, c0, n.w, n.h), unfl((lo + hi - sr) / 2, c0, n.w, n.h)];
  };

  /** Gives a new box the free spot nearest its ideal one and grows its
   *  frames round it. */
  const place = (n: Node) => {
    const blocked = (r: Rect): Rect | undefined => {
      const o = hit(r, m => m === n || n.up.has(m.id));
      if (o) return o.r;
      // Each frame round the box must be able to grow to hold it.
      // Only the part a frame grows by is checked, as the rest of it is
      // already there; a frame that holds nothing yet is checked whole.
      let inner = r;
      for (let a = n.parent as Node; a !== root; a = a.parent as Node) {
        const [t, rt, b, l] = a.pad;
        const padded = {
          x: inner.x - l,
          y: inner.y - t,
          w: Math.max(inner.w + l + rt, a.minW),
          h: inner.h + t + b,
        };
        const A = a.r;
        const g = A ? union(A, padded) : padded;
        inner = g;
        const strips: Rect[] = A ? [] : [g];
        if (A && g.x < A.x)
          strips.push({ x: g.x, y: g.y, w: A.x - g.x, h: g.h });
        if (A && g.x + g.w > A.x + A.w)
          strips.push({
            x: A.x + A.w,
            y: g.y,
            w: g.x + g.w - A.x - A.w,
            h: g.h,
          });
        if (A && g.y < A.y)
          strips.push({ x: g.x, y: g.y, w: g.w, h: A.y - g.y });
        if (A && g.y + g.h > A.y + A.h)
          strips.push({
            x: g.x,
            y: A.y + A.h,
            w: g.w,
            h: g.y + g.h - A.y - A.h,
          });
        for (const s of strips) {
          const q = hit(
            s,
            m => m === a || m === n || a.up.has(m.id) || m.up.has(a.id)
          );
          // What blocks the frame, widened by how far the frame reaches
          // past the box, so that the spots tried next clear it.
          const o = q?.r;
          if (o) {
            const left = r.x - g.x;
            const right = g.x + g.w - r.x - r.w;
            const top = r.y - g.y;
            const bottom = g.y + g.h - r.y - r.h;
            return {
              x: o.x - right,
              y: o.y - bottom,
              w: o.w + left + right,
              h: o.h + top + bottom,
            };
          }
        }
      }
      return undefined;
    };
    const inLine = between(n);
    const want = inLine?.[0] ?? ideal(n);
    if (inLine) {
      n.along = vert ? 1 : 0;
      n.sortAt = inLine[1];
    }
    n.r =
      inLine?.[0] ??
      search(want, blocked, vert ? 1 : 2, vert ? 2 : 1, gap) ??
      beyond(want, all(), gap);
    index(n);
    for (let a = n.parent as Node; a !== root; a = a.parent as Node) {
      a.r = fitFrame(a, k => k.r);
      index(a);
    }
  };

  const linked = (n: Node) => outs.has(n.id) || ins.has(n.id);
  const placedIds: string[] = [];
  let pending = boxes.filter(b => !b.r);
  while (pending.length > 0) {
    let ready = pending.filter(
      n => near(n, ins).length + near(n, outs).length > 0
    );
    if (ready.length === 0) {
      // A group of new boxes connected only to each other starts from its
      // first box; boxes connected to nothing come last.
      const seed = pending.find(linked) ?? pending[0];
      ready = seed && linked(seed) ? [seed] : pending;
    }
    for (const n of ready) {
      place(n);
      placedIds.push(n.id);
    }
    pending = pending.filter(n => !n.r);
  }

  // Overlap removal, innermost frames first, then the top.
  for (const b of boxes) b.fix = b.pin || b.grown || b.along !== undefined;
  for (const f of frames) f.fix = f.pin || f.kids.some(k => k.fix);
  const shift = (n: Node, dx: number, dy: number) => {
    if (n.r) n.r = { ...n.r, x: n.r.x + dx, y: n.r.y + dy };
    for (const k of n.kids) shift(k, dx, dy);
  };
  for (const c of [...frames, root]) {
    const kids = c.kids.filter(k => k.r);
    const items: Item[] = kids.map(k => ({
      r: { ...(k.r as Rect) },
      old: k.old,
      fixed: k.fix,
      along: k.along,
      order: k.sortAt,
    }));
    separate(items, gap);
    // Anything still overlapping had no room where it was: move it to the
    // nearest free spot, preferring a box that is not holding still.
    for (let guard = 0; guard < items.length; guard++) {
      const pair = overlapping(items).find(
        ([i, j]) => !kids[i]?.pin || !kids[j]?.pin
      );
      if (!pair) break;
      const [i, j] = pair;
      const ki = kids[i] as Node;
      const kj = kids[j] as Node;
      const m = kj.pin || (!ki.pin && !ki.fix && kj.fix) ? i : j;
      const it = items[m] as Item;
      const others = items.filter(o => o !== it).map(o => o.r);
      const to =
        search(
          it.r,
          r => others.find(o => meets(o, r, gap)),
          vert ? 1 : 2,
          vert ? 2 : 1,
          gap
        ) ?? beyond(it.r, others, gap);
      it.r = to;
    }
    kids.forEach((k, i) => {
      const r = (items[i] as Item).r;
      const o = k.r as Rect;
      if (r.x !== o.x || r.y !== o.y) shift(k, r.x - o.x, r.y - o.y);
    });
    if (c !== root) c.r = fitFrame(c, k => k.r);
  }

  const out = (n: Node): Placed => ({ id: n.id, ...(n.r as Rect) });
  const moved: string[] = [];
  for (const b of boxes)
    if (b.at && b.r && (b.r.x !== b.at.x || b.r.y !== b.at.y)) moved.push(b.id);
  return {
    boxes: input.boxes
      .map(b => nodes.get(b.id) as Node)
      .filter(n => n && !n.frame)
      .map(out),
    frames: (input.frames ?? [])
      .map(f => nodes.get(f.id) as Node)
      .filter(n => n?.frame && n.r)
      .map(out),
    placed: placedIds,
    moved,
  };
}
