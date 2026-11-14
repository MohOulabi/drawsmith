/* The plain line between two boxes, for the edges the router does not
   route: `straight` and `curved` edges, which the scene draws through
   these points as a polyline or a curve, and the stray flow edges of a
   sequence diagram. A straight segment when the boxes face each other,
   else the simplest orthogonal line that leaves square from one side and
   arrives square on the other, with a straight run at each end long enough
   for a corner and an arrowhead where the boxes leave room for one. It
   leaves and arrives at the middle of a side, at a fixed end's point
   (`fixedEnd`) or at the port the edge names, and does not avoid other
   nodes. The ends of plain lines on one named side with no place are
   placed by `plainPlaces`, as the router places its own: the ends of one
   bus at one point, the others spread about the middle with
   `sharedPlaces`. */

import type { EdgeLabelSizes, EdgePath, Rect } from '../geometry/types';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramNode,
  Id,
  Point,
  Side,
} from '../model/types';
import type { ShapeRegistry } from '../shapes/registry';
import { busesOf } from './bus';
import { clipEnds, type OutlineOf } from './clip-ends';
import { placeEndLabels } from './end-labels';
import { type EndPoint, fixedEnd, sharedPlaces, sideHit } from './end-point';
import {
  anchorOf,
  CORNER_RADIUS,
  DEFAULT_STROKE,
  headsOf,
  headWidth,
  isSide,
} from './ends';

/** A fixed end: a point on the box's outline and the side it leaves by. */
export interface RouteAnchor {
  x: number;
  y: number;
  side?: Side;
}

/** How a route is drawn. */
export interface RouteOptions {
  /** Where the edge leaves `from`. Absent: the middle of a facing side. */
  fromAnchor?: RouteAnchor;
  /** Where the edge arrives at `to`. Absent: the middle of a facing side. */
  toAnchor?: RouteAnchor;
  /** Points the line must pass through, in order. */
  waypoints?: readonly Point[];
  /** For boxes that do not face each other: leave vertically (true) or
   *  horizontally (false). Follows the document's direction. */
  vertical: boolean;
  /** The side a self-loop bows out to. */
  loopSide?: 'left' | 'right';
}

/** How far a self-loop bows out from its node. */
const LOOP_REACH = 24;

/** The route from `from` to `to`: both ends and every corner. */
export function simpleRoute(from: Rect, to: Rect, o: RouteOptions): Point[] {
  if (from === to || sameRect(from, to)) return selfLoop(from, o.loopSide);
  if (o.waypoints && o.waypoints.length > 0) {
    const first = o.waypoints[0] as Point;
    const last = o.waypoints[o.waypoints.length - 1] as Point;
    return [
      o.fromAnchor ?? towards(from, first),
      ...o.waypoints.map(p => ({ x: p.x, y: p.y })),
      o.toAnchor ?? towards(to, last),
    ];
  }
  const a = o.fromAnchor;
  const b = o.toAnchor;
  if (!a && !b) return between(from, to, o.vertical);
  return connect(
    a ? [withSide(a, from)] : facing(from, to, o.vertical),
    b ? [withSide(b, to)] : facing(to, from, o.vertical),
    from,
    to
  );
}

