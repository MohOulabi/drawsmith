/* Diagram kinds of a host's own: the kind object, what checks it, and the
   types its functions are written against. */

export {
  type AnyKindTypes,
  defineKind,
  type Kind,
  type KindBuiltinLayout,
  type KindEditing,
  type KindEntries,
  type KindFieldType,
  type KindFieldValue,
  type KindKey,
  type KindKeys,
  type KindLayout,
  type KindMenuAction,
  type KindMenuRow,
  type KindNode,
  type KindPanelRow,
  type KindRead,
  type KindReadOptions,
  type KindRule,
  type KindSize,
  type KindSpec,
  type KindUnit,
  type KindWalkKey,
  type KindWarning,
  type KindWords,
  kindLabel,
} from './kind';
export type {
  KindHandle,
  KindHandleGlyph,
  KindLook,
  KindThing,
} from './look';
export type {
  AddedNode,
  KindBox,
  KindContext,
  KindDrawn,
  KindStart,
  Landing,
  LandingRun,
  Move,
  Pointer,
  Way,
} from './moves';
export { kindListProblems, kindProblems } from './problems';
export { shapesWithKinds } from './shapes';
export { type KindTextRead, readKindText, writeKindText } from './text';
