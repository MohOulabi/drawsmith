/*
 * The shapes an icon set has, as the engine reads them (`IconSet` in
 * `@drawsmith/core/svg`). They are written out here rather than imported,
 * so this package depends on nothing; the engine's drawing scripts and the
 * example app pass these sets where the engine's type is expected, so the
 * type check notices if the two drift apart.
 */

/** One path of a glyph. */
export interface IconPath {
  /** SVG path data, in the glyph's view box. */
  d: string;
  /** `fill` fills the path; `stroke` draws its outline with round caps and
   *  joins. */
  paint: 'fill' | 'stroke';
  /** For `stroke`: the line width in view box units. */
  strokeWidth?: number;
  /** For `fill`: `evenodd` when holes are made by direction-free overlap. */
  fillRule?: 'evenodd';
  /** A colour the path keeps whatever the node's colour, as hex. Absent:
   *  the node's icon colour. */
  color?: string;
}

/** A glyph: paths in a view box, drawn scaled to a square. */
export interface IconGlyph {
  /** As an SVG `viewBox`: left, top, width, height. */
  viewBox: readonly [number, number, number, number];
  /** Drawn in order. */
  paths: readonly IconPath[];
}

/** The icons a renderer can draw. */
export interface IconSet {
  /** Whether the set draws the icon named by a node's `icon`. */
  has(name: string): boolean;
  /** The glyph for a name the set has; undefined for any other. */
  get(name: string): IconGlyph | undefined;
  /** What an icon picker shows for the set. */
  readonly label?: string | undefined;
  /** The icon names a picker offers, in order. */
  names?(): readonly string[];
  /** The sets this one was combined from, in order. */
  readonly sets?: readonly IconSet[] | undefined;
}

/** Where a built-in icon's drawing comes from. */
export type IconLibraryName = 'lucide' | 'phosphor';

/** A built-in icon: a glyph with the name documents use for it. */
export interface BuiltinIcon extends IconGlyph {
  /** The name a node's `icon` uses, such as `server`. */
  name: string;
  /** The library the drawing is taken from, under its licence (Lucide:
   *  ISC; Phosphor: MIT; see THIRD-PARTY-NOTICES.md). */
  library: IconLibraryName;
  /** The icon's name in that library. */
  original: string;
}

/** An icon set made from a host's own icons, which can say why an icon it
 *  holds is not drawn. */
export interface HostIconSet extends IconSet {
  /** The prefix of every name in the set, as in `prefix:name`. */
  prefix: string;
  /** What an icon picker shows for the set. */
  label: string | undefined;
  /** Why `name` is not drawn: not in the set, or the reason its markup
   *  was refused. Undefined when it is drawn. */
  explain(name: string): string | undefined;
  /** Every name the set holds, drawable or not. */
  names(): string[];
}
