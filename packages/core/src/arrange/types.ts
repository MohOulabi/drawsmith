/** The way a diagram flows: top to bottom, bottom to top, left to right or
 *  right to left. New boxes go after what points to them along it. */
export type Flow = 'TB' | 'BT' | 'LR' | 'RL';

/** A box in canvas units: its top-left corner and its size. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A box to keep or to place. */
export interface ArrangeBox {
  id: string;
  /** Its size now. */
  w: number;
  h: number;
  /** Where its top-left corner is. Absent (either one): the box is new and
   *  is given a place. */
  x?: number;
  y?: number;
  /** A box that never moves, whatever overlaps it. Only a box with a
   *  position can be pinned. */
  pinned?: boolean;
  /** Its size before this change, when it has changed. A box that grew
   *  pushes its neighbours away just enough; one that shrank moves nothing. */
  was?: { w: number; h: number };
  /** The frame it sits in. */
  frame?: string;
}

/** A frame round some boxes and frames: drawn around what it holds, and
 *  moved as one piece with it. */
export interface ArrangeFrame {
  id: string;
  /** The frame this one sits in. */
  frame?: string;
  /** Room between the frame and what it holds, as top, right, bottom and
   *  left. Absent: none. */
  pad?: [number, number, number, number];
  /** The narrowest the frame may be (room for its title, say). */
  minW?: number;
  /** Bounds the frame keeps at least, when its author gave it some. A frame
   *  with bounds and nothing in it is still a frame. */
  bounds?: Rect;
  /** A frame that never moves. A frame holding a pinned box never moves
   *  either. */
  pinned?: boolean;
}

/** A connection between two boxes or frames, from `from` to `to`. Only
 *  where new boxes go depends on connections; nothing else does. */
export interface ArrangeLink {
  from: string;
  to: string;
}

/** What `arrange` works on. */
export interface ArrangeInput {
  boxes: ArrangeBox[];
  frames?: ArrangeFrame[];
  links?: ArrangeLink[];
  /** Absent: `TB`. */
  flow?: Flow;
}

/** How tight things are packed. */
export interface ArrangeOptions {
  /** The least room between two boxes, or a box and a frame that does not
   *  hold it. Boxes that were already closer than this stay as close: only
   *  new overlaps are cleared. Absent: 40. */
  gap?: number;
  /** The room between a new box and what points to it along the flow.
   *  Absent: 56. */
  rankGap?: number;
}

/** A box or frame where it ended up. */
export interface Placed extends Rect {
  id: string;
}

/** What `arrange` gives back. */
export interface Arrangement {
  /** Every box, in the order given. */
  boxes: Placed[];
  /** Every frame that holds something or has bounds, in the order given. */
  frames: Placed[];
  /** The boxes that had no position and were given one, by id. */
  placed: string[];
  /** The boxes that had a position and were moved to make room, by id. */
  moved: string[];
}
