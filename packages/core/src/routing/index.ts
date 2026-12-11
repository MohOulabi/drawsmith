/* @drawsmith/core/routing: a document's edges routed by the orthogonal edge
   router over boxes already placed. Layout loads it on demand for
   documents whose nodes all have positions, and a host may call it
   directly. The router kept for editing is `@drawsmith/core/routing/edit`,
   so a read-only page never loads it. The scoring and keepOffFrames are
   what layout reaches through this entry, not for hosts, as is
   outlineEnds, so they are
   tagged @internal and left out of the declaration files. */

export type { RouterOptions } from '../router';
export {
  keepOffFrames,
  type RoutingBoxes,
  type RoutingOptions,
  type RoutingSizes,
} from './input';
export { outlineEnds } from './own-ends';
export { routeDoc } from './route-doc';
export {
  chooseRoutes,
  compareScores,
  type RouteScore,
  SCORE_ORDER,
  type ScoredGeometry,
  scoreRoutes,
} from './score';
