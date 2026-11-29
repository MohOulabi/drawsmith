// The text field the editor shows over an element while its text is
// edited, as a plain record: where it sits in canvas units, the font,
// colours and alignment the drawn text has there, and what to select when
// it appears. A binding builds a real text field from it (the canvas uses
// a `textarea`) and reports back what happens in it as `FieldEvent`s; the
// decisions are the session's.

import type { Id, Point } from '@drawsmith/core';

/** A text field over the diagram. */
export interface TextField {
  /** The element whose text is edited. */
  id: Id;
  kind: 'node' | 'edge' | 'group';
  /** Which of its drawn parts the text belongs to. */
  part: 'node' | 'edge-label' | 'frame-title';
  /** Counts the fields shown in a session: a new number is a new field,
   *  to be built afresh with `initial`; the same number is the same field
   *  moved or restyled, whose text the person is typing. */
  serial: number;
  /** The text the field starts with. */
  initial: string;
  /** What is selected when it appears: all of the text, or nothing with
   *  the caret at the end. */
  select: 'all' | 'end';
  /** Its accessible name, such as `Edit label of Orders service`. */
  name: string;
  /** The box the lines are laid out in, in canvas units: lines wrap at
   *  `w`, and the first line's box starts at `y`. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Room kept left and right of the box, in canvas units, for the caret
   *  and the backing; the field's outer box is `pad` wider each side. */
  pad: number;
  /** The physical side the lines are aligned to. */
  align: 'left' | 'center' | 'right';
  /** In canvas units. */
  fontSize: number;
  fontWeight: number;
  /** A CSS font family, or null for the one the scene is drawn in. */
  fontFamily: string | null;
  italic: boolean;
  /** From one baseline to the next, in canvas units. */
  lineHeight: number;
  /** The text colour, a CSS colour (usually a `var(--drawsmith-*)`). */
  color: string;
  /** What is drawn behind the text where the drawn text has a backing (an
   *  edge label, a frame title); null for none. */
  background: string | null;
  /** The width of the outline round the field, in canvas units, so that
   *  it is one pixel on screen. Drawn in `--drawsmith-selection`. */
  outline: number;
  /** How far the field is turned, in degrees clockwise about `origin`,
   *  when it edits the label of a turned node: everything above is in the
   *  node's own frame, and the field is turned with the node so the words
   *  are edited where they are drawn. Absent: not turned. */
  angle?: number;
  /** The point the field turns about, in canvas units: the middle of the
   *  node's box. Present with `angle`. */
  origin?: Point;
}

/** What happened in a field. */
export type FieldEvent =
  /** The text changed; `value` is all of it. */
  | { type: 'input'; value: string }
  /** A key went down in the field. `composing` is true while an input
   *  method is composing (`isComposing`, or `keyCode` 229). */
  | {
      type: 'key';
      key: string;
      shift: boolean;
      alt: boolean;
      /** Cmd on a Mac, Ctrl elsewhere. */
      mod: boolean;
      composing: boolean;
    }
  /** Focus left the field for something else on the page. */
  | { type: 'blur' };

/**
 * What a binding does with a field event: `pass` leaves it to the field,
 * `handled` keeps the browser's default action from it, and `newline`
 * keeps the default and puts a line break at the caret instead.
 */
export type FieldReply = 'pass' | 'handled' | 'newline';
