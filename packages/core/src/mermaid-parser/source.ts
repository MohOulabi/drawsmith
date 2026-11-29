/**
 * The input text with what every parser step needs alongside it: where each
 * line starts, spans for any offsets, character tests, and the warning list.
 */
import type { ParseWarning, ParseWarningCode, Severity, Span } from './types';

/** Warnings kept before the rest are only counted, so that megabytes of
 *  garbage cost a bounded amount of memory. */
const MAX_WARNINGS = 200;

/** The text being parsed and the state shared by every step. */
export interface Source {
  text: string;
  /** Offset at which each line starts. */
  lineStarts: number[];
  streaming: boolean;
  warnings: ParseWarning[];
  /** Warnings found after the list was full. */
  dropped: number;
}

/** A line of the input: its start and its end, the `\n` and a trailing `\r`
 *  left out. */
export interface Line {
  start: number;
  end: number;
}

export function createSource(text: string, streaming: boolean): Source {
  const lineStarts = [0];
  for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1))
    lineStarts.push(i + 1);
  return { text, lineStarts, streaming, warnings: [], dropped: 0 };
}

/** The `n`-th line (0-based). */
export function lineAt(src: Source, n: number): Line {
  const start = src.lineStarts[n] as number;
  const next = src.lineStarts[n + 1];
  let end = next === undefined ? src.text.length : next - 1;
  if (end > start && src.text.charCodeAt(end - 1) === 13) end--;
  return { start, end };
}

/** 0-based index of the line holding `offset`. */
function lineIndex(src: Source, offset: number): number {
  const starts = src.lineStarts;
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if ((starts[mid] as number) <= offset) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

export function span(src: Source, start: number, end: number): Span {
  const a = lineIndex(src, start);
  const b = end === start ? a : lineIndex(src, end);
  return {
    start,
    end,
    line: a + 1,
    column: start - (src.lineStarts[a] as number) + 1,
    endLine: b + 1,
    endColumn: end - (src.lineStarts[b] as number) + 1,
  };
}

export function warn(
  src: Source,
  code: ParseWarningCode,
  severity: Severity,
  message: string,
  at: Span
): void {
  if (src.warnings.length >= MAX_WARNINGS) {
    src.dropped++;
    return;
  }
  src.warnings.push({ code, severity, message, ...at });
}

/** The warnings, with a final `too-many-warnings` when some were dropped. */
export function finishWarnings(src: Source): ParseWarning[] {
  if (src.dropped > 0) {
    const end = src.text.length;
    src.warnings.push({
      code: 'too-many-warnings',
      severity: 'warning',
      message: `${src.dropped} more warning${src.dropped === 1 ? '' : 's'} not shown.`,
      count: src.dropped,
      ...span(src, end, end),
    });
  }
  return src.warnings;
}

/** Space, tab and the other ASCII blanks, `\r` included. */
export function isSpace(c: number): boolean {
  return c === 32 || (c >= 9 && c <= 13);
}

/** Control characters and U+FFFD never belong in an id, so binary junk is
 *  never read as a node. */
export function isJunk(c: number): boolean {
  return c < 32 || c === 127 || c === 0xfffd;
}

export function skipSpace(
  s: string,
  i: number,
  end: number = s.length
): number {
  while (i < end && isSpace(s.charCodeAt(i))) i++;
  return i;
}

/** End of `[start, end)` with trailing blanks removed. */
export function trimEndAt(s: string, start: number, end: number): number {
  while (end > start && isSpace(s.charCodeAt(end - 1))) end--;
  return end;
}

/** Shortens text quoted in a message. */
export function excerpt(s: string): string {
  const t = s.trim().replace(/\s+/g, ' ');
  return t.length > 60 ? `${t.slice(0, 57)}...` : t;
}

/** Splits `fill:#f00,stroke:rgb(1, 2, 3)` on the commas outside parentheses,
 *  trimming each piece and leaving out empty ones. */
export function splitStyles(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i <= s.length; i++) {
    const c = s[i];
    if (c === '(') depth++;
    else if (c === ')') depth = Math.max(0, depth - 1);
    else if (i === s.length || (c === ',' && depth === 0)) {
      const piece = s.slice(from, i).trim();
      if (piece) out.push(piece);
      from = i + 1;
    }
  }
  return out;
}
