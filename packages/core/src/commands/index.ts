export { keptBends, type MovedBox } from '../geometry/bends';
export type { MergeRefusal } from '../model/ends';
export type {
  AddConnectedNodeArgs,
  ConnectedNodePlan,
} from './add-connected';
export { addConnectedNode, connectedNodePlan } from './add-connected';
export type {
  AutoLayoutArgs,
  AutoLayoutRequest,
  AutoLayoutSelectionArgs,
} from './auto-layout';
export {
  autoLayout,
  autoLayoutRequest,
  autoLayoutSelection,
} from './auto-layout';
export { type BendChangeOptions, bendChangeOps } from './bends';
export type { Box } from './boxes';
export type { ConnectSelectedArgs } from './connect-selected';
export { connectSelected } from './connect-selected';
export { connectedSelection, kindSelection } from './connected';
export type { ContentsSelection } from './contents';
export { contentsSelection } from './contents';
export type {
  BackgroundArgs,
  DirectionArgs,
  EditorGrid,
  GridArgs,
  GridSizeArgs,
  GridStyle,
  LayoutArgs,
  RowArgs,
} from './document';
export {
  addRow,
  editorGrid,
  GRID_SIZE,
  GRID_SIZE_MAX,
  GRID_SIZE_MIN,
  removeRow,
  setBackground,
  setDirection,
  setGrid,
  setGridSize,
  setLayout,
  setRow,
  toggleGrid,
} from './document';
export type {
  AddNodeArgs,
  ConnectArgs,
  DeleteArgs,
  PatchArgs,
  ReconnectArgs,
  RelabelArgs,
  SetBackdropArgs,
  SetHiddenArgs,
  TargetArgs,
} from './elements';
export {
  addNode,
  connect,
  deleteElements,
  patch,
  reconnect,
  relabel,
  setBackdrop,
  setHidden,
} from './elements';
export type {
  EndPair,
  EndPoint,
  MergeEndsArgs,
  SeparateEndsArgs,
} from './ends';
export {
  END_PAIRS,
  mergeable,
  mergeEnds,
  mergeRefusal,
  reverseEdge,
  separateEnds,
  separateRefusal,
} from './ends';
export type {
  SetCollapsedArgs,
  SetGroupArgs,
  SetLockedArgs,
  SetStackArgs,
} from './frames';
export {
  setCollapsed,
  setGroup,
  setLocked,
  setStack,
  stackStep,
} from './frames';
export type {
  AlignArgs,
  AlignEdge,
  ArrangeArgs,
  DistributeArgs,
  LabelAtArgs,
  MatchSizeArgs,
  MessageYArgs,
  MoveArgs,
  ResizeArgs,
  ResizeByArgs,
  RotateArgs,
  WaypointArgs,
  WaypointsArgs,
} from './geometry';
export {
  addWaypoint,
  align,
  clearWaypoints,
  distribute,
  matchSize,
  moveBy,
  moveWaypoint,
  removeWaypoint,
  resize,
  resizeBy,
  rotate,
  setLabelAt,
  setMessageY,
  setWaypoints,
} from './geometry';
export type { DocIconContent, SetDocIconArgs } from './icons';
export { docIconName, setDocIcon } from './icons';
export type {
  DuplicateArgs,
  Elements,
  InsertTemplateArgs,
  PasteArgs,
} from './insert';
export {
  collectElements,
  duplicate,
  insertTemplate,
  paste,
} from './insert';
export type { LaneSet, MoveLaneArgs } from './lanes';
export { lanesOf, moveLane } from './lanes';
export type { Indexed } from './model';
/* contextFor, SEQUENTIAL_IDS and unitOf, like autoLayoutRequest, are what
   the editing session reaches through this entry; they are not for hosts,
   so each is tagged @internal and left out of the declaration files. */
export {
  ancestors,
  childrenOf,
  contextFor,
  lookup,
  placesByPosition,
  SEQUENTIAL_IDS,
  unitOf,
} from './model';
export type {
  Abilities,
  AbilitiesInForce,
  Ability,
  Answer,
  CanConnect,
  CanConnectQuestion,
  ConnectionEnd,
  EditPolicy,
} from './policy';
export {
  ABILITIES,
  ABILITY_COMMANDS,
  abilitiesOf,
  allows,
  askCanConnect,
  BEND_COMMANDS,
  OPEN_POLICY,
  PATCH_FIELDS,
  policyAllows,
  samePolicy,
} from './policy';
export type { ResizeParts, ResizeSelectionArgs } from './resize-selection';
export { resizeParts, resizeSelection } from './resize-selection';
export type {
  AddMessageArgs,
  MoveLifelineArgs,
  MoveMessageArgs,
  SequenceParts,
} from './sequence';
export {
  addMessage,
  moveLifeline,
  moveMessage,
  sequenceOf,
} from './sequence';
export type {
  SequenceDrawn,
  SequenceSnapResult,
  SequenceStop,
  TailAsk,
} from './sequence-snap';
export { sequenceSnap } from './sequence-snap';
export type {
  GroupArgs,
  RenameGroupArgs,
  ReorderByOneArgs,
  ReorderElementArgs,
  SetFrameArgs,
} from './structure';
export {
  bringForward,
  bringToFront,
  FRAME_TITLE,
  frameSelection,
  group,
  moveGroup,
  renameGroup,
  reorderByOne,
  reorderElement,
  sendBackward,
  sendToBack,
  setFrame,
  ungroup,
} from './structure';
export type { StyleArgs, StylePatch } from './style';
export { elementStyle, styleReach, styleSelection } from './style';
export type { TidyArgs, TidySelectionArgs } from './tidy';
export { canTidy, tidy, tidySelection } from './tidy';
export type {
  AddChildArgs,
  MoveSiblingArgs,
  MoveUnderArgs,
  TreeNodeArgs,
} from './tree';
export {
  addChild,
  addSibling,
  indent,
  moveSibling,
  moveUnder,
  outdent,
} from './tree';
export type {
  Command,
  CommandContext,
  CommandResult,
  ElementKind,
  IdFactory,
  NewId,
} from './types';
