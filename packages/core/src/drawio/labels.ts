/**
 * draw.io's HTML labels reduced to plain text: line breaks and block
 * elements become line breaks, every other tag is taken out, and entities
 * are decoded. It runs in one pass, in linear time.
 */

/** Elements that start and end a line of their own. */
const BLOCKS = new Set([
  'div',
  'p',
  'li',
  'ul',
  'ol',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'tr',
  'table',
  'blockquote',
  'pre',
  'hr',
]);

/** Tags that carry only lines, so taking them out loses no formatting. */
const PLAIN = new Set(['br', 'div', 'p']);

/** The HTML entities draw.io's editor writes, beyond XML's five. */
const HTML_NAMED: Record<string, string> = {
  lt: '<',
  gt: '>',
  amp: '&',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  laquo: '«',
  raquo: '»',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  bull: '•',
  middot: '·',
  copy: '©',
  reg: '®',
  trade: '™',
  deg: '°',
  times: '×',
  divide: '÷',
  rarr: '→',
  larr: '←',
  uarr: '↑',
  darr: '↓',
  harr: '↔',
  le: '≤',
  ge: '≥',
  ne: '≠',
  euro: '€',
  pound: '£',
  yen: '¥',
  cent: '¢',
  sect: '§',
  para: '¶',
};

const ENTITY =
  /&(#[xX][0-9a-fA-F]{1,8}|#[0-9]{1,10}|[A-Za-z][A-Za-z0-9]{0,31});/g;

function decodeHtml(text: string): string {
  if (!text.includes('&')) return text;
  return text.replace(ENTITY, (whole, body: string) => {
    if (body[0] === '#') {
      const n =
        body[1] === 'x' || body[1] === 'X'
          ? Number.parseInt(body.slice(2), 16)
          : Number.parseInt(body.slice(1), 10);
      return Number.isInteger(n) &&
        n > 0 &&
        n <= 0x10ffff &&
        !(n >= 0xd800 && n <= 0xdfff)
        ? String.fromCodePoint(n === 160 ? 32 : n)
        : '�';
    }
    return HTML_NAMED[body] ?? HTML_NAMED[body.toLowerCase()] ?? whole;
  });
}

/** An HTML label as text. */
export interface ReducedLabel {
  text: string;
  /** Whether formatting (bold, colour, a list's bullets, a link) was taken
   *  out, beyond the line breaks kept. */
  reduced: boolean;
}

/**
 * Reduces an HTML label to its text and line breaks. White space runs
 * become one space, as a browser shows them, and each line is trimmed.
 */
export function htmlToText(html: string): ReducedLabel {
  const out: string[] = [];
  let line = '';
  let reduced = false;
  const breakLine = (): void => {
    out.push(line);
    line = '';
  };
  /** A block boundary breaks the line only when something is on it, so
   *  `<div>a</div><div>b</div>` is two lines and not four. */
  const blockBoundary = (): void => {
    if (line.trim() !== '') breakLine();
  };
  let i = 0;
  const n = html.length;
  while (i < n) {
    const lt = html.indexOf('<', i);
    const end = lt < 0 ? n : lt;
    if (end > i)
      line += decodeHtml(html.slice(i, end).replace(/[\t\n\r ]+/g, ' '));
    if (lt < 0) break;
    const gt = html.indexOf('>', lt + 1);
    if (gt < 0) {
      // A `<` with no tag after it is text.
      line += decodeHtml(html.slice(lt).replace(/[\t\n\r ]+/g, ' '));
      break;
    }
    const tag = /^\/?\s*([A-Za-z][A-Za-z0-9]*)/.exec(html.slice(lt + 1, gt));
    i = gt + 1;
    if (!tag) {
      // A comment or a stray `<…>`: dropped.
      if (!html.startsWith('<!--', lt)) line += html.slice(lt, gt + 1);
      continue;
    }
    const name = (tag[1] as string).toLowerCase();
    if (!PLAIN.has(name)) reduced = true;
    if (name === 'br') breakLine();
    else if (BLOCKS.has(name)) blockBoundary();
  }
  out.push(line);
  const lines = out.map(l => l.replace(/ {2,}/g, ' ').trim());
  while (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  while (lines.length > 1 && lines[0] === '') lines.shift();
  return { text: lines.join('\n'), reduced };
}
