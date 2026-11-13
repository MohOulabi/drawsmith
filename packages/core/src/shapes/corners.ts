/**
 * The corner radii the built-in shapes draw from: one small scale, so a
 * design says how round things are once and every shape follows. A step
 * names a kind of corner, not a shape, and several shapes share one. A
 * node's own `style.radius` wins over the step wherever the shape has a
 * single corner radius.
 *
 * The theme holds the scale (`node.radii`); a registry given it with
 * `withCorners` hands it to every outline, so the drawing, layout, routing
 * and hit testing all see the same corners.
 */
export interface ShapeCorners {
  /** Boxes that should read as square-cornered: `rect`, and the nodes
   *  drawn as one (class and entity boxes). */
  rect: number;
  /** Boxes that should read as round: `round`, and the bubble of a
   *  `callout`. */
  round: number;
  /** The head of a sequence lifeline. */
  lifeline: number;
  /** Boxes whose inner rules or tabs meet their sides, kept tighter than
   *  `rect` so the rules meet straight edges: `predefined`,
   *  `internalStorage` and `component`, and the ends of a fork bar
   *  (`bar`). */
  soft: number;
  /** The smallest marks: the two tabs on a `component`. */
  fine: number;
}

/** The scale the default theme uses. */
export const DEFAULT_CORNERS: ShapeCorners = {
  rect: 2,
  round: 10,
  lifeline: 2,
  soft: 1.5,
  fine: 0.75,
};
