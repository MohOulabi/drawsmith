/* Where an edge's middle label goes, once every route is known.

   A middle label sits on its own line, centred on a straight stretch, with
   the scene's backing hiding the line behind the text, so it plainly
   belongs to that edge:

   - On an edge whose source has more than one labelled edge leaving it (a
     decision), the label goes on the first stretch long enough to hold it,
     as close to the source as it fits, so "Yes" and "No" read as the
     branches they name.
   - On any other edge it goes in the middle of the longest stretch.

   A route from the router comes with its label slots: the stretches where
   the label clears every node, the corners and the arrowheads. Those are
   tried first, in the same order (nearest the source for a branch, else
   longest first), before the plain stretches of the line.

   If that spot touches a node, another label, a frame's border or the
   corner of a frame where its title is drawn, the label slides along the stretch, then tries
   the other stretches, longest first. A spot that hides another edge's line
   is taken only when every spot does, and then a spot just beside the line
   comes first; one that touches its neighbours
   with no room between only after that. When no spot on the line is free,
   the label moves off the line to the nearest free place beside it. If
   there is none, it may touch another label or cross a frame's border but
   never covers a node: its first spot if that is clear of nodes, else the
   first spot on the line, just beside it or further off it that is. Only
   when every one of those covers a node does it stay at its first spot.

   A label placed again because its size changed (its text, font or
   weight did, on a line that stayed) or its line was reshaped by hand
   keeps its centre when that spot is still on its line or just beside it
   and free for its size. When it is not, the free spot nearest that
   centre is taken, from all the spots above, before anything less free.
   A label whose line was routed again because something moved keeps its
   centre while that spot is on the line itself and free, and otherwise
   takes the free spot on the line nearest it.

   Only `+ - * /` are used, so the result is the same in every engine. */

import { frameRoom } from '../geometry/frame-room';
import { contains, grow, overlaps } from '../geometry/rect';
import type {
  EdgePath,
  GroupBox,
  NodeBox,
  Rect,
  Size,
} from '../geometry/types';
import type {
  DiagramEdge,
  DiagramNode,
  Id,
  Padding,
  Point,
  Routing,
} from '../model/types';
import type { BusRun } from './bus';
import { titleCorners } from './frames';
import { labelCentre } from './label-place';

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
  /** Where the router found the label fits on its line, if it was asked:
   *  stretches of the route a label centre may slide along. */
  slots?: readonly { a: Point; b: Point }[];
  /** The centre the label had, to keep while it is on or just beside the
   *  line and free for this size. */
  keep?: Point;
  /** Keep the centre only while it is on the line itself, and when it is
   *  not, take the free spot on the line nearest it; else the centre is
   *  kept just beside the line too, and any spot may be the nearest. */
  keepOnLine?: boolean;
  /** Where its line runs on a bus (`busRuns`): a label never sits there,
   *  only on the line's own part, and the other lines of that bus there
   *  are its own line, not another edge's. */
  shared?: readonly BusRun[];
}

/** Room kept between a label and anything it must not touch. */
const GAP = 3;
/** How far a label slides along its line between tries. */
const STEP = 6;
/** At most this many tries each way from a stretch's starting spot: on a
 *  longer stretch the tries spread out, so the work grows with how many
 *  stretches there are, not with how long they are. */
const TRIES = 256;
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
  /** The buses whose shared run the segment lies on. */
  buses?: readonly string[];
}

/* A grid of boxes and segments, so each try looks only at what is near.
   An item too wide to file cell by cell is kept in a list beside the
   grid, and a box wider than everything filed reads the items instead of
   its cells, so the work grows with how many items there are and never
   with how far apart they lie. */
interface Grid<T> {
  add(box: Rect, item: T): void;
  near(box: Rect): Set<T>;
}

/** An item touching more cells than this goes in the list beside the
 *  grid. */
const WIDE = 256;

