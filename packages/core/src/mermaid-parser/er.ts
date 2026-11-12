/**
 * The entity relationship parser (`erDiagram`).
 *
 * Every statement is one line. An entity's attribute block (`NAME {` ...
 * `}`) is the only nesting; a relationship or another `NAME {` inside a
 * block that was never closed closes it first. Each line is read left to
 * right a fixed number of times, so the parser is linear.
 */
import { labelAt } from './flowchart';
import { base, common, eachLine, find, headerRest, invalid } from './lines';
import type { Scan } from './scan';
import type { Source } from './source';
import { isJunk, isSpace, skipSpace, span, trimEndAt, warn } from './source';
import type {
  ErAttribute,
  ErCardinality,
  ErDiagram,
  ErEntity,
  ErRelationship,
  ErStatement,
  Label,
} from './types';

const LEFT: Record<string, ErCardinality> = {
  '||': 'one',
  '|o': 'zeroOrOne',
  '}|': 'oneOrMany',
  '}o': 'zeroOrMany',
};
const RIGHT: Record<string, ErCardinality> = {
  '||': 'one',
  'o|': 'zeroOrOne',
  '|{': 'oneOrMany',
  'o{': 'zeroOrMany',
};
/** Mermaid's word forms of the cardinalities, longest first. */
const WORDS: [string, ErCardinality][] = [
  ['zero or more', 'zeroOrMany'],
  ['zero or many', 'zeroOrMany'],
  ['one or more', 'oneOrMany'],
  ['one or many', 'oneOrMany'],
  ['one or zero', 'zeroOrOne'],
  ['zero or one', 'zeroOrOne'],
  ['only one', 'one'],
  ['many(0)', 'zeroOrMany'],
  ['many(1)', 'oneOrMany'],
  ['0+', 'zeroOrMany'],
  ['1+', 'oneOrMany'],
  ['1', 'one'],
];

/** Characters that end an unquoted entity name. */
const STOP = '{}[]|:"(),;';

interface Name {
  id: string;
  a: number;
  b: number;
  end: number;
  classes: string[];
}

