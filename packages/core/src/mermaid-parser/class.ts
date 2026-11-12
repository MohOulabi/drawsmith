/**
 * The class diagram parser (`classDiagram`, `classDiagram-v2`).
 *
 * Every statement is one line. A class body (`class A {` ... `}`) takes its
 * lines as members until `}`; a namespace nests statements until `}`. A
 * `class` or `namespace` line inside a body that was never closed closes it
 * first, so one missing `}` cannot swallow the classes after it. Each line is
 * read left to right a fixed number of times, so the parser is linear.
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
import { isJunk, isSpace, skipSpace, span, trimEndAt, warn } from './source';
import type {
  ClassDecl,
  ClassDiagram,
  ClassEnd,
  ClassNamespace,
  ClassRef,
  ClassRelation,
  ClassStatement,
  FlowClick,
  Label,
  Span,
} from './types';

/** Characters that end a class name. A `-` ends it only before another `-`,
 *  and a `.` only before another `.`, where a relation starts. */
const STOP = new Set([...'~{}[]()<>:"`*|,;=&@']);

const LEFT: [string, ClassEnd][] = [
  ['<|', 'inheritance'],
  ['()', 'lollipop'],
  ['*', 'composition'],
  ['o', 'aggregation'],
  ['<', 'association'],
];
const RIGHT: [string, ClassEnd][] = [
  ['|>', 'inheritance'],
  ['()', 'lollipop'],
  ['*', 'composition'],
  ['o', 'aggregation'],
  ['>', 'association'],
];

function isNameChar(t: string, j: number, e: number): boolean {
  if (j >= e) return false;
  const c = t[j] as string;
  const code = t.charCodeAt(j);
  if (isSpace(code) || isJunk(code) || STOP.has(c)) return false;
  return !((c === '-' || c === '.') && t[j + 1] === c);
}

