/**
 * The front end every diagram type shares. It finds the diagram inside the
 * text (a Markdown fence, prose before and after it), reads front matter and
 * `%%{ }%%` directives, finds the header and says which lines are the body.
 * In streaming mode it holds back an unfinished last line.
 *
 * Everything here works line by line and looks at each line a bounded number
 * of times, so it is linear in the input.
 */
import type { Line, Source } from './source';
import { excerpt, isSpace, lineAt, span, warn } from './source';
import type { FrontMatter, MermaidType, Span } from './types';

/** The header line found, and where its text after the keyword is. */
export interface Header {
  keyword: string;
  type: MermaidType;
  span: Span;
  /** 0-based line index of the header. */
  line: number;
  /** Offsets of the text after the keyword on the header line. */
  restStart: number;
  restEnd: number;
}

export interface Scan {
  header?: Header;
  /** Body lines: 0-based indices, `to` exclusive. */
  from: number;
  to: number;
  fenced: boolean;
  frontMatter?: FrontMatter;
  directives: Span[];
  pending?: Span;
  /** Whether any text was seen that could have held a diagram. */
  sawText: boolean;
  /** The body runs to the end of the input: no fence closes it, so in
   *  streaming mode more of it may still arrive. With no header, the same
   *  of the text searched for one. */
  reachesEnd: boolean;
}

/**
 * Header keywords, lower-cased, with the type each names and the spelling
 * Mermaid wants. Mermaid matches some of these case-sensitively; reading them
 * in any case is kinder to models, and a wrong case gets an info warning.
 */
const HEADERS: Record<string, [MermaidType, string]> = {};
for (const [type, words] of [
  ['flowchart', 'flowchart graph flowchart-elk'],
  ['architecture', 'architecture-beta architecture'],
  ['sequence', 'sequenceDiagram'],
  ['class', 'classDiagram classDiagram-v2'],
  ['er', 'erDiagram'],
  ['state', 'stateDiagram stateDiagram-v2'],
  ['mindmap', 'mindmap'],
  ['gantt', 'gantt'],
  ['pie', 'pie'],
  ['journey', 'journey'],
  ['gitGraph', 'gitGraph'],
  ['timeline', 'timeline'],
  ['quadrant', 'quadrantChart'],
  ['requirement', 'requirementDiagram'],
  ['c4', 'C4Context C4Container C4Component C4Dynamic C4Deployment'],
  ['sankey', 'sankey-beta sankey'],
  ['xychart', 'xychart-beta xychart'],
  ['block', 'block-beta block'],
  ['packet', 'packet-beta packet'],
  ['kanban', 'kanban'],
  ['radar', 'radar-beta'],
  ['treemap', 'treemap-beta'],
  ['zenuml', 'zenuml'],
  ['swimlane', 'swimlane-beta'],
  ['usecase', 'usecase-beta'],
  ['eventmodeling', 'eventmodeling'],
  ['venn', 'venn-beta'],
  ['ishikawa', 'ishikawa ishikawa-beta'],
  ['wardley', 'wardley-beta'],
  ['cynefin', 'cynefin-beta'],
  ['treeView', 'treeView-beta'],
  ['info', 'info'],
] as const)
  for (const word of words.split(' '))
    HEADERS[word.toLowerCase()] = [type, word];

const DIRECTIONS = new Set(['TB', 'TD', 'BT', 'LR', 'RL']);

/** A fence line that opens a Mermaid block: ```` ```mermaid ```` or
 *  `~~~mermaid`. */
