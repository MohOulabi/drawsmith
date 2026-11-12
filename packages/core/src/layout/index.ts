/* @drawsmith/core/layout: a document and the sizes of its parts in,
   geometry out. ELK is loaded on demand, never bundled here. */

export type { Geometry, Sizes } from '../geometry';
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
  type LayoutMethod,
  type LayoutOutcome,
  layoutDoc,
  type NotLaidOut,
} from './layout-doc';
export { LAYOUT_CODES, type LayoutCode, type LayoutNote } from './notes';
