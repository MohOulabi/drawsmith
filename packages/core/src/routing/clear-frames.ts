/* Routes kept off frame borders, after they are drawn.

   A frame fitted round its members leaves its members only the frame's
   padding from the border, so a route that bends beside a member, or
   just outside a frame, can run along the border, nearer than the
   router's clearance, and read as part of it. Here each stretch that runs
   alongside a border is slid square to itself to the clearance, or a
   channel or a few beyond it, on either side, nearest first. Parallel
   stretches of other routes in the way go with it as a bundle. An end
   stretch slides only where its end stays on its node's outline (a port
   fixes it) or its frame's border. A slide is made only when it changes
   nothing else: the stretches either side keep their direction and
   enough length for a corner (and an end its run), no line is moved
   through a node or onto another edge's line, and no edge crossing or
   frame border crossing is added; the stretch slid must leave every
   border, and one carried with it must not come to one. The stretches of
   a bus's shared run slide together or not at all.

   A route that leaves a frame and steps in only to run down beside the
   border leaves from further along instead, square to it. Only + - * /
   and comparisons are used. */

import { withBounds } from '../geometry/angle';
import type { EdgePath, GroupBox, NodeBox, Rect } from '../geometry/types';
import type { DiagramDoc, DiagramEdge, Id, Point } from '../model/types';
import { ROUTER_DEFAULTS } from '../router/types';
import type { ShapeRegistry } from '../shapes/registry';
import { roundPx } from '../text/rules';
import { type BusRun, busRuns, onBusRun } from './bus';
import { besideBorder, FRAME_CLEARANCE } from './frames';
import { routingOf } from './routing-of';

/** How a stretch was slid: on the line `from` (y for a horizontal one,
 *  x for a vertical one) between `lo` and `hi`, to `to`. */
export interface Slide {
  horizontal: boolean;
  from: number;
  to: number;
  lo: number;
  hi: number;
}

/** What the pass needs to know about the drawing. */
export interface ClearInput {
  /** The routes, changed in place. Only those in `orthogonal` are slid. */
  paths: EdgePath[];
  orthogonal: ReadonlySet<Id>;
  /** The drawn frames. */
  frames: readonly Rect[];
  /** Every node's box, by id. */
  nodes: ReadonlyMap<Id, Rect>;
  /** Each edge's two ends. */
  ends: ReadonlyMap<Id, readonly [Id, Id]>;
  /** The box of every group an edge may end on, drawn or not. */
  groups: ReadonlyMap<Id, Rect>;
  /** Whether end 0 (from) or 1 (to) of an edge may sit at `p`: on its
   *  node's outline, where no port fixes it. Absent: ends never move. */
  endAt?: (edge: Id, end: 0 | 1, p: Point) => boolean;
  /** Where lines run on a bus, by edge id (`busRuns`): a stretch on a
   *  shared run slides with its kin there, or not at all. */
  runs?: ReadonlyMap<Id, readonly BusRun[]>;
}

/** Room kept from another edge's line running the same way, and the step
 *  between the places a stretch may be slid to. */
const SPACING = ROUTER_DEFAULTS.spacing;
/** How many places on each side of a border a stretch may be slid to. */
const STEPS = 4;
/** The most stretches slid together as one bundle. */
const BUNDLE = 4;
/** The least length left to a stretch between two bends. */
const CORNER = 16;
/** The least run left at each end, from and to. */
const RUNS = [12, 22] as const;

type Seg = readonly [Point, Point];

function through(a: Point, b: Point, r: Rect): boolean {
  return (
    Math.min(a.x, b.x) < r.x + r.w - 0.5 &&
    Math.max(a.x, b.x) > r.x + 0.5 &&
    Math.min(a.y, b.y) < r.y + r.h - 0.5 &&
    Math.max(a.y, b.y) > r.y + 0.5
  );
}

/** Whether a horizontal and a vertical segment cross away from their
 *  ends. */
function cross(s: Seg, t: Seg): boolean {
  const [h, v] = s[0].y === s[1].y ? [s, t] : [t, s];
  if (h[0].y !== h[1].y || v[0].x !== v[1].x) return false;
  const x = v[0].x;
  const y = h[0].y;
  return (
    x > Math.min(h[0].x, h[1].x) + 0.5 &&
    x < Math.max(h[0].x, h[1].x) - 0.5 &&
    y > Math.min(v[0].y, v[1].y) + 0.5 &&
    y < Math.max(v[0].y, v[1].y) - 0.5
  );
}

