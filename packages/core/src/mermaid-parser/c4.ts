/**
 * The C4 parser (`C4Context`, `C4Container`, `C4Component`, `C4Dynamic`,
 * `C4Deployment`).
 *
 * Every statement is one line, and every line but `title` and the shared
 * ones is a macro call: a name, then arguments in brackets, and a `{` at the
 * end when the call opens a block (a boundary or a deployment node) that a
 * `}` alone on a later line closes. The parser reads calls without knowing
 * what each macro means; the adapter does that. Arguments are split on the
 * commas outside double quotes and outside nested brackets, a quoted value
 * loses its quotes, and `$name=value` is a named argument. A call missing its
 * closing bracket is read to the end of its line, with a warning. Each line
 * is read once, left to right, so the parser is linear.
 */
import { labelAt } from './flowchart';
import { base, common, eachLine, headerRest, invalid } from './lines';
import type { Scan } from './scan';
import type { Source } from './source';
import { isSpace, skipSpace, span, trimEndAt, warn } from './source';
import type { C4Arg, C4Block, C4Call, C4Diagram, C4Statement } from './types';

export function parseC4(src: Source, sc: Scan): C4Diagram {
  const t = src.text;
  const directives = [...sc.directives];
  const body: C4Statement[] = [];
  /** The blocks open now, outermost first. */
  const stack: C4Block[] = [];

  headerRest(src, sc);

  /** Where statements go now: the innermost open block, or the top. */
  const list = (): C4Statement[] =>
    stack.length ? (stack[stack.length - 1] as C4Block).body : body;

  /** The argument between `a` and `e`, blanks round it left out. */
  const arg = (a: number, e: number): C4Arg => {
    const s = skipSpace(t, a, e);
    const end = trimEndAt(t, s, e);
    let name: string | undefined;
    let v = s;
    if (t[s] === '$') {
      let q = s + 1;
      while (q < end && /\w/.test(t[q] as string)) q++;
      const eq = skipSpace(t, q, end);
      if (q > s + 1 && t[eq] === '=') {
        name = t.slice(s + 1, q);
        v = skipSpace(t, eq + 1, end);
      }
    }
    if (t[v] === '"') {
      const closes = end - 1 > v && t[end - 1] === '"';
      const inner = closes ? end - 1 : end;
      return {
        value: t.slice(v + 1, inner),
        ...(name !== undefined ? { name } : {}),
        quoted: true,
        span: span(src, v + 1, inner),
      };
    }
    return {
      value: t.slice(v, end),
      ...(name !== undefined ? { name } : {}),
      quoted: false,
      span: span(src, v, end),
    };
  };

  /** A call at `[a, b)`, with whether it opens a block, or null when the
   *  line is not a call. */
  const call = (a: number, b: number): [C4Call, boolean] | null => {
    let n = a;
    if (!/[A-Za-z_]/.test(t[n] as string)) return null;
    while (n < b && /\w/.test(t[n] as string)) n++;
    const open = skipSpace(t, n, b);
    if (t[open] !== '(') return null;
    const args: C4Arg[] = [];
    let start = open + 1;
    let depth = 0;
    let quoted = false;
    let close = -1;
    for (let k = open + 1; k < b; k++) {
      const c = t.charCodeAt(k);
      if (quoted) {
        if (c === 34) quoted = false;
        continue;
      }
      if (c === 34) quoted = true;
      else if (c === 40) depth++;
      else if (c === 41) {
        if (depth === 0) {
          close = k;
          break;
        }
        depth--;
      } else if (c === 44 && depth === 0) {
        args.push(arg(start, k));
        start = k + 1;
      }
    }
    let opens = false;
    let end = close;
    if (quoted)
      warn(
        src,
        'unterminated-string',
        'warning',
        'A quoted argument is never closed; it was read to the end of the line.',
        span(src, a, b)
      );
    if (close < 0) {
      end = trimEndAt(t, open + 1, b);
      if (!quoted && t[end - 1] === '{') {
        opens = true;
        end = trimEndAt(t, open + 1, end - 1);
      }
      warn(
        src,
        'unclosed-bracket',
        'warning',
        `"${t.slice(a, n)}(" is never closed with ")"; it was closed at the end of the line.`,
        span(src, a, b)
      );
    } else {
      const rest = skipSpace(t, close + 1, b);
      if (rest < b) {
        if (t[rest] === '{' && rest + 1 === b) opens = true;
        else
          warn(
            src,
            'invalid-line',
            'warning',
            `Text after "${t.slice(a, n)}(...)" was skipped.`,
            span(src, rest, b)
          );
      }
    }
    // `Name()` has no arguments; `Name(a, )` has an empty last one.
    if (args.length || skipSpace(t, start, end) < end)
      args.push(arg(start, end));
    return [
      {
        kind: 'call',
        name: t.slice(a, n),
        nameSpan: span(src, a, n),
        args,
        span: span(src, a, close < 0 ? end : close + 1),
      },
      opens,
    ];
  };

  const closeBlock = (a: number, b: number): void => {
    const top = stack.pop();
    if (!top) {
      warn(
        src,
        'unexpected-end',
        'warning',
        '"}" with no open block was skipped.',
        span(src, a, b)
      );
      return;
    }
    top.span = span(src, top.span.start, b);
  };

  const line = (a: number, b: number): void => {
    if (t[a] === '}') {
      let k = a;
      while (k < b && (t[k] === '}' || isSpace(t.charCodeAt(k)))) k++;
      if (k === b) {
        for (let i = a; i < b; i++) if (t[i] === '}') closeBlock(i, i + 1);
        return;
      }
    }
    const here = list();
    if (t[a] === '{' && b === a + 1) {
      // A `{` on the line after the call it opens.
      const last = here[here.length - 1];
      if (last?.kind === 'call') {
        const block: C4Block = {
          kind: 'block',
          call: last,
          body: [],
          span: span(src, last.span.start, b),
        };
        here[here.length - 1] = block;
        stack.push(block);
        return;
      }
      invalid(src, a, b, 'C4', '"{" opens a block only after a call');
      return;
    }
    if (/^title(\s|$)/i.test(t.slice(a, Math.min(b, a + 6)))) {
      here.push({
        kind: 'title',
        text: labelAt(src, a + 5, b),
        span: span(src, a, b),
      });
      return;
    }
    const c = common(src, a, b, 'acctitle accdescr');
    if (c) {
      here.push(c as C4Statement);
      return;
    }
    const read = call(a, b);
    if (!read) {
      invalid(
        src,
        a,
        b,
        'C4',
        'expected a call such as "Person(alias, \\"Label\\")"'
      );
      return;
    }
    const [st, opens] = read;
    if (!opens) {
      here.push(st);
      return;
    }
    const block: C4Block = {
      kind: 'block',
      call: st,
      body: [],
      span: span(src, a, b),
    };
    here.push(block);
    stack.push(block);
  };

  eachLine(src, sc, directives, st => list().push(st), line);

  // While streaming, a block still open at the end is held back whole, as
  // an unfinished line is: its frame arrives once, with its members, so a
  // member never moves into a frame that was not there before. Everything
  // after the outermost open block went into it, so it is the last
  // statement at the top.
  if (stack.length) {
    if (src.streaming && sc.reachesEnd) body.pop();
    else
      for (const open of stack)
        warn(
          src,
          'unclosed-block',
          'warning',
          `"${open.call.name}" is never closed with "}"; it was closed at the end of the diagram.`,
          open.call.span
        );
  }

  return { type: 'c4', ...base(src, sc, directives), body };
}
