// What a key can ask the editor to do, and what the session asks of a
// keymap: one function from a key event to an action. `createKeymap`
// makes one from bindings.

import type { WalkActionName } from '../labels';

/** Something a key can ask the editor to do. */
export type EditorAction =
  | { type: 'delete' }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'selectAll' }
  /** Cancels the gesture in progress, or else clears the selection. */
  | { type: 'escape' }
  /** Moves the selection by (dx, dy) canvas units. */
  | { type: 'nudge'; dx: number; dy: number }
  /** Runs the command registered as `name`, with `args` (absent: `{}`,
   *  so it acts on the selection), as one undo step. */
  | { type: 'command'; name: string; args?: unknown }
  /** Asks for a context menu over the selection. */
  | { type: 'contextMenu' }
  /** An action of the host's own, such as opening its command palette:
   *  the session only tells whoever listens for `name`
   *  (`EditorSession.onAction`). */
  | { type: 'host'; name: string }
  /** Adds to the selection the edges at it and what is at their other
   *  ends, one step each time. */
  | { type: 'selectConnected' }
  /** Adds to the selection everything connected to it. */
  | { type: 'selectReachable' }
  /** Keeps the style of the one selected element, in the session. */
  | { type: 'copyStyle' }
  /** Gives the selection the style kept by `copyStyle`, as one undo
   *  step. */
  | { type: 'pasteStyle' }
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

/** How far an arrow key moves the selection, in canvas units. */
export const NUDGE = 1;
/** How far an arrow key with Shift moves the selection, in canvas units. */
export const NUDGE_FAR = 10;
