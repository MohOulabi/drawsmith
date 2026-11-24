/** A box in canvas units: its top-left corner, width and height. The field
 *  names are those of a layout's `NodeBox`, so geometry boxes can be passed
 *  as they are. */
export interface SnapRect {
  /** Left edge. */
  readonly x: number;
  /** Top edge. */
  readonly y: number;
  /** Width. */
  readonly w: number;
  /** Height. */
  readonly h: number;
}

/** A box that stays still while something else is dragged. */
export interface SnapBox extends SnapRect {
  /** Names the box in guides. */
  readonly id: string;
}

/** A point in canvas units. */
export interface SnapPoint {
  /** Across. */
  readonly x: number;
  /** Down. */
  readonly y: number;
}

/** A point an edge end can attach to. */
export interface SnapPort extends SnapPoint {
  /** Names the port in the answer. */
  readonly id: string;
}

/** An axis: `x` runs across, `y` down. */
export type SnapAxis = 'x' | 'y';

/** A line of a box along one axis: on `x` its left edge, centre and right
 *  edge; on `y` its top, middle and bottom. */
export type SnapSide = 'start' | 'center' | 'end';

/** What moved a position: lining up with another box, taking another
 *  box's width or height (a resize only), matching a gap between boxes,
 *  or the grid. */
export type SnapKind = 'align' | 'size' | 'spacing' | 'grid';

/** The handle being dragged in a resize, by compass point: `e` moves the
 *  right edge, `nw` the top and left edges, and so on. */
export type SnapHandle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

/** How snapping behaves. Every field may be given when the session is made
 *  and again on any call, where it wins for that call. */
export interface SnapOptions {
  /** Screen pixels per canvas unit, so that the reach stays the same on
   *  screen at any zoom. Default 1. */
  zoom?: number;
  /** How far a snap may reach, in screen pixels. A snap never moves the
   *  asked position further than this. Default 6. */
  distance?: number;
  /** Line up edges and centres with other boxes. Default true. */
  align?: boolean;
  /** Match the gaps between neighbouring boxes. Default true. */
  spacing?: boolean;
  /** While resizing, take the width or height of a box in the resized
   *  box's own row or column. Default true. */
  sameSize?: boolean;
  /** The grid size in canvas units; 0 or absent turns the grid off. */
  grid?: number;
  /** Turns snapping off, as a held modifier key does: the asked movement is
   *  returned unchanged with no guides. */
  off?: boolean;
}

/** Options for making a session. */
export interface SnapSessionOptions extends SnapOptions {
  /** The part of the canvas on screen. Boxes further than half its size
   *  outside it are left out of the session. */
  view?: SnapRect;
}

/** One still box on an alignment guide, and which of its lines lies on
 *  it. */
export interface SnapRef {
  /** The box's id. */
  readonly id: string;
  /** Its line on the guide. */
  readonly side: SnapSide;
}

/** A line to draw where the moving set lines up with still boxes. */
export interface AlignGuide {
  readonly kind: 'align';
  /** `x`: a vertical line at x = `at`; `y`: a horizontal line at y =
   *  `at`. */
  readonly axis: SnapAxis;
  /** Where the line is. */
  readonly at: number;
  /** Where it starts along the other axis, spanning every box on it. */
  readonly from: number;
  /** Where it ends along the other axis. */
  readonly to: number;
  /** The line of the moving set (or the resized edge) on the guide. */
  readonly side: SnapSide;
  /** The still boxes on the line, in id order. */
  readonly boxes: readonly SnapRef[];
}

/** One gap between two boxes, to be drawn as a marker. */
export interface SnapGap {
  /** The box before the gap; null for the moving set. */
  readonly before: string | null;
  /** The box after the gap; null for the moving set. */
  readonly after: string | null;
  /** Where the gap starts along the guide's axis. */
  readonly start: number;
  /** Where it ends. */
  readonly end: number;
  /** Where to draw it along the other axis: the middle of the stretch the
   *  two boxes share. */
  readonly at: number;
}

/** Gaps of equal size, one of them next to the moving set. */
export interface GapGuide {
  readonly kind: 'gap';
  /** The axis the gaps are measured along. */
  readonly axis: SnapAxis;
  /** The size every gap shares. */
  readonly size: number;
  /** The gaps, in order along the axis. */
  readonly gaps: readonly SnapGap[];
}

/** One box on a size guide, to be marked along the side that matches. */
export interface SnapSized {
  /** The box's id; null for the resized box. */
  readonly id: string | null;
  /** Where the side starts along the guide's axis. */
  readonly start: number;
  /** Where it ends. */
  readonly end: number;
  /** The box's far edge on the other axis (its bottom for a width, its
   *  right edge for a height), which the marker is drawn beyond. */
  readonly at: number;
}

/** The resized box and still boxes of its width or height. */
export interface SizeGuide {
  readonly kind: 'size';
  /** `x`: the widths match; `y`: the heights. */
  readonly axis: SnapAxis;
  /** The size they share. */
  readonly size: number;
  /** The resized box first, then at most four still boxes: the nearest
   *  match before it and after it along the axis, then the nearest before
   *  and after it on the other axis. */
  readonly boxes: readonly SnapSized[];
}

/** Something to draw while a snap holds. More kinds may come: draw
 *  nothing for one you do not know. */
export type SnapGuide = AlignGuide | SizeGuide | GapGuide;

/** The answer for a move. */
export interface SnapMove {
  /** The movement across to use, the asked one plus at most the reach. */
  readonly dx: number;
  /** The movement down to use. */
  readonly dy: number;
  /** What snapped the movement across; null when nothing did. */
  readonly x: SnapKind | null;
  /** What snapped the movement down. */
  readonly y: SnapKind | null;
  /** The guides, every `x` one before every `y` one: alignment lines in
   *  side order, then a size guide (a resize only), then gaps. */
  readonly guides: readonly SnapGuide[];
}

/** The answer for a resize. */
export interface SnapResize {
  /** The box to use. */
  readonly box: SnapRect;
  /** What snapped the moving edge across; null when nothing did. */
  readonly x: SnapKind | null;
  /** What snapped the moving edge down. */
  readonly y: SnapKind | null;
  /** The guides, ordered as for a move. */
  readonly guides: readonly SnapGuide[];
}

/** The answer for an edge end near ports. */
export interface PortSnap {
  /** Where the end goes: the nearest port in reach, else the point
   *  asked. */
  readonly x: number;
  /** Where the end goes, down. */
  readonly y: number;
  /** The id of the port it attached to, or null. */
  readonly port: string | null;
  /** Every port in reach, nearest first. */
  readonly near: readonly string[];
}

/** A snapping session over boxes that stay still, made once per drag. */
export interface Snapper {
  /** Snaps the movement of a set of boxes (one or many, taken together by
   *  the box round them), asked by the pointer as `dx`, `dy` from where
   *  the boxes are. */
  move(
    moving: readonly SnapRect[],
    dx: number,
    dy: number,
    options?: SnapOptions
  ): SnapMove;
  /** Snaps a resize: the edges of `box` that `handle` names move by `dx`,
   *  `dy` and the others hold. The caller keeps sizes positive; a snap is
   *  never taken that would make one zero or less. */
  resize(
    box: SnapRect,
    handle: SnapHandle,
    dx: number,
    dy: number,
    options?: SnapOptions
  ): SnapResize;
}