function sameRect(a: Rect, b: Rect): boolean {
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

function selfLoop(r: Rect, side: 'left' | 'right' = 'right'): Point[] {
  const x = side === 'right' ? r.x + r.w : r.x;
  const out = side === 'right' ? x + LOOP_REACH : x - LOOP_REACH;
  const y1 = r.y + r.h / 4;
  const y2 = r.y + (r.h * 3) / 4;
  return [
    { x, y: y1 },
    { x: out, y: y1 },
    { x: out, y: y2 },
    { x, y: y2 },
  ];
}

/** The middle of the side of `r` that faces `p`. */
function towards(r: Rect, p: Point): Point {
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  const dx = (p.x - cx) / Math.max(r.w, 1);
  const dy = (p.y - cy) / Math.max(r.h, 1);
  if (Math.abs(dx) >= Math.abs(dy))
    return { x: dx >= 0 ? r.x + r.w : r.x, y: cy };
  return { x: cx, y: dy >= 0 ? r.y + r.h : r.y };
}

/** Between two boxes with no fixed ends. */
function between(a: Rect, b: Rect, vertical: boolean): Point[] {
  const xLo = Math.max(a.x, b.x);
  const xHi = Math.min(a.x + a.w, b.x + b.w);
  const yLo = Math.max(a.y, b.y);
  const yHi = Math.min(a.y + a.h, b.y + b.h);
  const below = b.y + b.h / 2 >= a.y + a.h / 2;
  const right = b.x + b.w / 2 >= a.x + a.w / 2;
  // Overlapping boxes, as with a group and one of its members: from the
  // smaller box's top straight up to the larger one's.
  if (xLo < xHi && yLo < yHi) {
    const x = (xLo + xHi) / 2;
    const inner = a.w * a.h <= b.w * b.h ? a : b;
    const outer = inner === a ? b : a;
    const route = [
      { x, y: inner.y },
      { x, y: outer.y },
    ];
    return inner === a ? route : route.reverse();
  }
  // Facing vertically: a straight vertical segment through the overlap.
  if (xLo < xHi) {
    const x = (xLo + xHi) / 2;
    return below
      ? [
          { x, y: a.y + a.h },
          { x, y: b.y },
        ]
      : [
          { x, y: a.y },
          { x, y: b.y + b.h },
        ];
  }
  if (yLo < yHi) {
    const y = (yLo + yHi) / 2;
    return right
      ? [
          { x: a.x + a.w, y },
          { x: b.x, y },
        ]
      : [
          { x: a.x, y },
          { x: b.x + b.w, y },
        ];
  }
  // Diagonal: leave and arrive on the sides that face each other.
  return connect(facing(a, b, vertical), facing(b, a, vertical), a, b);
}

/** The straight run kept at each end where there is room: a corner of
 *  radius 8 and an arrowhead about 10 long, with a little air. */
const STUB = 22;

const OUT: Record<Side, Point> = {
  top: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
};

interface End extends RouteAnchor {
  side: Side;
}

/** An anchor with the side it leaves by: its own, else the nearest. */
function withSide(p: RouteAnchor, r: Rect): End {
  if (p.side) return { x: p.x, y: p.y, side: p.side };
  const d: [Side, number][] = [
    ['top', Math.abs(p.y - r.y)],
    ['right', Math.abs(r.x + r.w - p.x)],
    ['bottom', Math.abs(r.y + r.h - p.y)],
    ['left', Math.abs(p.x - r.x)],
  ];
  let best = d[0] as [Side, number];
  for (const x of d) if (x[1] < best[1]) best = x;
  return { x: p.x, y: p.y, side: best[0] };
}

/** The middles of the sides of `r` that face `o`, the one along the flow
 *  first. */
function facing(r: Rect, o: Rect, vertical: boolean): End[] {
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  const ocx = o.x + o.w / 2;
  const ocy = o.y + o.h / 2;
  const v: End =
    ocy >= cy
      ? { x: cx, y: r.y + r.h, side: 'bottom' }
      : { x: cx, y: r.y, side: 'top' };
  const h: End =
    ocx >= cx
      ? { x: r.x + r.w, y: cy, side: 'right' }
      : { x: r.x, y: cy, side: 'left' };
  return vertical ? [v, h] : [h, v];
}

function shrink(r: Rect): Rect {
  return { x: r.x + 1, y: r.y + 1, w: r.w - 2, h: r.h - 2 };
}

/** Whether the segment from `a` to `b` runs through the inside of `r`. */
function through(a: Point, b: Point, r: Rect): boolean {
  if (r.w <= 0 || r.h <= 0) return false;
  const x0 = Math.min(a.x, b.x);
  const x1 = Math.max(a.x, b.x);
  const y0 = Math.min(a.y, b.y);
  const y1 = Math.max(a.y, b.y);
  return x0 < r.x + r.w && x1 > r.x && y0 < r.y + r.h && y1 > r.y;
}

/** Drops repeated points and the middle of three in a line. */
function simplify(points: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (last && last.x === p.x && last.y === p.y) continue;
    const prev = out[out.length - 2];
    if (
      last &&
      prev &&
      ((prev.x === last.x && last.x === p.x) ||
        (prev.y === last.y && last.y === p.y))
    )
      out.pop();
    out.push(p);
  }
  return out;
}

function length(points: Point[]): number {
  let d = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as Point;
    const b = points[i] as Point;
    d += Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
  }
  return d;
}

/**
 * The best orthogonal route from one of `starts` to one of `ends`: it
 * leaves each end square to its side, keeps out of both boxes, and among
 * those has the fewest bends, then straight runs at both ends long enough
 * for a corner and a head, then the shortest length.
 */
