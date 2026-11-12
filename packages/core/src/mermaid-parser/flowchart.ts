/**
 * The flowchart parser (`flowchart`, `graph`, `flowchart-elk`).
 *
 * It works in two passes over the body. The first cuts it into statements:
 * on line ends and on `;` outside quotes and brackets, joining lines only
 * while a quoted label that opened where a label can open is still open. The
 * second reads each statement left to right with no backtracking beyond a
 * fixed number of characters. A statement is taken whole or not at all, so a
 * line of prose never leaves half a node behind. Both passes are linear in
 * the input; a quoted label may join at most `MAX_JOINED_LINES` lines, which
 * keeps an unclosed quote from making the first pass quadratic.
 */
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
  splitStyles,
  trimEndAt,
  warn,
} from './source';
import type {
  FlowClick,
  FlowchartDiagram,
  FlowDirection,
  FlowHead,
  FlowLink,
  FlowNodeRef,
  FlowStatement,
  FlowStroke,
  FlowSubgraph,
  Label,
  Prop,
  Span,
} from './types';

/** The most physical lines one quoted label may span. Mermaid has no limit;
 *  real labels are a few lines long. */
const MAX_JOINED_LINES = 32;

/** Characters that end an id. */
const STOP = new Set([...'[](){}<>|&;:"\'`,=@~']);

const DIRECTIONS = new Set(['TB', 'TD', 'BT', 'LR', 'RL']);

/** A statement: offsets into the text, trimmed. */
export interface Stmt {
  start: number;
  end: number;
}

/** A failed read: why, and where. */
interface Fail {
  error: string;
}

function isFail(x: object): x is Fail {
  return 'error' in x;
}

// ----------------------------------------------------- cutting statements ---

/** Whether the quote at `q` opens a label: it follows `[`, `(`, `{`, `|` or
 *  `>`, or `label:` inside `@{ }`. A quote anywhere else never joins lines,
 *  so a stray `"` in prose cannot swallow the rest of the diagram. */
function opensLabel(t: string, q: number, from: number): boolean {
  let p = q - 1;
  while (p >= from && isSpace(t.charCodeAt(p))) p--;
  if (p < from) return false;
  if ('[({|>'.includes(t[p] as string)) return true;
  return t.slice(Math.max(from, p - 5), p + 1) === 'label:';
}

/** Index of the `;` that ends an entity code such as `#quot;` or `#35;`
 *  starting at `i`, or -1. Mermaid reads those before it splits statements. */
export function entityEnd(t: string, i: number, end: number): number {
  let j = i + 1;
  while (j < end && /[A-Za-z0-9]/.test(t[j] as string)) j++;
  return j > i + 1 && t[j] === ';' ? j : -1;
}

/**
 * Cuts the body into statements. `first` is the text after the header's
 * direction on the header line (`graph LR; A-->B`).
 */
