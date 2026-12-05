// Pasted HTML read for the looks a label can hold: bold, italic, underline,
// a line through and links, nothing else. A small reader of the string,
// with no DOM: it never puts what it reads into the page. It is tolerant
// of what office suites and browsers put on the clipboard: the fragment
// markers, comments and conditional comments, `<style>` and `<script>`
// blocks, quoted `>` inside attributes, misnested tags, and Google Docs'
// `<b style="font-weight:normal">` wrapper round everything it copies.
// Every link goes through the one link guard, `isUsableLink`.

import { isUsableLink, type RunStyle, type TextRun } from '@drawsmith/core';

/** Elements whose content is never text. */
const HIDDEN = new Set([
  'head',
  'style',
  'script',
  'template',
  'title',
  'noscript',
  'xml',
]);

/** Elements that stand on lines of their own. */
const BLOCK = new Set([
  'p',
  'div',
  'li',
  'ul',
  'ol',
  'tr',
  'table',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'blockquote',
  'pre',
  'section',
  'article',
  'header',
  'footer',
  'dt',
  'dd',
]);

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
  zwnj: '\u200c',
  zwj: '\u200d',
  lrm: '\u200e',
  rlm: '\u200f',
  shy: '\u00ad',
  ndash: '\u2013',
  mdash: '\u2014',
  hellip: '\u2026',
  lsquo: '\u2018',
  rsquo: '\u2019',
  ldquo: '\u201c',
  rdquo: '\u201d',
  bull: '\u2022',
  middot: '\u00b7',
  copy: '\u00a9',
  reg: '\u00ae',
  trade: '\u2122',
};

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (all, name) => {
    const n = String(name);
    if (n[0] === '#') {
      const code =
        n[1] === 'x' || n[1] === 'X'
          ? Number.parseInt(n.slice(2), 16)
          : Number.parseInt(n.slice(1), 10);
      return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code < 0xe000)
        ? String.fromCodePoint(code)
        : all;
    }
    return ENTITIES[n.toLowerCase()] ?? all;
  });
}

/** One tag's name and attributes. */
interface Tag {
  name: string;
  close: boolean;
  attrs: Map<string, string>;
}

/** Reads the tag that starts at `at` (a `<`): the tag and where it ends,
 *  or null when it is not a tag. Quoted values may hold `>`. */
function readTag(html: string, at: number): { tag: Tag; end: number } | null {
  let i = at + 1;
  const close = html[i] === '/';
  if (close) i++;
  const m = /^[a-zA-Z][a-zA-Z0-9:-]*/.exec(html.slice(i, i + 32));
  if (!m) return null;
  const name = m[0].toLowerCase();
  i += m[0].length;
  const attrs = new Map<string, string>();
  while (i < html.length) {
    const c = html[i] as string;
    if (c === '>') return { tag: { name, close, attrs }, end: i + 1 };
    if (/[\s/]/.test(c)) {
      i++;
      continue;
    }
    const a = /^[^\s/>=]+/.exec(html.slice(i, i + 256));
    if (!a) {
      i++;
      continue;
    }
    const key = a[0].toLowerCase();
    i += a[0].length;
    while (/\s/.test(html[i] ?? '')) i++;
    let value = '';
    if (html[i] === '=') {
      i++;
      while (/\s/.test(html[i] ?? '')) i++;
      const q = html[i];
      if (q === '"' || q === "'") {
        const end = html.indexOf(q, i + 1);
        value = html.slice(i + 1, end === -1 ? html.length : end);
        i = end === -1 ? html.length : end + 1;
      } else {
        const v = /^[^\s>]*/.exec(html.slice(i)) as RegExpExecArray;
        value = v[0];
        i += value.length;
      }
    }
    if (!attrs.has(key)) attrs.set(key, decode(value));
  }
  return { tag: { name, close, attrs }, end: html.length };
}