function connect(starts: End[], ends: End[], from: Rect, to: Rect): Point[] {
  const inFrom = shrink(from);
  const inTo = shrink(to);
  let best: Point[] | undefined;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const s of starts)
    for (const e of ends) {
      const so = OUT[s.side];
      const eo = OUT[e.side];
      const a1 = { x: s.x + so.x * STUB, y: s.y + so.y * STUB };
      const b1 = { x: e.x + eo.x * STUB, y: e.y + eo.y * STUB };
      const mx = (a1.x + b1.x) / 2;
      const my = (a1.y + b1.y) / 2;
      const middles: Point[][] = [
        [{ x: b1.x, y: a1.y }],
        [{ x: a1.x, y: b1.y }],
        [
          { x: mx, y: a1.y },
          { x: mx, y: b1.y },
        ],
        [
          { x: a1.x, y: my },
          { x: b1.x, y: my },
        ],
      ];
      for (const mid of middles) {
        const route = simplify(
          [s, a1, ...mid, b1, e].map(p => ({ x: p.x, y: p.y }))
        );
        if (route.length < 2) continue;
        // Square to its side at both ends, and never back into a box.
        const first = route[1] as Point;
        const last = route[route.length - 2] as Point;
        const outOk =
          (first.x - s.x) * so.x + (first.y - s.y) * so.y > 0 &&
          (first.x - s.x) * so.y - (first.y - s.y) * so.x === 0;
        const inOk =
          (last.x - e.x) * eo.x + (last.y - e.y) * eo.y > 0 &&
          (last.x - e.x) * eo.y - (last.y - e.y) * eo.x === 0;
        if (!outOk || !inOk) continue;
        let blocked = false;
        for (let i = 0; i + 1 < route.length && !blocked; i++) {
          const p = route[i] as Point;
          const q = route[i + 1] as Point;
          if (through(p, q, inFrom) || through(p, q, inTo)) blocked = true;
        }
        if (blocked) continue;
        const firstRun = Math.abs(first.x - s.x) + Math.abs(first.y - s.y);
        const lastRun = Math.abs(last.x - e.x) + Math.abs(last.y - e.y);
        const score =
          (route.length - 2) * 1_000 +
          (lastRun < STUB ? 400 : 0) +
          (firstRun < STUB / 2 ? 200 : 0) +
          length(route);
        if (score < bestScore) {
          bestScore = score;
          best = route;
        }
      }
    }
  if (best) return best;
  // Nothing fits cleanly (boxes overlap): a plain elbow between the first
  // choices.
  const s = starts[0] as End;
  const e = ends[0] as End;
  return simplify([
    { x: s.x, y: s.y },
    { x: e.x, y: s.y },
    { x: e.x, y: e.y },
  ]);
}

/** Where the ends of plain lines on named sides sit, by edge id. */
export type PlainPlaces = Map<Id, { from?: EndPoint; to?: EndPoint }>;

/** The spacing kept between what neighbouring ends draw, as the router
 *  keeps it. */
const SPACING = 8;

/**
 * Where the ends of `edges`, plain lines of `doc`, that name a side of
 * their node with no place sit on it: the ends of one bus (`busesOf`) at
 * one point, and the rows on one side, a bus being one, spread about its
 * middle with `sharedPlaces` in the order of their far ends, as the
 * router spreads its own. A line whose two ends are each alone on facing
 * sides, with middles out of line by less than the smallest step the
 * corners can draw, has both ends give way by half, and is drawn
 * straight. Ends alone on their side are not listed: they sit at its
 * middle.
 */
