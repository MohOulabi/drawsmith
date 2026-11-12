/* Where an edge's middle label goes, once every route is known.

   A middle label sits on its own line, centred on a straight stretch, with
   the scene's backing hiding the line behind the text, so it plainly
   belongs to that edge:

   - On an edge whose source has more than one labelled edge leaving it (a
     decision), the label goes on the first stretch long enough to hold it,
     as close to the source as it fits, so "Yes" and "No" read as the
     branches they name.
   - On any other edge it goes in the middle of the longest stretch.

   If that spot touches a node, another label, a frame's border or the
   corner of a frame where its title is drawn, the label slides along the stretch, then tries
   the other stretches, longest first. A spot that hides another edge's line
   is taken only when every spot does, and then a spot just beside the line
   comes first; one that touches its neighbours
   with no room between only after that. When no spot on the line is free,
   the label moves off the line to the nearest free place beside it; if
   there is none, it stays at its first spot.

   Only `+ - * /` are used, so the result is the same in every engine. */

import type { EdgePath, Geometry, Rect, Size } from '../geometry/types';
import type { Id, Point } from '../model/types';
import { FRAME_PADDING, frameInsets, type Prepared } from './graph';

/** What labels must keep clear of. */
export interface LabelObstacles {
  /** Every node's box. */
  nodes: readonly Rect[];
  /** Every drawn frame. */
  frames: readonly Rect[];
  /** Where each titled frame's title may be drawn, at its top corners. */
  titles: readonly Rect[];
}

/** One middle label to place. */
export interface MiddleLabel {
  /** The edge's id, matching an `EdgePath`. */
  id: Id;
  size: Size;
  /** Put it near the start of the edge rather than in the middle. */
  nearStart: boolean;
}

/** Room kept between a label and anything it must not touch. */
const GAP = 3;
/** How far a label slides along its line between tries. */
const STEP = 6;
/** How far off its line a label may go, in steps of `STEP`. */
const MAX_OFF = 16;
/** Off-line spots this many steps out or fewer count as beside the line. */
const CLOSE = 2;
/** Cell size of the lookup grid. */
const CELL = 128;

interface Seg {
  a: Point;
  b: Point;
  edge: Id;
}

/* A grid of boxes and segments, so each try looks only at what is near. */
interface Grid<T> {
  add(box: Rect, item: T): void;
  near(box: Rect): Set<T>;
}

function grid<T>(): Grid<T> {
  const cells = new Map<string, T[]>();
  const keys = (r: Rect) => {
    const out: string[] = [];
    const x0 = Math.floor(r.x / CELL);
    const x1 = Math.floor((r.x + r.w) / CELL);
    const y0 = Math.floor(r.y / CELL);
    const y1 = Math.floor((r.y + r.h) / CELL);
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++) out.push(`${x},${y}`);
    return out;
  };
  return {
    add(box, item) {
      for (const k of keys(box)) {
        const list = cells.get(k);
        if (list) list.push(item);
        else cells.set(k, [item]);
      }
    },
    near(box) {
      const out = new Set<T>();
      for (const k of keys(box))
        for (const item of cells.get(k) ?? []) out.add(item);
      return out;
    },
  };
}

function grow(r: Rect, by: number): Rect {
  return { x: r.x - by, y: r.y - by, w: r.w + 2 * by, h: r.h + 2 * by };
}

function overlaps(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
  );
}

function contains(outer: Rect, inner: Rect): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.w <= outer.x + outer.w &&
    inner.y + inner.h <= outer.y + outer.h
  );
}

/** Whether a segment passes through a box (Liang-Barsky). */
function cuts(s: Seg, r: Rect): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = s.b.x - s.a.x;
  const dy = s.b.y - s.a.y;
  const p = [-dx, dx, -dy, dy];
  const q = [s.a.x - r.x, r.x + r.w - s.a.x, s.a.y - r.y, r.y + r.h - s.a.y];
  for (let i = 0; i < 4; i++) {
    const pi = p[i] as number;
    const qi = q[i] as number;
    if (pi === 0) {
      if (qi < 0) return false;
    } else {
      const t = qi / pi;
      if (pi < 0) t0 = Math.max(t0, t);
      else t1 = Math.min(t1, t);
      if (t0 > t1) return false;
    }
  }
  return true;
}

