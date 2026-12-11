// The text field the editor shows over an element while its text is
// edited, as a plain record: where it sits in canvas units, the font,
// colours and alignment the drawn text has there, and what to select when
// it appears. A binding builds a real text field from it (the canvas uses
// a `textarea`) and reports back what happens in it as `FieldEvent`s; the
// decisions are the session's.

import type { Id, Point, RunStyle, TextRun } from '@drawsmith/core';
import type { RunStyleOver } from '@drawsmith/core/edit';

/** A text field over the diagram. */
export interface TextField {
  /** The element whose text is edited. */
  id: Id;
  kind: 'node' | 'edge' | 'group';
  /** Which of its drawn parts the text belongs to: `cell` is one cell of
   *  a row of a table or a class box, typed as plain text with no looks. */
  part: 'node' | 'edge-label' | 'frame-title' | 'cell';
  /** With `part` `cell`: which row of the node and which of the cells
   *  drawn in it, each from 0 (`rowBoxes`). */
  cell?: { compartment: number; row: number; column: number };
  /** Counts the fields shown in a session: a new number is a new field,
   *  to be built afresh with `initial`; the same number is the same field
   *  moved or restyled, whose text the person is typing. */
  serial: number;
  /** The text the field starts with. */
  initial: string;
  /** The label's runs as the document holds them now, kept in step with
   *  what is typed (new text takes the look of the text before it) and
   *  changed by the field's chords (Mod+B, Mod+I, Mod+U, Mod+Shift+X and
   *  Mod+\\) over its selection. A field of plain text may leave them
   *  undrawn; null when the label is in one look. */
  runs: TextRun[] | null;
  /** The text as the session holds it now: `initial` with what has been
   *  typed since. */
  value: string;
  /** The label's runs with their looks as CSS, in the order they are
   *  typed, for a field that shows them while they are typed (the
   *  canvas's does); null when the label is in one look. */
  looks: FieldRun[] | null;
  /** Where the selection is in `value`, as UTF-16 offsets: as the field
   *  last reported it, or where the session put it (after a paste or an
   *  undo of its own). */
  selection: { from: number; to: number };
  /** The look over the selection, for a formatting bar: each field every
   *  selected character shares, and those that differ. */
  over: RunStyleOver;
  /** Counts the changes the session made to the field's text or looks
   *  itself: a chord, a look given with a `style` event, a paste it
   *  placed, an undo of its own. A binding that shows looks draws `value`
   *  and `looks` again, with `selection`, when it changes. What is typed
   *  in the field never changes it. */
  revision: number;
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

/**
 * A stretch of a field's text in one look, each field resolved to the CSS
 * value the drawing uses. A field left out is the field's own.
 */
export interface FieldRun {
  text: string;
  /** A CSS colour. */
  color?: string;
  /** A CSS font family list. */
  fontFamily?: string;
  /** In canvas units, at the field's scale. */
  fontSize?: number;
  fontWeight?: number;
  /** False in an italic field for a run set upright. */
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  /** The address the run links to. */
  link?: string;
  /** Where an Arabic letter joins across the edge of the run to one in
   *  another face: a zero width joiner is to be shown (never typed) at
   *  that edge, as the drawing draws one, so the letter keeps its joined
   *  form in every engine. */
  join?: 'before' | 'after' | 'both';
}

/** What happened in a field. */
export type FieldEvent =
  /** The text changed; `value` is all of it. `runs`, from a field that
   *  shows looks, are the looks it shows over all of `value` (null for
   *  one look); without them the session keeps its runs in step with the
   *  text, new text taking the look before it. */
  | { type: 'input'; value: string; runs?: TextRun[] | null }
  /** Sets each field of `style` over the selection, as a formatting bar
   *  does. A `link` that `isUsableLink` refuses is not set. */
  | { type: 'style'; style: RunStyle }
  /** Clears `keys` of the look over the selection (every field when
   *  absent), so it takes the element's own. */
  | { type: 'unstyle'; keys?: (keyof RunStyle)[] }
  /** Something was pasted into the field: the clipboard's plain text and,
   *  when it has some, its HTML. The session places it when the HTML
   *  carries a look the label can hold (bold, italic, underline, a line
   *  through, a link), and answers `handled`; otherwise it answers `pass`
   *  and the field pastes the plain text itself. */
  | { type: 'paste'; text: string; html?: string }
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
  | { type: 'blur' }
  /** The selection in the field moved: from and to as offsets of its
   *  text in UTF-16 units, as a string's own indices are. */
  | { type: 'select'; from: number; to: number };

/**
 * What a binding does with a field event: `pass` leaves it to the field,
 * `handled` keeps the browser's default action from it, `newline` keeps
 * the default and puts a line break at the caret instead, and `link`
 * keeps the default and asks for the address of a link over the
 * selection (Mod+K), which comes back as a `style` event.
 */
export type FieldReply = 'pass' | 'handled' | 'newline' | 'link';
