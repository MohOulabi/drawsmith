/** What a label is drawn with. */
export interface TextStyle {
  /** a family the measurer knows; unknown or undefined = its default
   *  (see `TextMeasurer.hasFamily`) */
  family?: string;
  /** px */
  size: number;
  /** CSS weight, snapped to the faces that exist (CSS Fonts 4) */
  weight?: number;
  italic?: boolean;
}

/** Vertical metrics in px, rounded to 0.01. All three are >= 0: descent is
 *  the distance below the baseline. */
export interface FontMetrics {
  ascent: number;
  descent: number;
  lineGap: number;
}

/** Anything that can measure one line of text. `core` takes one of these;
 *  whoever renders injects it. */
export interface TextMeasurer {
  /** stable id, part of any cache key for laid-out text */
  readonly id: string;
  /** true when results are identical in every engine (table based) */
  readonly deterministic: boolean;
  /** advance width of one line in px, rounded to 0.01 (see roundPx). Line
   *  breaks inside `text` are not interpreted. */
  measure(text: string, style: TextStyle): number;
  metrics(style: TextStyle): FontMetrics;
  /** false when any part of `text` is an estimate: a character no table
   *  covers, or a family with no face of its own, measured with the
   *  default face instead */
  covers?(text: string, style: TextStyle): boolean;
  /** Whether text set in `family` is measured with a face of that family;
   *  false when the default face measures it instead. A measurer without
   *  this is taken to measure every family in that family, as a measurer
   *  over the page's own fonts does. */
  hasFamily?(family: string): boolean;
  /** The face a style would be drawn in that its family has no face for,
   *  in words (`"Brand" 700 italic`), when a browser would make it up by
   *  thickening or slanting another face; undefined when it has one. A
   *  measurer without this is taken to have every face it is asked for. */
  missingFace?(style: TextStyle): string | undefined;
}

/** A text broken into lines to fit a width, as `wrap` gives it. */
export interface WrapResult {
  lines: string[];
  /** measured width of each line, px */
  widths: number[];
}

/** One face's metric tables, as the faces in `@drawsmith/core/text/faces/*`
 *  hold them. Tables are a font stack: the first table that has a
 *  character measures it. */
export interface FaceData {
  family: string;
  weight: number;
  italic: boolean;
  tables: readonly string[];
  /** For each table, the code points it measures as a CSS `unicode-range`
   *  value, so a page draws each font file for exactly those (written by
   *  the table builder for a host's font). */
  unicodeRange?: readonly string[];
}