export function parseEr(src: Source, sc: Scan): ErDiagram {
  const t = src.text;
  const directives = [...sc.directives];
  const body: ErStatement[] = [];
  let open: ErEntity | undefined;

  headerRest(src, sc);

  /** An entity name at `i`, bare or quoted, with `:::` classes after it. */
  const name = (i: number, e: number): Name | null => {
    let a = i;
    let b = i;
    let end: number;
    if (t[i] === '"') {
      const close = find(t, '"', i + 1, e);
      if (close < 0 || close >= e || close === i + 1) return null;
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

  /** A word-form cardinality at `i`, whole words only. */
  const word = (i: number, e: number): [ErCardinality, number] | null => {
    for (const [w, card] of WORDS)
      if (
        t.startsWith(w, i) &&
        (i + w.length >= e || isSpace(t.charCodeAt(i + w.length)))
      )
        return [card, i + w.length];
    return null;
  };

  const relationship = (a: number, b: number): ErRelationship | null => {
    const from = name(a, b);
    if (!from) return null;
    let p = skipSpace(t, from.end, b);
    const r0 = p;
    let fromCard: ErCardinality | undefined;
    let toCard: ErCardinality | undefined;
    let identifying = true;
    const left = LEFT[t.slice(p, p + 2)];
    const line = t.slice(p + 2, p + 4);
    const right = RIGHT[t.slice(p + 4, p + 6)];
    if (left && right && /^(--|\.\.|\.-|-\.)$/.test(line)) {
      fromCard = left;
      toCard = right;
      identifying = line === '--';
      p += 6;
    } else {
      const l = word(p, b);
      if (!l) return null;
      p = skipSpace(t, l[1], b);
      const op = t.startsWith('optionally to', p)
        ? 13
        : t.startsWith('to', p)
          ? 2
          : 0;
      if (!op || !isSpace(t.charCodeAt(p + op))) return null;
      identifying = op === 2;
      const r = word(skipSpace(t, p + op, b), b);
      if (!r) return null;
      fromCard = l[0];
      toCard = r[0];
      p = r[1];
    }
    const arrow = t.slice(r0, p);
    p = skipSpace(t, p, b);
    const to = name(p, b);
    if (!to) return null;
    p = skipSpace(t, to.end, b);
    let label: Label | undefined;
    if (p < b) {
      if (t[p] !== ':') return null;
      label = labelAt(src, p + 1, b);
    }
    return {
      kind: 'relationship',
      from: from.id,
      fromSpan: span(src, from.a, from.b),
      to: to.id,
      toSpan: span(src, to.a, to.b),
      fromClasses: from.classes,
      toClasses: to.classes,
      fromCard,
      toCard,
      identifying,
      arrow,
      ...(label?.text ? { label } : {}),
      span: span(src, a, b),
    };
  };

  /** `type name PK, FK "comment"`. */
  const attribute = (a: number, b: number): ErAttribute | null => {
    let i = a;
    let depth = 0;
    while (i < b) {
      const c = t[i] as string;
      if (c === '(') depth++;
      else if (c === ')') depth = Math.max(0, depth - 1);
      else if (depth === 0 && (isSpace(t.charCodeAt(i)) || '{}"|'.includes(c)))
        break;
      i++;
    }
    if (i === a || depth > 0) return null;
    const type = t.slice(a, i);
    let j = skipSpace(t, i, b);
    const ns = j;
    while (
      j < b &&
      !isSpace(t.charCodeAt(j)) &&
      !'{}",|'.includes(t[j] as string)
    )
      j++;
    if (j === ns) return null;
    const attrName = t.slice(ns, j);
    j = skipSpace(t, j, b);
    const keys: string[] = [];
    for (;;) {
      const k = t.slice(j, j + 2).toUpperCase();
      if (
        !/^[PFU]K$/.test(k) ||
        (j + 2 < b && !/[\s,"]/.test(t[j + 2] as string))
      )
        break;
      keys.push(k);
      j = skipSpace(t, j + 2, b);
      if (t[j] !== ',') break;
      j = skipSpace(t, j + 1, b);
    }
    let comment: string | undefined;
    if (t[j] === '"') {
      const close = find(t, '"', j + 1, b);
      if (close < 0 || close >= b) return null;
      comment = t.slice(j + 1, close);
      j = skipSpace(t, close + 1, b);
    }
    if (j !== b) return null;
    return {
      type,
      name: attrName,
      keys,
      ...(comment !== undefined ? { comment } : {}),
      span: span(src, a, b),
    };
  };

  /** `NAME`, `NAME["Alias"]`, `NAME:::cls`, each optionally with `{`. */
  const entity = (a: number, b: number): ErEntity | null => {
    const n = name(a, b);
    if (!n) return null;
    let p = n.end;
    let alias: Label | undefined;
    const classes = [...n.classes];
    if (t[p] === '[') {
      const close = find(t, ']', p + 1, b);
      if (close < 0 || close >= b) return null;
      alias = labelAt(src, p + 1, close);
      p = close + 1;
      while (t.startsWith(':::', p)) {
        let q = p + 3;
        while (q < b && /[\w-]/.test(t[q] as string)) q++;
        if (q === p + 3) return null;
        classes.push(t.slice(p + 3, q));
        p = q;
      }
    }
    p = skipSpace(t, p, b);
    const ent: ErEntity = {
      kind: 'entity',
      id: n.id,
      idSpan: span(src, n.a, n.b),
      ...(alias?.text ? { alias } : {}),
      classes,
      attributes: [],
      body: false,
      closed: true,
      span: span(src, a, b),
    };
    if (p === b) return ent;
    if (t[p] !== '{') return null;
    ent.body = true;
    let e = b;
    if (t[b - 1] === '}' && b - 1 > p) e = trimEndAt(t, p + 1, b - 1);
    else ent.closed = false;
    const s = skipSpace(t, p + 1, e);
    if (s < e) {
      const at = attribute(s, e);
      if (!at) return null;
      ent.attributes.push(at);
    }
    return ent;
  };

  const line = (a: number, b: number): void => {
    if (open) {
      const ent = open;
      if (t[a] === '}' && b === a + 1) {
        ent.closed = true;
        ent.span = span(src, ent.span.start, b);
        open = undefined;
        return;
      }
      const closes = t[b - 1] === '}' && b - 1 > a;
      const at = attribute(a, closes ? trimEndAt(t, a, b - 1) : b);
      if (at) {
        ent.attributes.push(at);
        ent.span = span(src, ent.span.start, b);
        if (closes) {
          ent.closed = true;
          open = undefined;
        }
        return;
      }
      if (relationship(a, b) || entity(a, b)?.body) {
        warn(
          src,
          'unclosed-block',
          'warning',
          `Entity "${ent.id}" is never closed with "}"; it was closed before this line.`,
          ent.span
        );
        open = undefined;
      } else {
        invalid(
          src,
          a,
          b,
          'ER',
          `an attribute of "${ent.id}" is written "type name PK "comment""`
        );
        return;
      }
    }
    if (t[a] === '}' && b === a + 1) {
      warn(
        src,
        'unexpected-end',
        'warning',
        '"}" with no open entity was skipped.',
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
      body.push(c as ErStatement);
      return;
    }
    const rel = relationship(a, b);
    if (rel) {
      body.push(rel);
      return;
    }
    const ent = entity(a, b);
    if (ent) {
      body.push(ent);
      if (!ent.closed) open = ent;
      return;
    }
    invalid(
      src,
      a,
      b,
      'ER',
      'expected an entity or a relationship such as "A ||--o{ B : label"'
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

  // While streaming, an entity still open at the end is held back whole,
  // as an unfinished line is: it arrives once, with all its attributes,
  // rather than growing a row at a time and pushing its neighbours each
  // time. It is the last statement, since everything after it went in it.
  if (open) {
    if (src.streaming && sc.reachesEnd) body.pop();
    else
      warn(
        src,
        'unclosed-block',
        'warning',
        `Entity "${(open as ErEntity).id}" is never closed with "}"; it was closed at the end of the diagram.`,
        (open as ErEntity).span
      );
  }

  return { type: 'er', ...base(src, sc, directives), body };
}
