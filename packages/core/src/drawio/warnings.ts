/**
 * What reading a draw.io file reports: a stable code, how much it matters,
 * a sentence, and the cell it is about.
 */

/** The codes `fromDrawio` reports. Stable; messages are not. */
export const DRAWIO_WARNING_CODES = [
  /** A shape drawn as the nearest built-in. */
  'approximate-shape',
  /** A shape the table does not know, drawn as a rectangle; the message
   *  names the style. */
  'unknown-shape',
  /** A picture drawn as a plain rectangle. */
  'image-not-carried',
  /** A container whose shape is not a box, drawn as a frame. */
  'approximate-container',
  /** Style the document has no place for (italic, underline, a
   *  gradient, a frame's rotation, a shadow on a line,
   *  opacity on a colour the theme gives), left out. */
  'style-dropped',
  /** A colour, number or other value that could not be read. */
  'invalid-value',
  /** HTML labels reduced to their text and line breaks; once per
   *  document. */
  'formatting-reduced',
  /** A label longer than the document allows, cut to the limit. */
  'truncated',
  /** An arrowhead drawn as the nearest built-in, or one draw.io names that
   *  the table does not know, drawn as the field's default. */
  'approximate-head',
  /** A line style drawn with the nearest routing. */
  'approximate-routing',
  /** A fixed connection point that is not on a side of its box, or is on
   *  a group, left to the router. */
  'connection-point-dropped',
  /** A line with an end attached to nothing, left out. */
  'free-end',
  /** A line's end on a row of a class or entity box, or on a table cell,
   *  moved to the box. */
  'end-moved',
  /** More labels along a line than its middle and two ends hold: those
   *  sharing a place are joined. */
  'labels-joined',
  /** More than one layer: all are read, in order, as one. */
  'layers-flattened',
  /** More than one page: one is read; the message names the others. */
  'other-pages',
  /** The page asked for is not in the file; the first is read. */
  'page-not-found',
  /** A page whose compressed content could not be inflated. */
  'page-unreadable',
  /** The XML ends early or its tags do not match; what was read is
   *  used. */
  'malformed-xml',
  /** Two cells with one id; the later one was given another. */
  'duplicate-id',
  /** An id too long for the document, or a cell with none, given
   *  another. */
  'renamed-id',
  /** A cell whose parent is itself or one of its own children, read as a
   *  top-level cell. */
  'parent-cycle',
  /** A link that is not http, https, mailto or relative, left out, on a
   *  cell or in its label. A link to another page of the file is kept
   *  only when the file is read whole, by `fromDrawioFile`. */
  'unsafe-link',
  /** A cell with more than one link, its own or in its label's HTML: the
   *  first is the node's link and the others stay only on the words they
   *  are on. */
  'extra-links',
  /** Something draw.io has that the document cannot express: tooltips,
   *  placeholders, links on lines. */
  'unsupported-feature',
  /** A position or size beyond what the document allows, brought within
   *  it. */
  'value-clamped',
  /** More warnings than are listed; the last one counts the rest. */
  'too-many-warnings',
  /** The reader failed on something it should have read; nothing was
   *  read. */
  'internal-error',
] as const;

/** A code `fromDrawio` reports. */
export type DrawioWarningCode = (typeof DRAWIO_WARNING_CODES)[number];

/** Something the import approximated, left out or repaired. */
export interface DrawioWarning {
  /** What kind of problem it is. Stable across versions. */
  code: DrawioWarningCode;
  /** `warning` when something drawn is lost or guessed; `info` when what
   *  is drawn does not change. */
  severity: 'warning' | 'info';
  /** A sentence for people and models. Not stable. */
  message: string;
  /** The id of the draw.io cell it is about, when it is about one. */
  id?: string;
  /** What the file wrote, as it wrote it, when the warning is about one
   *  value: the shape for `approximate-shape`, `unknown-shape` and
   *  `approximate-container`, the arrowhead for `approximate-head`, the
   *  line style for `approximate-routing`, the key and value for
   *  `invalid-value`, and for `style-dropped` the style keys left out,
   *  each once, joined by commas (`fontStyle, gradientColor`). For a host that says the warning in its own
   *  words. */
  given?: string;
  /** What Drawsmith draws instead, for `approximate-shape`,
   *  `approximate-head` and `approximate-routing`: the built-in shape,
   *  arrowhead or routing. Absent when it draws its default. */
  drawnAs?: string;
  /** How many: pages for `other-pages`, layers for `layers-flattened`,
   *  labels for `labels-joined`, links for `extra-links`, and warnings not listed for
   *  `too-many-warnings`. */
  count?: number;
  /** The page it is about, by name, for `other-pages` (the page read),
   *  `page-not-found` (the page asked for), `page-unreadable` and
   *  `malformed-xml`, and from `fromDrawioFile` for every warning about
   *  one page. */
  page?: string;
  /** From `fromDrawioFile`: the id in the file read of the page it is
   *  about, for every warning about one page. */
  pageId?: string;
}

/** The values a warning carries besides its code and sentence. */
export type DrawioWarningFields = Pick<
  DrawioWarning,
  'given' | 'drawnAs' | 'count' | 'page'
>;

/** Warnings kept before the rest are only counted. */
const MAX = 500;

/** The warnings of one read. */
export class WarningList {
  readonly list: DrawioWarning[] = [];
  private dropped = 0;
  private once = new Set<string>();

  add(
    code: DrawioWarningCode,
    message: string,
    id?: string,
    severity: DrawioWarning['severity'] = 'warning',
    fields: DrawioWarningFields = {}
  ): void {
    if (this.list.length >= MAX) {
      this.dropped++;
      return;
    }
    this.list.push({
      code,
      severity,
      message,
      ...(id === undefined ? {} : { id }),
      ...fields,
    });
  }

  /** Adds a warning only the first time its code is given. */
  addOnce(
    code: DrawioWarningCode,
    message: string,
    severity: DrawioWarning['severity'] = 'warning'
  ): void {
    if (this.once.has(code)) return;
    this.once.add(code);
    this.add(code, message, undefined, severity);
  }

  /** The list, with a last line counting those not kept. */
  done(): DrawioWarning[] {
    if (this.dropped > 0)
      this.list.push({
        code: 'too-many-warnings',
        severity: 'info',
        message: `${this.dropped} more warning${this.dropped === 1 ? '' : 's'} not shown.`,
        count: this.dropped,
      });
    return this.list;
  }
}