export function parseClass(src: Source, sc: Scan): ClassDiagram {
  const t = src.text;
  const directives = [...sc.directives];
  const root: ClassStatement[] = [];
  const spaces: ClassNamespace[] = [];
  let open: ClassDecl | undefined;
  let lastEnd = 0;
  const body = (): ClassStatement[] =>
    spaces.length ? (spaces[spaces.length - 1] as ClassNamespace).body : root;

  headerRest(src, sc);

  /** A class name at `i`: bare or in backticks, with `~generic~`. */
  const ref = (i: number, e: number): ClassRef | null => {
    let a = i;
    let b: number;
    let end: number;
    if (t[i] === '`') {
      const close = find(t, '`', i + 1, e);
      if (close < 0 || close >= e || close === i + 1) return null;
      a = i + 1;
      b = close;
      end = close + 1;
    } else {
      b = i;
      while (isNameChar(t, b, e)) b++;
      if (b === i) return null;
      end = b;
    }
    let generic: string | undefined;
    if (t[end] === '~') {
      const close = find(t, '~', end + 1, e);
      if (close >= 0 && close < e) {
        generic = t.slice(end + 1, close);
        end = close + 1;
      }
    }
    return {
      id: t.slice(a, b),
      ...(generic !== undefined ? { generic } : {}),
      span: span(src, i, end),
    };
  };

  /** A `"..."` at `i`, as a label, and the offset after it. */
  const quoted = (i: number, e: number): [Label, number] | null => {
    if (t[i] !== '"') return null;
    const close = find(t, '"', i + 1, e);
    if (close < 0 || close >= e) return null;
    return [
      {
        text: t.slice(i + 1, close),
        quote: 'double',
        span: span(src, i + 1, close),
      },
      close + 1,
    ];
  };

  /** `<<name>>` at `i`, and the offset after it. */
  const annotation = (i: number, e: number): [Label, number] | null => {
    if (!t.startsWith('<<', i)) return null;
    const close = find(t, '>>', i + 2, e);
    if (close < 0 || close >= e) return null;
    const s = skipSpace(t, i + 2, close);
    const z = trimEndAt(t, s, close);
    if (s === z) return null;
    return [
      { text: t.slice(s, z), quote: 'none', span: span(src, s, z) },
      close + 2,
    ];
  };

  /** `A "1" <|-- "*" B : label`, or null. */
  const relation = (a: number, b: number): ClassRelation | null => {
    const from = ref(a, b);
    if (!from) return null;
    let p = skipSpace(t, from.span.end, b);
    const c1 = quoted(p, b);
    if (c1) p = skipSpace(t, c1[1], b);
    const r0 = p;
    let fromEnd: ClassEnd = 'none';
    for (const [s, end] of LEFT)
      if (
        t.startsWith(s, p) &&
        /^(--|\.\.)/.test(t.slice(p + s.length, p + s.length + 2))
      ) {
        fromEnd = end;
        p += s.length;
        break;
      }
    const line = t.slice(p, p + 2);
    if (line !== '--' && line !== '..') return null;
    p += 2;
    let toEnd: ClassEnd = 'none';
    for (const [s, end] of RIGHT)
      if (t.startsWith(s, p)) {
        const after = p + s.length;
        // A letter `o` or `*` is an end only when the name starts after a
        // blank or a quote; otherwise it begins the name (`-- other`).
        if (
          (s === 'o' || s === '*') &&
          after < b &&
          !/[\s"`]/.test(t[after] as string)
        )
          continue;
        toEnd = end;
        p = after;
        break;
      }
    const arrow = t.slice(r0, p);
    p = skipSpace(t, p, b);
    const c2 = quoted(p, b);
    if (c2) p = skipSpace(t, c2[1], b);
    const to = ref(p, b);
    if (!to) return null;
    p = skipSpace(t, to.span.end, b);
    let label: Label | undefined;
    if (p < b) {
      if (t[p] !== ':') return null;
      if (p + 1 < b) label = labelAt(src, p + 1, b);
    }
    return {
      kind: 'relation',
      from,
      to,
      fromEnd,
      toEnd,
      dotted: line === '..',
      arrow,
      ...(c1 ? { fromCard: c1[0] } : {}),
      ...(c2 ? { toCard: c2[0] } : {}),
      ...(label?.text ? { label } : {}),
      span: span(src, a, b),
    };
  };

  /** `class Name~T~["Label"]:::cls <<annotation>> {`. */
  const declaration = (a: number, we: number, b: number): ClassDecl | null => {
    let p = skipSpace(t, we, b);
    if (p === we) return null;
    const r = ref(p, b);
    if (!r) return null;
    p = r.span.end;
    let label: Label | undefined;
    if (t[p] === '[') {
      const close = find(t, ']', p + 1, b);
      if (close < 0 || close >= b) return null;
      label = labelAt(src, p + 1, close);
      p = close + 1;
    }
    const classes: string[] = [];
    while (t.startsWith(':::', p)) {
      let q = p + 3;
      while (q < b && /[\w-]/.test(t[q] as string)) q++;
      if (q === p + 3) return null;
      classes.push(t.slice(p + 3, q));
      p = q;
    }
    p = skipSpace(t, p, b);
    const annotations: Label[] = [];
    const ann = annotation(p, b);
    if (ann) {
      annotations.push(ann[0]);
      p = skipSpace(t, ann[1], b);
    }
    const decl: ClassDecl = {
      kind: 'class',
      ref: r,
      ...(label ? { label } : {}),
      classes,
      annotations,
      members: [],
      body: false,
      closed: true,
      span: span(src, a, b),
    };
    if (p === b) return decl;
    if (t[p] !== '{') return null;
    decl.body = true;
    let e = b;
    if (t[e - 1] === '}' && e - 1 > p) {
      e = trimEndAt(t, p + 1, e - 1);
    } else decl.closed = false;
    const s = skipSpace(t, p + 1, e);
    if (s < e) member(decl, s, e);
    return decl;
  };

  /** One line of a class body: an annotation or a member. */
  const member = (decl: ClassDecl, a: number, b: number): void => {
    const ann = annotation(a, b);
    if (ann && skipSpace(t, ann[1], b) === b) decl.annotations.push(ann[0]);
    else
      decl.members.push({
        text: t.slice(a, b),
        quote: 'none',
        span: span(src, a, b),
      });
  };

  /** `click A href "url"`, `link A "url" "tip"`, `callback A "fn" "tip"`. */
  const click = (
    a: number,
    we: number,
    b: number,
    lw: string
  ): FlowClick | null => {
    if (lw === 'click') {
      const c = common(src, a, b, 'click');
      return c?.kind === 'click' ? c : null;
    }
    const p = skipSpace(t, we, b);
    const r = ref(p, b);
    if (!r || r.generic !== undefined) return null;
    const rest = t.slice(r.span.end, b);
    const strings = [...rest.matchAll(/"([^"]*)"/g)].map(m => m[1] as string);
    const first = strings[0];
    if (first === undefined || !/^\s*"/.test(rest)) return null;
    const target = /\s(_self|_blank|_parent|_top)\s*$/.exec(rest)?.[1];
    return {
      kind: 'click',
      id: r.id,
      ...(lw === 'link' ? { url: first } : { callback: first }),
      ...(strings[1] !== undefined ? { tooltip: strings[1] } : {}),
      ...(target ? { target } : {}),
      span: span(src, a, b),
    };
  };

  const line = (a: number, b: number): void => {
    const we = wordEnd(t, a, b);
    const lw = t.slice(a, we).toLowerCase();
    if (open) {
      const decl = open;
      if (t[a] === '}' && b === a + 1) {
        decl.closed = true;
        decl.span = span(src, decl.span.start, b);
        open = undefined;
        lastEnd = b;
        return;
      }
      if ((lw === 'class' || lw === 'namespace') && we < b) {
        warn(
          src,
          'unclosed-block',
          'warning',
          `Class "${decl.ref.id}" is never closed with "}"; it was closed before this line.`,
          decl.span
        );
        open = undefined;
      } else {
        member(decl, a, b);
        decl.span = span(src, decl.span.start, b);
        lastEnd = b;
        return;
      }
    }
    lastEnd = b;
    const sp = span(src, a, b);
    if (t[a] === '}' && b === a + 1) {
      const ns = spaces.pop();
      if (ns) {
        ns.closed = true;
        ns.span = span(src, ns.span.start, b);
      } else
        warn(
          src,
          'unexpected-end',
          'warning',
          '"}" with no open block was skipped.',
          sp
        );
      return;
    }
    if (lw === 'class') {
      const decl = declaration(a, we, b);
      if (decl) {
        body().push(decl);
        if (!decl.closed) open = decl;
        return;
      }
    } else if (lw === 'namespace') {
      const p = skipSpace(t, we, b);
      let q = p;
      while (q < b && !/[\s{]/.test(t[q] as string)) q++;
      if (q > p && skipSpace(t, q, b) === b - 1 && t[b - 1] === '{') {
        const ns: ClassNamespace = {
          kind: 'namespace',
          id: t.slice(p, q),
          body: [],
          closed: false,
          span: sp,
          headerSpan: sp,
        };
        body().push(ns);
        spaces.push(ns);
        return;
      }
    } else if (lw === 'note') {
      let p = skipSpace(t, we, b);
      let target: ClassRef | null = null;
      if (t.startsWith('for', p) && isSpace(t.charCodeAt(p + 3))) {
        target = ref(skipSpace(t, p + 3, b), b);
        if (!target) {
          invalid(
            src,
            a,
            b,
            'class diagram',
            'a note names its class after "for"'
          );
          return;
        }
        p = skipSpace(t, target.span.end, b);
      }
      // The text must be quoted, as Mermaid requires, so a sentence that
      // starts with "Note" stays prose.
      const q = quoted(p, b);
      if (q && skipSpace(t, q[1], b) === b) {
        body().push({
          kind: 'note',
          ...(target ? { for: target } : {}),
          text: q[0],
          span: sp,
        });
        return;
      }
    } else if (lw === 'cssclass') {
      const q = quoted(skipSpace(t, we, b), b);
      const name = q ? t.slice(q[1], b).trim() : '';
      if (q && /^[\w-]+$/.test(name)) {
        body().push({
          kind: 'cssClass',
          ids: q[0].text
            .split(',')
            .map(x => x.trim())
            .filter(Boolean),
          classes: [name],
          span: sp,
        });
        return;
      }
    } else if (lw === 'click' || lw === 'link' || lw === 'callback') {
      const c = click(a, we, b, lw);
      if (c) {
        body().push(c);
        return;
      }
    } else {
      const c = common(src, a, b, 'direction classdef style acctitle accdescr');
      if (c) {
        body().push(c as ClassStatement);
        return;
      }
    }
    const ann = annotation(a, b);
    if (ann) {
      const r = ref(skipSpace(t, ann[1], b), b);
      if (r && skipSpace(t, r.span.end, b) === b) {
        body().push({ kind: 'annotation', ref: r, name: ann[0], span: sp });
        return;
      }
    }
    const rel = relation(a, b);
    if (rel) {
      body().push(rel);
      return;
    }
    const r = ref(a, b);
    if (r) {
      const p = skipSpace(t, r.span.end, b);
      if (t[p] === ':' && t[p + 1] !== ':') {
        const s = skipSpace(t, p + 1, b);
        if (s < b) {
          body().push({
            kind: 'member',
            ref: r,
            member: {
              text: t.slice(s, b),
              quote: 'none',
              span: span(src, s, b),
            },
            span: sp,
          });
          return;
        }
      }
    }
    invalid(
      src,
      a,
      b,
      'class diagram',
      'expected a class, a member "Class : member" or a relation such as "A <|-- B"'
    );
  };

  eachLine(
    src,
    sc,
    directives,
    st => {
      if (!open) body().push(st);
    },
    line
  );

  const unclosed = (what: string, at: Span): void => {
    if (!(src.streaming && sc.reachesEnd))
      warn(
        src,
        'unclosed-block',
        'warning',
        `${what} is never closed with "}"; it was closed at the end of the diagram.`,
        at
      );
  };
  // While streaming, a class still open at the end is held back whole, as
  // an ER entity is, so its box arrives once with all its members. It is
  // the last statement of the innermost namespace.
  if (open) {
    if (src.streaming && sc.reachesEnd) body().pop();
    unclosed(`Class "${(open as ClassDecl).ref.id}"`, (open as ClassDecl).span);
  }
  for (let i = spaces.length - 1; i >= 0; i--) {
    const ns = spaces[i] as ClassNamespace;
    ns.span = span(src, ns.span.start, Math.max(ns.span.end, lastEnd));
    unclosed(`Namespace "${ns.id}"`, ns.headerSpan);
  }

  return { type: 'class', ...base(src, sc, directives), body: root };
}
