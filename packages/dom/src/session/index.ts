/* The editing session and what it is made with. drawnBoxes,
   withDrawnBoxes, endFields, endSetting, boxesBox and pointsBox are the
   session's own working parts, which a binding's hooks reach through this
   entry so that they answer as the session does; they are not for hosts,
   so each is tagged @internal and left out of the declaration files. */
export { drawnBoxes, withDrawnBoxes } from './boxes';
export type {
  NewNodeRequest,
  PortClickOptions,
  PortClickRequest,
} from './connected';
export { connectedCopy } from './connected-copy';
export type { ConnectionRefusal } from './connection-refusal';
export { type EndSetting, endFields, endSetting } from './ends';
export type {
  EditorExtension,
  ExtensionContext,
  ShownPicture,
} from './extension';
export {
  type ConnectPointsShown,
  DEFAULT_FEEL,
  type Feel,
  type FeelOptions,
  type MarqueeRule,
} from './feel';
export type {
  FieldEvent,
  FieldReply,
  FieldRun,
  TextField,
} from './field';
export type { Target } from './gestures';
export { CONNECT_MANY_TOOL, CONNECT_TOOL } from './gestures/connect';
export { PAN_TOOL } from './gestures/pan';
export {
  PLACE_TOOL,
  type PlaceControls,
  type PlaceOptions,
} from './gestures/place';
export { TEXT_TOOL } from './gestures/text';
export type { Glide } from './glide';
export {
  type EditorAction,
  type KeyInput,
  NUDGE,
  NUDGE_FAR,
} from './keymap';
export type { NodeSpec } from './node-spec';
export type { BendHandle, Ghost, LabelPlaceMark } from './overlay';
export {
  type ConnectOverlay,
  EMPTY_OVERLAY,
  type EndHandle,
  type EndSlide,
  type GestureOverlay,
  type HandleTarget,
  type MergeRing,
  type Outline,
  type Overlay,
  type PointedHandle,
  type PointerHint,
  type PortHandle,
  REGION_CHIP,
  type RefusedNode,
  type RegionMark,
  type ResizeHandle,
  type RotateHandle,
  type SlideTick,
} from './overlay';
export {
  OVERLAY_NAMES,
  type OverlayName,
  type OverlayOptions,
} from './overlays';
export type {
  EditorBaseOptions,
  SessionDefinitions,
  SnappingOptions,
} from './parts';
export type { ItemShift } from './picture';
export { boxesBox, pointsBox } from './rects';
export type {
  ContextMenuFor,
  ContextMenuRequest,
  DoubleClickRequest,
} from './reports';
export { describeSelection } from './selection';
export {
  createEditor,
  type EditorOptions,
  type EditorSession,
  type EditorStatus,
} from './session';
export type {
  BeginAction,
  BeginItems,
  LiveCommand,
} from './takeover';
export type { PointerKind } from './touch';
