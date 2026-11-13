// Which key does what in the editor. A keymap is one function from a key
// event to an action, so a host can replace it whole, or wrap the default
// one to add or remove a binding.

import type { WalkActionName } from '../labels';

/** Something a key can ask the editor to do. */
export type EditorAction =
  | { type: 'delete' }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'select-all' }
  /** Cancels the gesture in progress, or else clears the selection. */
  | { type: 'escape' }
  /** Moves the selection by (dx, dy) canvas units. */
  | { type: 'nudge'; dx: number; dy: number }
  /** Runs the command registered as `name`, with `args` (absent: `{}`,
   *  so it acts on the selection), as one undo step. */
  | { type: 'command'; name: string; args?: unknown }
  /** Asks for a context menu over the selection. */
  | { type: 'context-menu' }
  /** An action of the host's own, such as opening its command palette:
   *  the session only tells whoever listens for `name`
   *  (`EditorSession.onAction`). */
  | { type: 'host'; name: string }
  /** Adds to the selection the edges at it and what is at their other
   *  ends, one step each time. */
  | { type: 'select-connected' }
  /** Adds to the selection everything connected to it. */
  | { type: 'select-reachable' }
  /** Keeps the style of the one selected element, in the session. */
  | { type: 'copy-style' }
  /** Gives the selection the style kept by `copy-style`, as one undo
   *  step. */
  | { type: 'paste-style' }
  /** Moves the selection by key from element to element: to the next or
   *  previous in reading order (`extend-` adds it to the selection
   *  instead), to the nearest in a direction, into a frame or a group and
   *  out of it, or along an edge. */
  | { type: WalkActionName };

/** The parts of a key event a keymap reads. */
export interface KeyInput {
  key: string;
  shiftKey: boolean;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
}

/** Maps a key to an action, or to null to leave it alone (the viewport
 *  then pans and zooms with it, or the page has it). A keymap made from
 *  bindings also says, through `find`, whether a key is bound at all: a
 *  held key that repeats a binding which does not repeat is then kept from
 *  the browser, which has shortcuts of its own on the same chords. */
export type Keymap = ((event: KeyInput) => EditorAction | null) & {
  find?(event: KeyInput): unknown;
};

/** How far an arrow key moves the selection: one unit, ten with Shift. */
export const NUDGE = 1;
export const NUDGE_FAR = 10;

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/**
 * The editor's keys: Delete and Backspace remove the selection, Cmd or
 * Ctrl with Z undoes and with Shift as well redoes (Ctrl with Y too), the
 * arrows nudge the selection (ten units with Shift), Escape cancels or
 * clears, and Cmd or Ctrl with A selects everything.
 */
export const DEFAULT_KEYMAP: Keymap = e => {
  const command = e.metaKey || e.ctrlKey;
  if (e.altKey) return null;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (command) {
    if (key === 'z') return { type: e.shiftKey ? 'redo' : 'undo' };
    if (key === 'y' && !e.shiftKey) return { type: 'redo' };
    if (key === 'a' && !e.shiftKey) return { type: 'select-all' };
    return null;
  }
  if (key === 'Delete' || key === 'Backspace') return { type: 'delete' };
  if (key === 'Escape') return { type: 'escape' };
  const arrow = ARROWS[key];
  if (arrow) {
    const step = e.shiftKey ? NUDGE_FAR : NUDGE;
    return { type: 'nudge', dx: arrow[0] * step, dy: arrow[1] * step };
  }
  return null;
};
