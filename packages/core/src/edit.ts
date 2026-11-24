/* The `@drawsmith/core/edit` entry point: everything that changes a document.
   A page that only reads and draws a diagram never loads it. */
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
/** Whether a port names one of the four sides. @internal */
export { isSide } from './model/constants';
/** How a document is edited: whether places count, which diagram's own
 *  commands and keys apply, and whether bends can be set. */
export {
  type DocEditing,
  type EditingModel,
  editingOf,
} from './model/editing';
/** The layout a document is laid out with: its own, the host's default
 *  for it, or the engine's choice. A layout picker shows this. */
/** Whether two default layouts say the same. @internal */
export { layoutOf, sameDefaultLayout } from './model/layout-of';
export * from './ops';
export * from './parts/commands';
export type { EditingOptions } from './parts/editing-options';
export * from './store';
