// What a key can ask the editor to do, and what the session asks of a
// keymap: one function from a key event to an action. `createKeymap`
// makes one from bindings.

import type { EditingModel } from '@drawsmith/core/edit';
import type { WalkActionName } from '../labels';
import type { NodeSpec } from './node-spec';

/** Something a key can ask the editor to do. */
export type EditorAction =
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'selectAll' }
  /** Cancels the gesture in progress, or else clears the selection. */
  | { type: 'escape' }
  /** Runs the command registered as `name`, with `args` (absent: `{}`,
   *  so it acts on the selection), as one undo step. */
  | { type: 'command'; name: string; args?: unknown }
  /** Asks for a context menu over the selection. */
  | { type: 'contextMenu' }
  /** An action of the host's own, such as opening its command palette:
   *  the session only tells whoever listens for `name`
   *  (`EditorSession.onAction`). */
  | { type: 'host'; name: string }
  /** Stops text that is arriving where it is, as a host's stop button
   *  does: the session tells whoever listens for `stopStreaming`. */
  | { type: 'stopStreaming' }
  /** Adds to the selection the edges at it and what is at their other
   *  ends, one step each time. */
  | { type: 'selectConnected' }
  /** Adds to the selection everything connected to it. */
  | { type: 'selectReachable' }
  /** Adds to the selection every message of a sequence diagram from the
   *  first selected one on, and what starts there (`followingSelection`). */
  | { type: 'selectFollowing' }
  /** Selects what the selected frames hold, or enters the one selected
   *  group that is not drawn and selects everything in it. */
  | { type: 'selectContents' }
  /** Keeps only the nodes of the selection (a group standing for what it
   *  holds), or every node when nothing is selected. */
  | { type: 'selectNodes' }
  /** Keeps only the lines of the selection and those between its nodes,
   *  or every line when nothing is selected. */
  | { type: 'selectEdges' }
  /** Keeps the style of the one selected element, in the session. */
  | { type: 'copyStyle' }
  /** Gives the selection the style kept by `copyStyle`, as one undo
   *  step. */
  | { type: 'pasteStyle' }
  /** Shows the selection whole, as `EditorSession.fitSelection` does. */
  | { type: 'fitSelection' }
  /** Shows the whole diagram, as the viewport's `fit` does, gliding. */
  | { type: 'fit' }
  /** Chooses the tool a press is read with (`select`, `pan`, `text`,
   *  `connect`, `connectMany`), or, with `node`, arms the place tool with
   *  that node, as `place.arm` does. A key bound to one is left to typing
   *  while one element is selected that a typed character would start
   *  editing. */
  | { type: 'tool'; tool: string; node?: NodeSpec }
  /** Puts the keys on the next handle a diagram kind shows by the
   *  selected thing, going round, and says its name: Enter or Space then
   *  presses a button, the arrows move by a grip, and Escape goes back to
   *  the thing. */
  | { type: 'nextHandle' }
  /** Moves the selection by key from element to element: to the next or
   *  previous in reading order (`extendNext` and `extendPrevious` add it
   *  to the selection instead), to the nearest in a direction, into a
   *  frame or a group and out of it, or along an edge. */
  | { type: WalkActionName };

/** The parts of a key event a keymap reads. */
export interface KeyInput {
  key: string;
  shiftKey: boolean;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  /** The kind of the diagram the key went to, as `editingOf` names its
   *  model of editing (`mindmap` for a mind map, a host kind's name),
   *  whose own bindings then apply. */
  kind?: EditingModel;
  /** A row of a table or a class box is selected, so the bindings for
   *  that (`when: 'row'`) apply first. */
  row?: boolean;
}

/** What the session asks of a keymap: a key to an action, or to null to
 *  leave it alone (the viewport then pans and zooms with it, or the page
 *  has it). A keymap made from bindings also says, through `find`, whether
 *  a key is bound at all: a held key that repeats a binding which does not
 *  repeat is then kept from the browser, which has shortcuts of its own on
 *  the same chords. */
export type SessionKeymap = ((event: KeyInput) => EditorAction | null) & {
  find?(event: KeyInput): unknown;
};

/** How far an arrow key moves the selection, in canvas units, or grid
 *  cells while the document shows a grid. */
export const NUDGE = 1;
/** How far an arrow key with Shift moves the selection, in canvas units,
 *  or grid cells while the document shows a grid. */
export const NUDGE_FAR = 10;