function cut(
  src: Source,
  sc: Scan,
  first: Stmt,
  directives: Span[],
  reachesEnd: boolean
): Stmt[] {
  const t = src.text;
  const stmts: Stmt[] = [];
  const push = (a: number, b: number): void => {
    const s = skipSpace(t, a, b);
    const e = trimEndAt(t, s, b);
    if (e > s) stmts.push({ start: s, end: e });
  };

  // The header line's remainder: split on `;`, never joined.
  splitLine(t, first.start, first.end, push);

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
      if (src.streaming && reachesEnd) break;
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
      stmts.push({ start: a, end: b });
      n++;
      continue;
    }
    if (
      /^accDescr\s*\{/.test(t.slice(a, Math.min(b, a + 64))) &&
      !t.slice(a, b).includes('}')
    ) {
      let m = n + 1;
      const last = Math.min(sc.to, n + MAX_JOINED_LINES);
      while (
        m < last &&
        !t.slice(lineAt(src, m).start, lineAt(src, m).end).includes('}')
      )
        m++;
      if (m < last) {
        stmts.push({ start: a, end: trimEndAt(t, a, lineAt(src, m).end) });
        n = m + 1;
        continue;
      }
      if (src.streaming && reachesEnd && m >= sc.to) break;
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

    // An ordinary line, possibly the start of a label that spans lines.
    let stmtStart = a;
    let stmtLine = n;
    let quote = false;
    let quoteAt = -1;
    let depth = 0;
    let joined = 0;
    let k = n;
    let p = a;
    let held = false;
    let restart = -1;
    for (;;) {
      const lk = lineAt(src, k);
      for (; p < lk.end; p++) {
        const c = t[p];
        if (quote) {
          if (c === '"') quote = false;
          continue;
        }
        if (c === '"') {
          quote = true;
          quoteAt = p;
        } else if (c === '#') {
          const e = entityEnd(t, p, lk.end);
          if (e >= 0) p = e;
        } else if (c === '[' || c === '(' || c === '{') depth++;
        else if (c === ']' || c === ')' || c === '}')
          depth = Math.max(0, depth - 1);
        else if (c === ';' && depth === 0) {
          push(stmtStart, p);
          stmtStart = p + 1;
          stmtLine = k;
        } else if (c === '%' && t[p + 1] === '%' && depth === 0) {
          // A comment after a statement. Mermaid only allows comments on
          // their own line; reading the statement before it is kinder.
          push(stmtStart, p);
          stmtStart = lk.end;
          break;
        }
      }
      const joining =
        quote && (joined > 0 || opensLabel(t, quoteAt, stmtStart));
      if (!joining) {
        push(stmtStart, lk.end);
        n = k + 1;
        break;
      }
      if (k + 1 < sc.to && joined < MAX_JOINED_LINES) {
        k++;
        joined++;
        p = lineAt(src, k).start;
        continue;
      }
      if (src.streaming && reachesEnd && k + 1 >= sc.to) {
        held = true;
        break;
      }
      const sl = lineAt(src, stmtLine);
      warn(
        src,
        'unterminated-string',
        'warning',
        `A quoted label is never closed; skipped "${excerpt(t.slice(stmtStart, sl.end))}".`,
        span(
          src,
          skipSpace(t, stmtStart, sl.end),
          trimEndAt(t, stmtStart, sl.end)
        )
      );
      restart = stmtLine + 1;
      break;
    }
    if (held) break;
    if (restart >= 0) n = restart;
  }
  return stmts;
}

/** Splits one line's `[a, b)` on `;` outside quotes and brackets. */
function splitLine(
  t: string,
  a: number,
  b: number,
  push: (a: number, b: number) => void
): void {
  let quote = false;
  let depth = 0;
  let from = a;
  for (let p = a; p < b; p++) {
    const c = t[p];
    if (quote) {
      if (c === '"') quote = false;
    } else if (c === '"') quote = true;
    else if (c === '#') {
      const e = entityEnd(t, p, b);
      if (e >= 0) p = e;
    } else if (c === '[' || c === '(' || c === '{') depth++;
    else if (c === ']' || c === ')' || c === '}')
      depth = Math.max(0, depth - 1);
    else if (c === ';' && depth === 0) {
      push(from, p);
      from = p + 1;
    } else if (c === '%' && t[p + 1] === '%' && depth === 0) {
      push(from, p);
      from = b;
      break;
    }
  }
  push(from, b);
}

// --------------------------------------------------------------- lexing ---

function isIdChar(t: string, j: number, e: number): boolean {
  if (j >= e) return false;
  const code = t.charCodeAt(j);
  const c = t[j] as string;
  if (isSpace(code) || isJunk(code) || STOP.has(c)) return false;
  if (c === '-') {
    const d = t[j + 1];
    if (j + 1 < e && (d === '-' || d === '.' || d === '>' || d === '='))
      return false;
  }
  return true;
}

function readId(t: string, i: number, e: number): number {
  let j = i;
  while (isIdChar(t, j, e)) j++;
  return j;
}

/** Whether all of `s` is one id. */
function isId(s: string): boolean {
  return s.length > 0 && readId(s, 0, s.length) === s.length;
}

/** A `"..."` or "\"`...`\"" label at `i`, or null when it does not close
 *  before `e`. */
function readQuoted(
  t: string,
  i: number,
  e: number
): { a: number; b: number; end: number; quote: 'double' | 'markdown' } | null {
  if (t[i] !== '"') return null;
  if (t[i + 1] === '`') {
    const close = t.indexOf('`"', i + 2);
    if (close < 0 || close + 2 > e) return null;
    return { a: i + 2, b: close, end: close + 2, quote: 'markdown' };
  }
  const close = t.indexOf('"', i + 1);
  if (close < 0 || close >= e) return null;
  return { a: i + 1, b: close, end: close + 1, quote: 'double' };
}