/** The cells a box touches, as inclusive ranges of cell numbers. */
interface Span {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

function spanOf(r: Rect): Span {
  return {
    x0: Math.floor(r.x / CELL),
    x1: Math.floor((r.x + r.w) / CELL),
    y0: Math.floor(r.y / CELL),
    y1: Math.floor((r.y + r.h) / CELL),
  };
}

function cellsOf(s: Span): number {
  return (s.x1 - s.x0 + 1) * (s.y1 - s.y0 + 1);
}

function meet(a: Span, b: Span): boolean {
  return a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1;
}

function grid<T>(): Grid<T> {
  const cells = new Map<string, T[]>();
  const entries: { item: T; s: Span }[] = [];
  const wide: { item: T; s: Span }[] = [];
  const keys = (s: Span) => {
    const out: string[] = [];
    for (let x = s.x0; x <= s.x1; x++)
      for (let y = s.y0; y <= s.y1; y++) out.push(`${x},${y}`);
    return out;
  };
  return {
    add(box, item) {
      const s = spanOf(box);
      entries.push({ item, s });
      if (!(cellsOf(s) <= WIDE)) {
        wide.push({ item, s });
        return;
      }
      for (const k of keys(s)) {
        const list = cells.get(k);
        if (list) list.push(item);
        else cells.set(k, [item]);
      }
    },
    near(box) {
      const out = new Set<T>();
      const q = spanOf(box);
      if (!(q.x0 <= q.x1 && q.y0 <= q.y1)) return out;
      if (!(cellsOf(q) <= entries.length)) {
        for (const e of entries) if (meet(e.s, q)) out.add(e.item);
        return out;
      }
      for (const k of keys(q))
        for (const item of cells.get(k) ?? []) out.add(item);
      for (const e of wide) if (meet(e.s, q)) out.add(e.item);
      return out;
    },
  };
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

/** Whether the stretch from `a` to `b` lies on a run. */
function onRun(r: BusRun, a: Point, b: Point): boolean {
  const inside = (p: Point, c: Point, d: Point): boolean =>
    p.x >= Math.min(c.x, d.x) - 0.02 &&
    p.x <= Math.max(c.x, d.x) + 0.02 &&
    p.y >= Math.min(c.y, d.y) - 0.02 &&
    p.y <= Math.max(c.y, d.y) + 0.02;
  for (let i = 1; i < r.points.length; i++) {
    const c = r.points[i - 1] as Point;
    const d = r.points[i] as Point;
    if (inside(a, c, d) && inside(b, c, d)) return true;
  }
  return false;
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

function centerd(c: Point, s: Size): Rect {
  return { x: c.x - s.w / 2, y: c.y - s.h / 2, w: s.w, h: s.h };
}

/** Half the label's extent along a direction, and across it. */
function extents(ux: number, uy: number, s: Size): [number, number] {
  const along = Math.abs(ux) * (s.w / 2) + Math.abs(uy) * (s.h / 2);
  const across = Math.abs(uy) * (s.w / 2) + Math.abs(ux) * (s.h / 2);
  return [along, across];
}

/** How far along the route `p` lies, when it lies on the route. */
function distanceAlong(points: Point[], p: Point): number | undefined {
  let at = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i] as Point;
    const b = points[i + 1] as Point;
    const d = len(a, b);
    const onIt =
      (a.x === b.x && p.x === a.x) || (a.y === b.y && p.y === a.y)
        ? Math.min(a.x, b.x) <= p.x &&
          p.x <= Math.max(a.x, b.x) &&
          Math.min(a.y, b.y) <= p.y &&
          p.y <= Math.max(a.y, b.y)
        : false;
    if (onIt) return at + len(a, p);
    at += d;
  }
  return undefined;
}

/** Spots inside the router's slots, best first: the first slot along the
 *  route from its source end for a branch, else the middle of the longest
 *  slot; then sliding along each slot in steps. */
/** The step between tries from `start` within `lo` to `hi`: `STEP`, or
 *  wider where that would take more than `TRIES` tries each way. */
function stepOver(start: number, lo: number, hi: number): number {
  const reach = Math.max(start - lo, hi - start);
  return reach > STEP * TRIES ? reach / TRIES : STEP;
}

function slotSpots(points: Point[], label: MiddleLabel): Point[] {
  if (!label.slots || label.slots.length === 0) return [];
  const slots = label.slots.map((s, i) => {
    const da = distanceAlong(points, s.a) ?? 0;
    const db = distanceAlong(points, s.b) ?? 0;
    // Each slot as running away from the source.
    const [a, b] = da <= db ? [s.a, s.b] : [s.b, s.a];
    return { a, b, d: len(a, b), from: Math.min(da, db), i };
  });
  if (label.nearStart) slots.sort((p, q) => p.from - q.from || p.i - q.i);
  const out: Point[] = [];
  for (const s of slots) {
    const ux = s.d > 0 ? (s.b.x - s.a.x) / s.d : 0;
    const uy = s.d > 0 ? (s.b.y - s.a.y) / s.d : 0;
    const start = label.nearStart ? 0 : s.d / 2;
    const step = stepOver(start, 0, s.d);
    const ts = [start];
    for (let k = 1; start - k * step >= 0 || start + k * step <= s.d; k++) {
      if (start + k * step <= s.d) ts.push(start + k * step);
      if (start - k * step >= 0) ts.push(start - k * step);
    }
    for (const t of ts) out.push({ x: s.a.x + ux * t, y: s.a.y + uy * t });
  }
  return out;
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
  const on: Point[] = slotSpots(points, label);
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
    const step = stepOver(start, lo, hi);
    const ts: number[] = [start];
    for (let k = 1; start - k * step >= lo || start + k * step <= hi; k++) {
      if (start + k * step <= hi) ts.push(start + k * step);
      if (start - k * step >= lo) ts.push(start - k * step);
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
  obstacles: LabelObstacles,
  /** Keep each label on its own line, over another edge's line or a
   *  frame's border if it must, rather than beside it or away from it. */
  onLine = false,
  /** Where lines run on a bus, by edge id: a stretch of another line on a
   *  bus with the label's own is not another edge's line. */
  runs?: ReadonlyMap<Id, readonly BusRun[]>
): void {
  const solid = grid<Rect>();
  const nodes = grid<Rect>();
  for (const n of obstacles.nodes) {
    solid.add(n, n);
    nodes.add(n, n);
  }
  for (const t of obstacles.titles) solid.add(t, t);
  for (const p of paths)
    for (const k of ['fromLabel', 'toLabel'] as const) {
      const r = p[k];
      if (r) solid.add(r, r);
    }
  const frames = grid<Rect>();
  for (const f of obstacles.frames) frames.add(f, f);
  const lines = grid<Seg>();
  for (const p of paths) {
    const own = runs?.get(p.id);
    for (let i = 0; i + 1 < p.points.length; i++) {
      const a = p.points[i] as Point;
      const b = p.points[i + 1] as Point;
      const buses = own?.filter(r => onRun(r, a, b)).map(r => r.bus);
      const s: Seg = {
        a,
        b,
        edge: p.id,
        ...(buses?.length ? { buses } : {}),
      };
      lines.add(segBox(s), s);
    }
  }

  const byId = new Map(paths.map(p => [p.id, p]));
  for (const label of labels) {
    const path = byId.get(label.id);
    if (!path) continue;
    const mine = new Set(label.shared?.map(r => r.bus));
    const free = (box: Rect, strict: boolean, gap = GAP): boolean => {
      const room = grow(box, gap);
      for (const r of solid.near(room)) if (overlaps(room, r)) return false;
      for (const f of frames.near(room))
        if (overlaps(room, f) && !contains(grow(f, -gap), box)) return false;
      if (strict)
        for (const s of lines.near(box))
          if (
            s.edge !== label.id &&
            !s.buses?.some(b => mine.has(b)) &&
            cuts(s, box)
          )
            return false;
      return true;
    };
    // Clear of every node, whatever else it touches.
    const bare = (c: Point): boolean => {
      const box = centerd(c, label.size);
      for (const r of nodes.near(box)) if (overlaps(box, r)) return false;
      return true;
    };
    const all = spots(path.points, label);
    // A label sits on its line's own part, never on a bus it shares.
    const ownPart = (c: Point): boolean => {
      if (!label.shared) return true;
      const box = centerd(c, label.size);
      for (const r of label.shared)
        for (let i = 1; i < r.points.length; i++)
          if (
            cuts(
              {
                a: r.points[i - 1] as Point,
                b: r.points[i] as Point,
                edge: '',
              },
              box
            )
          )
            return false;
      return true;
    };
    const on = all.on.filter(ownPart);
    const close = all.close.filter(ownPart);
    const off = all.off;
    if (on.length === 0) on.push(...all.on);
    const beside = () => close.find(c => free(centerd(c, label.size), true));
    const pick =
      (label.keep
        ? kept(label.keep, label.keepOnLine ? on : [...on, ...close, ...off])
        : undefined) ??
      on.find(c => free(centerd(c, label.size), true)) ??
      // Just beside the line, hiding no other edge, reads as this edge's
      // better than on it over another edge's line.
      (onLine ? undefined : beside()) ??
      on.find(c => free(centerd(c, label.size), false)) ??
      // Touching what is beside it, still on the line, before leaving it.
      on.find(c => free(centerd(c, label.size), false, 0)) ??
      // On its line across a frame's border rather than beside it.
      (onLine ? on.find(bare) : undefined) ??
      (onLine ? beside() : undefined) ??
      off.find(c => free(centerd(c, label.size), false)) ??
      // Nowhere free: over another label or a frame's border rather than
      // over a node, on the line first.
      [...on, ...close, ...off].find(bare) ??
      (on[0] as Point);
    /** Whether a label centred at `c` sits on its own line or just beside
     *  it, as the spots on and beside the line do. */
    function touches(c: Point): boolean {
      const box = grow(centerd(c, label.size), GAP + 0.5);
      const pts = (path as EdgePath).points;
      for (let i = 0; i + 1 < pts.length; i++)
        if (
          cuts(
            { a: pts[i] as Point, b: pts[i + 1] as Point, edge: label.id },
            box
          )
        )
          return true;
      return false;
    }
    /** Whether a centre at `c` lies on the line itself, within half a
     *  unit. */
    function onIt(c: Point): boolean {
      const pts = (path as EdgePath).points;
      for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i] as Point;
        const b = pts[i + 1] as Point;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = dx * dx + dy * dy;
        const t =
          len === 0
            ? 0
            : Math.max(
                0,
                Math.min(1, ((c.x - a.x) * dx + (c.y - a.y) * dy) / len)
              );
        const ex = c.x - a.x - t * dx;
        const ey = c.y - a.y - t * dy;
        if (ex * ex + ey * ey <= 0.25) return true;
      }
      return false;
    }
    function kept(at: Point, all: readonly Point[]): Point | undefined {
      const clear = (c: Point) => free(centerd(c, label.size), true);
      const stays = label.keepOnLine ? onIt(at) : touches(at);
      if (stays && clear(at)) return at;
      let best: Point | undefined;
      let far = Number.POSITIVE_INFINITY;
      for (const c of all) {
        const d = (c.x - at.x) * (c.x - at.x) + (c.y - at.y) * (c.y - at.y);
        if (d < far && clear(c)) {
          far = d;
          best = c;
        }
      }
      return best;
    }
    const box = centerd(pick, label.size);
    path.label = box;
    solid.add(box, box);
  }
}

