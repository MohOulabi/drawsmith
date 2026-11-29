/* Checks on routed geometry, for tests: what the router promises on top of
   what any layout must hold (see layout/test-checks.ts). Each returns a
   list of problems, empty when all is well. Only orthogonal edges are
   checked: straight and curved ones keep the plain line, which may cross
   nodes. */

import { withBounds } from '../geometry/angle';
import type { EdgePath, Geometry, Rect } from '../geometry/types';
import type { DiagramDoc, DiagramEdge, Id, Point } from '../model/types';
import { closeParallels, crowdedEnds } from '../router/test-checks';
import { type EdgeRequest, ROUTER_DEFAULTS } from '../router/types';
import { DEFAULT_STROKE, headsOf } from '../shapes/heads';
import { shapeRegistry } from '../shapes/registry';
import { type BusRun, busesOf, busRuns, onBusRun } from './bus';
import { headRun } from './ends';
import { routingOf } from './input';

/** Rounding to 0.01 can move a point by up to half of that. */
const SLACK = 0.02;

/** The doc's orthogonal edges that were drawn, with their paths. */
function orthogonal(doc: DiagramDoc, g: Geometry): [DiagramEdge, EdgePath][] {
  const byId = new Map(doc.edges.map(e => [e.id, e]));
  const out: [DiagramEdge, EdgePath][] = [];
  for (const p of g.edges) {
    const e = byId.get(p.id);
    if (e && routingOf(doc, e) === 'orthogonal') out.push([e, p]);
  }
  return out;
}

function through(a: Point, b: Point, r: Rect, tol: number): boolean {
  return (
    Math.min(a.x, b.x) < r.x + r.w - tol &&
    Math.max(a.x, b.x) > r.x + tol &&
    Math.min(a.y, b.y) < r.y + r.h - tol &&
    Math.max(a.y, b.y) > r.y + tol
  );
}

/** Orthogonal edges that run through a node that is not one of their
 *  ends, by half a unit or more. */
export function edgesThroughNodes(doc: DiagramDoc, g: Geometry): string[] {
  const out: string[] = [];
  for (const [e, p] of orthogonal(doc, g))
    for (const n of g.nodes.map(withBounds)) {
      if (n.id === e.from || n.id === e.to) continue;
      for (let i = 1; i < p.points.length; i++)
        if (through(p.points[i - 1] as Point, p.points[i] as Point, n, 0.5)) {
          out.push(`edge ${e.id} runs through node ${n.id}`);
          break;
        }
    }
  return out;
}

/** Orthogonal segments that are not horizontal or vertical. */
export function slantedEdges(doc: DiagramDoc, g: Geometry): string[] {
  const out: string[] = [];
  for (const [e, p] of orthogonal(doc, g))
    for (let i = 1; i < p.points.length; i++) {
      const a = p.points[i - 1] as Point;
      const b = p.points[i] as Point;
      if (Math.abs(a.x - b.x) > SLACK && Math.abs(a.y - b.y) > SLACK) {
        out.push(`edge ${e.id} has a slanted segment`);
        break;
      }
    }
  return out;
}

interface Seg {
  edge: Id;
  /** The fixed coordinate, and the span along the other axis. */
  at: number;
  lo: number;
  hi: number;
  horizontal: boolean;
}

/** Whether the stretch from `a` to `b` lies on a bus run of each of two
 *  lines, of one bus. */
function onOneBus(
  mine: readonly BusRun[] | undefined,
  theirs: readonly BusRun[] | undefined,
  a: Point,
  b: Point
): boolean {
  if (!mine || !theirs) return false;
  return mine.some(
    r =>
      onBusRun([r], a, b) &&
      theirs.some(t => t.bus === r.bus && onBusRun([t], a, b))
  );
}

/** Pairs of different edges whose segments lie on top of each other for
 *  more than a unit, ignoring stretches that both edges must share: the
 *  run into one exact port, a run through a shared waypoint, or the
 *  shared run of a bus (`busRuns`). An overlap outside the shared run,
 *  a member rejoining another after it parted included, is reported. */
