import type { Rect } from '../../geometry/types';
import type { Id } from '../../model/types';

/*
 * The scene: what to draw, as plain records in paint order. No functions,
 * no DOM, no React, so it crosses a worker boundary and compares byte for
 * byte.
 *
 * Each element record's `type` is its SVG tag and its other keys are
 * attribute names as React spells them (`strokeWidth`, `textAnchor`), so a
 * React renderer maps a record to an element with no knowledge of what it
 * draws, and the string renderer writes the same records as markup. The
 * shape records made by `shapeElements` are elements of this kind already.
 *
 * Opacity is said in one place for each thing. An element's own opacity
 * (the document's `style.opacity`) is on its items, as `SceneItem.opacity`,
 * and nowhere else: the item's group is drawn as one picture and then
 * faded, so its parts do not show through one another. A record's
 * `opacity` is for a part of an item that differs from the rest, as the
 * lines of a faded edge's label do, on a backing that stays opaque.
 *
 * Colours are CSS values: `var(--drawsmith-...)` for theme colours, a hex colour as
 * the document wrote it, `color-mix(...)` for the tint of a hex colour, or
 * `none`. Numbers are canvas units, rounded to 0.01.
 */

/** One path of a scene item, with its outline, fill and stroke. */
export interface ScenePath {
  type: 'path';
  d: string;
  fill: string;
  /** Set for icon glyphs that need it; the default is `nonzero`. */
  fillRule?: 'evenodd';
  stroke: string;
  strokeWidth?: number;
  strokeDasharray?: string;
  /** How far into the dash pattern the line starts. Absent: 0. */
  strokeDashoffset?: number;
  strokeLinecap?: 'round' | 'butt';
  strokeLinejoin?: 'round';
  /** Which pieces of its element this is, for a mark's style (see
   *  `MarkPiece`): a stable attribute a live view writes as is, so a page
   *  styles a piece without knowing where it sits in its item. `renderSvg`
   *  does not write it. */
  'data-drawsmith-piece'?: string;
  /** How opaque this part is drawn, from 0 to 1. Absent: 1. An element's
   *  own opacity is on its item, not here. */
  opacity?: number;
  /** How opaque its fill and its stroke are painted, from 0 to 1, each
   *  apart. Absent: 1. A shadow's copies are faded this way, which a
   *  browser paints with the path, where `opacity` draws a group of its
   *  own. */
  fillOpacity?: number;
  strokeOpacity?: number;
}

/** A straight line. */
export interface SceneLine {
  type: 'line';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  stroke: string;
  strokeWidth?: number;
  strokeDasharray?: string;
  /** Which pieces of its element this is, for a mark's style (see
   *  `MarkPiece`): a stable attribute a live view writes as is, so a page
   *  styles a piece without knowing where it sits in its item. `renderSvg`
   *  does not write it. */
  'data-drawsmith-piece'?: string;
  /** How opaque this part is drawn, from 0 to 1. Absent: 1. An element's
   *  own opacity is on its item, not here. */
  opacity?: number;
}

/** One line of text, drawn at its baseline. */
export interface SceneText {
  type: 'text';
  x: number;
  y: number;
  fill: string;
  /** A CSS font stack; absent: the diagram's default font. */
  fontFamily?: string;
  fontSize: number;
  fontWeight?: number;
  fontStyle?: 'italic';
  textAnchor: 'start' | 'middle' | 'end';
  /** Set for right-to-left text only; the diagram's default is `ltr`. */
  direction?: 'rtl';
  className?: string;
  /** Which pieces of its element this is, for a mark's style (see
   *  `MarkPiece`): a stable attribute a live view writes as is, so a page
   *  styles a piece without knowing where it sits in its item. `renderSvg`
   *  does not write it. */
  'data-drawsmith-piece'?: string;
  /** How opaque this part is drawn, from 0 to 1. Absent: 1. An element's
   *  own opacity is on its item, not here. */
  opacity?: number;
  /** A line under the words, through them, or both, drawn by the engine
   *  that sets the text. Absent: none. A line with `runs` carries its
   *  lines on its runs, since a run cannot take away a line its `<text>`
   *  draws. */
  textDecoration?: SceneTextDecoration;
  /** The whole line, in the order it is typed. With `runs` it is the line
   *  as read, and the runs are what is drawn. */
  text: string;
  /** The line cut into runs that look their own way, in the order the
   *  text is typed; the engine that sets the text puts them in reading
   *  order. Each field a run leaves out is the line's. Absent: the line is
   *  drawn in one look. A writer that does not know runs draws `text`. */
  runs?: SceneTextRun[];
}

/** Lines drawn with text: under it, through it, or both. */
export type SceneTextDecoration =
  | 'underline'
  | 'line-through'
  | 'underline line-through';

/**
 * A stretch of a line of text with a look of its own, as an SVG `<tspan>`
 * draws it. Its text may begin or end with a zero width joiner, written
 * where an Arabic letter joins across a change of face.
 */
export interface SceneTextRun {
  text: string;
  /** Its colour. Absent: the line's. */
  fill?: string;
  /** A CSS font stack. Absent: the line's. */
  fontFamily?: string;
  /** Absent: the line's. */
  fontSize?: number;
  /** Absent: the line's. */
  fontWeight?: number;
  /** `italic` in an upright line, `normal` in an italic one. Absent: the
   *  line's. */
  fontStyle?: 'italic' | 'normal';
  /** Its lines. Absent: none. */
  textDecoration?: SceneTextDecoration;
  /** A link its characters open, held to the one link guard by every
   *  writer, as an item's `href` is. Absent: none. */
  href?: string;
}

