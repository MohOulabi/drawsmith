/**
 * Computed geometry: where everything in a document ends up.
 *
 * A document says what a diagram is. These records say how big each part is
 * and where it is drawn. Sizing produces `Sizes`, layout turns a document and
 * its sizes into a `Geometry`, and the scene is built from the document and
 * its geometry. All of them are plain JSON in document order, so they cross a
 * worker boundary, cache well and compare byte for byte.
 */

import type { Id, Padding, Point } from '../model/types';

/** A width and a height in canvas units. */
export interface Size {
  /** Width. */
  w: number;
  /** Height. */
  h: number;
}

/** A box in canvas units: its top-left corner and its size. */
export interface Rect extends Size {
  /** Left edge. */
  x: number;
  /** Top edge. */
  y: number;
}

/** The size of one node's box. */
export interface NodeSize extends Size {
  /** The node's id. */
  id: Id;
  /** Sequence fragments only: the size of the operator's tab, when the
   *  fragment has an operator. */
  tab?: Size;
  /** Sequence fragments only: the size of the guard's text beside the
   *  operator tab, when the fragment has a guard. */
  guard?: Size;
  /** Sequence fragments only: the size of each later section's label, one
   *  per entry of the node's `branches`, in the same order. */
  sections?: Size[];
  /** A mind map's leaf drawn as its text on a line along the bottom of its
   *  box, with no outline: a line arriving at it ends at the near end of
   *  that line. Absent: an ordinary box. */
  underline?: boolean;
}

/** The room one group's title needs inside its frame. */
export interface GroupTitleSize extends Size {
  /** The group's id. */
  id: Id;
}

/** The sizes of one edge's labels. A label the edge does not have is absent. */
export interface EdgeLabelSizes {
  /** The edge's id. */
  id: Id;
  /** The label at the middle of the edge. */
  label?: Size;
  /** The label at the `from` end. */
  fromLabel?: Size;
  /** The label at the `to` end. */
  toLabel?: Size;
}

/**
 * What layout needs to know before it can place anything: how big every
 * visible part is. Hidden nodes, edges and group frames are left out.
 */
export interface Sizes {
  /** Every visible node, in document order: the size its author gave it, or
   *  one fitted to its content. */
  nodes: NodeSize[];
  /** Every visible group that has a title, in document order. */
  groupTitles: GroupTitleSize[];
  /** Every visible edge that has at least one label, in document order. */
  edgeLabels: EdgeLabelSizes[];
  /** The room inside a frame where its group gives no `style.padding`:
   *  the theme's `frame.padding`. Absent: the default room. */
  framePadding?: number | Padding;
}

/** Where one node's box is drawn: the box before turning, and how far it
 *  is turned about its centre. */
export interface NodeBox extends Rect {
  /** The node's id. */
  id: Id;
  /** How far the box is drawn turned, in degrees clockwise about its
   *  centre: the node's angle where it may turn (`angleOf`). Absent: not
   *  turned. */
  angle?: number;
  /** Whether the box's content is drawn mirrored left to right about its
   *  centre, before it is turned: the node's `flipX` where it may flip
   *  (`flipOf`). The box itself is the same either way. Absent: not
   *  mirrored. */
  flipX?: true;
  /** As `flipX`, top to bottom. Absent: not mirrored. */
  flipY?: true;
  /** Sequence lifelines: how far the dashed stem runs below the header box,
   *  in canvas units. Absent: the node's own `stem`, or to the bottom of the
   *  drawing. */
  stem?: number;
  /** Sequence fragments: where the dashed rule above each later section is
   *  drawn, as a vertical position for each of the node's `branches`, in
   *  order. Absent: between the messages either side of the section's
   *  start. */
  sections?: number[];
}

/** Where one group's frame is drawn. */
export interface GroupBox extends Rect {
  /** The group's id. */
  id: Id;
}

/** Where one edge runs and where its labels sit. */
export interface EdgePath {
  /** The edge's id. */
  id: Id;
  /** The line from the `from` end to the `to` end, as the points it passes
   *  through: the two ends and every corner between them. At least two
   *  points. How the line is drawn through them (sharp or rounded corners, a
   *  curve) is the renderer's choice, from the edge's routing. */
  points: Point[];
  /** The box of the label at the middle of the edge. */
  label?: Rect;
  /** The box of the label at the `from` end. */
  fromLabel?: Rect;
  /** The box of the label at the `to` end. */
  toLabel?: Rect;
  /** `to` for a dashed line whose `to` end is merged with other lines and
   *  whose `from` end is not: its dashes are counted from the `to` end, so
   *  they fall in step with the others' on the stretch they share. Absent:
   *  counted from the `from` end. */
  dashFrom?: 'to';
}

/** Where one region is drawn: a group whose own rule (a mind map, a
 *  sequence diagram, a host's layout) places its members. */
export interface RegionBox extends Rect {
  /** The region's group. */
  id: Id;
  /** Where its rule's own frame starts: what the group's stored `x` and
   *  `y` say, or where the region was placed when it stores none. A mind
   *  map's root is centred there; a sequence diagram draws from it. */
  origin: Point;
}

/**
 * Where every visible part of a document is drawn. Hidden nodes and edges are
 * left out, and so are the frames of groups that are not drawn.
 */
export interface Geometry {
  /** Every visible node, in document order. */
  nodes: NodeBox[];
  /** Every group that is drawn as a frame, in document order. */
  groups: GroupBox[];
  /** Every visible edge, in document order. */
  edges: EdgePath[];
  /** Every region whose rule places its members, in `groups` order, drawn
   *  as a frame or not: the box round all it draws (a lifeline's stem,
   *  its lines and their labels included), and, for a drawn frame, the
   *  frame's own box. Absent when the document has none. */
  regions?: RegionBox[];
  /** The box around everything above. Width and height are 0 for an empty
   *  document. */
  bounds: Rect;
}
