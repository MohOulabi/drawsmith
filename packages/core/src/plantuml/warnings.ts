/**
 * The warnings reading PlantUML reports. Each points at the line it is
 * about, with its column, in the same shape the Mermaid reader's warnings
 * have, so a host shows both the same way.
 */

import type { Warnings } from '../mermaid/warnings';
import type { Severity, Span } from '../mermaid-parser';

/** The codes reading PlantUML reports. Stable; messages are not. */
export const PLANTUML_WARNING_CODES = [
  /** There is no text at all. */
  'empty-input',
  /** There is text, but no `@start` line in it. */
  'no-diagram',
  /** A PlantUML type that is not read: a Gantt chart, JSON, YAML, a
   *  timing diagram, a wireframe and the rest. */
  'unsupported-diagram',
  /** Text before the `@start` line or after the `@end` line was skipped. */
  'text-outside-diagram',
  /** A line that is not a statement of the diagram's type was skipped. */
  'invalid-line',
  /** A block (a group, a note, a package, an `if`) is never closed; it was
   *  closed at the end of the diagram. */
  'unclosed-block',
  /** An `end`, `}` or `endif` with no block open. */
  'unexpected-end',
  /** A preprocessor line (`!include`, `!define`, `!procedure`, `!theme`, a
   *  variable) was not run. Nothing is ever fetched. */
  'preprocessor',
  /** Styling the document has no place for: a `skinparam` setting, a
   *  `<style>` block, a line style. Said once for each kind of thing. */
  'unsupported-style',
  /** Something PlantUML draws that the document cannot express: a title,
   *  a divider, a delay, message numbers, a direction hint on a line. */
  'unsupported-feature',
  /** A shape drawn as the nearest one the document has. */
  'approximate-shape',
  /** A line end drawn as the nearest head the document has. */
  'approximate-head',
  /** A note or a branch placed as near its PlantUML place as the document
   *  can say. */
  'approximate-position',
  /** A colour that could not be read. */
  'invalid-value',
  /** Bold, italic, colour or size markup taken out of a label. */
  'formatting-dropped',
  /** An entity code this reader does not know, kept as text. */
  'unknown-entity',
  /** A label longer than the document allows, cut to the limit. */
  'truncated',
  /** An id was changed because it was too long for the document. */
  'renamed-id',
  /** The same id was declared twice; the later declaration was merged
   *  into the first. */
  'duplicate-id',
  /** A link, note or style that names nothing in the diagram. */
  'unknown-target',
  /** A link that is not http, https, mailto or relative, left out. */
  'unsafe-link',
  /** A sequence group or activation with no messages in it, which layout
   *  has nothing to place against. */
  'empty-block',
  /** A `deactivate`, a `return` or a `--` on a message with no
   *  activation open. */
  'unmatched-activation',
  /** A participant first named by a message in a diagram that declares
   *  its other participants. */
  'undeclared-participant',
  /** A mind map or work breakdown line deeper than the one before it by
   *  more than one level, or a second root. */
  'second-root',
  /** The reader for the diagram's type could not be loaded (a dropped
   *  connection, a missing file), so nothing was read. Only the reading
   *  that loads one type at a time reports it. */
  'reader-not-loaded',
  /** More warnings were found than are reported. */
  'too-many-warnings',
  /** The reader failed unexpectedly. Reported instead of throwing. */
  'internal-error',
] as const;

/** A stable PlantUML warning code. */
export type PlantUMLWarningCode = (typeof PLANTUML_WARNING_CODES)[number];

/** Something skipped, approximated or repaired, with where it is in the
 *  text. Lines and columns are 1-based. */
export interface PlantUMLWarning extends Span {
  /** What kind of problem it is. Stable across versions. */
  code: PlantUMLWarningCode;
  /** `warning` when something is lost or guessed; `info` when nothing
   *  drawn changes. */
  severity: Severity;
  /** A sentence for people and models. Not stable. */
  message: string;
  /** For `too-many-warnings`: how many more were found and not listed,
   *  for a host that says it in its own words. */
  count?: number;
}

/** Adds a warning to a list the Mermaid adapters also write to. */
export type Say = (
  code: PlantUMLWarningCode,
  severity: Severity,
  message: string,
  at: Span
) => void;

/** Warnings kept before the rest are only counted, as the Mermaid
 *  reader keeps them. */
const MAX = 200;

export function sayer(w: Warnings): Say {
  return (code, severity, message, at) => {
    if (w.list.length >= MAX) {
      w.dropped++;
      return;
    }
    w.list.push({
      // The list is shared with the Mermaid adapters, whose codes are a
      // subset of these.
      code: code as Warnings['list'][number]['code'],
      severity,
      message,
      start: at.start,
      end: at.end,
      line: at.line,
      column: at.column,
      endLine: at.endLine,
      endColumn: at.endColumn,
    });
  };
}

const KNOWN = new Set<string>(PLANTUML_WARNING_CODES);

/** The list in source order, every code one of ours, with the count of
 *  those not shown at the end. */
export function finish(w: Warnings): PlantUMLWarning[] {
  const order = w.list
    .map((x, i) => [x, i] as const)
    .sort((a, b) => a[0].start - b[0].start || a[1] - b[1])
    .map(([x]) => ({
      ...x,
      code: (KNOWN.has(x.code)
        ? x.code
        : 'unsupported-feature') as PlantUMLWarningCode,
    }));
  const last = order[order.length - 1];
  if (w.dropped && last)
    order.push({
      ...last,
      code: 'too-many-warnings',
      severity: 'warning',
      message: `${w.dropped} more warning${w.dropped === 1 ? '' : 's'} not shown.`,
      count: w.dropped,
    });
  return order;
}
