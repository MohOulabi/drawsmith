/* @drawsmith/core/routing/edit: a router kept for the life of an editing
   session, so a drag reroutes only the edges it touches. Framework-free,
   and its own entry so a read-only page never loads it. */

export type { MergeRefusal } from '../model/ends';
export type { RouterOptions } from '../router';
export { busesOf, type EdgeBuses } from './bus';
export type { CreateEditRouterOptions, DrawnRoutes } from './edit-router';
export {
  type BoxChange,
  createEditRouter,
  type EditRouter,
  type RoutingStep,
} from './edit-router';
export {
  type EndPlace,
  type EndPoint,
  fixedEnd,
  fixedEndNear,
} from './end-point';
export { endRuns, unlikeEnds } from './ends';
export { frameInsets, frameMinWidth } from './frames';
export type { RoutingBoxes, RoutingOptions, RoutingSizes } from './input';
export {
  type LabelPlace,
  labelCentre,
  labelPlaceAt,
} from './label-place';
export { routingOf } from './routing-of';
