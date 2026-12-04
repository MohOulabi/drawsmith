/* The last step of every layout: one rounding rule for every number, then
   the bounds. Rounding to 0.01 with `roundPx`, the rule text measurement
   uses, makes the geometry compare byte for byte across engines even where
   ELK's arithmetic leaves different last bits. */

import { rotatedBounds } from '../geometry/angle';
import type {
  EdgePath,
  Geometry,
  NodeBox,
  Rect,
  RegionBox,
} from '../geometry/types';
import type { Point } from '../model/types';
import { roundPx } from '../text/rules';

/* `roundPx` can give -0, which prints as 0 but is not `Object.is` equal to
   it; adding 0 turns it into 0. */
function round(v: number): number {
  return roundPx(v) + 0;
}

function roundRect<T extends Rect>(r: T): T {
  return { ...r, x: round(r.x), y: round(r.y), w: round(r.w), h: round(r.h) };
}

function roundNode(n: NodeBox): NodeBox {
  const out = roundRect(n);
  if (n.stem !== undefined) out.stem = round(n.stem);
  if (n.sections) out.sections = n.sections.map(round);
  return out;
}

function roundPoint(p: Point): Point {
  return { x: round(p.x), y: round(p.y) };
}

function roundEdge(e: EdgePath): EdgePath {
  const out: EdgePath = { id: e.id, points: e.points.map(roundPoint) };
  if (e.label) out.label = roundRect(e.label);
  if (e.fromLabel) out.fromLabel = roundRect(e.fromLabel);
  if (e.toLabel) out.toLabel = roundRect(e.toLabel);
  if (e.dashFrom) out.dashFrom = e.dashFrom;
  return out;
}

/** Rounded geometry with its bounds. A region's box is not taken into the
 *  bounds: it is the box round what is drawn there already. */
export function finish(g: Omit<Geometry, 'bounds'>): Geometry {
  const nodes = g.nodes.map(roundNode);
  const groups = g.groups.map(roundRect);
  const edges = g.edges.map(roundEdge);
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  const take = (x: number, y: number, w = 0, h = 0) => {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x + w);
    y1 = Math.max(y1, y + h);
  };
  // A turned node takes the room its turned box needs.
  for (const n of nodes) {
    const r = rotatedBounds(n);
    take(r.x, r.y, r.w, r.h);
  }
  for (const r of groups) take(r.x, r.y, r.w, r.h);
  // A lifeline's stem hangs below its box and is part of the drawing.
  for (const n of nodes) if (n.stem) take(n.x, n.y, n.w, n.h + n.stem);
  for (const e of edges) {
    for (const p of e.points) take(p.x, p.y);
    for (const l of [e.label, e.fromLabel, e.toLabel])
      if (l) take(l.x, l.y, l.w, l.h);
  }
  const bounds =
    x0 === Number.POSITIVE_INFINITY
      ? { x: 0, y: 0, w: 0, h: 0 }
      : { x: x0, y: y0, w: round(x1 - x0), h: round(y1 - y0) };
  const out: Geometry = { nodes, groups, edges, bounds };
  if (g.regions)
    out.regions = g.regions.map(
      (r): RegionBox => ({
        ...roundRect(r),
        origin: roundPoint(r.origin),
      })
    );
  return out;
}
