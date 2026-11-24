// The boxes a command is given as drawn. Commands read an element's box
// from the boxes the view drew before the document's own (`boxOf` in
// core), so the session, the hooks and the gestures all hand them over
// from here: nodes and frames by their boxes, lines by the box round
// their paths.

import type { DiagramDoc, Geometry, Id, Rect } from '@drawsmith/core';
import { pointsBox } from './rects';

/** The boxes of every node and frame drawn in `g`, by id. */
export function shapeBoxes(g: Geometry): Record<Id, Rect> {
  const out: Record<Id, Rect> = {};
  for (const b of [...g.nodes, ...g.groups])
    out[b.id] = { x: b.x, y: b.y, w: b.w, h: b.h };
  return out;
}

/** The boxes of everything drawn in `g`, by id: nodes and frames, and
 *  lines by the box round their paths, which a step in paint order
 *  compares them by. @internal */
export function drawnBoxes(g: Geometry): Record<Id, Rect> {
  const out = shapeBoxes(g);
  for (const e of g.edges) {
    const b = pointsBox(e.points);
    if (b) out[e.id] = b;
  }
  return out;
}

/** `args` as the session gives them to a command: a plain record without
 *  boxes gets `boxes`, which `align` and `distribute` need for nodes whose
 *  size layout decides. Anything else is left as it is; other commands
 *  ignore the boxes. @internal */
export function withDrawnBoxes(
  args: unknown,
  boxes: () => Record<Id, Rect>
): unknown {
  if (
    typeof args !== 'object' ||
    args === null ||
    Array.isArray(args) ||
    'boxes' in args
  )
    return args;
  return { ...args, boxes: boxes() };
}

/** Both ends of every bent line at any of `ids`: the nodes whose boxes a
 *  move or a resize judges which bends still hold by. */
export function bentLineEnds(doc: DiagramDoc, ids: ReadonlySet<Id>): Set<Id> {
  const out = new Set<Id>();
  for (const e of doc.edges)
    if (e.waypoints && (ids.has(e.from) || ids.has(e.to))) {
      out.add(e.from);
      out.add(e.to);
    }
  return out;
}
