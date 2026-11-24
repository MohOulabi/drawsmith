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

/** A path. */
export interface ScenePath {
  type: 'path';
  d: string;
  fill: string;
  /** Set for icon glyphs that need it; the default is `nonzero`. */
  fillRule?: 'evenodd';
  stroke: string;
  strokeWidth?: number;
  strokeDasharray?: string;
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
  text: string;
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
  children: SceneElement[];
}

/** Any element record. */
export type SceneElement = ScenePath | SceneLine | SceneText | SceneGroup;

/** What kind of document element an item draws. */
export type SceneKind = 'background' | 'group' | 'edge' | 'node';

/** Which part of the element an item is. */
export type ScenePart =
  | 'background'
  | 'frame'
  | 'frame-title'
  | 'band'
  | 'stem'
  | 'collapsed'
  | 'edge'
  | 'edge-label'
  | 'node';

/**
 * A shadow as an item carries it: one of the theme's, resolved, so a
 * writer needs nothing but the item to draw it.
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
  /**
   * How far the filter that draws it reaches past the item's own box on
   * each axis, as a power of two of the box's width and of its height.
   * Unlike the rest, which are the theme's, this is the item's: the
   * builder works it out from what the item draws, after any
   * `transformScene`, and gives none to an item with nothing that has a
   * width and a height to cast from. A shadow without it is not drawn.
   */
  room?: [x: number, y: number];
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
  /** The shadow the whole item casts, its words included. Absent: none.
   *  Only an item that draws its element's body has one (`node`, `band`,
   *  `frame`, `collapsed`), never a line. */
  shadow?: SceneShadow;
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
