/* An edge routed without ELK: its plain route between the boxes of its
   ends, and its label boxes along that route. Used for documents whose
   nodes all have positions, and for any edge ELK left without a route. */

import type { EdgeLabelSizes, EdgePath, Rect, Size } from '../geometry/types';
import type { DiagramEdge, DiagramNode, Id, Point } from '../model/types';
import { resolvePort } from '../shapes/ports';
import type { ShapeRegistry } from '../shapes/registry';
import { clipEnds, type OutlineOf } from './clip-ends';
import { portSide } from './elk-graph';
import { type RouteAnchor, simpleRoute } from './simple-route';

/** Space between an end label and the end it belongs to. */
const END_LABEL_GAP = 6;

/** The anchor a port name gives on a placed node, or undefined. */
function anchor(
  shapes: ShapeRegistry,
  node: DiagramNode | undefined,
  box: Rect,
  port: string | undefined
): RouteAnchor | undefined {
  if (!node || port === undefined) return undefined;
  const placed = { ...node, x: box.x, y: box.y, w: box.w, h: box.h };
  const a = resolvePort(shapes, placed, port);
  if (!a) return undefined;
  const side = a.dir ?? portSide(shapes, placed, port);
  return side ? { x: a.x, y: a.y, side } : { x: a.x, y: a.y };
}

/** The route and label boxes of `edge`, or undefined when an end has no
 *  box. Ends on nodes lie on their outlines. Labels keep clear of
 *  `obstacles` (the node boxes) where they can. */
export function routeEdge(
  edge: DiagramEdge,
  boxes: Map<Id, Rect>,
  nodes: Map<Id, DiagramNode>,
  shapes: ShapeRegistry,
  vertical: boolean,
  labels: EdgeLabelSizes | undefined,
  obstacles: readonly Rect[],
  outlineOf: OutlineOf
): EdgePath | undefined {
  const from = boxes.get(edge.from);
  const to = boxes.get(edge.to);
  if (!from || !to) return undefined;
  const fromAnchor = anchor(shapes, nodes.get(edge.from), from, edge.fromPort);
  const toAnchor = anchor(shapes, nodes.get(edge.to), to, edge.toPort);
  const boxPoints = simpleRoute(from, to, {
    vertical,
    ...(fromAnchor ? { fromAnchor } : {}),
    ...(toAnchor ? { toAnchor } : {}),
    ...(edge.waypoints ? { waypoints: edge.waypoints } : {}),
    ...(edge.loopSide ? { loopSide: edge.loopSide } : {}),
  });
  const points = clipEnds(
    boxPoints,
    outlineOf(edge.from, from),
    outlineOf(edge.to, to)
  );
  const path: EdgePath = { id: edge.id, points };
  // The middle label is placed later, once every route is known.
  if (!labels?.fromLabel && !labels?.toLabel) return path;
  const near = nearby(points, obstacles);
  const taken: Rect[] = [];
  const place = (candidates: Point[], size: Size) => {
    const box = firstFree(candidates, size, [...near, ...taken]);
    taken.push(box);
    return box;
  };
  if (labels.fromLabel)
    path.fromLabel = place(
      endSpots(points, labels.fromLabel),
      labels.fromLabel
    );
  if (labels.toLabel)
    path.toLabel = place(
      endSpots([...points].reverse(), labels.toLabel),
      labels.toLabel
    );
  return path;
}

/** How far, in steps of `STEP`, a label may move off its spot to keep
 *  clear of nodes. */
const STEP = 8;
const MAX_STEPS = 20;

/** The obstacles a label of this route could touch. */
function nearby(points: Point[], obstacles: readonly Rect[]): Rect[] {
  const reach = STEP * MAX_STEPS + 200;
  const xs = points.map(p => p.x);
  const ys = points.map(p => p.y);
  const area = {
    x: Math.min(...xs) - reach,
    y: Math.min(...ys) - reach,
    w: Math.max(...xs) - Math.min(...xs) + reach * 2,
    h: Math.max(...ys) - Math.min(...ys) + reach * 2,
  };
  return obstacles.filter(o => hits(o, area));
}

function hits(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
  );
}

function centred(c: Point, s: Size): Rect {
  return { x: c.x - s.w / 2, y: c.y - s.h / 2, w: s.w, h: s.h };
}

/** The first candidate centre whose box touches no obstacle, else the
 *  first candidate. */
function firstFree(candidates: Point[], size: Size, obstacles: Rect[]): Rect {
  for (const c of candidates) {
    const box = centred(c, size);
    if (!obstacles.some(o => hits(o, box))) return box;
  }
  return centred(candidates[0] as Point, size);
}

/** A point `at` along the route and the direction of the route there. */
function along(
  points: Point[],
  at: number
): { p: Point; ux: number; uy: number } {
  let left = at;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as Point;
    const b = points[i] as Point;
    const d = dist(a, b);
    if (d > 0 && (d >= left || i === points.length - 1)) {
      const t = Math.min(left / d, 1);
      return {
        p: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t },
        ux: (b.x - a.x) / d,
        uy: (b.y - a.y) / d,
      };
    }
    left -= d;
  }
  return { p: points[0] as Point, ux: 1, uy: 0 };
}

/** Spots for an end label: beside the first segment just off the start,
 *  then further along it and further out. */
function endSpots(points: Point[], size: Size): Point[] {
  const { ux, uy } = along(points, 0);
  const a = points[0] as Point;
  // Half the box's extent along the segment, and across it.
  const alongHalf = Math.abs(ux) * (size.w / 2) + Math.abs(uy) * (size.h / 2);
  const acrossHalf = Math.abs(uy) * (size.w / 2) + Math.abs(ux) * (size.h / 2);
  const out: Point[] = [];
  for (let k = 0; k <= MAX_STEPS; k++)
    for (const side of [1, -1]) {
      const o = END_LABEL_GAP + alongHalf + (k >> 1) * STEP;
      const s = side * (END_LABEL_GAP + acrossHalf + ((k + 1) >> 1) * STEP);
      out.push({ x: a.x + ux * o - uy * s, y: a.y + uy * o + ux * s });
    }
  return out;
}

/* Math.sqrt is correctly rounded everywhere; Math.hypot is not, and could
   differ between engines in the last bit. */
function dist(a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return Math.sqrt(dx * dx + dy * dy);
}
