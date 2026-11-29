/**
 * Where a piece of a line is in the source. Apart from the front end, so a
 * page that reads one type loads it with that type's reader.
 */
import type { Span } from '../mermaid-parser';
import type { Line } from './source';

/** Where a piece of a line is, from `from` to `to` in its `text`. */
export function sub(
  line: Line,
  from: number,
  to: number = line.text.length
): Span {
  const a = Math.max(0, Math.min(from, line.text.length));
  const b = Math.max(a, Math.min(to, line.text.length));
  return {
    start: line.span.start + a,
    end: line.span.start + b,
    line: line.span.line,
    column: line.span.column + a,
    endLine: line.span.line,
    endColumn: line.span.column + b,
  };
}
