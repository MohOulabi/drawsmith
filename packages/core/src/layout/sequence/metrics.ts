/* The spacing of a sequence diagram, in canvas units. Everything layout
   decides about a sequence diagram's look is here, so a later drawing pass
   can tune it in one place. */

/** Least space between two neighbouring lifeline header boxes. */
export const HEADER_GAP = 40;
/** Space between a message label and either end of its line, so the label
 *  never sits on an arrowhead or on the lifeline it leaves from. */
export const LABEL_MARGIN = 14;
/** Shortest message line, for a message without a label. */
export const MIN_LINE = 48;
/** While text arrives, a lifeline new beside one already drawn stands at
 *  least this far from it, stem to stem: room for a message label as wide
 *  as most are, so the lifelines after it need not move for each message
 *  that comes. The fresh layout at the end gives each gap what it needs. */
export const ARRIVING_GAP = 280;

/** Space between the bottom of one row and the top of what comes next. */
export const ROW_GAP = 14;
/** Space between a message label and its line. */
export const LABEL_GAP = 3;
/** From the bottom of one row to the line of a message without a label. */
export const BARE_ROW = 28;

/** How far a self-message's loop reaches out from its lifeline. */
export const LOOP_W = 36;
/** How far a self-message's loop drops before it comes back. */
export const LOOP_H = 22;
/** Space between the start of a self-message's loop and its label. */
export const SELF_LABEL_DX = 6;

/** Width of an activation bar whose node gives none. */
export const BAR_W = 12;
/** Least space between two neighbouring stems, however close a person
 *  spaces them: an activation bar's width, so two tails never meet or
 *  pass. */
export const LEAST_STEM_GAP = BAR_W;
/** How far a nested activation bar is moved sideways from the one it is
 *  in. */
export const BAR_NEST = 6;
/** How far an activation bar reaches above its first message and below its
 *  last row. */
export const BAR_PAD = 6;

/** Shortest activation bar, so a bar over one message still reads as a
 *  bar. */
export const BAR_MIN_H = 24;
/** Height of a fragment's tab, where the operator and the guard are drawn
 *  (the tallest the fragment shape makes it). */
export const TAB_H = 22;
/** Widest a fragment's tab gets (the fragment shape's limit). */
export const TAB_W = 62;
/** Space the drawing leaves between a fragment's side or tab and the guard
 *  or a section label. */
export const TEXT_INSET = 8;
/** Space below the tab before the fragment's first content. */
export const TAB_GAP = 4;
/** Space above a fragment's top edge. */
export const FRAG_GAP = 10;
/** Space between a fragment's side and what it holds. */
export const FRAG_PAD_X = 24;
/** Space between a fragment's bottom and its last row. */
export const FRAG_PAD_BOTTOM = 12;
/** Space between a fragment and a fragment nested inside it. */
export const FRAG_NEST = 10;
/** Shortest fragment, so an empty one still reads as a box. */
export const FRAG_MIN_H = 48;
/** Narrowest fragment: room for the tab and a short guard. */
export const FRAG_MIN_W = 140;
/** Space above a section's dashed rule. */
export const SECTION_GAP = 12;
/** Room below a section's rule for the section's label: one line of edge
 *  label text in the default theme, and the gap the drawing leaves above
 *  it. Sizes do not carry this label's size, so it is fixed here. */
export const SECTION_H = 20;

/** Space above a note. */
export const NOTE_GAP = 12;
/** How far a note over lifelines reaches past the outermost stems. */
export const NOTE_OVERHANG = 18;
/** Space between a note beside a lifeline and that lifeline's stem. */
export const NOTE_SIDE_GAP = 10;

/** How far stems run on below the last row. */
export const STEM_TAIL = 24;
/** Space between the sequence and the nodes placed below it. */
export const OTHER_GAP = 48;
/** Least space between two nodes placed below the sequence; more when a
 *  connector label between them needs it. */
export const OTHER_SPACING = 32;
