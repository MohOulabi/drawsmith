/**
 * The state diagram parser (`stateDiagram`, `stateDiagram-v2`).
 *
 * Every statement is one line, except a note that runs to `end note`.
 * Composite states (`state X {` ... `}`) nest through a stack; `--` inside
 * one starts a concurrent region and stays a statement in the body, so the
 * regions are found later and the body is never reordered. Each line is read
 * left to right a fixed number of times, so the parser is linear.
 */
import { labelAt } from './flowchart';
import {
  base,
  common,
  eachLine,
  find,
  headerRest,
  invalid,
  wordEnd,
} from './lines';
import type { Scan } from './scan';
import type { Source } from './source';
import { isJunk, isSpace, skipSpace, span, warn } from './source';
import type {
  Label,
  StateDecl,
  StateDiagram,
  StateNote,
  StateRef,
  StateStatement,
} from './types';

/** Characters that end a state id; a `-` ends it only before another. */
const STOP = ':{}"[]<>;,';

const PSEUDO = ['choice', 'fork', 'join'] as const;

export function parseState(src: Source, sc: Scan): StateDiagram {
  const t = src.text;
  const directives = [...sc.directives];
  const root: StateStatement[] = [];
  const stack: StateDecl[] = [];
  let note: StateNote | undefined;
  /** Where the text of the open multi-line note runs so far. It is cut
   *  out once, when the note ends, so a long note costs its length. */
  let noteText: [number, number] | undefined;
  const finishNote = (end: number): void => {
    const n = note as StateNote;
    if (noteText)
      n.text = {
        text: t.slice(noteText[0], noteText[1]),
        quote: 'none',
        span: span(src, noteText[0], noteText[1]),
      };
    n.span = span(src, n.span.start, end);
    noteText = undefined;
  };
  let lastEnd = 0;
  const body = (): StateStatement[] =>
    stack.length
      ? ((stack[stack.length - 1] as StateDecl).body as StateStatement[])
      : root;

  headerRest(src, sc);

  const idEnd = (i: number, e: number): number => {
    let j = i;
    while (j < e) {
      const c = t.charCodeAt(j);
      if (isSpace(c) || isJunk(c) || STOP.includes(t[j] as string)) break;
      if (t[j] === '-' && t[j + 1] === '-') break;
      j++;
    }
    return j;
  };

  /** `:::name` classes at `i`, and the offset after them. */
  const classesAt = (i: number, e: number): [string[], number] => {
    const out: string[] = [];
    while (t.startsWith(':::', i)) {
      let q = i + 3;
      while (q < e && /[\w-]/.test(t[q] as string)) q++;
      if (q === i + 3) break;
      out.push(t.slice(i + 3, q));
      i = q;
    }
    return [out, i];
  };

  /** `[*]` or `Id:::cls` at `i`, and the offset after it. */
  const ref = (
    i: number,
    e: number,
    side: 'start' | 'end'
  ): [StateRef, number] | null => {
    if (t.startsWith('[*]', i))
      return [{ kind: side, span: span(src, i, i + 3) }, i + 3];
    const j = idEnd(i, e);
    if (j === i) return null;
    const [classes, k] = classesAt(j, e);
    return [
      { kind: 'state', id: t.slice(i, j), classes, span: span(src, i, j) },
      k,
    ];
  };

  /** The text after a `:` at `p`, or undefined when there is none. */
  const after = (p: number, b: number): Label | undefined => {
    const s = skipSpace(t, p + 1, b);
    return s < b ? labelAt(src, s, b) : undefined;
  };

  /** Everything after `state`. */
  const declaration = (a: number, we: number, b: number): StateDecl | null => {
    let p = skipSpace(t, we, b);
    if (p === we) return null;
    let description: Label | undefined;
    let asForm = false;
    if (t[p] === '"') {
      const close = find(t, '"', p + 1, b);
      if (close < 0 || close >= b) return null;
      description = {
        text: t.slice(p + 1, close),
        quote: 'double',
        span: span(src, p + 1, close),
      };
      const m = /^\s+as\s+/.exec(t.slice(close + 1, Math.min(b, close + 64)));
      if (!m) return null;
      p = close + 1 + m[0].length;
      asForm = true;
    }
    const ie = idEnd(p, b);
    if (ie === p) return null;
    const idSpan = span(src, p, ie);
    const id = t.slice(p, ie);
    const [classes, ce] = classesAt(ie, b);
    p = skipSpace(t, ce, b);
    let pseudo: StateDecl['pseudo'];
    if (t.startsWith('<<', p)) {
      const close = find(t, '>>', p, b);
      const name =
        close > 0 && close < b
          ? t
              .slice(p + 2, close)
              .trim()
              .toLowerCase()
          : '';
      pseudo = PSEUDO.find(x => x === name);
      if (!pseudo) return null;
      p = skipSpace(t, close + 2, b);
    }
    if (!asForm && !pseudo && t[p] === ':') {
      description = after(p, b);
      p = b;
    }
    const sp = span(src, a, b);
    const decl: StateDecl = {
      kind: 'state',
      id,
      idSpan,
      ...(description ? { description } : {}),
      ...(pseudo ? { pseudo } : {}),
      classes,
      closed: true,
      span: sp,
      headerSpan: sp,
    };
    if (p === b) return decl;
    if (t[p] !== '{') return null;
    decl.body = [];
    const q = skipSpace(t, p + 1, b);
    if (q === b) decl.closed = false;
    else if (!(t[q] === '}' && q === b - 1)) return null;
    return decl;
  };

  const line = (a: number, b: number): void => {
    lastEnd = b;
    const sp = span(src, a, b);
    if (note) {
      if (/^end\s+note$/i.test(t.slice(a, Math.min(b, a + 16)))) {
        finishNote(b);
        (note as StateNote).closed = true;
        note = undefined;
      } else noteText = [noteText?.[0] ?? a, b];
      return;
    }
    const we = wordEnd(t, a, b);
    const lw = t.slice(a, we).toLowerCase();
    if (t[a] === '}' && b === a + 1) {
      const top = stack.pop();
      if (top) {
        top.closed = true;
        top.span = span(src, top.span.start, b);
      } else
        warn(
          src,
          'unexpected-end',
          'warning',
          '"}" with no open state was skipped.',
          sp
        );
      return;
    }
    if (lw === 'end' && we === b) {
      warn(
        src,
        'unexpected-end',
        'warning',
        '"end" closes nothing in a state diagram (a composite state closes with "}"); it was skipped.',
        sp
      );
      return;
    }
    if (t.slice(a, b) === '--') {
      if (stack.length) body().push({ kind: 'divider', span: sp });
      else
        invalid(
          src,
          a,
          b,
          'state diagram',
          '"--" divides regions only inside a composite state'
        );
      return;
    }
    const c = common(
      src,
      a,
      b,
      'direction classdef class style acctitle accdescr'
    );
    if (c) {
      body().push(c as StateStatement);
      return;
    }
    if (
      /^(hide\s+empty\s+description|scale\s+\d+(\s+width)?)$/i.test(
        t.slice(a, Math.min(b, a + 64))
      )
    ) {
      body().push({ kind: 'setting', text: t.slice(a, b), span: sp });
      return;
    }
    if (lw === 'note') {
      const m = /^note\s+(left|right)\s+of\s+/i.exec(
        t.slice(a, Math.min(b, a + 64))
      );
      const s = m ? a + m[0].length : b;
      const ie = idEnd(s, b);
      if (m && ie > s) {
        const p = skipSpace(t, ie, b);
        const n: StateNote = {
          kind: 'note',
          side: (m[1] as string).toLowerCase() as 'left' | 'right',
          id: t.slice(s, ie),
          idSpan: span(src, s, ie),
          text: { text: '', quote: 'none', span: span(src, b, b) },
          closed: true,
          span: sp,
        };
        if (p === b) {
          n.closed = false;
          note = n;
          body().push(n);
          return;
        }
        if (t[p] === ':') {
          n.text = after(p, b) ?? n.text;
          body().push(n);
          return;
        }
      }
    }
    if (lw === 'state') {
      const d = declaration(a, we, b);
      if (d) {
        body().push(d);
        if (!d.closed) stack.push(d);
        return;
      }
    }
    const arrow = find(t, '-->', a, b);
    if (arrow > a && arrow < b) {
      const from = ref(a, arrow, 'start');
      const p = skipSpace(t, arrow + 3, b);
      const to =
        from && skipSpace(t, from[1], arrow) === arrow
          ? ref(p, b, 'end')
          : null;
      if (from && to) {
        const q = skipSpace(t, to[1], b);
        if (q === b || t[q] === ':') {
          const label = q < b ? after(q, b) : undefined;
          body().push({
            kind: 'transition',
            from: from[0],
            to: to[0],
            ...(label ? { label } : {}),
            span: sp,
          });
          return;
        }
      }
    }
    const r = ref(a, b, 'start');
    if (r && r[0].kind === 'state') {
      const q = skipSpace(t, r[1], b);
      if (q === b || t[q] === ':') {
        const text = q < b ? after(q, b) : undefined;
        body().push({
          kind: 'description',
          id: r[0].id,
          idSpan: r[0].span,
          ...(text ? { text } : {}),
          classes: r[0].classes,
          span: sp,
        });
        return;
      }
    }
    invalid(
      src,
      a,
      b,
      'state diagram',
      'expected a transition "A --> B", a state or a note'
    );
  };

  eachLine(
    src,
    sc,
    directives,
    st => {
      if (!note) body().push(st);
    },
    line
  );

  const held = src.streaming && sc.reachesEnd;
  // While streaming, a note still waiting for "end note" is held back
  // whole, so its box arrives once with all its text.
  if (note && held) body().pop();
  else if (note) {
    finishNote(lastEnd);
    warn(
      src,
      'unclosed-block',
      'warning',
      'A note is never closed with "end note"; it was closed at the end of the diagram.',
      (note as StateNote).span
    );
  }
  for (let i = stack.length - 1; i >= 0; i--) {
    const d = stack[i] as StateDecl;
    d.span = span(src, d.span.start, Math.max(d.span.end, lastEnd));
    if (!held)
      warn(
        src,
        'unclosed-block',
        'warning',
        `State "${d.id}" is never closed with "}"; it was closed at the end of the diagram.`,
        d.headerSpan
      );
  }

  return { type: 'state', ...base(src, sc, directives), body: root };
}