function segBox(s: Seg): Rect {
  const x = Math.min(s.a.x, s.b.x);
  const y = Math.min(s.a.y, s.b.y);
  return { x, y, w: Math.abs(s.a.x - s.b.x), h: Math.abs(s.a.y - s.b.y) };
}

function len(a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return Math.sqrt(dx * dx + dy * dy);
}

function centred(c: Point, s: Size): Rect {
  return { x: c.x - s.w / 2, y: c.y - s.h / 2, w: s.w, h: s.h };
}

/** Half the label's extent along a direction, and across it. */
function extents(ux: number, uy: number, s: Size): [number, number] {
  const along = Math.abs(ux) * (s.w / 2) + Math.abs(uy) * (s.h / 2);
  const across = Math.abs(uy) * (s.w / 2) + Math.abs(ux) * (s.h / 2);
  return [along, across];
}

/** Spots on the line, best first, and spots beside it after them. */
function spots(
  points: Point[],
  label: MiddleLabel
): { on: Point[]; off: Point[]; close: Point[] } {
  const segs: { a: Point; b: Point; i: number; d: number }[] = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i] as Point;
    const b = points[i + 1] as Point;
    const d = len(a, b);
    if (d > 0) segs.push({ a, b, i, d });
  }
  if (segs.length === 0)
    return { on: [points[0] as Point], off: [], close: [] };
  const fits = (s: { a: Point; b: Point; d: number }) => {
    const [along] = extents(
      (s.b.x - s.a.x) / s.d,
      (s.b.y - s.a.y) / s.d,
      label.size
    );
    return s.d >= 2 * along + 2 * GAP;
  };
  let order: typeof segs;
  if (label.nearStart) {
    // From the source onwards, starting with the first stretch it fits on.
    const first = segs.findIndex(fits);
    order =
      first > 0 ? [...segs.slice(first), ...segs.slice(0, first)] : [...segs];
  } else {
    order = [...segs].sort((p, q) => q.d - p.d || p.i - q.i);
  }
  const on: Point[] = [];
  const close: Point[] = [];
  const off: { k: number; rank: number; p: Point }[] = [];
  order.forEach((s, rank) => {
    const ux = (s.b.x - s.a.x) / s.d;
    const uy = (s.b.y - s.a.y) / s.d;
    const [along, across] = extents(ux, uy, label.size);
    // Where on the stretch the label's centre may go, and where it starts.
    const lo = Math.min(along + GAP, s.d / 2);
    const hi = Math.max(s.d - along - GAP, s.d / 2);
    const start = label.nearStart ? lo : s.d / 2;
    const at = (t: number): Point => ({ x: s.a.x + ux * t, y: s.a.y + uy * t });
    const ts: number[] = [start];
    for (let k = 1; start - k * STEP >= lo || start + k * STEP <= hi; k++) {
      if (start + k * STEP <= hi) ts.push(start + k * STEP);
      if (start - k * STEP >= lo) ts.push(start - k * STEP);
    }
    for (const t of ts) {
      const p = at(t);
      on.push(p);
      for (let k = 1; k <= CLOSE; k++) {
        const d = across + GAP + (k - 1) * STEP;
        close.push({ x: p.x - uy * d, y: p.y + ux * d });
        close.push({ x: p.x + uy * d, y: p.y - ux * d });
      }
    }
    if (rank < 3)
      for (let k = 1; k <= MAX_OFF; k++) {
        const d = across + GAP + k * STEP - STEP;
        const p = at(start);
        off.push({ k, rank, p: { x: p.x - uy * d, y: p.y + ux * d } });
        off.push({ k, rank, p: { x: p.x + uy * d, y: p.y - ux * d } });
      }
  });
  // Nearest the line first, whichever stretch it is beside.
  off.sort((a, b) => a.k - b.k || a.rank - b.rank);
  return { on, off: off.map(o => o.p), close };
}

