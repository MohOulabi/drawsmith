/* How readable a set of routes is, and which of two to keep.

   Layered layout can draw a fresh diagram with ELK's own routes or with
   the edge router's over ELK's boxes. Neither wins everywhere: the router
   draws far more edges straight, ELK crosses less and leaves room for its
   labels. So both are counted the same way and the better is kept.

   The counts are compared in this order, worst harm to reading first, and
   the first that differs decides:

   1. Edges through a node that is not one of their ends. A line through a
      box reads as an edge into it. Neither way should ever do this.
   2. Labels that overlap a node or another label: text that cannot be
      read.
   3. Crossings between edges: the reader has to follow a line through
      another, and may take the wrong branch.
   4. Middle labels sitting on another edge's line: the text reads as the
      other edge's.
   5. Bends: every corner is a turn the eye must follow.
   6. Edges running along a frame's border, closer to it than the
      router's clearance: the line merges with the border. Counted once
      for each edge and frame. Both ways are slid off borders where that
      changes nothing else (`clear-frames.ts`), so what is left is mostly
      forced by where the layout put an end; a run left there costs less
      to read than corners added elsewhere.
   7. Edges that are not one straight segment: a straight edge is read at
      a glance (more straight edges wins).

   When every count is the same, ELK's routes are kept: they cost nothing
   more. Everything is counted on rounded geometry with whole numbers, so
   the choice is the same in every engine. */

import { withBounds } from '../geometry/angle';
import { overlaps } from '../geometry/rect';
import type { EdgePath, NodeBox, Rect } from '../geometry/types';
import { backdropIds } from '../model/backdrop';
import type { DiagramDoc, DiagramEdge, Point } from '../model/types';
import { besideBorder } from './frames';
import { routingOf } from './input';

/** What the score counts, worst first. Only orthogonal edges count for
 *  nodes crossed, bends and straight edges: straight and curved ones are
 *  drawn the same either way.
 *  @internal */
export interface RouteScore {
  throughNodes: number;
  labelOverlaps: number;
  /** Edge and frame pairs where the edge runs along a border of the
   *  frame, nearer than `FRAME_CLEARANCE`, for more than a unit. */
  nearFrames: number;
  crossings: number;
  labelsOnLines: number;
  bends: number;
  /** Orthogonal edges that are not one straight segment. */
  notStraight: number;
}

/** The order the counts are compared in; see the top of this file.
 *  @internal */
export const SCORE_ORDER: readonly (keyof RouteScore)[] = [
  'throughNodes',
  'labelOverlaps',
  'crossings',
  'labelsOnLines',
  'bends',
  'nearFrames',
  'notStraight',
];

/** Room for rounding to 0.01. */
const SLACK = 0.02;

/** The parts of a geometry the score reads.
 *  @internal */
export interface ScoredGeometry {
  nodes: readonly NodeBox[];
  edges: readonly EdgePath[];
  /** The frames drawn. Absent: none. */
  groups?: readonly Rect[];
}

/** Whether the segment from a to b runs through the inside of r, by more
 *  than `tol`. */
function through(a: Point, b: Point, r: Rect, tol: number): boolean {
  return (
    Math.min(a.x, b.x) < r.x + r.w - tol &&
    Math.max(a.x, b.x) > r.x + tol &&
    Math.min(a.y, b.y) < r.y + r.h - tol &&
    Math.max(a.y, b.y) > r.y + tol
  );
}

interface Run {
  edge: string;
  /** The fixed coordinate, and the span along the other axis. */
  at: number;
  lo: number;
  hi: number;
}

/** Proper crossings between a horizontal segment and a vertical one of
 *  two different edges, away from both segments' ends. */