/** A label from free text `[a, b)`: unquoted, or one quoted string. */
export function labelAt(src: Source, a: number, b: number): Label {
  const t = src.text;
  const s = skipSpace(t, a, b);
  const e = trimEndAt(t, s, b);
  if (t[s] === '"') {
    const q = readQuoted(t, s, e);
    if (q && q.end === e)
      return {
        text: t.slice(q.a, q.b),
        quote: q.quote,
        span: span(src, q.a, q.b),
      };
  }
  return { text: t.slice(s, e), quote: 'none', span: span(src, s, e) };
}

/** Bracket shapes: the opener and the closers it accepts. Longer openers
 *  come first, so `((` is tried before `(`. */
const OPENERS: [string, string[]][] = [
  ['(((', [')))']],
  ['((', ['))']],
  ['([', ['])']],
  ['[[', [']]']],
  ['[(', [')]']],
  ['[/', ['/]', '\\]']],
  ['[\\', ['\\]', '/]']],
  ['{{', ['}}']],
  ['[', [']']],
  ['(', [')']],
  ['{', ['}']],
  ['>', [']']],
];

/** Index of the closer of a bare label starting at `ls`, and which closer it
 *  is, or null. A single-character bracket nests (`(a (b) c)`). */
function findCloser(
  t: string,
  ls: number,
  e: number,
  open: string,
  closers: string[]
): { at: number; close: string } | null {
  const nests = open.length === 1 && open !== '>';
  let depth = 0;
  for (let p = ls; p < e; p++) {
    const c = t[p];
    if (nests && c === open) {
      depth++;
      continue;
    }
    for (const close of closers) {
      if (t.startsWith(close, p) && p + close.length <= e) {
        if (nests && depth > 0) {
          depth--;
          break;
        }
        return { at: p, close };
      }
    }
  }
  return null;
}

/** The end of a `{ ... }` block opening at `i`, quotes respected, or -1. */
function readBraces(t: string, i: number, e: number): number {
  let quote = false;
  for (let j = i + 1; j < e; j++) {
    const c = t[j];
    if (quote) {
      if (c === '"') quote = false;
    } else if (c === '"') quote = true;
    else if (c === '}') return j + 1;
  }
  return -1;
}

/** `shape: cyl, label: "a, b"` inside `[a, b)`. Commas inside quotes do not
 *  split. */
export function readProps(src: Source, a: number, b: number): Prop[] {
  const t = src.text;
  const out: Prop[] = [];
  let quote = false;
  let from = a;
  for (let p = a; p <= b; p++) {
    const c = t[p];
    if (p < b && quote) {
      if (c === '"') quote = false;
      continue;
    }
    if (p < b && c === '"') {
      quote = true;
      continue;
    }
    if (p < b && c !== ',') continue;
    const colon = t.indexOf(':', from);
    if (colon >= 0 && colon < p) {
      const ks = skipSpace(t, from, colon);
      // Keys may be quoted, JSON style: `"type": "database"`.
      const key = t
        .slice(ks, trimEndAt(t, ks, colon))
        .replace(/^"(.*)"$/, '$1');
      const vs = skipSpace(t, colon + 1, p);
      const ve = trimEndAt(t, vs, p);
      let value = t.slice(vs, ve);
      const quoted =
        value.length >= 2 && value[0] === '"' && value.endsWith('"');
      if (quoted) value = value.slice(1, -1);
      if (key) out.push({ key, value, quoted, span: span(src, ks, ve) });
    }
    from = p + 1;
  }
  return out;
}

function readClasses(
  t: string,
  i: number,
  e: number
): { classes: string[]; end: number } {
  const classes: string[] = [];
  while (t.startsWith(':::', i) && i + 3 < e) {
    let j = i + 3;
    while (j < e && /[\w-]/.test(t[j] as string)) j++;
    if (j === i + 3) break;
    classes.push(t.slice(i + 3, j));
    i = j;
  }
  return { classes, end: i };
}

interface NodeRead {
  ref: FlowNodeRef;
  end: number;
  /** The shape had no closer and was closed at the end of the statement. */
  unclosed?: string;
}

