// What an overlay is drawn with: plain records, one per SVG element, with
// no DOM and no framework. A record's `type` is its tag and its other keys
// are attribute names as React spells them (`strokeWidth`, `className`),
// in the order they are written, so a binding maps a record to an element
// knowing nothing of what it draws and every binding writes the same
// markup. Numbers are canvas units unless the record sits in a group the
// library placed for it.

import type { OverlayName } from '../session/overlays';

/** A value of an attribute: written as a string, left out when
 *  undefined. */
export type OverlayValue = string | number | true | undefined;

/** What every record may carry. */
export interface OverlayRecordBase {
  /** Tells a record from its siblings from one drawing to the next, so a
   *  drawer changes the element it drew rather than making another. Not
   *  written. Absent: its place among its siblings. */
  key?: string;
  className?: string | undefined;
  /** The overlay the record is of, which a page's CSS styles it by. */
  'data-drawsmith-overlay'?: OverlayName | undefined;
  /** Its state in words, a space apart (`hovered pressed touch`). */
  'data-drawsmith-state'?: string | undefined;
  /** Where it is put, as SVG's `transform`. */
  transform?: string | undefined;
  /** Any other attribute a page reads, such as `data-drawsmith-handle`. */
  [data: `data-${string}`]: OverlayValue;
}

/** How a record is painted, in SVG's own words for each attribute.
 *  Colours are CSS values, `var(--drawsmith-*)` for the theme's. */
export interface OverlayPaint {
  fill?: string | undefined;
  fillOpacity?: number | undefined;
  stroke?: string | undefined;
  strokeOpacity?: number | undefined;
  strokeWidth?: number | undefined;
  strokeDasharray?: string | undefined;
  strokeLinecap?: string | undefined;
  strokeLinejoin?: string | undefined;
  /** `non-scaling-stroke` keeps a width the same on screen at every
   *  zoom. */
  vectorEffect?: string | undefined;
  opacity?: number | undefined;
  /** `stroke` paints the stroke first, as a halo under text. */
  paintOrder?: string | undefined;
}

/** An outline or a stroke of any form, drawn as SVG's `<path>`: the
 *  selection's outline, a guide, a handle's glyph, a line's preview.
 *  Painted by its `OverlayPaint` fields. */
export interface OverlayPath extends OverlayRecordBase, OverlayPaint {
  /** The tag, `path`. */
  type: 'path';
  /** The path data in canvas units, as SVG's `d` reads it
   *  (`M 0 0 L 10 0`). */
  d: string;
}

/** A rectangle, from its corner. */
export interface OverlayRect extends OverlayRecordBase, OverlayPaint {
  type: 'rect';
  x: number;
  y: number;
  width: number;
  height: number;
  rx?: number | undefined;
}

/** A circle about its middle. */
export interface OverlayCircle extends OverlayRecordBase, OverlayPaint {
  type: 'circle';
  cx: number;
  cy: number;
  r: number;
  /** Fades in and out once over this many milliseconds where it is first
   *  drawn, and is simply shown for a reader who prefers reduced motion.
   *  Not written. */
  fade?: number | undefined;
}

/** A straight line from one point to another, drawn as SVG's `<line>`,
 *  as a snap guide or an insert line is. */
export interface OverlayLine extends OverlayRecordBase, OverlayPaint {
  type: 'line';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** How text is set. */
export interface OverlayType {
  textAnchor?: string | undefined;
  dominantBaseline?: string | undefined;
  direction?: string | undefined;
  unicodeBidi?: string | undefined;
  fontSize?: number | undefined;
  fontWeight?: number | undefined;
  fontFamily?: string | undefined;
}

/** A run of a line of text with a look of its own. */
export interface OverlayTspan extends OverlayPaint {
  type: 'tspan';
  key?: string;
  text: string;
}

/** One line of text at its baseline: `text`, or runs of it. */
export interface OverlayText
  extends OverlayRecordBase,
    OverlayPaint,
    OverlayType {
  type: 'text';
  x: number;
  y: number;
  text?: string | undefined;
  children?: readonly OverlayTspan[] | undefined;
}

/** Records drawn together as SVG's `<g>`, placed, painted and faded as
 *  one by the group's own attributes. */
export interface OverlayGroup extends OverlayRecordBase, OverlayPaint {
  type: 'g';
  children: readonly OverlayRecord[];
}

/** One element an overlay draws. */
export type OverlayRecord =
  | OverlayPath
  | OverlayRect
  | OverlayCircle
  | OverlayLine
  | OverlayText
  | OverlayGroup;

/** Whether two records draw the same thing, their children included. */
export function sameRecord(
  a: OverlayRecord | OverlayTspan,
  b: OverlayRecord | OverlayTspan
): boolean {
  if (a === b) return true;
  const p = a as unknown as Record<string, unknown>;
  const q = b as unknown as Record<string, unknown>;
  let n = 0;
  for (const name in p) {
    n++;
    if (name === 'children') continue;
    if (p[name] !== q[name]) return false;
  }
  for (const _ in q) n--;
  if (n !== 0) return false;
  const pc = p.children as
    | readonly (OverlayRecord | OverlayTspan)[]
    | undefined;
  const qc = q.children as
    | readonly (OverlayRecord | OverlayTspan)[]
    | undefined;
  if (pc === qc) return true;
  if (!pc || !qc || pc.length !== qc.length) return false;
  for (let i = 0; i < pc.length; i++)
    if (!sameRecord(pc[i] as OverlayRecord, qc[i] as OverlayRecord))
      return false;
  return true;
}