/** How many frame borders a segment passes through. */
function borders(s: Seg, frames: readonly Rect[]): number {
  let n = 0;
  for (const f of frames)
    for (const [u, lo, hi, a, b] of [
      ['x', f.x, f.x + f.w, f.y, f.y + f.h],
      ['y', f.y, f.y + f.h, f.x, f.x + f.w],
    ] as const) {
      const v = u === 'x' ? 'y' : 'x';
      const p = Math.min(s[0][u], s[1][u]);
      const q = Math.max(s[0][u], s[1][u]);
      const c = s[0][v];
      if (s[0][v] !== s[1][v] || c <= a || c >= b) continue;
      if (p < lo && q > lo) n++;
      if (p < hi && q > hi) n++;
    }
  return n;
}

/** What the pass changed: the stretches slid, by edge, and the edges whose
 *  route lost a step along a frame (their label slots no longer hold). */
export interface Cleared {
  slides: Map<Id, Slide[]>;
  reshaped: Set<Id>;
}

/** Slides every stretch that runs along a frame border clear of it, where
 *  nothing else changes. */
export function clearOfFrames(input: ClearInput): Cleared {
  const { paths, frames } = input;
  const out = new Map<Id, Slide[]>();
  const reshaped = new Set<Id>();
  if (frames.length === 0) return { slides: out, reshaped };
  for (const path of paths) {
    if (!input.orthogonal.has(path.id)) continue;
    if (shortcut(input, path, 0)) reshaped.add(path.id);
    if (shortcut(input, path, 1)) reshaped.add(path.id);
    for (let i = 0; i + 1 < path.points.length; i++) {
      const a = path.points[i] as Point;
      const b = path.points[i + 1] as Point;
      const horizontal = a.y === b.y && a.x !== b.x;
      if (!horizontal && !(a.x === b.x && a.y !== b.y)) continue;
      const c = horizontal ? 'y' : 'x';
      const at = a[c];
      const f = frames.find(r => besideBorder(a, b, r));
      if (!f) continue;
      const lines = horizontal ? [f.y, f.y + f.h] : [f.x, f.x + f.w];
      const line = lines.reduce((u, v) =>
        Math.abs(at - v) < Math.abs(at - u) ? v : u
      );
      // The clearance on either side, then a channel or a few further
      // out, nearest first.
      const targets: number[] = [];
      for (let k = 0; k < STEPS; k++)
        for (const side of [-1, 1])
          targets.push(line + side * (FRAME_CLEARANCE + k * SPACING));
      targets.sort((u, v) => Math.abs(u - at) - Math.abs(v - at) || u - v);
      for (const target of targets)
        if (slide(input, path, i, c, roundPx(target) - at + 0, out)) break;
    }
  }
  return { slides: out, reshaped };
}

/** Whether an end of an edge may sit at `p`: on its frame's border away
 *  from the corners, or where `endAt` allows for a node. */
function endMay(input: ClearInput, edge: Id, end: 0 | 1, p: Point): boolean {
  const id = input.ends.get(edge)?.[end];
  if (id === undefined) return false;
  const f = input.groups.get(id);
  if (!f) return input.endAt?.(edge, end, p) ?? false;
  const onX = near(p.x, f.x) || near(p.x, f.x + f.w);
  const onY = near(p.y, f.y) || near(p.y, f.y + f.h);
  return (
    (onX && p.y > f.y + CORNER && p.y < f.y + f.h - CORNER) ||
    (onY && p.x > f.x + CORNER && p.x < f.x + f.w - CORNER)
  );
}

/**
 * A route that leaves a frame and turns at once to run along its border
 * (a step in, then down beside it) leaves from further along instead:
 * the step and the run are dropped and the end moves to where the run
 * ended, square to the border, when that crosses nothing new.
 */
