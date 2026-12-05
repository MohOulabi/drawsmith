/* How a kind's node looks where it stands, and the handles a kind shows
   by its things. Types only: both are plain data a kind answers with, so
   measuring and drawing read one answer and an editor draws the handles
   itself. */

import type { Rect } from '../geometry/types';
import type { Id, NodeStyle, Point, ShapeName } from '../model/types';
import type { LandingRun } from './moves';

/**
 * What a node of a kind looks like where it stands: what it is measured
 * as and drawn as, in one answer, so its size and its drawing cannot
 * disagree. Every field left out is the node's own.
 */
export interface KindLook {
  /** The shape it is measured and drawn as. Absent: its own. */
  readonly shape?: ShapeName;
  /** Its look, as a node's own `style`, laid under the node's: a field
   *  the node sets itself wins. Its text size, weight and padding change
   *  the node's size. Absent: nothing under the node's own. */
  readonly style?: NodeStyle;
  /** How its shape is filled when its style names no fill: `soft`, the
   *  faint tint of its colour every node has, or `solid`, its colour
   *  itself with text in the ink that reads on it. Absent: `soft`. */
  readonly fill?: 'soft' | 'solid';
  /** True: no outline and no fill, and its text on a line along the
   *  bottom of its box. */
  readonly underline?: boolean;
  /** A small number drawn beside it, on the side its unit runs towards:
   *  how many things a folded branch hides. Absent: none. */
  readonly count?: number;
}

/** One of a kind's things as its handles are asked for. */
export interface KindThing {
  /** The node or the line. */
  readonly id: Id;
  /** Where it is drawn: a node's box, and for a line the box round its
   *  points. */
  readonly box: Rect;
  /** For a line, the points it is drawn through, from its `from` end to
   *  its `to` end. Absent for a node. */
  readonly points?: readonly Point[];
  /** It is selected. */
  readonly selected: boolean;
  /** The pointer is over it. */
  readonly hovered: boolean;
}

/** What is drawn in a kind's handle; see `KindHandle.glyph`. */
export type KindHandleGlyph =
  | 'plus'
  | 'grip'
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'square'
  | 'end';

/**
 * A handle a kind shows by one of its things: a small mark that is
 * pressed. It is data: the editor draws it, finds a press on it, reaches
 * it by key and says its name, so a kind holds no interface code. It
 * either runs a command, as a button does, or is the grip of one of the
 * kind's moves. One with both, with neither, or with no word of the
 * kind's to say is left out.
 */
export interface KindHandle {
  /** Its name among the handles of its thing. */
  readonly name: string;
  /** Where its middle is, in the diagram's coordinates: a place worked
   *  out from the thing's box. */
  readonly at: Point;
  /** How far from `at` it stands in screen pixels, the same at every
   *  zoom. Absent: on `at`. */
  readonly offset?: Point;
  /** What is drawn in it: `plus` for something added, `grip` for
   *  something dragged, `up`, `down`, `left` and `right` for an arrow
   *  that way (something moved earlier or later, up or across), `square`
   *  for a grip drawn and pressed as a resize handle is, and `end` for
   *  one drawn and pressed as the handle at a line's end is. Absent:
   *  `plus` with `run`, `grip` with `grip`. */
  readonly glyph?: KindHandleGlyph;
  /** The key of the kind's word that names it aloud. Absent: `name`. */
  readonly label?: string;
  /** A button: the command a click, a tap, Enter or Space runs as one
   *  undo step, a short name of the kind's own or a built-in command's,
   *  alone or with its arguments. The handle's thing is selected first,
   *  so a command with no arguments acts on it. */
  readonly run?: string | LandingRun;
  /** A grip: the `grip` of the move of the kind's that a drag from here
   *  starts, for the handle's thing. The arrow keys give that move's
   *  `step` while the handle is the one the keys are on. */
  readonly grip?: string;
}
