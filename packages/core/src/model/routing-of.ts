/* How an edge is drawn when it does not say. Layout, routing, the scene
   and the diagram index all ask here, so a line is routed, drawn and hit
   as one shape. */

import { regionsOf } from './region';
import type { DiagramDoc, DiagramEdge, Routing } from './types';

/**
 * How `edge` is drawn when it does not say: curved where a mind map draws
 * it (a line of a region whose rule is `radial`, or of a document drawn
 * round its root), orthogonal anywhere else. A line that crosses a
 * region's edge belongs to the rule round both its ends.
 */
export function routingOf(doc: DiagramDoc, edge: DiagramEdge): Routing {
  if (edge.routing) return edge.routing;
  const region = regionsOf(doc).at.get(edge.id);
  const radial = region
    ? region.rule === 'radial'
    : doc.layout === 'radial' || (!doc.layout && doc.kind === 'mindmap');
  return radial ? 'curved' : 'orthogonal';
}