/**
 * Sets the `label` box of every edge in `labels`, keeping clear of
 * `obstacles`, of every end label already on `paths`, and of each other.
 * Labels are placed in the order given.
 */
export function placeMiddleLabels(
  paths: EdgePath[],
  labels: readonly MiddleLabel[],
  obstacles: LabelObstacles
): void {
  const solid = grid<Rect>();
  for (const n of obstacles.nodes) solid.add(n, n);
  for (const t of obstacles.titles) solid.add(t, t);
  for (const p of paths)
    for (const k of ['fromLabel', 'toLabel'] as const) {
      const r = p[k];
      if (r) solid.add(r, r);
    }
  const frames = grid<Rect>();
  for (const f of obstacles.frames) frames.add(f, f);
  const lines = grid<Seg>();
  for (const p of paths)
    for (let i = 0; i + 1 < p.points.length; i++) {
      const s = {
        a: p.points[i] as Point,
        b: p.points[i + 1] as Point,
        edge: p.id,
      };
      lines.add(segBox(s), s);
    }

  const byId = new Map(paths.map(p => [p.id, p]));
  for (const label of labels) {
    const path = byId.get(label.id);
    if (!path) continue;
    const free = (box: Rect, strict: boolean, gap = GAP): boolean => {
      const room = grow(box, gap);
      for (const r of solid.near(room)) if (overlaps(room, r)) return false;
      for (const f of frames.near(room))
        if (overlaps(room, f) && !contains(grow(f, -gap), box)) return false;
      if (strict)
        for (const s of lines.near(box))
          if (s.edge !== label.id && cuts(s, box)) return false;
      return true;
    };
    const { on, off, close } = spots(path.points, label);
    const pick =
      on.find(c => free(centred(c, label.size), true)) ??
      // Just beside the line, hiding no other edge, reads as this edge's
      // better than on it over another edge's line.
      close.find(c => free(centred(c, label.size), true)) ??
      on.find(c => free(centred(c, label.size), false)) ??
      // Touching what is beside it, still on the line, before leaving it.
      on.find(c => free(centred(c, label.size), false, 0)) ??
      off.find(c => free(centred(c, label.size), false)) ??
      (on[0] as Point);
    const box = centred(pick, label.size);
    path.label = box;
    solid.add(box, box);
  }
}

/** Places the middle label of every drawn edge of `p` that has one, on
 *  geometry that has its nodes, frames and routes. */
export function placeLabelsOn(g: Omit<Geometry, 'bounds'>, p: Prepared): void {
  const labelledOut = new Map<Id, number>();
  const list: MiddleLabel[] = [];
  for (const e of p.edges) {
    const size = e.hidden ? undefined : p.labels.get(e.id)?.label;
    if (!size) continue;
    labelledOut.set(e.from, (labelledOut.get(e.from) ?? 0) + 1);
  }
  /* A node with several labelled ways out is a decision: each label names
     its branch. A class or entity box with several labelled relations is
     not; its labels name the relation and go in the middle. */
  const boxes = new Set(p.nodes.filter(n => n.compartments).map(n => n.id));
  for (const e of p.edges) {
    const size = e.hidden ? undefined : p.labels.get(e.id)?.label;
    if (!size) continue;
    const branch = (labelledOut.get(e.from) ?? 0) > 1 && !boxes.has(e.from);
    list.push({ id: e.id, size, nearStart: branch });
  }
  if (list.length === 0) return;
  const titles: Rect[] = [];
  for (const f of g.groups) {
    const title = p.titles.get(f.id);
    if (!title) continue;
    /* The title sits at the frame's top-left corner, or its top-right for
       right-to-left text; keep both corners clear. */
    const w = Math.min(f.w, title.w + 2 * FRAME_PADDING);
    const h = frameInsets(title)[0];
    titles.push({ x: f.x, y: f.y, w, h });
    titles.push({ x: f.x + f.w - w, y: f.y, w, h });
  }
  placeMiddleLabels(g.edges, list, {
    nodes: g.nodes,
    frames: g.groups,
    titles,
  });
}
