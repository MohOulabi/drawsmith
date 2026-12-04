/* The router's data. Everything is plain: boxes, points and ids, with no
   idea of documents, shapes or layout engines. Coordinates are canvas units
   with y growing downwards. */

/** A point. */
export interface Point {
  x: number;
  y: number;
}

/** A box: its top-left corner and its size. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A side of a box. */
export type Side = 'top' | 'right' | 'bottom' | 'left';

/**
 * Something edges must go around: a node. Its box is what routes keep clear
 * of. A shape that is not a rectangle also gives its outline, so that edge
 * ends touch the shape and not the air beside it.
 */
export interface Obstacle extends Box {
  /** Unique among obstacles and frames. */
  id: string;
  /** The shape's outline as closed polygons in canvas units, inside the
   *  box. Absent: the box itself. */
  outline?: Point[][];
}

/**
 * A group frame. Edges may pass through a frame's border, at a cost, so they
 * cross only the borders they must. Frames may nest; nesting is read from
 * the boxes.
 */
export interface Frame extends Box {
  /** Unique among obstacles and frames. */
  id: string;
}

/** One end of an edge. */
export interface EdgeEnd {
  /** The obstacle or frame the edge ends at. */
  id: string;
  /** The sides the edge may use at this end. Absent or empty: any side. */
  sides?: Side[];
  /** An exact port: the route ends at this point, leaving at right angles
   *  to the first of `sides` (or to the box side nearest the point). It is
   *  never moved, not even to spread edges apart: the other ends on that
   *  side are spread round it. */
  port?: Point;
  /** With one side in `sides` and no `port`: the end wishes the middle of
   *  that side, and the ends there that wish it share it evenly about the
   *  middle, rather than sitting in line with their other ends. Absent:
   *  the router places the end along its side. */
  middle?: boolean;
  /** How wide what the route draws at this end is, across the line (an
   *  arrowhead). Where ends share a side with an end that wishes its
   *  middle or is fixed, neighbours keep half of each one's width apart
   *  plus the spacing, and never less than they would otherwise. Absent:
   *  the line alone. */
  width?: number;
  /** The straight run the route keeps at this end, from the outline out to
   *  its first corner, for an arrowhead and the corner's rounding. Absent:
   *  the router's `run` at the `to` end, its `margin` at the `from` end. */
  run?: number;
  /** The bus the end rides: ends on the same side of the same box (or at
   *  the same exact port) with the same name share one place, and their
   *  routes are drawn as one line from it, a lead straight out and a bar
   *  square to it, until each turns off to its own end. A name only one
   *  end there gives is no bus. Absent: the end rides none. */
  bus?: string;
}

/** An edge to route. */
export interface EdgeRequest {
  /** Unique among edges. */
  id: string;
  from: EdgeEnd;
  to: EdgeEnd;
  /** Points the user fixed: the route passes through each, in order. */
  waypoints?: Point[];
  /** Self-loops only: the side the loop bows out from. Absent: `right`. */
  loopSide?: Side;
  /** The size of the edge's middle label, to find label slots for. */
  label?: { w: number; h: number };
  /** The route this edge had in the previous frame. A new route that is
   *  only a little cheaper does not replace its shape, so routes do not
   *  flip between two near-equal paths while something moves. */
  previous?: Point[];
  /** The route this edge is drawn with. It is kept as given, and its ends
   *  hold their places on their sides while other edges are spread, until
   *  a move or `reroute` marks the edge. Absent: the edge is routed. */
  route?: Point[];
}

/** Everything one routing call needs. */
export interface RouteInput {
  obstacles: Obstacle[];
  frames?: Frame[];
  /** Boxes that are only ends: an edge ends on one's border as on a
   *  frame's (from inside when its other end lies inside it), and routes
   *  neither go round it nor pay to cross its border. */
  targets?: Frame[];
  edges: EdgeRequest[];
}

/**
 * Where a label's centre may sit along one straight stretch of a route:
 * anywhere on the line from `a` to `b` (which may be the same point). A
 * label of the requested size centred there covers no obstacle and keeps
 * clear of the route's corners and arrowheads.
 */
export interface LabelSlot {
  a: Point;
  b: Point;
}

/** One routed edge. */
export interface RoutedEdge {
  id: string;
  /** Both ends and every corner, in order from `from` to `to`. Each end is
   *  on its obstacle's outline, or on its frame's border. */
  points: Point[];
  /** Where a label of the requested size fits, longest stretch first.
   *  Present only when the edge asked for a label size. */
  slots?: LabelSlot[];
  /** True when no clear route was found and the edge got a plain elbow
   *  that may cross obstacles. */
  failed?: true;
}

/** How the router spaces and weighs its routes, where every field has a default. */
export interface RouterOptions {
  /** Clearance kept around obstacles. Default 12. */
  margin?: number;
  /** Straight run kept into the `to` end when the edge gives none: about
   *  an arrowhead and a corner's rounding. Default 22. */
  run?: number;
  /** Radius of the rounded corners the drawing will use. Nudging never
   *  makes a stretch between two corners shorter than twice this. Default
   *  8. */
  cornerRadius?: number;
  /** Distance kept between parallel edges in one corridor. Default 8. */
  spacing?: number;
  /** Cost of one bend, in canvas units of length. Default 40. */
  bendCost?: number;
  /** Cost of crossing another edge. Default 30. */
  crossingCost?: number;
  /** Cost of crossing one frame border. Default 120. */
  frameCost?: number;
  /** Cost of each unit of length run alongside a frame border nearer than
   *  `margin`, on top of the length itself. Default 0. */
  borderCost?: number;
  /** How much cheaper a different route must be before it replaces the
   *  previous one, as a fraction of its cost. Default 0.15. */
  hysteresis?: number;
}

/** What every field of `RouterOptions` is when it is not given. Code that
 *  keeps room the way the router does (a clearance round a box, the gap
 *  between parallel lines, a corner's rounding) reads it from here. */
export const ROUTER_DEFAULTS: Readonly<Required<RouterOptions>> = {
  margin: 12,
  run: 22,
  cornerRadius: 8,
  spacing: 8,
  bendCost: 40,
  crossingCost: 30,
  frameCost: 120,
  borderCost: 0,
  hysteresis: 0.15,
};