function shortcut(input: ClearInput, path: EdgePath, end: 0 | 1): boolean {
  const id = input.ends.get(path.id)?.[end];
  const f = id === undefined ? undefined : input.groups.get(id);
  if (!f || path.points.length < 3) return false;
  const pts = end === 0 ? [...path.points] : [...path.points].reverse();
  const [p0, p1, p2] = pts as [Point, Point, Point];
  const side = near(p0.x, f.x) || near(p0.x, f.x + f.w) ? 'x' : 'y';
  const along = side === 'x' ? 'y' : 'x';
  // A short step square to the border, then a run beside it.
  if (
    !near(p1[along], p0[along]) ||
    Math.abs(p1[side] - p0[side]) >= FRAME_CLEARANCE ||
    !near(p2[side], p1[side])
  )
    return false;
  const start = { ...p2, [side]: p0[side] };
  const next = [start, ...pts.slice(2)];
  // No point left in line with its neighbours.
  for (let k = next.length - 2; k > 0; k--) {
    const a = next[k - 1] as Point;
    const b = next[k] as Point;
    const c = next[k + 1] as Point;
    if (
      (near(a.x, b.x) && near(b.x, c.x)) ||
      (near(a.y, b.y) && near(b.y, c.y))
    )
      next.splice(k, 1);
  }
  if (!endMay(input, path.id, end, start)) return false;
  const others: Seg[] = [];
  for (const q of input.paths)
    if (q !== path)
      for (let k = 1; k < q.points.length; k++)
        others.push([q.points[k - 1] as Point, q.points[k] as Point]);
  const count = (list: Point[]) => {
    let crossing = 0;
    let border = 0;
    let through = 0;
    for (let k = 1; k < list.length; k++) {
      const seg: Seg = [list[k - 1] as Point, list[k] as Point];
      border += borders(seg, input.frames);
      for (const t of others) if (cross(seg, t)) crossing++;
      for (const [n, r] of input.nodes)
        if (!input.ends.get(path.id)?.includes(n) && throughBox(seg, r))
          through++;
    }
    return [crossing, border, through] as const;
  };
  const now = count(next);
  const was = count(pts);
  if (now[0] > was[0] || now[1] > was[1] || now[2] > was[2]) return false;
  const label = end === 0 ? 'fromLabel' : 'toLabel';
  const l = path[label];
  if (l)
    path[label] = { ...l, x: l.x + start.x - p0.x, y: l.y + start.y - p0.y };
  path.points = end === 0 ? next : next.reverse();
  return true;
}

function near(a: number, b: number): boolean {
  return Math.abs(a - b) < 0.02;
}

function throughBox(s: Seg, r: Rect): boolean {
  return through(s[0], s[1], r);
}

interface Member {
  path: EdgePath;
  i: number;
}

/** Slides stretch i of `path` by `d`, with the stretches of other routes
 *  running beside it in the way, which move with it as a bundle, when
 *  every rule holds for each of them. */