/** The declarations of a `style` attribute that change a look. */
function styleLooks(style: string): RunStyle & { weight?: 'normal' } {
  const out: RunStyle & { weight?: 'normal' } = {};
  for (const part of style.split(';')) {
    const colon = part.indexOf(':');
    if (colon === -1) continue;
    const prop = part.slice(0, colon).trim().toLowerCase();
    const value = part
      .slice(colon + 1)
      .trim()
      .toLowerCase();
    if (prop === 'font-weight') {
      const n = Number.parseInt(value, 10);
      if (value === 'bold' || value === 'bolder' || n >= 600)
        out.fontWeight = 700;
      else if (value === 'normal' || value === 'lighter' || n > 0)
        out.weight = 'normal';
    } else if (prop === 'font-style') {
      if (value === 'italic' || value.startsWith('oblique')) out.italic = true;
      else if (value === 'normal') out.italic = false;
    } else if (prop === 'text-decoration' || prop === 'text-decoration-line') {
      if (value.includes('underline')) out.underline = true;
      if (value.includes('line-through')) out.strikethrough = true;
    }
  }
  return out;
}

/** What an element says of the looks inside it. */
function lookOf(tag: Tag): RunStyle & { weight?: 'normal' } {
  const own = styleLooks(tag.attrs.get('style') ?? '');
  switch (tag.name) {
    case 'b':
    case 'strong':
      // Google Docs wraps all it copies in a `b` that sets the weight back.
      if (own.weight !== 'normal' && own.fontWeight === undefined)
        own.fontWeight = 700;
      break;
    case 'i':
    case 'em':
    case 'cite':
      if (own.italic === undefined) own.italic = true;
      break;
    case 'u':
    case 'ins':
      own.underline = true;
      break;
    case 's':
    case 'strike':
    case 'del':
      own.strikethrough = true;
      break;
    case 'a': {
      const href = (tag.attrs.get('href') ?? '').trim();
      if (href && isUsableLink(href)) own.link = href;
      break;
    }
  }
  return own;
}

/** The look of everything open, outermost first; a later element's word
 *  wins. */
function lookOfStack(
  stack: readonly { look: RunStyle & { weight?: 'normal' } }[]
): RunStyle {
  const out: RunStyle = {};
  for (const { look } of stack) {
    if (look.fontWeight !== undefined) out.fontWeight = look.fontWeight;
    else if (look.weight === 'normal') delete out.fontWeight;
    if (look.italic === true) out.italic = true;
    else if (look.italic === false) delete out.italic;
    if (look.underline) out.underline = true;
    if (look.strikethrough) out.strikethrough = true;
    if (look.link !== undefined) out.link = look.link;
  }
  return out;
}

/** The part of a clipboard's HTML that was copied: what lies between the
 *  fragment markers when there are any. */
function fragmentOf(html: string): string {
  const start = html.indexOf('<!--StartFragment-->');
  const end = html.indexOf('<!--EndFragment-->');
  if (start !== -1 && end > start)
    return html.slice(start + '<!--StartFragment-->'.length, end);
  const body = /<body[^>]*>/i.exec(html);
  return body ? html.slice(body.index + body[0].length) : html;
}

/**
 * The text of pasted HTML cut into runs by the looks a label can hold, or
 * null when no part of it is bold, italic, underlined, struck through or
 * linked. White space is collapsed as a page collapses it, and blocks and
 * `<br>` become line breaks.
 */
