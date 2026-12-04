/* The `@drawsmith/core/edit` entry point: everything that changes a document.
   A page that only reads and draws a diagram never loads it. */

/** The free spot nearest a wanted box, by the layout keeper's search,
 *  for a node added with no place. @internal */
export { freeSpot } from './arrange';
export * from './commands';
/** Sums over boxes and points the editor shares with the engine.
 *  @internal */
export {
  boundsOf,
  centre,
  contains,
  grow,
  holds,
  unionAll,
} from './geometry/rect';
/** A whole-document mind map or sequence diagram as one region on a free
 *  canvas, so anything can be added beside it. */
export { asRegion } from './model/as-region';
/** Whether a port names one of the four sides. @internal */
export { isSide } from './model/constants';
/** How a document is edited: whether places count, which diagram's own
 *  commands and keys apply, whether bends can be set, whether a person
 *  places any node, and which directions it is drawn in. */
/** How many elements are edited at once: each region read once, and the
 *  model that applies to a selection. @internal */
export {
  type DocDirections,
  type DocEditing,
  directionsOf,
  type EditingModel,
  editingOf,
  editingReader,
  modelOf,
  placesByHand,
} from './model/editing';
/** The layout a document is laid out with: its own, the host's default
 *  for it, or the engine's choice. A layout picker shows this. */
/** Whether two default layouts say the same. @internal */
export { layoutOf, sameDefaultLayout } from './model/layout-of';
export * from './ops';
export * from './parts/commands';
export type { EditingOptions } from './parts/editing-options';
export * from './store';
