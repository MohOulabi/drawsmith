/**
 * What the line-oriented parsers (class, ER and state diagrams) share: the
 * walk over the body's lines with directives, comments and `accDescr { }`
 * blocks read on the way; the statements every one of them has
 * (`direction`, `classDef`, `class`, `style`, `accTitle`); the warning for a
 * line that is not a statement; and the fields every diagram carries.
 *
 * Each line is looked at a fixed number of times, so a parser built on this
 * stays linear as long as its own reading of a line is.
 */
import { keywordStatement } from './flowchart';
import type { Scan } from './scan';
import { skipDirective } from './scan';
import type { Source } from './source';
import { excerpt, lineAt, skipSpace, span, trimEndAt, warn } from './source';
import type {
  DiagramBase,
  FlowAccessibility,
  FlowComment,
  FlowStatement,
} from './types';

/** The most lines an `accDescr { }` block may span. */
const MAX_BLOCK_LINES = 32;

/**
 * Calls `line(a, b)` for each non-blank body line, trimmed. Directives are
 * added to `directives`; comments and `accDescr { }` blocks go to `push`.
 * While streaming, a directive or block still open at the end stops the
 * walk, since the rest of it has not arrived.
 */
export function eachLine(
  src: Source,
  sc: Scan,
  directives: DiagramBase['directives'],
  push: (st: FlowComment | FlowAccessibility) => void,
  line: (a: number, b: number) => void
): void {
  const t = src.text;
  const held = src.streaming && sc.reachesEnd;
  let n = sc.from;
  while (n < sc.to) {
    const l = lineAt(src, n);
    const a = skipSpace(t, l.start, l.end);
    const b = trimEndAt(t, a, l.end);
    n++;
    if (a === b) continue;
    if (t.startsWith('%%{', a)) {
      const next = skipDirective(src, n - 1, sc.to, directives);
      if (next >= 0) n = next;
      else if (held) return;
      else
        warn(
          src,
          'unclosed-block',
          'warning',
          'A "%%{" directive is never closed with "}%%"; its line was skipped.',
          span(src, a, b)
        );
      continue;
    }
    if (t.startsWith('%%', a)) {
      push({ kind: 'comment', text: t.slice(a + 2, b), span: span(src, a, b) });
      continue;
    }
    if (
      /^accDescr\s*\{/.test(t.slice(a, Math.min(b, a + 64))) &&
      !t.slice(a, b).includes('}')
    ) {
      let m = n;
      const last = Math.min(sc.to, n + MAX_BLOCK_LINES);
      while (m < last) {
        const lm = lineAt(src, m);
        if (t.slice(lm.start, lm.end).includes('}')) break;
        m++;
      }
      if (m < last) {
        const e = trimEndAt(t, a, lineAt(src, m).end);
        push({
          kind: 'accDescr',
          text: t.slice(t.indexOf('{', a) + 1, e - 1).trim(),
          span: span(src, a, e),
        });
        n = m + 1;
        continue;
      }
      if (held && m >= sc.to) return;
      warn(
        src,
        'unclosed-block',
        'warning',
        'An "accDescr {" block is never closed with "}"; its first line was skipped.',
        span(src, a, b)
      );
      continue;
    }
    line(a, b);
  }
}

/** Where `s` is in `[from, end)`, or -1. It never looks past `end`, so a
 *  search for a closer that a line lacks costs that line, not the rest of
 *  the text. */
export function find(t: string, s: string, from: number, end: number): number {
  const i = t.slice(from, end).indexOf(s);
  return i < 0 ? -1 : from + i;
}

/** Warns about text after the header keyword, which these types never
 *  have. */
export function headerRest(src: Source, sc: Scan): void {
  const h = sc.header as NonNullable<Scan['header']>;
  const t = src.text;
  const rest = t.slice(h.restStart, h.restEnd).trim();
  if (rest)
    warn(
      src,
      'invalid-line',
      'warning',
      `Text after the header was skipped: "${excerpt(rest)}".`,
      span(src, skipSpace(t, h.restStart, h.restEnd), h.restEnd)
    );
}

/** The end of the first word of `[a, b)`: at a blank or a `:`. */
export function wordEnd(t: string, a: number, b: number): number {
  let i = a;
  while (i < b && !/[\s:]/.test(t[i] as string)) i++;
  return i;
}

/**
 * Reads `[a, b)` as one of the statements every type shares, when its first
 * word is one of `words` (lower-case, space separated), or returns null.
 */
export function common(
  src: Source,
  a: number,
  b: number,
  words: string
): FlowStatement | null {
  const we = wordEnd(src.text, a, b);
  const lw = src.text.slice(a, we).toLowerCase();
  if (!words.split(' ').includes(lw)) return null;
  return keywordStatement(src, { start: a, end: b }, lw, we);
}

/** The diagram type a line plainly belongs to, when that is not `own`.
 *  Only strong signals count, and long lines are not tested. */
function foreignType(s: string, own: string): string | null {
  if (s.length > 400) return null;
  const found =
    /^\S+\s*(\|o|\|\||\}o|\}\|)(--|\.\.)(o\||\|\||o\{|\|\{)\s*\S+/.test(s)
      ? 'ER'
      : /^[^\s:]+\s*(-{1,2}>>|-{1,2}x|-{1,2}\))[+-]?\s*[^\s:]+\s*:/.test(s)
        ? 'sequence'
        : /^\[\*\]\s*-->|-->\s*\[\*\]/.test(s)
          ? 'state'
          : /^\S+\s*(<\|--|<\|\.\.|--\|>|\.\.\|>|\*--|--\*)\s*\S+/.test(s)
            ? 'class'
            : /^subgraph\b|-\.->|==>|^[\w-]+\s*[[({].*-->/.test(s)
              ? 'flowchart'
              : null;
  return found === own ? null : found;
}

/** Warns that `[a, b)` is not a statement of `own` and was skipped,
 *  naming the type it belongs to when that is plain. */
export function invalid(
  src: Source,
  a: number,
  b: number,
  own: string,
  why: string
): void {
  const text = src.text.slice(a, b);
  const other = foreignType(text, own);
  warn(
    src,
    other ? 'foreign-syntax' : 'invalid-line',
    'warning',
    other
      ? `This line is ${other} syntax, not ${own}; it was skipped: "${excerpt(text)}".`
      : `Not a ${own} statement (${why}); it was skipped: "${excerpt(text)}".`,
    span(src, a, b)
  );
}

/** The fields every diagram read by these parsers carries. */
export function base(
  src: Source,
  sc: Scan,
  directives: DiagramBase['directives']
): DiagramBase {
  const h = sc.header as NonNullable<Scan['header']>;
  return {
    keyword: h.keyword,
    headerSpan: h.span,
    fenced: sc.fenced,
    ...(sc.frontMatter ? { frontMatter: sc.frontMatter } : {}),
    directives,
    ...(sc.pending ? { pending: sc.pending } : {}),
    warnings: src.warnings,
  };
}