export function overlappingSegments(doc: DiagramDoc, g: Geometry): string[] {
  const runs = busRuns(doc, g, shapeRegistry());
  const segs: Seg[] = [];
  for (const [e, p] of orthogonal(doc, g))
    for (let i = 1; i < p.points.length; i++) {
      const a = p.points[i - 1] as Point;
      const b = p.points[i] as Point;
      const horizontal = Math.abs(a.y - b.y) <= SLACK;
      if (!horizontal && Math.abs(a.x - b.x) > SLACK) continue;
      segs.push({
        edge: e.id,
        at: horizontal ? a.y : a.x,
        lo: horizontal ? Math.min(a.x, b.x) : Math.min(a.y, b.y),
        hi: horizontal ? Math.max(a.x, b.x) : Math.max(a.y, b.y),
        horizontal,
      });
    }
  const found = new Set<string>();
  for (let i = 0; i < segs.length; i++)
    for (let j = i + 1; j < segs.length; j++) {
      const s = segs[i] as Seg;
      const t = segs[j] as Seg;
      if (s.edge === t.edge || s.horizontal !== t.horizontal) continue;
      if (Math.abs(s.at - t.at) > SLACK) continue;
      const lo = Math.max(s.lo, t.lo);
      const hi = Math.min(s.hi, t.hi);
      if (hi - lo <= 1) continue;
      const at = (v: number): Point =>
        s.horizontal ? { x: v, y: s.at } : { x: s.at, y: v };
      if (onOneBus(runs.get(s.edge), runs.get(t.edge), at(lo), at(hi)))
        continue;
      const [x, y] = s.edge < t.edge ? [s.edge, t.edge] : [t.edge, s.edge];
      found.add(`edges ${x} and ${y} overlap`);
    }
  return [...found];
}

function length(a: Point, b: Point): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

/** Orthogonal edges whose straight run at an end with a head is shorter
 *  than the head needs. Self-loops and ends with a waypoint close by are
 *  left out: their runs are the waypoint's or the loop's. */
export function shortRuns(doc: DiagramDoc, g: Geometry): string[] {
  const out: string[] = [];
  for (const [e, p] of orthogonal(doc, g)) {
    if (e.from === e.to || (e.waypoints?.length ?? 0) > 0) continue;
    const heads = headsOf(e);
    const stroke = e.style?.strokeWidth ?? DEFAULT_STROKE;
    const pts = p.points;
    const n = pts.length;
    if (n < 2) continue;
    const ends: [string, number | undefined, Point, Point][] = [
      ['start', headRun(heads.from, stroke), pts[0] as Point, pts[1] as Point],
      [
        'end',
        headRun(heads.to, stroke),
        pts[n - 1] as Point,
        pts[n - 2] as Point,
      ],
    ];
    for (const [name, run, a, b] of ends) {
      if (run === undefined) continue;
      // A straight edge has one stretch for both ends' heads.
      const need = n === 2 ? 0 : run;
      if (length(a, b) < need - 0.5)
        out.push(
          `edge ${e.id} keeps ${length(a, b).toFixed(2)} at its ${name}, under ${need}`
        );
    }
  }
  return out;
}

/** Middle labels that cover the line of another edge. Given the
 *  document, a stretch of another line that runs on a bus with the
 *  label's own line there is its own line too. */
export function labelsOnOtherLines(g: Geometry, doc?: DiagramDoc): string[] {
  const out: string[] = [];
  const runs = doc ? busRuns(doc, g, shapeRegistry()) : new Map<Id, BusRun[]>();
  for (const p of g.edges) {
    const l = p.label;
    if (!l) continue;
    for (const q of g.edges) {
      if (q.id === p.id) continue;
      for (let i = 1; i < q.points.length; i++)
        if (
          through(q.points[i - 1] as Point, q.points[i] as Point, l, 0.5) &&
          !onOneBus(
            runs.get(p.id),
            runs.get(q.id),
            q.points[i - 1] as Point,
            q.points[i] as Point
          )
        ) {
          out.push(`label of ${p.id} covers edge ${q.id}`);
          break;
        }
    }
  }
  return out;
}

