/**
 * draw.io's HTML labels reduced to plain text: line breaks and block
 * elements become line breaks, every other tag is taken out, and entities
 * are decoded. It runs in one pass, in linear time.
 */

import { refitRuns } from '../model/runs';
import type { RunStyle, TextRun } from '../model/types';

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

/** Tags whose whole meaning a run keeps. */
const KEPT = new Set([
  'b',
  'strong',
  'i',
  'em',
  'u',
  's',
  'strike',
  'del',
  'a',
  'font',
  'span',
]);

/** A colour a run keeps: `#rgb`, `#rrggbb` or `rgb(r, g, b)`, as hex. */
function hexOf(value: string): `#${string}` | undefined {
  const v = value.trim().toLowerCase();
  if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/.test(v)) return v as `#${string}`;
  const m = /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/.exec(v);
  if (!m) return undefined;
  const parts = m.slice(1, 4).map(Number);
  if (parts.some(n => n > 255)) return undefined;
  return `#${parts.map(n => n.toString(16).padStart(2, '0')).join('')}`;
}

/** An attribute's value from a tag's text: quoted with either quote, so a
 *  `>` inside the quotes does not end it. */
function attrOf(tag: string, name: string): string | undefined {
  const m = new RegExp(
    `\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`,
    'i'
  ).exec(tag);
  return m ? decodeHtml(m[2] ?? m[3] ?? m[4] ?? '') : undefined;
}

/** The look a kept tag gives, and whether it said anything a run cannot
 *  hold. */
function lookOfTag(name: string, tag: string): [RunStyle, boolean] {
  const look: RunStyle = {};
  let lost = false;
  if (name === 'b' || name === 'strong') look.fontWeight = 700;
  else if (name === 'i' || name === 'em') look.italic = true;
  else if (name === 'u') look.underline = true;
  else if (name === 's' || name === 'strike' || name === 'del')
    look.strikethrough = true;
  else if (name === 'a') {
    const href = attrOf(tag, 'href');
    if (href !== undefined) look.link = href;
  } else if (name === 'font') {
    const color = attrOf(tag, 'color');
    const hex = color === undefined ? undefined : hexOf(color);
    if (hex) look.textColor = hex;
    else if (color !== undefined) lost = true;
    const face = attrOf(tag, 'face');
    if (face) look.font = face;
    if (attrOf(tag, 'size') !== undefined) lost = true;
  }
  if (name === 'span' || name === 'font') {
    const style = attrOf(tag, 'style') ?? '';
    for (const decl of style.split(';')) {
      const [p = '', v = ''] = decl.split(':').map(x => x.trim().toLowerCase());
      if (!p) continue;
      if (p === 'font-weight') {
        if (v === 'bold' || Number(v) >= 600) look.fontWeight = 700;
        else if (v === 'normal' || v === '400') look.fontWeight = 400;
        else lost = true;
      } else if (p === 'font-style') look.italic = v === 'italic';
      else if (p === 'text-decoration' || p === 'text-decoration-line') {
        if (v.includes('underline')) look.underline = true;
        if (v.includes('line-through')) look.strikethrough = true;
      } else if (p === 'color') {
        const hex = hexOf(v);
        if (hex) look.textColor = hex;
        else lost = true;
      } else if (p === 'font-family') look.font = v.replace(/["']/g, '');
      else lost = true;
    }
  }
  return [look, lost];
}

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
  /** The label in several looks, when its tags say so (`b`, `strong`,
   *  `i`, `em`, `u`, `s`, `strike`, `del`, `font color` and `face`, a
   *  `span` whose style gives a weight, slant, line, colour or family, and
   *  `a href`); absent when nothing looks other than the label. */
  runs?: TextRun[];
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
  /* Every stretch of text with the look of the tags open round it, and
     the open tags: a closing tag closes the latest open one of its name,
     so tags closed out of order still close. */
  const pieces: { text: string; look: RunStyle }[] = [];
  const open: { name: string; look: RunStyle }[] = [];
  const current = (): RunStyle => Object.assign({}, ...open.map(o => o.look));
  const put = (text: string): void => {
    if (text) pieces.push({ text, look: current() });
    line += text;
  };
  const breakLine = (): void => {
    out.push(line);
    pieces.push({ text: '\n', look: {} });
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
      put(decodeHtml(html.slice(i, end).replace(/[\t\n\r ]+/g, ' ')));
    if (lt < 0) break;
    const gt = tagEnd(html, lt + 1);
    if (gt < 0) {
      // A `<` with no tag after it is text.
      put(decodeHtml(html.slice(lt).replace(/[\t\n\r ]+/g, ' ')));
      break;
    }
    const body = html.slice(lt + 1, gt);
    const tag = /^\/?\s*([A-Za-z][A-Za-z0-9]*)/.exec(body);
    i = gt + 1;
    if (!tag) {
      // A comment or a stray `<…>`: dropped.
      if (!html.startsWith('<!--', lt)) put(html.slice(lt, gt + 1));
      continue;
    }
    const name = (tag[1] as string).toLowerCase();
    if (KEPT.has(name)) {
      if (body.trimStart().startsWith('/')) {
        for (let k = open.length - 1; k >= 0; k--)
          if (open[k]?.name === name) {
            open.splice(k, 1);
            break;
          }
      } else if (!body.trimEnd().endsWith('/')) {
        const [look, lost] = lookOfTag(name, body);
        if (lost) reduced = true;
        open.push({ name, look });
      }
    } else if (!PLAIN.has(name)) reduced = true;
    if (name === 'br') breakLine();
    else if (BLOCKS.has(name)) blockBoundary();
  }
  out.push(line);
  const lines = out.map(l => l.replace(/ {2,}/g, ' ').trim());
  while (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  while (lines.length > 1 && lines[0] === '') lines.shift();
  const text = lines.join('\n');
  /* The pieces hold the text before spaces were joined and lines
     trimmed; fitted to the text, they keep their looks on what is left. */
  const runs =
    pieces.some(p => Object.keys(p.look).length > 0) && text !== ''
      ? refitRuns(
          pieces.map(p => ({ ...p.look, text: p.text })),
          text
        )
      : undefined;
  return { text, ...(runs ? { runs } : {}), reduced };
}

/** Where a tag that starts at `from` ends: the first `>` outside quotes,
 *  or -1. */
function tagEnd(html: string, from: number): number {
  let quote = '';
  for (let k = from; k < html.length; k++) {
    const c = html[k];
    if (quote) {
      if (c === quote) quote = '';
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '>') return k;
  }
  return -1;
}
