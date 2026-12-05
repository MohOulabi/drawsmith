/**
 * Mermaid label text to the document's plain text: line breaks from `<br/>`
 * and from labels that span lines, entity codes decoded, Markdown and HTML
 * formatting taken out (the document's labels are plain text).
 */

import type { Label } from '../mermaid-parser';
import { LIMITS } from '../model/constants';
import { normalRuns } from '../model/runs';
import type { TextRun } from '../model/types';

/** What reading a label changed, for warnings. */
export interface LabelText {
  text: string;
  /** The label in several looks, when it had bold, italic, underlined or
   *  struck text (Markdown emphasis, `<b>`, `<strong>`, `<i>`, `<em>`,
   *  `<u>`, `<s>`, `<del>`); absent when it had none. */
  runs?: TextRun[];
  /** Formatting was taken out: any at all, runs included, so a reader
   *  that keeps no runs warns of it. */
  formatting: boolean;
  /** Formatting no run can hold was taken out (`<span>`, `<font>`,
   *  `<sub>`, `<sup>`, `<mark>` and the like). */
  lost: boolean;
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

/** Paired `marker`s, as Markdown emphasis, written as the tag `tag`
 *  when they come in pairs. */
function pairsAs(s: string, marker: string, tag: string): string {
  const parts = s.split(marker);
  if (parts.length < 2 || parts.length % 2 === 0) return s;
  let out = parts[0] as string;
  for (let i = 1; i < parts.length; i++)
    out += `${i % 2 ? `<${tag}>` : `</${tag}>`}${parts[i]}`;
  return out;
}

/**
 * `_emphasis_` where the underscores sit at word edges written as `<i>`,
 * leaving `snake_case` alone. Linear: openers and closers are paired in
 * one pass.
 */
function underscoresAs(s: string): string {
  const pairs = new Map<number, string>();
  let open = -1;
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== '_') continue;
    const before = s[i - 1];
    const after = s[i + 1];
    const atStart = before === undefined || /[\s([{"'*>]/.test(before);
    const atEnd = after === undefined || /[\s)\]}.,;:!?"'*<]/.test(after);
    if (open < 0 && atStart && after !== undefined && after !== ' ') open = i;
    else if (open >= 0 && atEnd && before !== ' ') {
      pairs.set(open, '<i>');
      pairs.set(i, '</i>');
      open = -1;
    }
  }
  if (!pairs.size) return s;
  let out = '';
  for (let i = 0; i < s.length; i++) out += pairs.get(i) ?? s[i];
  return out;
}

/** The tags a run keeps, by the look each gives. */
const KEPT: Record<string, keyof Omit<TextRun, 'text'>> = {
  b: 'fontWeight',
  strong: 'fontWeight',
  i: 'italic',
  em: 'italic',
  u: 'underline',
  s: 'strikethrough',
  del: 'strikethrough',
};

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

/** The plain text of a label, with its runs where it has bold, italic,
 *  underlined or struck text. */
export function labelText(label: Label): LabelText {
  let s = label.text.replace(/\r/g, '');
  if (s.includes('\n'))
    s = s
      .split('\n')
      .map(line => line.trim())
      .join('\n')
      .trim();
  if (label.quote === 'markdown')
    s = underscoresAs(
      pairsAs(pairsAs(pairsAs(s, '**', 'b'), '__', 'b'), '*', 'i')
    );
  s = s.replace(/<br\s*\/?>/gi, '\n');
  const unknown: { name?: string } = {};
  const runs: TextRun[] = [];
  const depth: Record<string, number> = {};
  let lost = false;
  let tagged = false;
  let at = 0;
  const add = (raw: string): void => {
    if (!raw) return;
    const run: TextRun = { text: decode(raw, unknown) };
    if (depth.fontWeight) run.fontWeight = 700;
    if (depth.italic) run.italic = true;
    if (depth.underline) run.underline = true;
    if (depth.strikethrough) run.strikethrough = true;
    runs.push(run);
  };
  for (const m of s.matchAll(TAGS)) {
    add(s.slice(at, m.index));
    at = (m.index ?? 0) + m[0].length;
    tagged = true;
    const name = /^<\/?([a-z]+)/i.exec(m[0])?.[1]?.toLowerCase() ?? '';
    const look = KEPT[name];
    if (!look) {
      lost = true;
      continue;
    }
    const closing = m[0].startsWith('</');
    depth[look] = Math.max(0, (depth[look] ?? 0) + (closing ? -1 : 1));
  }
  add(s.slice(at));
  let text = runs.map(r => r.text).join('');
  let kept = normalRuns(runs);
  let truncated = false;
  if (text.length > LIMITS.textLength) {
    text = text.slice(0, LIMITS.textLength);
    truncated = true;
    let n = 0;
    kept = kept.flatMap(r => {
      const room = LIMITS.textLength - n;
      n += r.text.length;
      return room <= 0 ? [] : [{ ...r, text: r.text.slice(0, room) }];
    });
  }
  const styled = kept.some(r => Object.keys(r).length > 1);
  return {
    text,
    ...(styled ? { runs: kept } : {}),
    formatting: tagged,
    lost,
    ...(unknown.name ? { unknownEntity: unknown.name } : {}),
    truncated,
  };
}
