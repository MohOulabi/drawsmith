/**
 * The two lines the sectioned types (timelines and user journeys) share:
 * `title <text>` and `section <text>`, with the label reading both use.
 */

import type { Source } from './source';
import { skipSpace, span, trimEndAt } from './source';
import type { Label, Span } from './types';

/** `title History of Social Media`: the diagram's title. */
export interface TitleStatement {
  kind: 'title';
  /** The text after the word. */
  label: Label;
  span: Span;
}

/** `section Early years`: a group of the lines after it, up to the next
 *  section. */
export interface SectionStatement {
  kind: 'section';
  /** The text after the word. */
  label: Label;
  span: Span;
}

/** Whether `c` is a blank that does not end the line. */
export const isBlank = (c: string | undefined): boolean =>
  c === ' ' || c === '\t' || c === '\r';

/** A label for the text in `[a, b)`, trimmed. */
export function labelIn(src: Source, a: number, b: number): Label {
  const t = src.text;
  const s = skipSpace(t, a, b);
  const e = trimEndAt(t, s, b);
  return { text: t.slice(s, e), quote: 'none', span: span(src, s, e) };
}

/** The text of `[a, b)` after `word` and a blank, when the line starts with
 *  them and has text after. */
function after(src: Source, a: number, b: number, word: string): Label | null {
  const t = src.text;
  return t.startsWith(word, a) &&
    isBlank(t[a + word.length]) &&
    b > a + word.length
    ? labelIn(src, a + word.length, b)
    : null;
}

/** `[a, b)` as a title or a section line, or null when it is neither. */
export function heading(
  src: Source,
  a: number,
  b: number
): TitleStatement | SectionStatement | null {
  const title = after(src, a, b, 'title');
  if (title?.text)
    return { kind: 'title', label: title, span: span(src, a, b) };
  const section = after(src, a, b, 'section');
  if (section?.text)
    return { kind: 'section', label: section, span: span(src, a, b) };
  return null;
}
