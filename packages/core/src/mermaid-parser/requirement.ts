/**
 * The requirement diagram parser (`requirementDiagram`).
 *
 * Every statement is one line. A requirement's or an element's field block
 * (`requirement name {` ... `}`) is the only nesting; a relation or another
 * block opened inside a block that was never closed closes it first.
 * Relations are `source - verb -> destination` and, the other way round,
 * `destination <- verb - source`. Each line is read left to right a fixed
 * number of times, so the parser is linear.
 */
import { base, common, eachLine, find, headerRest, invalid } from './lines';
import type { Scan } from './scan';
import type { Source } from './source';
import { isJunk, isSpace, skipSpace, span, trimEndAt, warn } from './source';
import type {
  Label,
  RequirementBlock,
  RequirementDiagram,
  RequirementField,
  RequirementKind,
  RequirementRelation,
  RequirementStatement,
} from './types';

/** The block keywords, lower-cased, to the kind each opens. */
const KINDS: Record<string, RequirementKind> = {
  requirement: 'requirement',
  functionalrequirement: 'functionalRequirement',
  interfacerequirement: 'interfaceRequirement',
  performancerequirement: 'performanceRequirement',
  physicalrequirement: 'physicalRequirement',
  designconstraint: 'designConstraint',
  element: 'element',
};

/** Characters that end a bare name. */
const STOP = '{}":';

interface Name {
  id: string;
  a: number;
  b: number;
  end: number;
  classes: string[];
}

