/**
 * Mermaid label text to the document's plain text: line breaks from `<br/>`
 * and from labels that span lines, entity codes decoded, Markdown and HTML
 * formatting taken out (the document's labels are plain text).
 */

import type { Label } from '../mermaid-parser';
import { LIMITS } from '../model/constants';

/** What reading a label changed, for warnings. */
export interface LabelText {
  text: string;
  /** Bold, italic or HTML formatting was taken out. */
  formatting: boolean;
  /** An entity code was not one this reader knows, and was kept as text. */
  unknownEntity?: string;
  /** The text was longer than the document allows and was cut. */
  truncated: boolean;
}

const ENTITIES: Record<string, string> = {
  quot: '"',
  amp: '&',
  lt: '<',
  gt: '>',
  apos: "'",
  nbsp: ' ',
  hash: '#',
  num: '#',
  semi: ';',
  colon: ':',
  comma: ',',
  lpar: '(',
  rpar: ')',
  lsqb: '[',
  rsqb: ']',
  lbrace: '{',
  rbrace: '}',
  vert: '|',
  copy: '©',
  reg: '®',
  trade: '™',
  hellip: '…',
  mdash: '—',
  ndash: '–',
  laquo: '«',
  raquo: '»',
  larr: '←',
  rarr: '→',
  uarr: '↑',
  darr: '↓',
  harr: '↔',
  times: '×',
  divide: '÷',
  deg: '°',
  plusmn: '±',
  middot: '·',
  bull: '•',
  check: '✓',
  hearts: '♥',
  euro: '€',
  pound: '£',
  yen: '¥',
  cent: '¢',
};

/** Inline HTML tags Mermaid labels use for formatting. */
const TAGS =
  /<\/?(?:b|i|u|s|em|strong|small|big|sub|sup|code|del|ins|mark|span|font|p|div)(?:\s[^<>]*)?\/?>/gi;

/** Removes paired `marker`s when they come in pairs, as Markdown emphasis. */
function stripPairs(s: string, marker: string): string {
  const parts = s.split(marker);
  return parts.length > 1 && parts.length % 2 === 1 ? parts.join('') : s;
}

/**
 * Removes `_emphasis_` where the underscores sit at word edges, leaving
 * `snake_case` alone. Linear: openers and closers are paired in one pass.
 */
function stripUnderscores(s: string): string {
  const drop = new Set<number>();
  let open = -1;
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== '_') continue;
    const before = s[i - 1];
    const after = s[i + 1];
    const atStart = before === undefined || /[\s([{"'*]/.test(before);
    const atEnd = after === undefined || /[\s)\]}.,;:!?"'*]/.test(after);
    if (open < 0 && atStart && after !== undefined && after !== ' ') open = i;
    else if (open >= 0 && atEnd && before !== ' ') {
      drop.add(open);
      drop.add(i);
      open = -1;
    }
  }
  if (!drop.size) return s;
  let out = '';
  for (let i = 0; i < s.length; i++) if (!drop.has(i)) out += s[i];
  return out;
}

function decode(s: string, unknown: { name?: string }): string {
  return s.replace(
    /([#&])(#?)([A-Za-z0-9]{1,10});/g,
    (whole, lead: string, hash: string, body: string) => {
      // Mermaid writes `#quot;` and `#35;`; HTML writes `&quot;`, `&#35;`.
      const numeric = lead === '#' ? !hash && /^\d+$/.test(body) : hash === '#';
      if (numeric) {
        const hex = /^x[0-9a-f]+$/i.test(body);
        const code = hex ? Number.parseInt(body.slice(1), 16) : Number(body);
        if (
          Number.isInteger(code) &&
          code > 0 &&
          code <= 0x10ffff &&
          (code < 0xd800 || code > 0xdfff)
        )
          return String.fromCodePoint(code);
        return whole;
      }
      if (hash) return whole;
      const named = ENTITIES[body];
      if (named !== undefined) return named;
      if (lead === '#' && /^[a-z]+$/.test(body)) unknown.name ??= whole;
      return whole;
    }
  );
}

/** The plain text of a label. */
export function labelText(label: Label): LabelText {
  let s = label.text.replace(/\r/g, '');
  if (s.includes('\n'))
    s = s
      .split('\n')
      .map(line => line.trim())
      .join('\n')
      .trim();
  let formatting = false;
  const before = s;
  if (label.quote === 'markdown') {
    s = stripUnderscores(
      stripPairs(stripPairs(stripPairs(s, '**'), '__'), '*')
    );
  }
  s = s.replace(/<br\s*\/?>/gi, '\n');
  s = s.replace(TAGS, '');
  if (
    s.replace(/\n/g, '') !==
    before.replace(/<br\s*\/?>/gi, '').replace(/\n/g, '')
  )
    formatting = true;
  const unknown: { name?: string } = {};
  s = decode(s, unknown);
  let truncated = false;
  if (s.length > LIMITS.textLength) {
    s = s.slice(0, LIMITS.textLength);
    truncated = true;
  }
  return {
    text: s,
    formatting,
    ...(unknown.name ? { unknownEntity: unknown.name } : {}),
    truncated,
  };
}
