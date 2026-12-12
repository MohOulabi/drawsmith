/* @drawsmith/dom/overlay: the library's look of everything drawn over the
   diagram while it is edited, as plain drawing records, with no DOM and no
   framework. `layOutOverlay` turns the overlay a session hands out into
   what to draw, item by item, and `defaultLooks` holds the look of each
   overlay. Every binding draws from these, so `<Canvas>` in React and
   `drawOverlays` in a page with no framework draw the same markup, and a
   binding for another framework is a small mapping of records to its
   elements. */

export type {
  ConnectPointItem,
  ConnectPreviewItem,
  DropMarkItem,
  GhostItem,
  GuideItem,
  HandleState,
  HintItem,
  HoldRingItem,
  KindHandleItem,
  LineHandleItem,
  LookName,
  MarqueeItem,
  OverlayItem,
  OverlayItems,
  RegionItem,
  ResizeHandleItem,
  RotateHandleItem,
  SelectedRowItem,
  SelectionItem,
} from './overlay/items';
export {
  layOutOverlay,
  type OverlayChange,
  type OverlayChanges,
  type OverlayEntry,
  type OverlayLayoutOptions,
  type OverlayPiece,
  type OverlaySet,
} from './overlay/layout';
export { defaultLooks, type Look, type Looks } from './overlay/looks';
export {
  type OverlayCircle,
  type OverlayGroup,
  type OverlayLine,
  type OverlayPaint,
  type OverlayPath,
  type OverlayRecord,
  type OverlayRecordBase,
  type OverlayRect,
  type OverlayText,
  type OverlayTspan,
  type OverlayType,
  type OverlayValue,
  sameRecord,
} from './overlay/records';
