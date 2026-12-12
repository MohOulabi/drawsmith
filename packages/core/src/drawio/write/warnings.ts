/**
 * What writing a draw.io file reports: a stable code, a sentence, and the
 * element it is about.
 */

/** The stable codes `toDrawio` reports. Messages may change; codes do
 *  not. */
export const DRAWIO_WRITE_WARNING_CODES = [
  /** A field draw.io has no place for was left out: `meta`, display
   *  names, the backdrop flag, a fragment's guard and section labels, an
   *  icon and its settings. A field whose whole effect is in the places
   *  written (the document's kind, direction and layout rule, a group's
   *  rule, the order and sides of a sequence diagram) gives none.
   *  Reported once per kind of field, naming the first element. */
  'dropped',
  /** Written as the nearest thing draw.io has: a shape, an arrowhead, a
   *  palette colour as the theme's light colour, a font key as a family,
   *  a theme's shadow as draw.io's one shadow. Reported once per kind,
   *  naming the first element. */
  'approximate',
  /** A shape of the host's own, which draw.io cannot draw, was written as
   *  its stand-in. Reported once per shape. */
  'stand-in',
  /** Written as draw.io holds it, but reading the file back gives
   *  something else: a lock that reaches the members of a group, a
   *  hidden frame written as a group that is not drawn, an empty group
   *  that is not drawn. */
  'not-reimported',
  /** The writer failed unexpectedly. Reported instead of throwing. */
  'internal-error',
] as const;

/** A stable draw.io writer warning code. */
export type DrawioWriteWarningCode =
  (typeof DRAWIO_WRITE_WARNING_CODES)[number];

/** Something the file cannot say as the document says it. */
export interface DrawioWriteWarning {
  code: DrawioWriteWarningCode;
  /** `warning` when the file leaves something out or says it otherwise,
   *  which every code does today; `info` is kept for what changes nothing
   *  drawn. */
  severity: 'warning' | 'info';
  /** A sentence for people and models. Not stable. */
  message: string;
  /** The id of the element it is about, when it is about one. */
  id?: string;
  /** For `stand-in`: the host's shape, `custom:<name>`, for a host that
   *  says the warning in its own words. */
  given?: string;
  /** For `stand-in`: the built-in its nodes are written as. */
  drawnAs?: string;
  /** When a file of pages is written: the id of the page it is about. */
  page?: string;
}

/** The warnings of one write, each said once. */
export class WriteNotes {
  readonly list: DrawioWriteWarning[] = [];
  private readonly seen = new Set<string>();

  /** Adds a warning; the same `key` (default: code, id and message) is
   *  reported once. */
  add(
    code: DrawioWriteWarningCode,
    message: string,
    id?: string,
    key?: string,
    fields: Pick<DrawioWriteWarning, 'given' | 'drawnAs'> = {}
  ): void {
    const k = key ?? `${code}\u0000${id ?? ''}\u0000${message}`;
    if (this.seen.has(k)) return;
    this.seen.add(k);
    this.list.push({
      code,
      severity: 'warning',
      message,
      ...(id === undefined ? {} : { id }),
      ...fields,
    });
  }

  /** A field of one kind left out: reported once for the whole document,
   *  naming the first element that had it. */
  dropped(what: string, id?: string): void {
    this.add(
      'dropped',
      `Left out, as draw.io has no place for it: ${what}${id === undefined ? '' : ` (first on "${id}")`}.`,
      id,
      `dropped ${what}`
    );
  }

  /** Something written as the nearest thing draw.io has: reported once per
   *  kind, naming the first element. */
  approx(what: string, id?: string): void {
    this.add(
      'approximate',
      id === undefined ? `${what}.` : `${what} (first on "${id}").`,
      id,
      `approx ${what}`
    );
  }
}