function slide(
  input: ClearInput,
  path: EdgePath,
  i: number,
  c: 'x' | 'y',
  d: number,
  out: Map<Id, Slide[]>
): boolean {
  const v = c === 'y' ? 'x' : 'y';
  const group: Member[] = [{ path, i }];
  for (let g = 0; g < group.length && group.length <= BUNDLE; g++) {
    const m = group[g] as Member;
    const p = m.path.points[m.i] as Point;
    const q = m.path.points[m.i + 1] as Point;
    const now = p[c] + d;
    const lo = Math.min(p[v], q[v]);
    const hi = Math.max(p[v], q[v]);
    const mine = input.runs?.get(m.path.id);
    const kin = mine?.filter(r => onBusRun([r], p, q)).map(r => r.bus) ?? [];
    for (const other of input.paths) {
      if (!input.orthogonal.has(other.id) || group.some(x => x.path === other))
        continue;
      const theirs = kin.length ? input.runs?.get(other.id) : undefined;
      for (let k = 1; k + 2 < other.points.length; k++) {
        const s = other.points[k] as Point;
        const t = other.points[k + 1] as Point;
        // A stretch of the same bus on the same line goes with it: a
        // bus's shared run slides whole.
        if (
          theirs &&
          s[c] === p[c] &&
          t[c] === p[c] &&
          theirs.some(r => kin.includes(r.bus) && onBusRun([r], s, t))
        ) {
          group.push({ path: other, i: k });
          continue;
        }
        if (s[c] !== t[c] || Math.abs(s[c] - now) >= SPACING) continue;
        // Only lines on the side it moves towards are in the way.
        if ((s[c] - p[c]) * d <= 0) continue;
        const from = Math.max(lo, Math.min(s[v], t[v]));
        const to = Math.min(hi, Math.max(s[v], t[v]));
        if (to - from > 1) group.push({ path: other, i: k });
      }
    }
  }
  if (group.length > BUNDLE) return false;
  const was = new Map<EdgePath, Point[]>();
  const moved = new Map<EdgePath, Point[]>();
  for (const m of group) {
    const pts = moved.get(m.path) ?? [...m.path.points];
    was.set(m.path, m.path.points);
    pts[m.i] = { ...(pts[m.i] as Point), [c]: (pts[m.i] as Point)[c] + d };
    pts[m.i + 1] = {
      ...(pts[m.i + 1] as Point),
      [c]: (pts[m.i + 1] as Point)[c] + d,
    };
    moved.set(m.path, pts);
  }
  for (const [m, first] of group.entries()) {
    const pts = moved.get(first.path) as Point[];
    const others: Seg[] = [];
    for (const q of input.paths) {
      if (q === first.path) continue;
      const qp = moved.get(q) ?? q.points;
      for (let k = 1; k < qp.length; k++)
        others.push([qp[k - 1] as Point, qp[k] as Point]);
    }
    const ends = new Set<Id>(input.ends.get(first.path.id) ?? []);
    const old = was.get(first.path) as Point[];
    if (
      !fits(first.path.id, pts, old, first.i, c, ends, others, input, m === 0)
    )
      return false;
  }
  for (const m of group) {
    const old = was.get(m.path) as Point[];
    const a = old[m.i] as Point;
    const b = old[m.i + 1] as Point;
    const list = out.get(m.path.id) ?? [];
    list.push({
      horizontal: c === 'y',
      from: a[c],
      to: a[c] + d,
      lo: Math.min(a[v], b[v]),
      hi: Math.max(a[v], b[v]),
    });
    out.set(m.path.id, list);
  }
  for (const m of group) {
    // An end label goes with the end it sits by.
    const n = m.path.points.length;
    for (const [k, end] of [
      ['fromLabel', m.i === 0],
      ['toLabel', m.i + 2 === n],
    ] as const) {
      const l = m.path[k];
      if (end && l) m.path[k] = { ...l, [c]: l[c] + d };
    }
  }
  for (const [p, pts] of moved) p.points = pts;
  return true;
}