function readNode(
  src: Source,
  i: number,
  e: number,
  recover: boolean
): NodeRead | Fail {
  const t = src.text;
  const j = readId(t, i, e);
  if (j === i) return { error: 'expected a node id' };
  const id = t.slice(i, j);
  let k = j;
  let label: Label | undefined;
  let bracket: FlowNodeRef['bracket'];
  let props: Prop[] | undefined;
  let unclosed: string | undefined;
  if (t.startsWith('@{', k)) {
    const close = readBraces(t, k + 1, e);
    if (close < 0) return { error: `"${id}@{" is never closed with "}"` };
    props = readProps(src, k + 2, close - 1);
    const lab = props.find(p => p.key === 'label');
    if (lab) {
      const vs = lab.span.end - lab.value.length - (lab.quoted ? 1 : 0);
      label = {
        text: lab.value,
        quote: lab.quoted ? 'double' : 'none',
        span: span(src, vs, vs + lab.value.length),
      };
    }
    k = close;
  } else {
    let firstOpen: [string, string[]] | undefined;
    for (const entry of OPENERS) {
      const [open, closers] = entry;
      if (!t.startsWith(open, k)) continue;
      firstOpen ??= entry;
      const ls = k + open.length;
      const qs = skipSpace(t, ls, e);
      const q = readQuoted(t, qs, e);
      if (q) {
        const after = skipSpace(t, q.end, e);
        const close = closers.find(c => t.startsWith(c, after));
        if (close && after + close.length <= e) {
          bracket = { open, close };
          label = {
            text: t.slice(q.a, q.b),
            quote: q.quote,
            span: span(src, q.a, q.b),
          };
          k = after + close.length;
          break;
        }
      }
      const found = findCloser(t, ls, e, open, closers);
      if (found) {
        bracket = { open, close: found.close };
        const s = skipSpace(t, ls, found.at);
        const f = trimEndAt(t, s, found.at);
        label = { text: t.slice(s, f), quote: 'none', span: span(src, s, f) };
        k = found.at + found.close.length;
        break;
      }
    }
    if (!bracket && firstOpen) {
      const [open, closers] = firstOpen;
      if (!recover)
        return { error: `node "${id}" has no closing "${closers[0]}"` };
      // A reply cut off mid-label: close the shape at the end.
      const ls = k + open.length;
      const s = skipSpace(t, ls, e);
      const f = trimEndAt(t, s, e);
      bracket = { open, close: closers[0] as string };
      label = { text: t.slice(s, f), quote: 'none', span: span(src, s, f) };
      unclosed = closers[0] as string;
      k = e;
    }
  }
  const cl = readClasses(t, k, e);
  k = cl.end;
  return {
    ref: {
      id,
      idSpan: span(src, i, j),
      ...(bracket ? { bracket } : {}),
      ...(props ? { props } : {}),
      ...(label ? { label } : {}),
      classes: cl.classes,
      span: span(src, i, k),
    },
    end: k,
    ...(unclosed ? { unclosed } : {}),
  };
}

function isLinkStart(t: string, j: number): boolean {
  const c = t[j];
  if (c === '-' || c === '=' || c === '~' || c === '<') return true;
  const d = t[j + 1];
  return (c === 'x' || c === 'o') && (d === '-' || d === '=' || d === '.');
}

/** The head at `at`, if there is one: `>`, or `x` or `o` not followed by an
 *  id character (`--o B` is a circle head; `--oops` is not). */
function headAt(t: string, at: number, e: number): FlowHead | null {
  const c = t[at];
  if (at >= e) return null;
  if (c === '>') return 'arrow';
  if ((c === 'x' || c === 'o') && !isIdChar(t, at + 1, e))
    return c === 'x' ? 'cross' : 'circle';
  return null;
}

function run(t: string, ch: string, at: number, e: number): number {
  let n = 0;
  while (at + n < e && t[at + n] === ch) n++;
  return n;
}

