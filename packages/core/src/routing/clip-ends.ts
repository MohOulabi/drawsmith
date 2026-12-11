/* Edge ends on the outline of their node, not on its box.

   ELK and the plain route both end an edge on the node's box. For a diamond,
   a circle or a cylinder that leaves the end in the air beside the shape.
   Each end is moved along its last segment until it meets the outline,
   further in or back out, so the arrowhead the scene draws there touches
   the shape.

   When the line of the last segment misses the outline altogether (an end
   near the corner of a diamond's box), the end and the bend before it move
   together, square to the segment, just far enough that the line meets the
   outline (one unit inside its extent), so the route stays orthogonal. A
   straight two-point route has no bend to move, so it gets a jog halfway
   along instead. A slanted last segment (from waypoints) is aimed at the
   middle of the shape. Ends on groups stay on the frame's box. */

import type { Rect } from '../geometry/types';
import type { DiagramNode, Id, Point } from '../model/types';
import {
  insideOutline,
  lineCrossings,
  type OutlinePolygon,
  outlineBounds,
} from '../shapes/outline';
import { type OutlineCache, placedOutline } from '../shapes/placed';
import type { ShapeRegistry } from '../shapes/registry';

/** The outline of a node placed at `box`, in canvas units, or undefined for
 *  ids that are not nodes (groups end on their box). */
export type OutlineOf = (id: Id, box: Rect) => OutlinePolygon[] | undefined;

/** An outline lookup for the nodes of one layout. Each distinct outline is
 *  flattened once. */
export function outlinesFor(
  nodes: Map<Id, DiagramNode>,
  shapes: ShapeRegistry
): OutlineOf {
  const cache: OutlineCache = new Map();
  return (id, box) => {
    const node = nodes.get(id);
    if (!node) return undefined;
    let polys: OutlinePolygon[];
    try {
      polys = placedOutline(shapes.get(node.shape), node, box, cache);
    } catch {
      return undefined;
    }
    return polys.length === 0 ? undefined : polys;
  };
}

/** Where the line from `q` through `p` meets the outline, coming from `q`. */
function meet(polys: OutlinePolygon[], q: Point, p: Point): Point | undefined {
  const dir = { x: p.x - q.x, y: p.y - q.y };
  if (dir.x === 0 && dir.y === 0) return undefined;
  const ts = lineCrossings(polys, q, dir);
  if (ts.length === 0) return undefined;
  let t: number | undefined;
  if (!insideOutline(polys, q)) t = ts.find(x => x > 1e-9);
  if (t === undefined) {
    // From inside, or with the shape behind: the crossing nearest the end.
    t = ts[0] as number;
    for (const x of ts) if (Math.abs(x - 1) < Math.abs(t - 1)) t = x;
  }
  return { x: q.x + dir.x * t, y: q.y + dir.y * t };
}

/** Moves one end of `points` onto `polys`. */
function clipEnd(
  points: Point[],
  atStart: boolean,
  polys: OutlinePolygon[]
): void {
  const n = points.length;
  if (n < 2) return;
  const iP = atStart ? 0 : n - 1;
  const iQ = atStart ? 1 : n - 2;
  const p = points[iP] as Point;
  const q = points[iQ] as Point;
  const hit = meet(polys, q, p);
  if (hit) {
    points[iP] = hit;
    return;
  }
  const b = outlineBounds(polys);
  if (!b) return;
  const horizontal = p.y === q.y && p.x !== q.x;
  const vertical = p.x === q.x && p.y !== q.y;
  if (!horizontal && !vertical) {
    const middle = { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
    const aimed = meet(polys, q, middle);
    if (aimed) points[iP] = aimed;
    return;
  }
  // Slide square to the segment, into the outline's extent.
  const lo = horizontal ? b.minY : b.minX;
  const hi = horizontal ? b.maxY : b.maxX;
  const margin = Math.min(1, (hi - lo) / 4);
  const now = horizontal ? p.y : p.x;
  const target = Math.min(hi - margin, Math.max(lo + margin, now));
  const at = (pt: Point): Point =>
    horizontal ? { x: pt.x, y: target } : { x: target, y: pt.y };
  if (n >= 3) {
    points[iP] = at(p);
    points[iQ] = at(q);
  } else {
    // A straight route: jog halfway along to reach the new line.
    const mid = horizontal ? (p.x + q.x) / 2 : (p.y + q.y) / 2;
    const nearOther: Point = horizontal
      ? { x: mid, y: q.y }
      : { x: q.x, y: mid };
    const nearEnd: Point = at(nearOther);
    const end = at(p);
    const route = [q, nearOther, nearEnd, end];
    points.splice(0, n, ...(atStart ? route.reverse() : route));
  }
  const np = points.length;
  const jP = atStart ? 0 : np - 1;
  const jQ = atStart ? 1 : np - 2;
  const again = meet(polys, points[jQ] as Point, points[jP] as Point);
  if (again) points[jP] = again;
}

/**
 * `points` with each end that belongs to a node moved onto that node's
 * outline. `from` and `to` are the outlines of the edge's ends, undefined
 * for an end on a group.
 */
export function clipEnds(
  points: Point[],
  from: OutlinePolygon[] | undefined,
  to: OutlinePolygon[] | undefined
): Point[] {
  const out = points.map(p => ({ x: p.x, y: p.y }));
  if (from) clipEnd(out, true, from);
  if (to) clipEnd(out, false, to);
  return out;
}

/** Where the last stretch of `points` at one end, from the point before
 *  to the end, first meets `polys` coming from that point: undefined when
 *  the stretch never reaches the outline, as a line drawn to a part
 *  below it, such as a stem, does not. */
function crossing(
  points: readonly Point[],
  atStart: boolean,
  polys: OutlinePolygon[]
): Point | undefined {
  const n = points.length;
  const p = points[atStart ? 0 : n - 1] as Point;
  const q = points[atStart ? 1 : n - 2] as Point;
  const dir = { x: p.x - q.x, y: p.y - q.y };
  if (dir.x === 0 && dir.y === 0) return undefined;
  const t = lineCrossings(polys, q, dir).find(x => x > 1e-9 && x <= 1 + 1e-9);
  return t === undefined
    ? undefined
    : { x: q.x + dir.x * t, y: q.y + dir.y * t };
}

/**
 * `points` with each end whose last stretch reaches the outline of its
 * node (`from`, `to`) moved back to where the stretch first meets it, and
 * every other point as given: an end beyond the outline on its line comes
 * back onto it, and an end the stretch never brings to the outline stays
 * where it is. For routes drawn by another hand, where `clipEnds` would
 * reshape a line to make it touch.
 */
export function clipEndsCrossing(
  points: Point[],
  from: OutlinePolygon[] | undefined,
  to: OutlinePolygon[] | undefined
): Point[] {
  const out = points.map(p => ({ x: p.x, y: p.y }));
  if (out.length < 2) return out;
  const start = from && crossing(out, true, from);
  const end = to && crossing(out, false, to);
  if (start) out[0] = start;
  if (end) out[out.length - 1] = end;
  return out;
}