export function parseRequirement(src: Source, sc: Scan): RequirementDiagram {
  const t = src.text;
  const directives = [...sc.directives];
  const body: RequirementStatement[] = [];
  let open: RequirementBlock | undefined;

  headerRest(src, sc);

  /** A name at `i`, bare or quoted, with `:::` classes after it. */
  const name = (i: number, e: number): Name | null => {
    let a = i;
    let b = i;
    let end: number;
    if (t[i] === '"') {
      const close = find(t, '"', i + 1, e);
      if (close < 0 || close === i + 1) return null;
      a = i + 1;
      b = close;
      end = close + 1;
    } else {
      while (b < e) {
        const c = t.charCodeAt(b);
        if (isSpace(c) || isJunk(c) || STOP.includes(t[b] as string)) break;
        b++;
      }
      if (b === i) return null;
      end = b;
    }
    const classes: string[] = [];
    while (t.startsWith(':::', end)) {
      let q = end + 3;
      while (q < e && /[\w-]/.test(t[q] as string)) q++;
      if (q === end + 3) break;
      classes.push(t.slice(end + 3, q));
      end = q;
    }
    return { id: t.slice(a, b), a, b, end, classes };
  };

  /** `a - verb -> b` or `b <- verb - a`. */
  const relation = (a: number, b: number): RequirementRelation | null => {
    const first = name(a, b);
    if (!first || first.classes.length) return null;
    let p = skipSpace(t, first.end, b);
    if (p === first.end) return null;
    const reversed = t.startsWith('<-', p);
    if (reversed) p += 2;
    else if (t[p] === '-' && t[p + 1] !== '>') p += 1;
    else return null;
    p = skipSpace(t, p, b);
    const vs = p;
    while (p < b && /[A-Za-z]/.test(t[p] as string)) p++;
    if (p === vs) return null;
    const ve = p;
    p = skipSpace(t, p, b);
    if (reversed) {
      if (t[p] !== '-' || t[p + 1] === '>') return null;
      p += 1;
    } else {
      if (!t.startsWith('->', p)) return null;
      p += 2;
    }
    p = skipSpace(t, p, b);
    const second = name(p, b);
    if (!second || second.classes.length || second.end !== b) return null;
    const [from, to] = reversed ? [second, first] : [first, second];
    return {
      kind: 'relation',
      from: from.id,
      fromSpan: span(src, from.a, from.b),
      to: to.id,
      toSpan: span(src, to.a, to.b),
      verb: t.slice(vs, ve),
      verbSpan: span(src, vs, ve),
      reversed,
      span: span(src, a, b),
    };
  };

  /** `key: value`, the value bare to the end or one quoted string. */
  const field = (a: number, b: number): RequirementField | null => {
    let k = a;
    while (k < b && /\w/.test(t[k] as string)) k++;
    if (k === a) return null;
    const c = skipSpace(t, k, b);
    if (t[c] !== ':') return null;
    const s = skipSpace(t, c + 1, b);
    if (s === b) return null;
    let value: Label;
    if (t[s] === '"') {
      const close = find(t, '"', s + 1, b);
      if (close !== b - 1) return null;
      // Mermaid reads a quoted value as Markdown.
      value = {
        text: t.slice(s + 1, close),
        quote: 'markdown',
        span: span(src, s + 1, close),
      };
    } else
      value = { text: t.slice(s, b), quote: 'none', span: span(src, s, b) };
    return {
      key: t.slice(a, k),
      keySpan: span(src, a, k),
      value,
      span: span(src, a, b),
    };
  };

  /** `kind name {`, with `:::` classes, a field and `}` allowed after the
   *  brace on the same line. */
  const block = (a: number, b: number): RequirementBlock | null => {
    let w = a;
    while (w < b && /[A-Za-z]/.test(t[w] as string)) w++;
    const type = KINDS[t.slice(a, w).toLowerCase()];
    if (!type || w === b || !isSpace(t.charCodeAt(w))) return null;
    const n = name(skipSpace(t, w, b), b);
    if (!n) return null;
    const p = skipSpace(t, n.end, b);
    if (t[p] !== '{') return null;
    const blk: RequirementBlock = {
      kind: 'block',
      type,
      id: n.id,
      idSpan: span(src, n.a, n.b),
      classes: n.classes,
      fields: [],
      closed: false,
      span: span(src, a, b),
    };
    let e = b;
    if (t[b - 1] === '}' && b - 1 > p) {
      blk.closed = true;
      e = trimEndAt(t, p + 1, b - 1);
    }
    const s = skipSpace(t, p + 1, e);
    if (s < e) {
      const f = field(s, e);
      if (!f) return null;
      blk.fields.push(f);
    }
    return blk;
  };

  /** `name:::cls` alone on a line. */
  const classesOf = (a: number, b: number): RequirementStatement | null => {
    const n = name(a, b);
    if (!n?.classes.length || n.end !== b) return null;
    return {
      kind: 'classes',
      id: n.id,
      idSpan: span(src, n.a, n.b),
      classes: n.classes,
      span: span(src, a, b),
    };
  };

  const line = (a: number, b: number): void => {
    if (open) {
      const blk = open;
      if (t[a] === '}' && b === a + 1) {
        blk.closed = true;
        blk.span = span(src, blk.span.start, b);
        open = undefined;
        return;
      }
      const closes = t[b - 1] === '}' && b - 1 > a;
      const f = field(a, closes ? trimEndAt(t, a, b - 1) : b);
      if (f) {
        blk.fields.push(f);
        blk.span = span(src, blk.span.start, b);
        if (closes) {
          blk.closed = true;
          open = undefined;
        }
        return;
      }
      if (relation(a, b) || block(a, b)) {
        warn(
          src,
          'unclosed-block',
          'warning',
          `"${blk.id}" is never closed with "}"; it was closed before this line.`,
          blk.span
        );
        open = undefined;
      } else {
        invalid(
          src,
          a,
          b,
          'requirement',
          `a field of "${blk.id}" is written "name: value"`
        );
        return;
      }
    }
    if (t[a] === '}' && b === a + 1) {
      warn(
        src,
        'unexpected-end',
        'warning',
        '"}" with no open block was skipped.',
        span(src, a, b)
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
      body.push(c as RequirementStatement);
      return;
    }
    const rel = relation(a, b);
    if (rel) {
      body.push(rel);
      return;
    }
    const blk = block(a, b);
    if (blk) {
      body.push(blk);
      if (!blk.closed) open = blk;
      return;
    }
    const cls = classesOf(a, b);
    if (cls) {
      body.push(cls);
      return;
    }
    invalid(
      src,
      a,
      b,
      'requirement',
      'expected a block such as "requirement name {" or a relation such as "a - satisfies -> b"'
    );
  };

  eachLine(
    src,
    sc,
    directives,
    st => {
      if (!open) body.push(st);
    },
    line
  );

  // While streaming, a block still open at the end is held back whole, so
  // a box arrives once with all its rows. It is the last statement, since
  // everything after it went in it.
  if (open) {
    if (src.streaming && sc.reachesEnd) body.pop();
    else
      warn(
        src,
        'unclosed-block',
        'warning',
        `"${(open as RequirementBlock).id}" is never closed with "}"; it was closed at the end of the diagram.`,
        (open as RequirementBlock).span
      );
  }

  return { type: 'requirement', ...base(src, sc, directives), body };
}