export function runsFromHtml(html: string): TextRun[] | null {
  const src = fragmentOf(html);
  const pieces: { text: string; look: RunStyle }[] = [];
  const stack: { name: string; look: RunStyle & { weight?: 'normal' } }[] = [];
  let hidden = 0;
  let i = 0;
  const push = (text: string): void => {
    if (text === '') return;
    pieces.push({ text, look: lookOfStack(stack) });
  };
  // A block's edge breaks the line once, however many blocks meet there;
  // each `<br>` breaks it again.
  const breakLine = (): void => push(SOFT);
  while (i < src.length) {
    const lt = src.indexOf('<', i);
    const textEnd = lt === -1 ? src.length : lt;
    if (textEnd > i) {
      if (hidden === 0)
        push(decode(src.slice(i, textEnd)).replace(/[\t\n\r\f ]+/g, ' '));
      i = textEnd;
      continue;
    }
    if (src.startsWith('<!--', i)) {
      const end = src.indexOf('-->', i + 4);
      i = end === -1 ? src.length : end + 3;
      continue;
    }
    if (src[i + 1] === '!' || src[i + 1] === '?') {
      const end = src.indexOf('>', i);
      i = end === -1 ? src.length : end + 1;
      continue;
    }
    const read = readTag(src, i);
    if (!read) {
      if (hidden === 0) push('<');
      i++;
      continue;
    }
    i = read.end;
    const { tag } = read;
    if (HIDDEN.has(tag.name)) {
      if (tag.close) hidden = Math.max(0, hidden - 1);
      else {
        // Its content is skipped up to its own closing tag.
        const close = src.toLowerCase().indexOf(`</${tag.name}`, i);
        i = close === -1 ? src.length : close;
      }
      continue;
    }
    if (tag.name === 'br') {
      if (!tag.close) push('\n');
      continue;
    }
    if (BLOCK.has(tag.name)) breakLine();
    if (tag.close) {
      // Misnested tags close back to the nearest open one of the name.
      for (let k = stack.length - 1; k >= 0; k--)
        if (stack[k]?.name === tag.name) {
          stack.length = k;
          break;
        }
      continue;
    }
    if (tag.name === 'li') push('\u2022 ');
    stack.push({ name: tag.name, look: lookOf(tag) });
  }
  return finish(pieces);
}

/** A line break that blocks meeting at one place share. */
const SOFT = '\u0000';

/** Pieces joined into runs: spaces collapsed across their edges, lines
 *  trimmed, blank lines at either end dropped, neighbours of one look
 *  joined. */
function finish(pieces: { text: string; look: RunStyle }[]): TextRun[] | null {
  // One stream of characters, each with its look, collapsed as a page.
  const chars: { c: string; look: RunStyle }[] = [];
  // Just past a block's edge, where a page drops a space.
  let block = false;
  for (const p of pieces)
    for (const c of p.text) {
      if (c === SOFT) {
        if (chars[chars.length - 1]?.c === ' ') chars.pop();
        const last = chars[chars.length - 1];
        if (last && last.c !== '\n') chars.push({ c: '\n', look: p.look });
        block = true;
        continue;
      }
      const last = chars[chars.length - 1];
      if (c === ' ' && (block || last?.c === ' ' || last?.c === '\n')) continue;
      block = false;
      if (c === '\n' && last?.c === ' ') chars.pop();
      chars.push({ c, look: p.look });
    }
  // Line breaks at either end go; a space there is kept, as one, since
  // what was copied may have started or ended between two words.
  while (chars[0]?.c === '\n') {
    chars.shift();
    const next: string | undefined = chars[0]?.c;
    if (next === ' ') chars.shift();
  }
  while (chars[chars.length - 1]?.c === '\n') chars.pop();
  const runs: TextRun[] = [];
  for (const { c, look } of chars) {
    const last = runs[runs.length - 1];
    const text = c === '\u00a0' ? ' ' : c;
    if (last && same(last, look)) last.text += text;
    else runs.push({ ...look, text });
  }
  return runs.some(r => Object.keys(r).length > 1) ? runs : null;
}

function same(a: RunStyle, b: RunStyle): boolean {
  return (
    a.fontWeight === b.fontWeight &&
    a.italic === b.italic &&
    a.underline === b.underline &&
    a.strikethrough === b.strikethrough &&
    a.link === b.link
  );
}