function readLink(
  src: Source,
  i: number,
  e: number
): { link: FlowLink; end: number } | Fail {
  const t = src.text;
  const start = i;
  let id: string | undefined;
  const idEnd = readId(t, i, e);
  if (idEnd > i && t[idEnd] === '@' && isLinkStart(t, idEnd + 1)) {
    id = t.slice(i, idEnd);
    i = idEnd + 1;
  }
  let startHead: FlowHead = 'none';
  if (t[i] === '<') {
    startHead = 'arrow';
    i++;
  } else if (
    (t[i] === 'x' || t[i] === 'o') &&
    (t[i + 1] === '-' || t[i + 1] === '=' || t[i + 1] === '.')
  ) {
    startHead = t[i] === 'x' ? 'cross' : 'circle';
    i++;
  }
  const c = t[i];
  let stroke: FlowStroke = 'normal';
  let endHead: FlowHead = 'none';
  let length = 1;
  let label: Label | undefined;
  let k: number;
  if (c === '~') {
    const n = run(t, '~', i, e);
    if (n < 3) return { error: 'an invisible link is written "~~~"' };
    stroke = 'invisible';
    length = n - 2;
    k = i + n;
  } else if (c === '-' || c === '=') {
    const n = run(t, c, i, e);
    k = i + n;
    stroke = c === '=' ? 'thick' : 'normal';
    const h = headAt(t, k, e);
    if (c === '-' && n === 1 && t[k] === '.') {
      // Dotted: `-.-`, `-.->`, `-..->`, or `-. text .->`.
      stroke = 'dotted';
      const d = run(t, '.', k, e);
      const after = k + d;
      if (t[after] === '-') {
        k = after + 1;
        length = d;
      } else {
        const p = t.indexOf('.-', after);
        if (p < 0 || p + 2 > e)
          return { error: 'a dotted link label has no closing ".->"' };
        let q = p;
        while (q > after && t[q - 1] === '.') q--;
        label = labelAt(src, after, q);
        length = p + 1 - q;
        k = p + 2;
      }
      const end = headAt(t, k, e);
      if (end) {
        endHead = end;
        k++;
      }
    } else if (n >= 2 && h) {
      endHead = h;
      length = n - 1;
      k++;
    } else if (n >= 3) {
      length = n - 2;
    } else if (n === 2) {
      // Inline label: `-- text -->`, `== text ==>`, `-- text ---`.
      const p = t.indexOf(c + c, k);
      if (p < 0 || p + 2 > e)
        return { error: `a link label has no closing "${c}${c}>"` };
      const m = run(t, c, p, e);
      let end = p + m;
      const h2 = headAt(t, end, e);
      if (h2) {
        endHead = h2;
        end++;
        length = m - 1;
      } else if (m >= 3) length = m - 2;
      else return { error: `a link label has no closing "${c}${c}>"` };
      label = labelAt(src, k, p);
      k = end;
    } else return { error: 'expected a link such as "-->"' };
  } else return { error: 'expected a link such as "-->"' };

  const pk = skipSpace(t, k, e);
  if (t[pk] === '|' && !label) {
    // A quoted label may hold a `|` of its own.
    const q = readQuoted(t, skipSpace(t, pk + 1, e), e);
    const close = t.indexOf('|', q ? q.end : pk + 1);
    if (close < 0 || close >= e)
      return { error: 'a link label has no closing "|"' };
    label = labelAt(src, pk + 1, close);
    k = close + 1;
  }
  return {
    link: {
      ...(id !== undefined ? { id } : {}),
      stroke,
      startHead,
      endHead,
      length,
      ...(label ? { label } : {}),
      span: span(src, start, k),
    },
    end: k,
  };
}

interface ChainRead {
  groups: FlowNodeRef[][];
  links: FlowLink[];
  unclosed: { ref: FlowNodeRef; close: string }[];
}

function readChain(src: Source, st: Stmt, recover: boolean): ChainRead | Fail {
  const t = src.text;
  const e = st.end;
  const groups: FlowNodeRef[][] = [];
  const links: FlowLink[] = [];
  const unclosed: ChainRead['unclosed'] = [];
  let i = st.start;
  for (;;) {
    const group: FlowNodeRef[] = [];
    for (;;) {
      const n = readNode(src, i, e, recover);
      if (isFail(n)) return n;
      group.push(n.ref);
      if (n.unclosed) unclosed.push({ ref: n.ref, close: n.unclosed });
      i = skipSpace(t, n.end, e);
      if (t[i] === '&' && i < e) {
        i = skipSpace(t, i + 1, e);
        continue;
      }
      break;
    }
    groups.push(group);
    if (i >= e) break;
    const l = readLink(src, i, e);
    if (isFail(l)) return l;
    links.push(l.link);
    i = skipSpace(t, l.end, e);
    if (i >= e) return { error: 'the link has no target node' };
  }
  return { groups, links, unclosed };
}