/** What `placeLabels` reads besides the routes. */
export interface LabelPlan {
  /** The edges that may have labels, in the order labels are placed. */
  edges: readonly DiagramEdge[];
  /** The nodes, for telling a decision from a class or entity box. */
  nodes: readonly DiagramNode[];
  /** The size of each drawn edge's middle label, by edge id. */
  labels: ReadonlyMap<Id, Size>;
  /** The size of each drawn frame's title, by group id. */
  titles: ReadonlyMap<Id, Size>;
  /** The padding each frame is fitted with (`framePaddings`), by group
   *  id, which sets how deep its title's corners are. Absent: the default
   *  room. */
  padding?: ReadonlyMap<Id, number | Padding>;
  /** The router's label slots, by edge id, for edges it routed. */
  slots?: ReadonlyMap<Id, readonly { a: Point; b: Point }[]>;
  /** Place only these edges' labels. Absent: every edge's. The others
   *  still count when telling a decision's branches apart. */
  only?: ReadonlySet<Id>;
  /** Keep labels on their own lines before trying just beside them. */
  onLine?: boolean;
  /** Centres to keep, by edge id, for labels placed again on a line that
   *  stayed: each is kept while it is free for the label's new size. */
  keep?: ReadonlyMap<Id, Point>;
  /** Of `keep`, the labels kept only while their centre is on their line
   *  itself, which otherwise take the free spot on it nearest that centre:
   *  those of lines routed again because something moved, which stay on
   *  their lines. */
  keepOnLine?: ReadonlySet<Id>;
  /** How each edge's line is drawn, for a label set along a curve.
   *  Absent: the edge's own `routing`, else orthogonal. */
  routingOf?: (edge: DiagramEdge) => Routing;
  /** Where lines run on a bus, by edge id (`busRuns`). */
  runs?: ReadonlyMap<Id, readonly BusRun[]>;
}

