/* The ends of the routes a host's layout engine draws itself. Most
   engines end a line on its node's box, which leaves it in the air beside
   a round or diamond shape; each such end is moved back along its last
   stretch to where that stretch meets the outline, unless the line fixes
   the end there. Nothing else moves: an end the stretch never brings to
   the outline, as on a stem drawn below a shape's outline, stays as
   given, and no route is bent to reach a shape.
   Layout loads this with the routing entry, only for a host's routes. */

import { isTurned, withBounds } from '../geometry/angle';
import type { NodeBox, Rect } from '../geometry/types';
import { isSide } from '../model/constants';
import { ENDS, endOf } from '../model/ends';
import type { DiagramEdge, DiagramNode, Point } from '../model/types';
import type { OutlinePolygon } from '../shapes/outline';
import { isBar } from '../shapes/ports';
import type { ShapeRegistry } from '../shapes/registry';
import { clipEndsCrossing, outlinesFor } from './clip-ends';

/** How far outside a node's box an end may lie and still be taken as on
 *  it. */
const ON_BOX = 0.5;
/** How near the outline an end must lie to be left where it is. */
const ON_OUTLINE = 0.01;

function within(p: Point, r: Rect): boolean {
  return (
    p.x >= r.x - ON_BOX &&
    p.x <= r.x + r.w + ON_BOX &&
    p.y >= r.y - ON_BOX &&
    p.y <= r.y + r.h + ON_BOX
  );
}

/** Whether an end of `edge` on `node` is held at one point: a named port,
 *  a side with a place, any end on a fork or join bar, or a side of a
 *  turned node. */
function fixedOn(
  edge: DiagramEdge,
  end: (typeof ENDS)[number],
  node: DiagramNode,
  box: NodeBox
): boolean {
  const { port, at } = endOf(edge, end);
  if (isBar(node)) return true;
  if (port === undefined) return false;
  return !isSide(port) || at !== undefined || isTurned(box);
}

/**
 * What moves the ends of a host's layout engine's routes onto the
 * outlines of `shown`, the nodes drawn, at `boxes`: each end that lies on or
 * inside its node's box and is not fixed there is moved along its last
 * stretch to where it meets the outline (`clipEndsCrossing`), an end the
 * stretch never brings to the outline stays, and an end already on it
 * stays as given.
 * @internal
 */
export function outlineEnds(
  shown: readonly DiagramNode[],
  boxes: readonly NodeBox[],
  shapes: ShapeRegistry
): (edge: DiagramEdge, points: Point[]) => Point[] {
  const nodes = new Map(shown.map(n => [n.id, n]));
  const placed = new Map(boxes.map(b => [b.id, b]));
  const outlines = outlinesFor(nodes, shapes);
  return (edge, points) => {
    const n = points.length;
    const first = points[0] as Point;
    const last = points[n - 1] as Point;
    const polys = ENDS.map((end): OutlinePolygon[] | undefined => {
      const id = endOf(edge, end).id;
      const node = nodes.get(id);
      const box = placed.get(id);
      if (!node || !box || fixedOn(edge, end, node, box)) return undefined;
      if (!within(end === 'from' ? first : last, withBounds(box)))
        return undefined;
      return outlines(id, box);
    });
    if (!polys[0] && !polys[1]) return points;
    const out = clipEndsCrossing(points, polys[0], polys[1]);
    // An end that was on the outline already keeps its given bits.
    const near = (a: Point, b: Point) =>
      Math.abs(a.x - b.x) < ON_OUTLINE && Math.abs(a.y - b.y) < ON_OUTLINE;
    if (out.length === n) {
      if (near(out[0] as Point, first)) out[0] = first;
      if (near(out[n - 1] as Point, last)) out[n - 1] = last;
    }
    return out;
  };
}
