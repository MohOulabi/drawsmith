/*
 * Steps left before a node on a line bent by hand, for tests and the
 * router's scripts; nothing in the module's entry imports this. Each
 * orthogonal line of a drawing with more than one stretch is bent through
 * its own points, one at a time, as a person dragging it and letting go
 * would, and routed again twice: fresh with the document, as when it is
 * opened again, and by the editing router, as when it is dropped. An end
 * the router places should then sit in line with its nearest bend; one
 * that sits a few units off it draws a small step just before the node.
 */

import type { EdgePath, Geometry } from '../geometry/types';
import type { DiagramDoc, Point } from '../model/types';
import type { ShapeRegistry } from '../shapes/registry';
import { createEditRouter } from './edit-router';
import { type RoutingSizes, routingOf } from './input';
import { routeDoc } from './route-doc';

/** The widest offset counted as a step: a wider one is a bend of its own. */
export const STEP_MOST = 8;

/** How far the `end` of `pts` sits out of line with the bend `w`, across
 *  its first stretch, when that is a step: more than nothing and at most
 *  `STEP_MOST`. */
function offLine(
  pts: readonly Point[],
  end: 0 | 1,
  w: Point
): number | undefined {
  const n = pts.length;
  const p0 = pts[end ? n - 1 : 0] as Point;
  const p1 = pts[end ? n - 2 : 1] as Point;
  const off = p0.x === p1.x ? Math.abs(w.x - p0.x) : Math.abs(w.y - p0.y);
  return off > 0 && off <= STEP_MOST ? off : undefined;
}

/**
 * Every step left before a node in `doc`, every node placed where `g`
 * puts it and no line bent: one string per end, naming the way it was
 * routed again (`fresh` or `edit`), the line, the end and the offset.
 */
export function bentSteps(
  doc: DiagramDoc,
  g: Geometry,
  sizes: RoutingSizes,
  shapes: ShapeRegistry
): string[] {
  const found: string[] = [];
  for (const path of g.edges) {
    const edge = doc.edges.find(e => e.id === path.id);
    if (!edge || routingOf(doc, edge) !== 'orthogonal') continue;
    if (path.points.length < 3) continue;
    const waypoints = path.points.slice(1, -1).map(p => ({ x: p.x, y: p.y }));
    const bent = { ...edge, waypoints };
    const fresh = routeDoc(
      { ...doc, edges: doc.edges.map(e => (e.id === edge.id ? bent : e)) },
      g,
      sizes,
      { shapes }
    ).find(p => p.id === edge.id);
    const r = createEditRouter(doc, g, sizes, {
      shapes,
      drawn: { doc, boxes: g, paths: g.edges },
    });
    r.reshape([bent]);
    r.settle();
    const edited = r.paths().find(p => p.id === edge.id);
    for (const [way, now] of [
      ['fresh', fresh],
      ['edit', edited],
    ] as [string, EdgePath | undefined][]) {
      if (!now) continue;
      for (const end of [0, 1] as const) {
        const w = waypoints[end ? waypoints.length - 1 : 0] as Point;
        const off = offLine(now.points, end, w);
        if (off !== undefined)
          found.push(
            `${way} ${edge.id} ${end ? 'to' : 'from'} ${Math.round(off * 100) / 100}`
          );
      }
    }
  }
  return found;
}
