/* Routes every drawn edge of a document once, over boxes already placed:
   the router for orthogonal edges, the plain line for the rest, then every
   label. This is what layout loads, on demand, for a document whose nodes
   all have positions; it holds nothing for editing. */

import type { EdgePath } from '../geometry/types';
import type { DiagramDoc } from '../model/types';
import { routeEdges } from '../router';
import { FRAME_BORDER_COST } from './frames';
import {
  DocRouting,
  type RoutingBoxes,
  type RoutingOptions,
  type RoutingSizes,
} from './input';

/**
 * The path of every drawn edge of `doc`, in document order, with its
 * labels, over the boxes in `boxes`. Orthogonal edges are routed around
 * every node, ends on outlines, parallel edges apart and each end with a
 * straight run for its arrowhead; `straight` and `curved` edges get the
 * plain line between their ends. Hidden edges and edges to anything
 * without a box are left out. Where frames are drawn and the options give
 * no `borderCost`, routes pay `FRAME_BORDER_COST` for running beside a
 * border, as the editing router's do, so a document drawn from its places
 * is routed as an editor routes it. Every number is rounded to 0.01, and
 * the same input gives the same paths byte for byte in every engine.
 */
export function routeDoc(
  doc: DiagramDoc,
  boxes: RoutingBoxes,
  sizes: RoutingSizes,
  options: RoutingOptions = {}
): EdgePath[] {
  const r = new DocRouting(doc, boxes, sizes, options);
  return r.read(
    routeEdges(r.input(), {
      ...(r.frames.length > 0 ? { borderCost: FRAME_BORDER_COST } : {}),
      ...r.options,
    })
  );
}