/** How far the middle of an edge's label is from its line; 0 for an edge
 *  with no middle label. */
export function labelOffLine(p: EdgePath): number {
  const l = p.label;
  if (!l) return 0;
  const c = { x: l.x + l.w / 2, y: l.y + l.h / 2 };
  let best = Number.POSITIVE_INFINITY;
  for (let i = 1; i < p.points.length; i++) {
    const a = p.points[i - 1] as Point;
    const b = p.points[i] as Point;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = dx * dx + dy * dy;
    const t =
      len === 0
        ? 0
        : Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.y - a.y) * dy) / len));
    best = Math.min(best, Math.hypot(c.x - a.x - t * dx, c.y - a.y - t * dy));
  }
  return best;
}

/** Middle labels whose middle is further than `tol` from their line. */
export function labelsOffLines(g: Geometry, tol = 0.5): string[] {
  return g.edges
    .filter(p => labelOffLine(p) > tol)
    .map(p => `label of ${p.id} is ${labelOffLine(p).toFixed(1)} off its line`);
}

/** The router's spacing between parallel lines, as routing leaves it. */
const SPACING = ROUTER_DEFAULTS.spacing;

/** Pairs of different orthogonal edges with stretches that run beside each
 *  other nearer than the spacing, but not on one line (see
 *  `closeParallels` in the router's checks). */
export function closeLines(doc: DiagramDoc, g: Geometry): string[] {
  const routes = orthogonal(doc, g).map(([e, p]) => ({
    id: e.id,
    points: p.points,
  }));
  return closeParallels(routes, SPACING).map(
    c => `edges ${c.a} and ${c.b} run ${c.gap} apart for ${c.length.toFixed(0)}`
  );
}

const SIDE_NAMES = new Set(['top', 'right', 'bottom', 'left']);

/** Ends of different orthogonal edges on one side of one box nearer than
 *  the spacing, where the side had room for them all (see `crowdedEnds`
 *  in the router's checks). The boxes are read without their outlines, an
 *  end at a named port of its shape is left out, and the ends of one bus
 *  at one point are one end. */
export function crowdedSides(doc: DiagramDoc, g: Geometry): string[] {
  const pairs = orthogonal(doc, g);
  const port = (p: string | undefined): boolean =>
    p !== undefined && !SIDE_NAMES.has(p);
  const buses = busesOf(doc, shapeRegistry());
  const edges: EdgeRequest[] = pairs.map(([e]) => {
    const bus = buses.get(e.id);
    return {
      id: e.id,
      from: {
        id: e.from,
        ...(port(e.fromPort) && { port: { x: 0, y: 0 } }),
        ...(bus?.from !== undefined && { bus: bus.from }),
      },
      to: {
        id: e.to,
        ...(port(e.toPort) && { port: { x: 0, y: 0 } }),
        ...(bus?.to !== undefined && { bus: bus.to }),
      },
    };
  });
  const routes = pairs.map(([e, p]) => ({ id: e.id, points: p.points }));
  return crowdedEnds(
    { obstacles: g.nodes.map(withBounds), frames: g.groups, edges },
    routes,
    SPACING
  ).map(c => `${c.box} ${c.side}: ends of ${c.a} and ${c.b} ${c.gap} apart`);
}

/** Every routing problem in `g`. */
export function routingProblems(doc: DiagramDoc, g: Geometry): string[] {
  return [
    ...edgesThroughNodes(doc, g),
    ...slantedEdges(doc, g),
    ...overlappingSegments(doc, g),
    ...shortRuns(doc, g),
  ];
}
