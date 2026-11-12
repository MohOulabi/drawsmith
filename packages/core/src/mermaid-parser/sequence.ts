/**
 * The sequence diagram parser (`sequenceDiagram`).
 *
 * Every statement is one line, or one piece of a line split on `;` as
 * Mermaid splits it; only an `accDescr { }` block and a `%%{ }%%` directive
 * run over several lines. Fragments and boxes open a body that nests until
 * `end`. Each statement is read by a fixed number of left-to-right passes,
 * so the parser is linear in the input.
 *
 * A message must have `: text`, as Mermaid requires. That rule is what keeps
 * prose such as "Then the app -> creates a cookie" from becoming a message.
 */
import { entityEnd, readProps } from './flowchart';
import type { Scan } from './scan';
import { skipDirective } from './scan';
import type { Source } from './source';
import {
  excerpt,
  isJunk,
  isSpace,
  lineAt,
  skipSpace,
  span,
  trimEndAt,
  warn,
} from './source';
import type {
  Label,
  SeqBox,
  SeqFragment,
  SeqFragmentOp,
  SeqHead,
  SeqMessage,
  SeqStatement,
  SequenceDiagram,
  Span,
} from './types';

/** The most lines an `accDescr { }` block may span. */
const MAX_BLOCK_LINES = 32;

/** Statements longer than this are not tried against the patterns that
 *  backtrack. */
const MAX_PATTERN = 4_000;

/** Message arrows, longest first so that `-->>` is not read as `-->`. */
const ARROWS: [string, SeqHead, boolean][] = [
  ['<<-->>', 'arrow', true],
  ['<<->>', 'arrow', true],
  ['-->>', 'arrow', false],
  ['--x', 'cross', false],
  ['--)', 'open', false],
  ['-->', 'none', false],
  ['->>', 'arrow', false],
  ['-x', 'cross', false],
  ['-)', 'open', false],
  ['->', 'none', false],
];

const FRAGMENTS: Record<string, SeqFragmentOp> = {
  alt: 'alt',
  opt: 'opt',
  loop: 'loop',
  par: 'par',
  par_over: 'par',
  critical: 'critical',
  break: 'break',
  rect: 'rect',
};

/** The section keyword each fragment takes. */
const SECTION_OF: Record<string, SeqFragmentOp> = {
  else: 'alt',
  and: 'par',
  option: 'critical',
};

/** A colour written the way Mermaid's `rect` and `box` take one, as a
 *  function or hex. Named colours are told apart later, by the adapter. */
const COLOR_FN = /^(?:(?:rgba?|hsla?)\([^()]*\)|#[0-9a-fA-F]{3,8})/;

/** A body being filled: the root, a fragment's current section, a box. */
interface Frame {
  body: SeqStatement[];
  /** The block this frame belongs to; absent for the root. */
  block?: SeqFragment | SeqBox;
}

/** Whether `s` can be a participant id: not empty, and free of the
 *  characters Mermaid's ids exclude and of control characters. */
function isActorId(s: string): boolean {
  if (!s) return false;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (isJunk(c) && c !== 9) return false;
    if (':,;<>'.includes(s[i] as string)) return false;
  }
  return true;
}