// ------------------------------------------------------- foreign syntax ---

/**
 * The diagram type a line plainly belongs to, when it is not a flowchart
 * statement: a model that writes ER relationships under a flowchart header
 * gets told so. Only strong signals count, and long lines are not tested.
 */
function foreignType(s: string): string | null {
  if (s.length > 400) return null;
  if (/^\S+\s*(\|o|\|\||\}o|\}\|)(--|\.\.)(o\||\|\||o\{|\|\{)\s*\S+/.test(s))
    return 'ER';
  if (/^[^\s:]+\s*(-{1,2}>>|-{1,2}x|-{1,2}\))[+-]?\s*[^\s:]+\s*:/.test(s))
    return 'sequence';
  if (/^\[\*\]\s*-->|-->\s*\[\*\]\s*(:|$)/.test(s)) return 'state';
  if (/^\S+\s*(<\|--|<\|\.\.|--\|>|\.\.\|>|\*--|--\*)\s*\S+/.test(s))
    return 'class';
  return null;
}

// ------------------------------------------------------------ statements ---

function firstWordEnd(t: string, a: number, e: number): number {
  let i = a;
  while (i < e && !isSpace(t.charCodeAt(i)) && t[i] !== ':') i++;
  return i;
}

function readDirection(s: string): FlowDirection | undefined {
  const d = s.trim().toUpperCase();
  return DIRECTIONS.has(d) ? (d as FlowDirection) : undefined;
}

/** Splits on runs of blanks. */
function words(s: string): string[] {
  return s.split(/\s+/).filter(Boolean);
}

function readClick(src: Source, st: Stmt, restAt: number): FlowClick | null {
  const t = src.text;
  const a = skipSpace(t, restAt, st.end);
  const idEnd = readId(t, a, st.end);
  if (idEnd === a) return null;
  const id = t.slice(a, idEnd);
  const rest = t.slice(skipSpace(t, idEnd, st.end), st.end);
  if (!rest || idEnd === skipSpace(t, idEnd, st.end)) return null;
  const strings = [...rest.matchAll(/"([^"]*)"/g)].map(m => m[1] as string);
  const target = /(?:^|\s)(_self|_blank|_parent|_top)\s*$/.exec(rest)?.[1];
  const sp = span(src, st.start, st.end);
  if (/^href\b/.test(rest) || rest.startsWith('"')) {
    if (strings[0] === undefined) return null;
    return {
      kind: 'click',
      id,
      url: strings[0],
      ...(strings[1] !== undefined ? { tooltip: strings[1] } : {}),
      ...(target ? { target } : {}),
      span: sp,
    };
  }
  const call = /^(?:call\s+)?([A-Za-z_$][\w$.]*)/.exec(rest);
  if (!call) return null;
  const after = rest.slice(call[0].length);
  const tooltip = /"([^"]*)"\s*$/.exec(after.replace(/^\([^)]*\)/, ''))?.[1];
  return {
    kind: 'click',
    id,
    callback: call[1] as string,
    ...(tooltip !== undefined ? { tooltip } : {}),
    span: sp,
  };
}

/** Reads a statement that starts with a keyword, or returns null so that the
 *  caller reads it as a chain instead. */