/** Whether the route with stretch i slid to `to` keeps to every rule. */
function fits(
  id: Id,
  moved: Point[],
  was: Point[],
  i: number,
  c: 'x' | 'y',
  own: ReadonlySet<Id>,
  others: readonly Seg[],
  input: ClearInput,
  first: boolean
): boolean {
  const to = (moved[i] as Point)[c];
  const n = moved.length;
  // The stretches either side keep their direction and their length.
  const sides: [number, number][] = [];
  if (i > 0) sides.push([i - 1, i - 1 === 0 ? RUNS[0] : CORNER]);
  if (i + 2 < n) sides.push([i + 1, i + 2 === n - 1 ? RUNS[1] : CORNER]);
  // An end that moves stays on its node or frame.
  if (i === 0 && !endMay(input, id, 0, moved[0] as Point)) return false;
  if (i + 2 === n && !endMay(input, id, 1, moved[n - 1] as Point)) return false;
  for (const [k, run] of sides) {
    const p = moved[k] as Point;
    const q = moved[k + 1] as Point;
    const oldLen = Math.abs((was[k + 1] as Point)[c] - (was[k] as Point)[c]);
    const len = Math.abs(q[c] - p[c]);
    const turned =
      q[c] - p[c] > 0 !== (was[k + 1] as Point)[c] - (was[k] as Point)[c] > 0;
    const least = Math.min(oldLen, run);
    if (turned || len < least) return false;
  }
  const segs: Seg[] = [];
  const old: Seg[] = [];
  for (let k = Math.max(0, i - 1); k <= Math.min(n - 2, i + 1); k++) {
    segs.push([moved[k] as Point, moved[k + 1] as Point]);
    old.push([was[k] as Point, was[k + 1] as Point]);
  }
  const s: Seg = [moved[i] as Point, moved[i + 1] as Point];
  // Fewer stretches along a border than before, counting the two beside.
  const beside = (list: Seg[]) => {
    let n = 0;
    for (const t of list)
      for (const f of input.frames) if (besideBorder(t[0], t[1], f)) n++;
    return n;
  };
  // The stretch slid off a border must leave it; one carried along with it
  // must not come to one.
  if (first ? beside(segs) >= beside(old) : beside(segs) > beside(old))
    return false;
  if (first && input.frames.some(f => besideBorder(s[0], s[1], f)))
    return false;
  for (const [id, r] of input.nodes)
    if (!own.has(id) && segs.some(t => through(t[0], t[1], r))) return false;
  let crossNow = 0;
  let crossWas = 0;
  let bordersNow = 0;
  let bordersWas = 0;
  for (let k = 0; k < segs.length; k++) {
    bordersNow += borders(segs[k] as Seg, input.frames);
    bordersWas += borders(old[k] as Seg, input.frames);
    for (const t of others) {
      if (cross(segs[k] as Seg, t)) crossNow++;
      if (cross(old[k] as Seg, t)) crossWas++;
    }
  }
  if (crossNow > crossWas || bordersNow > bordersWas) return false;
  // Not onto another edge's line.
  const v = c === 'y' ? 'x' : 'y';
  const lo = Math.min(s[0][v], s[1][v]);
  const hi = Math.max(s[0][v], s[1][v]);
  for (const t of others) {
    if (t[0][c] !== t[1][c] || Math.abs(t[0][c] - to) >= SPACING) continue;
    const p = Math.max(lo, Math.min(t[0][v], t[1][v]));
    const q = Math.min(hi, Math.max(t[0][v], t[1][v]));
    if (q - p > 1) return false;
  }
  return true;
}

/** `clearOfFrames` over a document's drawing: its orthogonal edges, slid
 *  clear of its drawn frames round its nodes. `groups` are the boxes of
 *  every group an edge may end on; `onOutline` says whether a point is on
 *  a node's outline, so an end may slide along a straight side, and an end
 *  a port fixes never moves. With `only`, just those edges are slid, and
 *  of them none that shares a bus run with an edge outside it, so every
 *  other path is left exactly as it is. */
export function clearDocOfFrames(
  doc: DiagramDoc,
  g: {
    nodes: readonly NodeBox[];
    groups: readonly Rect[];
    edges: EdgePath[];
  },
  groups: readonly GroupBox[],
  shapes: ShapeRegistry,
  onOutline?: (node: Id, p: Point) => boolean,
  only?: ReadonlySet<Id>
): Cleared {
  const orthogonal = new Set<Id>();
  const ends = new Map<Id, readonly [Id, Id]>();
  const byId = new Map<Id, DiagramEdge>();
  for (const e of doc.edges) {
    ends.set(e.id, [e.from, e.to]);
    byId.set(e.id, e);
    if (routingOf(doc, e) === 'orthogonal' && (!only || only.has(e.id)))
      orthogonal.add(e.id);
  }
  const runs = busRuns(doc, g, shapes);
  if (only && runs.size > 0) {
    // A bus's shared run slides whole or not at all, so a bus with a
    // member left as it is keeps all its members where they are.
    const held = new Set<string>();
    for (const [id, list] of runs)
      if (!orthogonal.has(id)) for (const r of list) held.add(r.bus);
    for (const [id, list] of runs)
      if (list.some(r => held.has(r.bus))) orthogonal.delete(id);
  }
  return clearOfFrames({
    paths: g.edges,
    orthogonal,
    ...(runs.size > 0 ? { runs } : {}),
    frames: g.groups,
    // A turned node is kept clear of by the box it is drawn in.
    nodes: new Map(g.nodes.map(n => [n.id, withBounds(n)])),
    ends,
    groups: new Map(groups.map(b => [b.id, b])),
    ...(onOutline
      ? {
          endAt: (edge: Id, end: 0 | 1, p: Point) => {
            const e = byId.get(edge);
            if (!e || (end === 0 ? e.fromPort : e.toPort) !== undefined)
              return false;
            return onOutline(end === 0 ? e.from : e.to, p);
          },
        }
      : {}),
  });
}
