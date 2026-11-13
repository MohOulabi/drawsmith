/* `@drawsmith/core/diagram-index`: questions about where a diagram's parts
   are drawn (what is under a point, what is in a rectangle, what is in
   view), answered through a spatial index. It is its own entry so a page
   that only shows a diagram never loads it. */

export { type BoxIndex, type BoxIndexFactory, packBoxes } from './box-index';
export {
  createDiagramIndex,
  type DiagramIndex,
  type DiagramIndexOptions,
  type ElementRef,
  type Hit,
  type HitOptions,
  INDEX_THEME,
  type IndexedItem,
  type IndexKind,
  type IndexPart,
  type IndexTheme,
  type RectOptions,
} from './diagram-index';
export {
  boxesTouch,
  boxInside,
  distanceToLine,
  distanceToSegment,
  lineTouchesBox,
  pointInBox,
  roundedBoxDistance,
  segmentTouchesBox,
} from './measure';
export type { Geometry, Rect } from './types';