export function keywordStatement(
  src: Source,
  st: Stmt,
  lw: string,
  restAt: number
): FlowStatement | null {
  const t = src.text;
  const rest = t.slice(restAt, st.end);
  const sp = span(src, st.start, st.end);
  switch (lw) {
    case 'direction': {
      const value = readDirection(rest);
      return value ? { kind: 'direction', value, span: sp } : null;
    }
    case 'classdef': {
      const w = rest.trim();
      const gap = w.search(/\s/);
      if (gap < 0) return null;
      const names = w.slice(0, gap).split(',').filter(Boolean);
      if (!names.every(isId)) return null;
      const styles = splitStyles(w.slice(gap + 1));
      return names.length && styles.length
        ? { kind: 'classDef', names, styles, span: sp }
        : null;
    }
    case 'class': {
      const ws = words(rest);
      if (ws.length < 2) return null;
      const classes = (ws.pop() as string).split(',').filter(Boolean);
      const ids = ws.join('').split(',').filter(Boolean);
      return ids.length && classes.length && ids.every(isId)
        ? { kind: 'class', ids, classes, span: sp }
        : null;
    }
    case 'style': {
      const w = rest.trim();
      const gap = w.search(/\s/);
      if (gap < 0) return null;
      const styles = splitStyles(w.slice(gap + 1));
      return styles.length && isId(w.slice(0, gap))
        ? { kind: 'style', id: w.slice(0, gap), styles, span: sp }
        : null;
    }
    case 'linkstyle': {
      const m =
        /^\s+(default|\d+(?:\s*,\s*\d+)*)\s+(?:interpolate\s+(\S+)\s*)?(.*)$/i.exec(
          rest
        );
      if (!m) return null;
      const targets =
        (m[1] as string).toLowerCase() === 'default'
          ? ('default' as const)
          : (m[1] as string).split(',').map(x => Number(x.trim()));
      const styles = splitStyles(m[3] as string);
      if (!styles.length && !m[2]) return null;
      return {
        kind: 'linkStyle',
        targets,
        ...(m[2] ? { interpolate: m[2] } : {}),
        styles,
        span: sp,
      };
    }
    case 'click':
      return readClick(src, st, restAt);
    case 'acctitle':
    case 'accdescr': {
      const r = rest.trimStart();
      const kind = lw === 'acctitle' ? 'accTitle' : 'accDescr';
      if (r.startsWith(':')) return { kind, text: r.slice(1).trim(), span: sp };
      if (kind === 'accDescr' && r.startsWith('{') && r.trimEnd().endsWith('}'))
        return { kind, text: r.trim().slice(1, -1).trim(), span: sp };
      return null;
    }
  }
  return null;
}

/** Spellings Mermaid accepts for each keyword. */
const SPELLING: Record<string, string> = {
  subgraph: 'subgraph',
  end: 'end',
  direction: 'direction',
  classdef: 'classDef',
  class: 'class',
  style: 'style',
  linkstyle: 'linkStyle',
  click: 'click',
  acctitle: 'accTitle',
  accdescr: 'accDescr',
};

/** Reads `subgraph ...`'s header text `[a, e)` into an id and a title. */
function readSubgraphHeader(
  src: Source,
  a: number,
  e: number
): { id?: string; title?: Label } {
  const t = src.text;
  const s = skipSpace(t, a, e);
  if (s >= e) return {};
  if (t[s] === '"') return { title: labelAt(src, s, e) };
  const idEnd = readId(t, s, e);
  if (idEnd > s) {
    const after = skipSpace(t, idEnd, e);
    if (after >= e) return { id: t.slice(s, idEnd) };
    if (t[after] === '[') {
      const close = t.lastIndexOf(']', e - 1);
      if (close > after && trimEndAt(t, close, e) === close + 1)
        return { id: t.slice(s, idEnd), title: labelAt(src, after + 1, close) };
    }
  }
  return { title: labelAt(src, s, e) };
}

