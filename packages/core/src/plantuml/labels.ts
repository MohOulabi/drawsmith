/**
 * PlantUML label text to the document's plain text: `\n` and `%n()` become
 * line breaks, and Creole and HTML-like markup (`**bold**`, `//italic//`,
 * `<b>`, `<color:red>`, `<size:18>`, `<&icon>`) is taken out, because the
 * document's labels are plain text. Entity codes are decoded the way the
 * Mermaid reader decodes them.
 */

import { labelText } from '../mermaid/labels';
import type { Label, Span } from '../mermaid-parser';
import { LIMITS } from '../model/constants';
import type { Say } from './warnings';

/** HTML-like tags PlantUML reads in labels. */
const TAGS =
  /<\/?(?:b|i|u|s|w|strike|del|font|color|size|back|plain|sub|sup|code|em|strong|tt|big|small|htmlentity)(?:[:\s=#][^<>]*)?\/?>/gi;
/** OpenIconic icons (`<&star>`), sprites (`<$server>`) and images. */
const PICTURES =
  /<&[\w-]+(?:\{[^}]*\})?>|<\$[\w.-]+(?:\{[^}]*\})?>|<img[^<>]*>/gi;

/** Removes paired `marker`s when they come in pairs. */
function stripPairs(s: string, marker: string): string {
  const parts = s.split(marker);
  return parts.length > 1 && parts.length % 2 === 1 ? parts.join('') : s;
}

/** `//italic//`, leaving the `//` of a link such as `https://` alone. */
function stripItalic(s: string): string {
  const marks: number[] = [];
  for (let i = s.indexOf('//'); i >= 0; i = s.indexOf('//', i + 2))
    if (s[i - 1] !== ':') marks.push(i);
  if (marks.length < 2 || marks.length % 2) return s;
  let out = '';
  let from = 0;
  for (const m of marks) {
    out += s.slice(from, m);
    from = m + 2;
  }
  return out + s.slice(from);
}

/** What reading a label changed, for warnings. */
export interface CleanText {
  text: string;
  /** Markup was taken out. */
  formatting: boolean;
}

/** The text of a label with its markup out and its breaks as `\n`. */
export function cleanText(raw: string): CleanText {
  let s = raw
    .replace(/\\n|%n\(\)|%newline\(\)/g, '\n')
    .replace(/\\t/g, ' ')
    .replace(/<U\+([0-9A-Fa-f]{4,6})>/g, (whole, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return code <= 0x10ffff && (code < 0xd800 || code > 0xdfff)
        ? String.fromCodePoint(code)
        : whole;
    })
    .replace(/<br\s*\/?>/gi, '\n');
  const before = s;
  s = s.replace(PICTURES, '').replace(TAGS, '');
  for (const m of ['**', '""', '__', '~~', '--']) s = stripPairs(s, m);
  s = stripItalic(s);
  // A `~` escapes the character after it.
  s = s.replace(/~([*/_"~<>-])/g, '$1');
  return { text: s.trim(), formatting: s !== before };
}

/** The plain text of a label, with a warning for each thing changed. */
export function plainText(say: Say, raw: string, at: Span): string {
  const clean = cleanText(raw);
  if (clean.formatting)
    say(
      'formatting-dropped',
      'info',
      'Formatting was taken out of the text; it is plain text.',
      at
    );
  const t = labelText({ text: clean.text, quote: 'none', span: at });
  if (t.unknownEntity)
    say(
      'unknown-entity',
      'info',
      `The entity code "${t.unknownEntity}" is not known; it was kept as text.`,
      at
    );
  if (t.truncated)
    say(
      'truncated',
      'warning',
      `The text was cut to ${LIMITS.textLength} characters.`,
      at
    );
  return t.text;
}

/**
 * A label to hand to a Mermaid adapter: its markup taken out here, with a
 * warning when there was some, so the adapter reads plain text.
 */
export function toLabel(say: Say, raw: string, at: Span): Label {
  const clean = cleanText(raw);
  if (clean.formatting)
    say(
      'formatting-dropped',
      'info',
      'Formatting was taken out of the text; it is plain text.',
      at
    );
  return { text: clean.text, quote: 'none', span: at };
}

/** A name as written: its quotes taken off. */
export function unquote(s: string): string {
  const t = s.trim();
  return t.length >= 2 && t.startsWith('"') && t.endsWith('"')
    ? t.slice(1, -1)
    : t;
}
