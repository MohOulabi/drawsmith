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
/** Whether a region's rule, or a whole document, is laid out, drawn and
 *  edited as a sequence diagram, a host's kinds read. @internal */
/** The fields a host's kinds say hold ids, for an editor's writing of
 *  arriving text. @internal */
export { isSequenceCanvas, isSequenceRule, kindIdFields } from './kinds/find';
/** What a change would leave lacking something a kind says it needs,
 *  for an editor's writing of arriving text. @internal */
/** One unit of a kind as the kind's own functions read it, for an editor
 *  that asks a kind where its things land. @internal */
export { kindUnit, unitsOf, unmetAfter } from './kinds/unit';
/** A kind's words with how the editor writes numbers, which `fillWord`
 *  reads. @internal */
export { wordsWithNumbers } from './kinds/words';
/** A whole-document mind map or sequence diagram as one region on a free
 *  canvas, so anything can be added beside it. */
export {
  asRegion,
  /** The next free region id of a document. @internal */
  nextRegionId,
} from './model/as-region';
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
/** A row of a node, or one cell of it: what the store's `row` holds and
 *  the row commands act on. */
export type { RowRef } from './model/rows';
/** Runs fitted to a new text of their label, as an update that sets only
 *  the label fits them: the looks stay on the text the two share. */
export { refitRuns } from './model/runs';
export * from './ops';
export * from './parts/commands';
export type { EditingOptions } from './parts/editing-options';
export * from './store';
