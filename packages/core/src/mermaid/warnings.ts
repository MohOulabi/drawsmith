/**
 * The warnings an import reports: the parser's, and the adapter's own for
 * what the document cannot express.
 */
import type {
  ParseWarning,
  ParseWarningCode,
  Severity,
  Span,
} from '../mermaid-parser';

/** The codes the adapter adds to the parser's. Stable; messages are not. */
export const ADAPTER_WARNING_CODES = [
  /** A shape the document draws as the nearest one it has. */
  'approximate-shape',
  /** A `@{ shape: ... }` name Mermaid does not have; drawn as a rectangle. */
  'unknown-shape',
  /** A style property the document has no place for. */
  'unsupported-style',
  /** A value that could not be read (a colour, a size, an icon key). */
  'invalid-value',
  /** A class used but never defined with `classDef`. */
  'unknown-class',
  /** `style`, `class`, `click`, `linkStyle` or an edge or parent reference
   *  that names nothing in the diagram. */
  'unknown-target',
  /** Something Mermaid supports that the document cannot express: link
   *  lengths, callbacks, tooltips, animation, a subgraph's own direction,
   *  accessibility text, a front matter title. */
  'unsupported-feature',
  /** Bold, italic or HTML formatting taken out of a label. */
  'formatting-dropped',
  /** An entity code this reader does not know, kept as text. */
  'unknown-entity',
  /** An id was changed: too long for the document, or an edge id that
   *  another element already has. */
  'renamed-id',
  /** The same id was declared twice; the later declaration was skipped or
   *  merged into the first. */
  'duplicate-id',
  /** A link that is not http, https, mailto or relative, left out. */
  'unsafe-link',
  /** A label longer than the document allows, cut to the limit. */
  'truncated',
  /** A sequence note placed as near its Mermaid place as the document can
   *  say: in a fragment section with no messages of its own, or between two
   *  fragments. */
  'approximate-position',
  /** A sequence fragment or activation with no messages in it, which
   *  layout has nothing to place against. */
  'empty-block',
  /** A `deactivate`, or a `-` on a message, with no activation open on that
   *  participant. */
  'unmatched-activation',
  /** A participant first named by a message, note or activation in a
   *  diagram that declares its other participants. Mermaid creates it; the
   *  note is there in case the name is a typo. */
  'undeclared-participant',
  /** A field a requirement or an element does not have, kept as a row of
   *  its box. */
  'unknown-field',
  /** An edge end drawn as the nearest head the document has: a
   *  requirement diagram's `contains`, whose circled plus is drawn as a
   *  circle. */
  'approximate-head',
  /** The reader for the diagram's type could not be loaded (a dropped
   *  connection, a missing file), so nothing was read. Only the reading
   *  that loads one type at a time reports it. */
  'reader-not-loaded',
] as const;

/** A code only the adapter reports. */
export type AdapterWarningCode = (typeof ADAPTER_WARNING_CODES)[number];

/** Any warning code an import can report. */
export type MermaidWarningCode = ParseWarningCode | AdapterWarningCode;

/** Something skipped, approximated or repaired, with where it is in the
 *  source. */
export interface MermaidWarning extends Span {
  /** What kind of problem it is. Stable across versions. */
  code: MermaidWarningCode;
  /** `warning` when something is lost or guessed; `info` when nothing drawn
   *  changes. */
  severity: Severity;
  /** A sentence for people and models. Not stable. */
  message: string;
  /** For `too-many-warnings`: how many more were found and not listed,
   *  for a host that says it in its own words. */
  count?: number;
}

/** Warnings kept before the rest are only counted. */
const MAX = 200;

/** The adapter's warning list. */
export interface Warnings {
  list: MermaidWarning[];
  dropped: number;
}

export function addWarning(
  w: Warnings,
  code: AdapterWarningCode | ParseWarningCode,
  severity: Severity,
  message: string,
  at: Span
): void {
  if (w.list.length >= MAX) w.dropped++;
  else
    w.list.push({
      code,
      severity,
      message,
      start: at.start,
      end: at.end,
      line: at.line,
      column: at.column,
      endLine: at.endLine,
      endColumn: at.endColumn,
    });
}

/** The parser's warnings and the adapter's, in source order. */
export function mergeWarnings(
  parsed: ParseWarning[],
  own: Warnings
): MermaidWarning[] {
  const all: MermaidWarning[] = [...parsed, ...own.list];
  const order = all
    .map((w, i) => [w, i] as const)
    .sort((a, b) => a[0].start - b[0].start || a[1] - b[1])
    .map(x => x[0]);
  if (own.dropped) {
    const last = order[order.length - 1];
    if (last)
      order.push({
        ...last,
        code: 'too-many-warnings',
        severity: 'warning',
        message: `${own.dropped} more warning${own.dropped === 1 ? '' : 's'} not shown.`,
        count: own.dropped,
      });
  }
  return order;
}
