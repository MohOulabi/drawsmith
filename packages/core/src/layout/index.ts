/* @drawsmith/core/layout: a document and the sizes of its parts in,
   geometry out. ELK is loaded on demand, never bundled here. The Elk*
   types describe ELK's own graph, not for hosts, so they are tagged
   @internal and left out of the declaration files. */

export type { Geometry, Sizes } from '../geometry';
export { frameLeast, frameRoom } from '../geometry/frame-room';
export type { Arranged } from './arranged';
export type {
  LayoutSignal,
  LayoutWorker,
  LayoutWorkerFactory,
} from './elk-runner';
export type {
  ElkEdge,
  ElkGraph,
  ElkInstance,
  ElkLabel,
  ElkOptions,
  ElkPoint,
  ElkPort,
  ElkSection,
} from './elk-types';
export { FRAME_PADDING, FRAME_TITLE_GAP } from './graph';
export {
  type EdgeRoutes,
  type LaidOut,
  type LayoutDocOptions,
  type LayoutDocResult,
  type LayoutMethod,
  layoutDoc,
  loadSequenceRegion,
  type NotLaidOut,
  type SequenceRegionLayout,
} from './layout-doc';
export { LAYOUT_CODES, type LayoutCode, type LayoutNote } from './notes';
export type { RegionDrawing } from './regions';