export function plainPlaces(
  doc: DiagramDoc,
  edges: readonly DiagramEdge[],
  boxes: ReadonlyMap<Id, Rect>,
  nodes: ReadonlyMap<Id, DiagramNode>,
  shapes: ShapeRegistry,
  outlineOf: OutlineOf
): PlainPlaces {
  const buses = busesOf(doc, shapes);
  interface One {
    edge: Id;
    end: 'from' | 'to';
    far: number;
    width: number;
    bus: string | undefined;
  }
  const sides = new Map<string, { id: Id; side: Side; ends: One[] }>();
  for (const e of edges)
    for (const end of ['from', 'to'] as const) {
      const id = end === 'from' ? e.from : e.to;
      const port = end === 'from' ? e.fromPort : e.toPort;
      const at = end === 'from' ? e.fromAt : e.toAt;
      const far = boxes.get(end === 'from' ? e.to : e.from);
      if (!isSide(port) || at !== undefined || !nodes.has(id) || !far) continue;
      if (!boxes.has(id) || e.from === e.to) continue;
      const across = port === 'top' || port === 'bottom';
      const key = `${id}\n${port}`;
      const one: One = {
        edge: e.id,
        end,
        far: across ? far.x + far.w / 2 : far.y + far.h / 2,
        width:
          headWidth(headsOf(e)[end], e.style?.strokeWidth ?? DEFAULT_STROKE) ??
          0,
        bus: buses.get(e.id)?.[end],
      };
      const list = sides.get(key);
      if (list) list.ends.push(one);
      else sides.set(key, { id, side: port, ends: [one] });
    }
  const out: PlainPlaces = new Map();
  const byId = new Map(edges.map(e => [e.id, e]));
  const put = (x: One, p: EndPoint): void => {
    const was = out.get(x.edge) ?? {};
    was[x.end] = p;
    out.set(x.edge, was);
  };
  for (const { id, side, ends } of sides.values()) {
    const box = boxes.get(id) as Rect;
    const across = side === 'top' || side === 'bottom';
    const lo = across ? box.x : box.y;
    const hi = across ? box.x + box.w : box.y + box.h;
    if (ends.length === 1) {
      const x = ends[0] as One;
      const e = byId.get(x.edge) as DiagramEdge;
      const o = x.end === 'from' ? 'to' : 'from';
      const other = o === 'from' ? e.from : e.to;
      const oport = o === 'from' ? e.fromPort : e.toPort;
      const facing: Record<Side, Side> = {
        top: 'bottom',
        bottom: 'top',
        left: 'right',
        right: 'left',
      };
      const theirs = sides.get(`${other}\n${oport}`);
      const ob = boxes.get(other);
      if (oport !== facing[side] || theirs?.ends.length !== 1 || !ob) continue;
      const mid = (lo + hi) / 2;
      const there = across ? ob.x + ob.w / 2 : ob.y + ob.h / 2;
      const d = there - mid;
      if (d !== 0 && Math.abs(d) < 2 * CORNER_RADIUS) {
        const p = sideHit(box, outlineOf(id, box), side, mid + d / 2);
        put(x, { x: p.x, y: p.y, side });
      }
      continue;
    }
    // The ends of one bus are one row, at the mean of their far ends.
    const rows: One[][] = [];
    const byBus = new Map<string, One[]>();
    for (const x of ends) {
      const row = x.bus === undefined ? undefined : byBus.get(x.bus);
      if (row) row.push(x);
      else {
        const fresh = [x];
        if (x.bus !== undefined) byBus.set(x.bus, fresh);
        rows.push(fresh);
      }
    }
    const farOf = (row: One[]): number => {
      let sum = 0;
      for (const x of row) sum += x.far;
      return sum / row.length;
    };
    rows.sort(
      (a, b) =>
        farOf(a) - farOf(b) ||
        ((a[0] as One).edge < (b[0] as One).edge ? -1 : 1)
    );
    const places = sharedPlaces(
      lo,
      hi,
      rows.map(r => Math.max(...r.map(x => x.width))),
      SPACING,
      Math.min(2 * SPACING, (hi - lo) / (rows.length + 1))
    );
    rows.forEach((row, k) => {
      const p = sideHit(box, outlineOf(id, box), side, places[k] as number);
      for (const x of row) put(x, { x: p.x, y: p.y, side });
    });
  }
  return out;
}

/** The plain route and end label boxes of `edge`, or undefined when an end
 *  has no box. Ends on nodes lie on their outlines. End labels keep clear
 *  of `obstacles` (the node boxes) where they can; the middle label is
 *  placed later, once every route is known. `places` gives where its ends
 *  on named sides sit (`plainPlaces`); absent, at their sides' middles. */
export function plainEdge(
  edge: DiagramEdge,
  boxes: ReadonlyMap<Id, Rect>,
  nodes: ReadonlyMap<Id, DiagramNode>,
  shapes: ShapeRegistry,
  vertical: boolean,
  labels: EdgeLabelSizes | undefined,
  obstacles: readonly Rect[],
  outlineOf: OutlineOf,
  places?: PlainPlaces
): EdgePath | undefined {
  const from = boxes.get(edge.from);
  const to = boxes.get(edge.to);
  if (!from || !to) return undefined;
  const fromNode = nodes.get(edge.from);
  const toNode = nodes.get(edge.to);
  const fromOutline = outlineOf(edge.from, from);
  const toOutline = outlineOf(edge.to, to);
  // A fixed end is at its point already, on the outline; a side with no
  // place leaves from its middle, which is clipped onto the outline.
  const placed = places?.get(edge.id);
  const fromFixed =
    placed?.from ??
    fixedEnd(shapes, fromNode, from, edge.fromPort, edge.fromAt, fromOutline);
  const toFixed =
    placed?.to ??
    fixedEnd(shapes, toNode, to, edge.toPort, edge.toAt, toOutline);
  const fromAnchor =
    fromFixed ?? anchorOf(shapes, fromNode, from, edge.fromPort);
  const toAnchor = toFixed ?? anchorOf(shapes, toNode, to, edge.toPort);
  const boxPoints = simpleRoute(from, to, {
    vertical,
    ...(fromAnchor ? { fromAnchor } : {}),
    ...(toAnchor ? { toAnchor } : {}),
    ...(edge.waypoints ? { waypoints: edge.waypoints } : {}),
    ...(edge.loopSide ? { loopSide: edge.loopSide } : {}),
  });
  const points = clipEnds(
    boxPoints,
    fromFixed ? undefined : fromOutline,
    toFixed ? undefined : toOutline
  );
  const path: EdgePath = { id: edge.id, points };
  placeEndLabels(path, labels, obstacles);
  return path;
}
