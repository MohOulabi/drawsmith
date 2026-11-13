/* How an edge is drawn when it does not say: its own module, so layout
   can ask it without loading the rest of routing. */

import type { DiagramDoc, DiagramEdge, Routing } from '../model/types';

/** How an edge is drawn when it does not say. */
export function routingOf(doc: DiagramDoc, edge: DiagramEdge): Routing {
  if (edge.routing) return edge.routing;
  return doc.layout === 'radial' || (!doc.layout && doc.kind === 'mindmap')
    ? 'curved'
    : 'orthogonal';
}