function crossings(edges: readonly EdgePath[]): number {
  const h: Run[] = [];
  const v: Run[] = [];
  for (const e of edges)
    for (let i = 1; i < e.points.length; i++) {
      const a = e.points[i - 1] as Point;
      const b = e.points[i] as Point;
      if (Math.abs(a.y - b.y) <= SLACK && Math.abs(a.x - b.x) > SLACK)
        h.push({
          edge: e.id,
          at: a.y,
          lo: Math.min(a.x, b.x),
          hi: Math.max(a.x, b.x),
        });
      else if (Math.abs(a.x - b.x) <= SLACK && Math.abs(a.y - b.y) > SLACK)
        v.push({
          edge: e.id,
          at: a.x,
          lo: Math.min(a.y, b.y),
          hi: Math.max(a.y, b.y),
        });
    }
  // Vertical runs sorted by x, so each horizontal one looks only at those
  // within its span.
  v.sort((p, q) => p.at - q.at);
  let n = 0;
  for (const s of h) {
    let lo = 0;
    let hi = v.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((v[mid] as Run).at <= s.lo + 0.5) lo = mid + 1;
      else hi = mid;
    }
    for (let i = lo; i < v.length; i++) {
      const t = v[i] as Run;
      if (t.at >= s.hi - 0.5) break;
      if (t.edge !== s.edge && s.at > t.lo + 0.5 && s.at < t.hi - 0.5) n++;
    }
  }
  return n;
}

/** The score of one set of routes for `doc`.
 *  @internal */
export function scoreRoutes(doc: DiagramDoc, g: ScoredGeometry): RouteScore {
  const byId = new Map<string, DiagramEdge>(doc.edges.map(e => [e.id, e]));
  // Lines and labels may lie on a backdrop: it is never counted against
  // them.
  const backdrops = backdropIds(doc);
  // A turned node is counted by the box it is drawn in.
  const nodes = (
    backdrops.size === 0 ? g.nodes : g.nodes.filter(n => !backdrops.has(n.id))
  ).map(withBounds);
  const nodeById = new Map(nodes.map(n => [n.id, n]));
  let throughNodes = 0;
  let nearFrames = 0;
  let bends = 0;
  let notStraight = 0;
  for (const p of g.edges) {
    const e = byId.get(p.id);
    if (!e || routingOf(doc, e) !== 'orthogonal') continue;
    bends += Math.max(0, p.points.length - 2);
    if (p.points.length > 2) notStraight++;
    for (const f of g.groups ?? [])
      for (let i = 1; i < p.points.length; i++)
        if (besideBorder(p.points[i - 1] as Point, p.points[i] as Point, f)) {
          nearFrames++;
          break;
        }
    for (const n of nodes) {
      if (n.id === e.from || n.id === e.to) continue;
      for (let i = 1; i < p.points.length; i++)
        if (through(p.points[i - 1] as Point, p.points[i] as Point, n, 0.5)) {
          throughNodes++;
          break;
        }
    }
  }
  const labels: Rect[] = [];
  for (const p of g.edges)
    for (const k of ['label', 'fromLabel', 'toLabel'] as const) {
      const l = p[k];
      if (l) labels.push(l);
    }
  let labelOverlaps = 0;
  for (let i = 0; i < labels.length; i++) {
    const l = labels[i] as Rect;
    for (const n of nodeById.values())
      if (overlaps(l, n, -SLACK)) labelOverlaps++;
    for (let j = i + 1; j < labels.length; j++)
      if (overlaps(l, labels[j] as Rect, -SLACK)) labelOverlaps++;
  }
  let labelsOnLines = 0;
  for (const p of g.edges) {
    const l = p.label;
    if (!l) continue;
    for (const q of g.edges) {
      if (q.id === p.id) continue;
      let hit = false;
      for (let i = 1; i < q.points.length && !hit; i++)
        hit = through(q.points[i - 1] as Point, q.points[i] as Point, l, 0.5);
      if (hit) labelsOnLines++;
    }
  }
  return {
    throughNodes,
    labelOverlaps,
    nearFrames,
    crossings: crossings(g.edges),
    labelsOnLines,
    bends,
    notStraight,
  };
}

/** Which of two scores reads better: negative when `a` does, positive
 *  when `b` does, 0 when they tie.
 *  @internal */
export function compareScores(a: RouteScore, b: RouteScore): number {
  for (const k of SCORE_ORDER) if (a[k] !== b[k]) return a[k] - b[k];
  return 0;
}

/** Which routes to keep for `doc`: the router's only when they read
 *  strictly better than ELK's by the order above.
 *  @internal */
export function chooseRoutes(
  doc: DiagramDoc,
  elk: ScoredGeometry,
  router: ScoredGeometry
): 'elk' | 'router' {
  return compareScores(scoreRoutes(doc, router), scoreRoutes(doc, elk)) < 0
    ? 'router'
    : 'elk';
}
