/** What a label is drawn with. */
export interface TextStyle {
  /** a family the measurer knows; unknown or undefined = its default */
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
  /** false when any part of `text` is an estimate (no table covers it) */
  covers?(text: string, style: TextStyle): boolean;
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
}