export function parseFlowchart(src: Source, sc: Scan): FlowchartDiagram {
  const t = src.text;
  const h = sc.header as NonNullable<Scan['header']>;
  const reachesEnd = sc.reachesEnd;

  // The header line: an optional direction, then `;` and statements.
  let direction: FlowchartDiagram['direction'];
  let p = skipSpace(t, h.restStart, h.restEnd);
  const dir = t.slice(p, p + 2).toUpperCase();
  if (
    DIRECTIONS.has(dir) &&
    (p + 2 >= h.restEnd || /[\s;]/.test(t[p + 2] as string))
  ) {
    direction = { value: dir as FlowDirection, span: span(src, p, p + 2) };
    p = skipSpace(t, p + 2, h.restEnd);
  }
  if (t[p] === ';') p++;

  const directives = [...sc.directives];
  const stmts = cut(
    src,
    sc,
    { start: p, end: h.restEnd },
    directives,
    reachesEnd
  );

  const root: FlowStatement[] = [];
  const stack: FlowSubgraph[] = [];
  const edgeIds = new Set<string>();
  const body = (): FlowStatement[] =>
    stack.length ? (stack[stack.length - 1] as FlowSubgraph).body : root;
  const lastIndex = stmts.length - 1;
  let lastEnd = h.span.end;

  for (let si = 0; si < stmts.length; si++) {
    const st = stmts[si] as Stmt;
    const sp = span(src, st.start, st.end);
    lastEnd = st.end;
    if (t.startsWith('%%', st.start)) {
      body().push({
        kind: 'comment',
        text: t.slice(st.start + 2, st.end),
        span: sp,
      });
      continue;
    }
    const we = firstWordEnd(t, st.start, st.end);
    const w = t.slice(st.start, we);
    const lw = w.toLowerCase();
    const spelling = SPELLING[lw];
    const oddCase = (): void => {
      if (spelling && w !== spelling)
        warn(
          src,
          'non-standard-case',
          'info',
          `"${w}" is read as "${spelling}"; Mermaid itself may reject it.`,
          span(src, st.start, we)
        );
    };

    if (lw === 'subgraph') {
      oddCase();
      const head = readSubgraphHeader(src, we, st.end);
      const sg: FlowSubgraph = {
        kind: 'subgraph',
        ...head,
        body: [],
        closed: false,
        span: sp,
        headerSpan: sp,
      };
      body().push(sg);
      stack.push(sg);
      continue;
    }
    if (lw === 'end' && we === st.end && (w === 'end' || stack.length)) {
      oddCase();
      const top = stack.pop();
      if (!top)
        warn(
          src,
          'unexpected-end',
          'warning',
          '"end" with no open subgraph was skipped.',
          sp
        );
      else {
        top.closed = true;
        top.span = span(src, top.span.start, st.end);
      }
      continue;
    }
    if (spelling && lw !== 'end') {
      const stmt = keywordStatement(src, st, lw, we);
      if (stmt) {
        oddCase();
        if (stmt.kind === 'direction' && !stack.length && !direction)
          direction = { value: stmt.value, span: sp };
        body().push(stmt);
        continue;
      }
    }
    // `e1@{ animate: true }`, for an edge id seen earlier.
    const ide = readId(t, st.start, st.end);
    if (
      ide > st.start &&
      t.startsWith('@{', ide) &&
      edgeIds.has(t.slice(st.start, ide))
    ) {
      const close = readBraces(t, ide + 1, st.end);
      if (close === st.end) {
        body().push({
          kind: 'edgeProps',
          id: t.slice(st.start, ide),
          props: readProps(src, ide + 2, close - 1),
          span: sp,
        });
        continue;
      }
    }
    const recover = !src.streaming && si === lastIndex;
    const chain = readChain(src, st, recover);
    if (!isFail(chain)) {
      for (const u of chain.unclosed)
        warn(
          src,
          'unclosed-bracket',
          'warning',
          `Node "${u.ref.id}" has no closing "${u.close}"; it was closed at the end of the line.`,
          u.ref.span
        );
      for (const l of chain.links) if (l.id !== undefined) edgeIds.add(l.id);
      body().push({
        kind: 'chain',
        groups: chain.groups,
        links: chain.links,
        span: sp,
      });
      continue;
    }
    const text = t.slice(st.start, st.end);
    const other = foreignType(text);
    if (other)
      warn(
        src,
        'foreign-syntax',
        'warning',
        `This line is ${other} syntax, not a flowchart statement; it was skipped: "${excerpt(text)}".`,
        sp
      );
    else
      warn(
        src,
        'invalid-line',
        'warning',
        `Not a flowchart statement (${chain.error}); it was skipped: "${excerpt(text)}".`,
        sp
      );
  }

  for (let i = stack.length - 1; i >= 0; i--) {
    const sg = stack[i] as FlowSubgraph;
    sg.span = span(src, sg.span.start, Math.max(sg.span.end, lastEnd));
    if (!(src.streaming && reachesEnd))
      warn(
        src,
        'unclosed-block',
        'warning',
        `Subgraph "${sg.id ?? sg.title?.text ?? ''}" is never closed with "end"; it was closed at the end of the diagram.`,
        sg.headerSpan
      );
  }

  return {
    type: 'flowchart',
    keyword: h.keyword,
    headerSpan: h.span,
    fenced: sc.fenced,
    ...(sc.frontMatter ? { frontMatter: sc.frontMatter } : {}),
    directives,
    ...(sc.pending ? { pending: sc.pending } : {}),
    ...(direction ? { direction } : {}),
    body: root,
    warnings: src.warnings,
  };
}