/** A group of elements, optionally translated. */
export interface SceneGroup {
  type: 'g';
  className?: string;
  'data-drawsmith-shape'?: string;
  transform?: string;
  /** How opaque this part is drawn, from 0 to 1. Absent: 1. An element's
   *  own opacity is on its item, not here. */
  opacity?: number;
  /** On the group of copies that draws its item's shadow, and nowhere
   *  else: the shadow's name. See `isShadowCopies`. */
  'data-drawsmith-shadow-copies'?: string;
  /** `none` on a group that a pointer passes through, as a shadow's
   *  copies do. */
  pointerEvents?: 'none';
  children: SceneElement[];
}

/**
 * A straight blend between two colours, which a path paints with by naming
 * it in its `fill` as `url(#<id>) <colour>`: the colour after the reference
 * is the first stop, which a writer that cannot paint a blend (or does not
 * find it) paints instead. It draws nothing itself, and lies in the item
 * whose paths name it, so an item drawn alone brings its own. Its id is a
 * function of what it holds; a writer puts the scope of its own drawing
 * before it, in the record and in every reference (`gradientId`,
 * `scopedPaint`), so two drawings on one page that hold the same blend in
 * different colour variables never paint with each other's.
 */
export interface SceneGradient {
  type: 'linearGradient';
  /** Letters, digits, `-` and `_`. */
  id: string;
  /** Always `userSpaceOnUse`: the points below are in the coordinates of
   *  the paths that paint with it. */
  gradientUnits: 'userSpaceOnUse';
  /** Where the first stop is. */
  x1: number;
  y1: number;
  /** Where the last stop is. */
  x2: number;
  y2: number;
  /** The stops, at least two, from 0 to 1. */
  children: SceneStop[];
}

/** One colour of a gradient, at a share of the way along it. */
export interface SceneStop {
  type: 'stop';
  /** From 0 to 1. */
  offset: number;
  stopColor: string;
}

/** Any element record. */
export type SceneElement =
  | ScenePath
  | SceneLine
  | SceneText
  | SceneGroup
  | SceneGradient;

/** What kind of document element an item draws. */
export type SceneKind = 'background' | 'group' | 'edge' | 'node';

/** Which part of the element an item is. */
export type ScenePart =
  | 'background'
  | 'frame'
  | 'frame-title'
  | 'band'
  | 'stem'
  | 'rail'
  | 'collapsed'
  | 'edge'
  | 'edge-label'
  | 'node';

/** How an item is turned: by `angle` degrees clockwise about the point
 *  (`x`, `y`). Every writer draws the item's elements inside one group
 *  turned so, inside its link. */
export interface SceneRotation {
  /** Degrees clockwise, from 0 up to but not 360. */
  angle: number;
  /** The point it turns about, across. */
  x: number;
  /** The point it turns about, down. */
  y: number;
}

/**
 * A shadow as an item carries it: one of the theme's, resolved. The
 * builder draws it from these, and the drawing's extent grows by its
 * reach.
 */
export interface SceneShadow {
  /** The name the theme gives it, written as `data-drawsmith-shadow`. */
  name: string;
  /** How far it falls to the right and down, in canvas units. */
  x: number;
  y: number;
  /** Blur radius in canvas units, as CSS counts it. */
  blur: number;
  /** The colour it is cast in: `var(--drawsmith-shadow-<name>,<the light
   *  mode's colour>)`, so a page's variable wins and a page without one
   *  still draws it. */
  color: string;
}

/**
 * One drawn piece of one document element. An edge is two items, its line
 * and its labels, because every label is drawn above every line.
 */
export interface SceneItem {
  /** The kind of document element this draws. */
  kind: SceneKind;
  /** Its id in the document; absent for the background. */
  id?: Id;
  part: ScenePart;
  /** A link the whole item opens, written as an `<a href>` round the
   *  item's elements where the output can hold a link. A writer leaves out
   *  one `isUsableLink` refuses. Absent: none. */
  href?: string;
  /** How opaque the item is drawn, as one group, from 0 to 1. Absent: 1.
   *  This is where an element's own opacity goes. */
  opacity?: number;
  /** The shadow the item casts from its outline. Absent: none. Only an
   *  item that draws its element's body has one (`node`, `band`, `frame`,
   *  `collapsed`), never a line. The builder draws it into the item's
   *  elements as a group of copies (see `castShadows`), so a writer reads
   *  this only for `data-drawsmith-shadow`. */
  shadow?: SceneShadow;
  /** How the item's elements are turned: a node's angle about the centre
   *  of its box, on the node's own item. Its elements are those of the
   *  node unturned. Absent: not turned. */
  rotation?: SceneRotation;
  elements: SceneElement[];
}

/** A diagram ready to draw. */
export interface Scene {
  /** The area to show: everything drawn, with the canvas padding. */
  viewBox: Rect;
  /** A short accessible name, such as `Flowchart`. */
  title: string;
  /** A one-line accessible description. */
  description: string;
  /** Every item, in paint order: background, frames (outer beneath inner)
   *  and collapsed groups, sequence bands, lifeline stems, edges, frame
   *  titles, edge labels, nodes. */
  items: SceneItem[];
}
