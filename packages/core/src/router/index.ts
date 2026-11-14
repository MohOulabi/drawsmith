/* An orthogonal edge router: pure functions over plain data, with no idea
   of documents, shapes or layout engines. See router.ts for the order of
   work and search.ts and settle.ts for the two halves of it. */

export { apartOffsets, shareMiddle } from './ports';
export { createRouter, type Router, routeEdges } from './router';
export type {
  Box,
  EdgeEnd,
  EdgeRequest,
  Frame,
  LabelSlot,
  Obstacle,
  Point,
  RoutedEdge,
  RouteInput,
  RouterOptions,
  Side,
} from './types';
export { ROUTER_DEFAULTS } from './types';