export function parseSequence(src: Source, sc: Scan): SequenceDiagram {
  const t = src.text;
  const h = sc.header as NonNullable<Scan['header']>;
  const directives = [...sc.directives];
  const root: SeqStatement[] = [];
  const frames: Frame[] = [{ body: root }];
  const top = (): Frame => frames[frames.length - 1] as Frame;
  let lastEnd = h.span.end;

  const rest = t.slice(h.restStart, h.restEnd).trim();
  if (rest)
    warn(
      src,
      'invalid-line',
      'warning',
      `Text after the header was skipped: "${excerpt(rest)}".`,
      span(src, skipSpace(t, h.restStart, h.restEnd), h.restEnd)
    );

  /** A label from the text `[a, b)`, trimmed. */
  const label = (a: number, b: number): Label => {
    const s = skipSpace(t, a, b);
    const e = trimEndAt(t, s, b);
    return { text: t.slice(s, e), quote: 'none', span: span(src, s, e) };
  };

  const invalid = (a: number, b: number, why: string): void => {
    const text = t.slice(a, b);
    const other = foreignType(text);
    warn(
      src,
      other ? 'foreign-syntax' : 'invalid-line',
      'warning',
      other
        ? `This line is ${other} syntax, not a sequence statement; it was skipped: "${excerpt(text)}".`
        : `Not a sequence statement (${why}); it was skipped: "${excerpt(text)}".`,
      span(src, a, b)
    );
  };

  const statement = (a: number, b: number): void => {
    lastEnd = b;
    const sp = span(src, a, b);
    let we = a;
    while (we < b && !isSpace(t.charCodeAt(we)) && t[we] !== ':') we++;
    const word = t.slice(a, we).toLowerCase();
    const after = skipSpace(t, we, b);
    const restText = t.slice(after, b);
    const body = top().body;

    switch (word) {
      case 'participant':
      case 'actor':
      case 'create': {
        const p = participant(a, b, sp);
        if (p) {
          body.push(p);
          return;
        }
        break;
      }
      case 'activate':
      case 'deactivate':
      case 'destroy': {
        const id = restText.trim();
        if (we < b && isActorId(id)) {
          body.push({
            kind: word,
            id,
            idSpan: span(src, after, trimEndAt(t, after, b)),
            span: sp,
          });
          return;
        }
        break;
      }
      case 'note': {
        const n = note(a, b, sp);
        if (n) {
          body.push(n);
          return;
        }
        break;
      }
      case 'end':
        if (we === b) {
          const f = frames.length > 1 ? frames.pop() : undefined;
          if (!f?.block)
            warn(
              src,
              'unexpected-end',
              'warning',
              '"end" with no open block was skipped.',
              sp
            );
          else {
            f.block.closed = true;
            f.block.span = span(src, f.block.span.start, b);
          }
          return;
        }
        break;
      case 'else':
      case 'and':
      case 'option': {
        if (we !== b && !isSpace(t.charCodeAt(we))) break;
        const block = top().block;
        if (block?.kind !== 'fragment') {
          warn(
            src,
            'misplaced-section',
            'warning',
            `"${word}" outside a fragment was skipped.`,
            sp
          );
          return;
        }
        if (SECTION_OF[word] !== block.op)
          warn(
            src,
            'misplaced-section',
            'info',
            `"${word}" belongs in "${SECTION_OF[word]}", not "${block.op}"; it was read as a new section.`,
            sp
          );
        const section = {
          keyword: word,
          ...(after < b ? { label: label(after, b) } : {}),
          body: [],
          span: sp,
        };
        block.sections.push(section);
        frames[frames.length - 1] = { body: section.body, block };
        return;
      }
      case 'box': {
        if (we !== b && !isSpace(t.charCodeAt(we))) break;
        const color = COLOR_FN.exec(restText)?.[0];
        const ts = color ? skipSpace(t, after + color.length, b) : after;
        const box: SeqBox = {
          kind: 'box',
          ...(color ? { color } : {}),
          ...(ts < b ? { title: label(ts, b) } : {}),
          body: [],
          closed: false,
          span: sp,
        };
        body.push(box);
        frames.push({ body: box.body, block: box });
        return;
      }
      case 'autonumber': {
        const m = /^(?:(off)|(\d+)(?:\s+(\d+))?)?$/i.exec(restText);
        if (m) {
          body.push({
            kind: 'autonumber',
            ...(m[2] ? { start: Number(m[2]) } : {}),
            ...(m[3] ? { step: Number(m[3]) } : {}),
            off: m[1] !== undefined,
            span: sp,
          });
          return;
        }
        break;
      }
      case 'title': {
        let s = we;
        if (t[s] === ':') s++;
        else if (s === b || !isSpace(t.charCodeAt(s))) break;
        body.push({ kind: 'title', text: label(s, b), span: sp });
        return;
      }
      case 'acctitle':
      case 'accdescr': {
        const kind = word === 'acctitle' ? 'accTitle' : 'accDescr';
        if (t[after] === ':') {
          body.push({ kind, text: t.slice(after + 1, b).trim(), span: sp });
          return;
        }
        if (kind === 'accDescr' && t[after] === '{' && t[b - 1] === '}') {
          body.push({ kind, text: t.slice(after + 1, b - 1).trim(), span: sp });
          return;
        }
        break;
      }
      case 'link':
      case 'links':
      case 'properties':
      case 'details': {
        const colon = t.indexOf(':', after);
        if (colon < 0 || colon >= b) break;
        const id = t.slice(after, colon).trim();
        if (!isActorId(id)) break;
        const value = t.slice(colon + 1, b).trim();
        if (word === 'link') {
          const at = value.lastIndexOf('@');
          if (at < 0) break;
          body.push({
            kind: 'link',
            id,
            label: value.slice(0, at).trim(),
            url: value.slice(at + 1).trim(),
            span: sp,
          });
          return;
        }
        body.push({ kind: word, id, raw: value, span: sp });
        return;
      }
    }

    const op = FRAGMENTS[word];
    if (op && (we === b || isSpace(t.charCodeAt(we)))) {
      let color: string | undefined;
      let ls = after;
      if (op === 'rect') {
        color =
          COLOR_FN.exec(restText)?.[0] ??
          (restText.split(/\s/)[0] || undefined);
        if (color) ls = skipSpace(t, after + color.length, b);
      }
      const fragment: SeqFragment = {
        kind: 'fragment',
        op,
        ...(color ? { color } : {}),
        sections: [
          {
            keyword: word,
            ...(ls < b ? { label: label(ls, b) } : {}),
            body: [],
            span: sp,
          },
        ],
        closed: false,
        span: sp,
      };
      body.push(fragment);
      frames.push({
        body: (fragment.sections[0] as { body: SeqStatement[] }).body,
        block: fragment,
      });
      return;
    }

    const m = message(a, b, sp);
    if (typeof m === 'string') invalid(a, b, m);
    else body.push(m);
  };

  /** `participant A as Alice`, `actor B`, `create participant C`,
   *  `participant D@{ "type": "database" }`. */
  const participant = (a: number, b: number, sp: Span): SeqStatement | null => {
    let i = a;
    let create = false;
    const wordAt = (k: number): string => {
      let e = k;
      while (e < b && !isSpace(t.charCodeAt(e))) e++;
      return t.slice(k, e).toLowerCase();
    };
    if (wordAt(i) === 'create') {
      create = true;
      i = skipSpace(t, i + 6, b);
    }
    let actor = false;
    const w = wordAt(i);
    if (w === 'participant' || w === 'actor') {
      actor = w === 'actor';
      const kwEnd = i + w.length;
      if (kwEnd >= b || !isSpace(t.charCodeAt(kwEnd))) return null;
      i = skipSpace(t, kwEnd, b);
    } else if (!create) return null;
    if (i >= b) return null;
    // The id runs to `@{`, to ` as `, or to the end.
    const rest = t.slice(i, b);
    const props = rest.indexOf('@{');
    const as = /\s+as\s+/i.exec(rest);
    let idEnd = b;
    if (props >= 0 && (!as || props < as.index)) idEnd = i + props;
    else if (as) idEnd = i + as.index;
    const idTrim = trimEndAt(t, i, idEnd);
    const id = t.slice(i, idTrim);
    if (!isActorId(id)) return null;
    let p: ReturnType<typeof readProps> | undefined;
    let next = idEnd;
    if (props >= 0 && idEnd === i + props) {
      const close = t.indexOf('}', idEnd);
      if (close < 0 || close >= b) return null;
      p = readProps(src, idEnd + 2, close);
      next = close + 1;
    }
    let alias: Label | undefined;
    const tail = t.slice(next, b);
    const asTail = /^\s+as\s+/i.exec(tail);
    if (asTail) {
      const ls = next + asTail[0].length;
      if (ls < b) alias = label(ls, b);
    } else if (tail.trim()) return null;
    return {
      kind: 'participant',
      id,
      idSpan: span(src, i, idTrim),
      actor,
      create,
      ...(alias ? { alias } : {}),
      ...(p ? { props: p } : {}),
      span: sp,
    };
  };

  /** `Note left of A: text`, `Note right of A: text`, `Note over A,B: text`. */
  const note = (a: number, b: number, sp: Span): SeqStatement | null => {
    if (b - a > MAX_PATTERN) return null;
    const m = /^note\s+(left\s+of|right\s+of|over)\s+([^:]*?)\s*:/di.exec(
      t.slice(a, b)
    );
    if (!m) return null;
    const where = (m[1] as string).toLowerCase();
    const ids = (m[2] as string)
      .split(',')
      .map(x => x.trim())
      .filter(Boolean);
    const placement = where.startsWith('left')
      ? 'left'
      : where.startsWith('right')
        ? 'right'
        : 'over';
    if (!ids.length || ids.length > 2 || !ids.every(isActorId)) return null;
    if (placement !== 'over' && ids.length !== 1) return null;
    return {
      kind: 'note',
      placement,
      ids,
      text: label(a + m[0].length, b),
      span: sp,
    };
  };

  /** `A->>+B: text`, or why the statement is not a message. */
  const message = (a: number, b: number, sp: Span): SeqMessage | string => {
    let at = -1;
    let found: (typeof ARROWS)[number] | undefined;
    for (let p = a; p < b && !found; p++) {
      const c = t[p];
      if (c !== '-' && c !== '<') continue;
      for (const arrow of ARROWS)
        if (t.startsWith(arrow[0], p) && p + arrow[0].length <= b) {
          found = arrow;
          at = p;
          break;
        }
    }
    if (!found) return 'no message arrow';
    const [arrow, head, both] = found;
    const fromEnd = trimEndAt(t, a, at);
    const from = t.slice(a, fromEnd);
    if (!isActorId(from)) return 'no sender before the arrow';
    let q = skipSpace(t, at + arrow.length, b);
    let activation: '+' | '-' | undefined;
    if (t[q] === '+' || t[q] === '-') {
      activation = t[q] as '+' | '-';
      q = skipSpace(t, q + 1, b);
    }
    const colon = t.indexOf(':', q);
    if (colon < 0 || colon >= b)
      return 'a message needs ": text" after its receiver';
    const toEnd = trimEndAt(t, q, colon);
    const to = t.slice(q, toEnd);
    if (!isActorId(to)) return 'no receiver after the arrow';
    return {
      kind: 'message',
      from,
      fromSpan: span(src, a, fromEnd),
      to,
      toSpan: span(src, q, toEnd),
      arrow,
      line: arrow.includes('--') ? 'dotted' : 'solid',
      head,
      both,
      ...(activation ? { activation } : {}),
      text: label(colon + 1, b),
      span: sp,
    };
  };

  /** Splits a line on `;` outside entity codes, as Mermaid does. */
  const pieces = (a: number, b: number): void => {
    let from = a;
    for (let p = a; p < b; p++) {
      const c = t[p];
      if (c === '#' || c === '&') {
        const e = entityEnd(t, p, b);
        if (e >= 0) p = e;
      } else if (c === ';') {
        const s = skipSpace(t, from, p);
        const e = trimEndAt(t, s, p);
        if (e > s) statement(s, e);
        from = p + 1;
      }
    }
    const s = skipSpace(t, from, b);
    const e = trimEndAt(t, s, b);
    if (e > s) statement(s, e);
  };

  let n = sc.from;
  while (n < sc.to) {
    const l = lineAt(src, n);
    const a = skipSpace(t, l.start, l.end);
    const b = trimEndAt(t, a, l.end);
    if (a === b) {
      n++;
      continue;
    }
    if (t.startsWith('%%{', a)) {
      const next = skipDirective(src, n, sc.to, directives);
      if (next >= 0) {
        n = next;
        continue;
      }
      if (src.streaming && sc.reachesEnd) break;
      warn(
        src,
        'unclosed-block',
        'warning',
        'A "%%{" directive is never closed with "}%%"; its line was skipped.',
        span(src, a, b)
      );
      n++;
      continue;
    }
    if (t.startsWith('%%', a)) {
      top().body.push({
        kind: 'comment',
        text: t.slice(a + 2, b),
        span: span(src, a, b),
      });
      n++;
      continue;
    }
    if (
      /^accDescr\s*\{/i.test(t.slice(a, Math.min(b, a + 64))) &&
      !t.slice(a, b).includes('}')
    ) {
      let m = n + 1;
      const last = Math.min(sc.to, n + MAX_BLOCK_LINES);
      while (m < last) {
        const lm = lineAt(src, m);
        if (t.slice(lm.start, lm.end).includes('}')) break;
        m++;
      }
      if (m < last) {
        const e = trimEndAt(t, a, lineAt(src, m).end);
        const open = t.indexOf('{', a);
        top().body.push({
          kind: 'accDescr',
          text: t.slice(open + 1, e - 1).trim(),
          span: span(src, a, e),
        });
        lastEnd = e;
        n = m + 1;
        continue;
      }
      if (src.streaming && sc.reachesEnd && m >= sc.to) break;
      warn(
        src,
        'unclosed-block',
        'warning',
        'An "accDescr {" block is never closed with "}"; its first line was skipped.',
        span(src, a, b)
      );
      n++;
      continue;
    }
    pieces(a, b);
    n++;
  }

  for (let i = frames.length - 1; i > 0; i--) {
    const block = (frames[i] as Frame).block as SeqFragment | SeqBox;
    block.span = span(src, block.span.start, Math.max(block.span.end, lastEnd));
    if (!(src.streaming && sc.reachesEnd))
      warn(
        src,
        'unclosed-block',
        'warning',
        `"${block.kind === 'box' ? 'box' : block.op}" is never closed with "end"; it was closed at the end of the diagram.`,
        span(
          src,
          block.span.start,
          (block.kind === 'box'
            ? block.span
            : (block.sections[0] as { span: Span }).span
          ).start
        )
      );
  }

  return {
    type: 'sequence',
    keyword: h.keyword,
    headerSpan: h.span,
    fenced: sc.fenced,
    ...(sc.frontMatter ? { frontMatter: sc.frontMatter } : {}),
    directives,
    ...(sc.pending ? { pending: sc.pending } : {}),
    body: root,
    warnings: src.warnings,
  };
}

/**
 * The diagram type a line plainly belongs to when it is not a sequence
 * statement: flowchart links and ER relationships under a sequence header.
 */
function foreignType(s: string): string | null {
  if (s.length > 400) return null;
  if (/^\S+\s*(\|o|\|\||\}o|\}\|)(--|\.\.)(o\||\|\||o\{|\|\{)\s*\S+/.test(s))
    return 'ER';
  if (/^[\w-]+\s*[[({]/.test(s) && /(-->|---|-\.->|==>)/.test(s))
    return 'flowchart';
  if (/^[\w-]+\s*(-->|==>|-\.->)\s*[\w-]+\s*$/.test(s)) return 'flowchart';
  return null;
}