const MERMAID_FENCE = /^(`{3,}|~{3,})[ \t]*mermaid(?![\w-])/i;

/** The trimmed text of a line, as offsets. */
function trimmed(src: Source, l: Line): { a: number; b: number } {
  let a = l.start;
  let b = l.end;
  while (a < b && isSpace(src.text.charCodeAt(a))) a++;
  while (b > a && isSpace(src.text.charCodeAt(b - 1))) b--;
  return { a, b };
}

function lineText(src: Source, n: number): string {
  const l = lineAt(src, n);
  const t = trimmed(src, l);
  return src.text.slice(t.a, t.b);
}

function lineSpan(src: Source, n: number): Span {
  const t = trimmed(src, lineAt(src, n));
  return span(src, t.a, t.b);
}

/**
 * Reads a header from a trimmed line, or returns null when the line is not
 * one. The text after the keyword must look like a header's (a direction for
 * flowcharts, nothing for most types), so a sentence that starts with
 * "Graph" or "Timeline" stays prose.
 */
function readHeader(
  src: Source,
  n: number
): (Omit<Header, 'line'> & { canonical: boolean }) | null {
  const l = lineAt(src, n);
  const { a, b } = trimmed(src, l);
  const t = src.text.slice(a, b);
  let k = 0;
  while (k < t.length && /[A-Za-z0-9-]/.test(t[k] as string)) k++;
  const keyword = t.slice(0, k);
  const entry = HEADERS[keyword.toLowerCase()];
  if (!entry) return null;
  const rest = t.slice(k);
  const next = rest[0];
  if (
    next !== undefined &&
    next !== ';' &&
    next !== ':' &&
    !isSpace(next.charCodeAt(0))
  )
    return null;
  const [type, spelling] = entry;
  const canonical = keyword === spelling;
  const r = rest.trim();
  if (r) {
    if (type === 'flowchart') {
      // `TD`, `LR;`, `TD; A-->B`, or `; A-->B`.
      let after = r;
      if (
        DIRECTIONS.has(r.slice(0, 2).toUpperCase()) &&
        (r.length === 2 || /[\s;]/.test(r[2] as string))
      )
        after = r.slice(2).trimStart();
      if (after !== '' && !after.startsWith(';')) return null;
    } else if (!canonical || type === 'info') return null;
  }
  return {
    keyword,
    type,
    canonical,
    span: span(src, a, a + k),
    restStart: a + k,
    restEnd: b,
  };
}

/** One warning per run of non-blank lines in `[from, to)`. */
function outside(
  src: Source,
  from: number,
  to: number,
  severity: 'warning' | 'info'
): void {
  let first = -1;
  let last = -1;
  const flush = (): void => {
    if (first < 0) return;
    const a = lineSpan(src, first);
    const b = lineSpan(src, last);
    const count = last - first + 1;
    warn(
      src,
      'text-outside-diagram',
      severity,
      count === 1
        ? `Text outside the diagram was skipped: "${excerpt(lineText(src, first))}".`
        : `${count} lines of text outside the diagram were skipped, starting "${excerpt(lineText(src, first))}".`,
      span(src, a.start, b.end)
    );
    first = -1;
  };
  for (let n = from; n < to; n++) {
    if (lineText(src, n)) {
      if (first < 0) first = n;
      last = n;
    } else flush();
  }
  flush();
}

/**
 * Skips a `%%{ ... }%%` directive starting on line `n`, which may run over
 * several lines. Returns the line after it, or -1 when it never closes
 * before `to`.
 */
export function skipDirective(
  src: Source,
  n: number,
  to: number,
  directives: Span[]
): number {
  for (let m = n; m < to; m++) {
    if (lineText(src, m).includes('}%%')) {
      directives.push(span(src, lineSpan(src, n).start, lineSpan(src, m).end));
      return m + 1;
    }
  }
  return -1;
}

export function scan(src: Source): Scan {
  const lines = src.lineStarts.length;
  const out: Scan = {
    from: 0,
    to: 0,
    fenced: false,
    directives: [],
    sawText: false,
    reachesEnd: false,
  };

  // 1. The region: inside the first Mermaid fence when there is one.
  let from = 0;
  let to = lines;
  let closedFence = false;
  for (let n = 0; n < lines; n++) {
    const m = MERMAID_FENCE.exec(lineText(src, n));
    if (!m) continue;
    out.fenced = true;
    const mark = (m[1] as string).slice(0, 3);
    from = n + 1;
    for (let k = n + 1; k < lines; k++) {
      if (lineText(src, k).startsWith(mark)) {
        to = k;
        closedFence = true;
        break;
      }
    }
    break;
  }

  // Until a body says otherwise, the region runs to the end of the text
  // unless a fence closes it.
  out.reachesEnd = !closedFence;

  // 2. Streaming: hold back an unfinished last line.
  if (src.streaming && !closedFence && !src.text.endsWith('\n') && to > from) {
    const n = to - 1;
    if (lineText(src, n)) {
      const l = lineAt(src, n);
      out.pending = span(src, l.start, src.text.length);
      to = n;
    }
  }

  // 3. Front matter, directives, comments and prose, up to the header.
  let n = from;
  while (n < to && !lineText(src, n)) n++;
  if (n < to && lineText(src, n) === '---') {
    let close = n + 1;
    while (close < to && lineText(src, close) !== '---') close++;
    if (close < to) {
      const raw = src.text.slice(
        lineAt(src, n + 1).start,
        Math.max(lineAt(src, n + 1).start, lineAt(src, close).start - 1)
      );
      const title = /^title:[ \t]*(.*)$/m.exec(raw)?.[1]?.trim();
      out.frontMatter = {
        raw: n + 1 < close ? raw : '',
        ...(title ? { title: title.replace(/^(["'])(.*)\1$/, '$2') } : {}),
        span: span(src, lineSpan(src, n).start, lineSpan(src, close).end),
      };
      out.sawText = true;
      n = close + 1;
    } else if (src.streaming) {
      // Still arriving: there is nothing to read yet.
      out.sawText = false;
      return out;
    } else {
      warn(
        src,
        'unclosed-block',
        'warning',
        'Front matter is never closed with "---"; it was read as text.',
        lineSpan(src, n)
      );
    }
  }

  let proseFrom = -1;
  let firstProse = -1;
  let plainFence = false;
  for (; n < to; n++) {
    const t = lineText(src, n);
    if (!t) continue;
    out.sawText = true;
    if (t.startsWith('%%{')) {
      const next = skipDirective(src, n, to, out.directives);
      if (next >= 0) {
        n = next - 1;
        continue;
      }
      if (src.streaming) return out;
    } else if (t.startsWith('%%')) continue;
    const h = readHeader(src, n);
    if (h) {
      if (proseFrom >= 0)
        outside(
          src,
          proseFrom,
          n,
          out.fenced || plainFence ? 'info' : 'warning'
        );
      if (!h.canonical)
        warn(
          src,
          'non-standard-case',
          'info',
          `"${h.keyword}" is read as a ${h.type === 'flowchart' ? 'flowchart' : h.type} header; Mermaid wants "${HEADERS[h.keyword.toLowerCase()]?.[1]}".`,
          h.span
        );
      out.header = {
        keyword: h.keyword,
        type: h.type,
        span: h.span,
        line: n,
        restStart: h.restStart,
        restEnd: h.restEnd,
      };
      break;
    }
    if (proseFrom < 0) proseFrom = n;
    if (firstProse < 0) firstProse = n;
    plainFence = t.startsWith('```') || t.startsWith('~~~');
  }

  if (!out.header) {
    if (firstProse >= 0)
      warn(
        src,
        'no-diagram',
        'warning',
        'No Mermaid diagram header was found (flowchart, sequenceDiagram, erDiagram, ...).',
        lineSpan(src, firstProse)
      );
    return out;
  }

  // 4. The body: up to the region's end, or a fence line that closes a
  // block the region did not know about.
  out.from = out.header.line + 1;
  let end = to;
  for (let k = out.from; k < to; k++) {
    const t = lineText(src, k);
    if (t.startsWith('```') || (plainFence && t.startsWith('~~~'))) {
      end = k;
      break;
    }
  }
  out.to = end;
  out.reachesEnd = !closedFence && end === to;
  if (out.fenced) outside(src, 0, from - 1, 'info');
  if (end < to) outside(src, end + 1, to, 'info');
  if (closedFence) outside(src, to + 1, lines, 'info');
  return out;
}
