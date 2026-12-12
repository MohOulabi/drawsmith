/* @drawsmith/react/edit: everything that edits in React. The canvas drawn
   from the editing session; `EditorRoot` and the hooks every host control
   is built from; and what a React host uses of the session itself, which
   has no framework and lives in @drawsmith/dom/edit, so that a React host
   installs and imports this package alone. A page that imports only
   @drawsmith/react ships none of it.

   `createEditor` is not passed on: in React the canvas starts the
   session, and a page with no framework imports it from
   @drawsmith/dom/edit, so there is one place to get it.

   What comes from the other package is named value by value, never as
   `export *`: this entry is marked 'use client', and a bundler that
   checks a client boundary must be able to read its names from this file
   alone. Types are erased, so they come as one line. A test holds the
   list of values complete. */
export type {
  MarkStore,
  Marks,
  Viewport,
  ViewportController,
} from '@drawsmith/dom';
export type * from '@drawsmith/dom/edit';
export {
  addBeside,
  addBinding,
  admitExport,
  admitImport,
  ariaKeys,
  attachClipboard,
  bindingName,
  CLIPBOARD_TYPE,
  COMMAND_PALETTE_ACTION,
  CONNECT_MANY_TOOL,
  CONNECT_TOOL,
  connectedCopy,
  countElements,
  createKeymap,
  createSnap,
  DEFAULT_BINDINGS,
  DEFAULT_FEEL,
  DEFAULT_LABELS,
  defaultBindings,
  describeSelection,
  detectPlatform,
  EMPTY_OVERLAY,
  elementTree,
  FIND_ACTION,
  findConflicts,
  findElements,
  formatKeys,
  keyCaps,
  kindBindings,
  kindCommandWord,
  kindKeysTaken,
  kindWord,
  listShortcuts,
  MAX_PASTE_CHARS,
  mergeLabels,
  NUDGE,
  NUDGE_FAR,
  OVERLAY_NAMES,
  PAN_TOOL,
  PLACE_TOOL,
  parseKeys,
  REGION_CHIP,
  rebind,
  regionWords,
  removeBinding,
  replaceDoc,
  SHORTCUT_GROUPS,
  shortcutPlace,
  snapPort,
  stepLabel,
  TEXT_TOOL,
  toolActionName,
  unbindKeys,
  withKinds,
  wordsOf,
} from '@drawsmith/dom/edit';
/* Making room below a node that grew is an entry of its own there, so an
   editor that does not turn it on never loads it; it is passed on here
   beside the other extensions. */
export { makeRoom } from '@drawsmith/dom/make-room';
/* What a writing of text that arrives reports, as `useStreaming` gives
   it. The writing itself is the root's, through its props, so
   `createStream` is not passed on. */
export type {
  StreamEnded,
  StreamExtend,
  StreamExtendWarning,
  StreamFrameBeside,
  StreamOpDropped,
  StreamState,
  StreamStatus,
  StreamWarning,
} from '@drawsmith/dom/stream';
export * from './canvas';
export * from './hooks';
export * from './parts';