/** Places the middle label of every edge in `plan` that has one, on
 *  geometry that has its nodes, frames and routes. */
export function placeLabels(
  g: {
    nodes: readonly NodeBox[];
    groups: readonly GroupBox[];
    edges: EdgePath[];
  },
  plan: LabelPlan,
  /** Boxes already taken, such as labels that are not being placed again. */
  taken: readonly Rect[] = []
): void {
  const labeledOut = new Map<Id, number>();
  const list: MiddleLabel[] = [];
  /* A label set by hand (`labelAt`) is drawn where the one rule puts it,
     before any other, and is then ground the automatic labels keep off. */
  const set: Rect[] = [];
  const paths = new Map(g.edges.map(p => [p.id, p]));
  for (const e of plan.edges)
    if (plan.labels.has(e.id))
      labeledOut.set(e.from, (labeledOut.get(e.from) ?? 0) + 1);
  /* A node with several labelled ways out is a decision: each label names
     its branch. A class or entity box with several labelled relations is
     not; its labels name the relation and go in the middle. */
  const boxes = new Set(plan.nodes.filter(n => n.compartments).map(n => n.id));
  for (const e of plan.edges) {
    const size = plan.labels.get(e.id);
    if (!size || (plan.only && !plan.only.has(e.id))) continue;
    if (e.labelAt !== undefined) {
      const path = paths.get(e.id);
      if (!path) continue;
      const c = labelCentre(
        path.points,
        plan.routingOf?.(e) ?? e.routing ?? 'orthogonal',
        { at: e.labelAt, ...(e.labelOffset ? { offset: e.labelOffset } : {}) },
        size,
        g.nodes
      );
      path.label = centerd(c, size);
      set.push(path.label);
      continue;
    }
    const branch = (labeledOut.get(e.from) ?? 0) > 1 && !boxes.has(e.from);
    const slots = plan.slots?.get(e.id);
    const keep = plan.keep?.get(e.id);
    list.push({
      id: e.id,
      size,
      nearStart: branch,
      ...(slots ? { slots } : {}),
      ...(keep ? { keep } : {}),
      ...(keep && plan.keepOnLine?.has(e.id) ? { keepOnLine: true } : {}),
      ...(plan.runs?.has(e.id)
        ? { shared: plan.runs.get(e.id) as readonly BusRun[] }
        : {}),
    });
  }
  if (list.length === 0) return;
  const titles: Rect[] = [];
  for (const f of g.groups) {
    const title = plan.titles.get(f.id);
    if (title)
      titles.push(
        ...titleCorners(f, title, frameRoom(title, plan.padding?.get(f.id))[0])
      );
  }
  placeMiddleLabels(
    g.edges,
    list,
    { nodes: [...g.nodes, ...taken, ...set], frames: g.groups, titles },
    plan.onLine,
    plan.runs
  );
}
