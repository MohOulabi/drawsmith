/**
 * The text around a PlantUML diagram: finding its `@start` and `@end`
 * lines inside a file or a chat reply, splitting the body into lines with
 * their places, taking out comments, and setting the preprocessor aside.
 *
 * Every line keeps its place in the original text: a comment is blanked
 * rather than cut out, so a column counted in a line's `text` is a column
 * of the source.
 */
import type { Span } from '../mermaid-parser';
import type { Say } from './warnings';

/** One line of the diagram's body, comments taken out. */
export interface Line {
  /** The text, trimmed. Never empty. */
  text: string;
  /** Where the trimmed text is. */
  span: Span;
}

/** The diagram found in a text. */
export interface Block {
  /** What follows `@start`, lower-cased: `uml`, `mindmap`, `wbs`,
   *  `gantt`... */
  keyword: string;
  /** The `@start` line. */
  header: Span;
  /** The body's lines, with comments and preprocessor lines out. */
  lines: Line[];
}

/** The raw lines of a text with their offsets, `\r` left out. */
function rawLines(text: string): { text: string; start: number }[] {
  const out: { text: string; start: number }[] = [];
  let start = 0;
  for (;;) {
    const nl = text.indexOf('\n', start);
    const end = nl < 0 ? text.length : nl;
    const raw = text.slice(start, end);
    out.push({ text: raw.endsWith('\r') ? raw.slice(0, -1) : raw, start });
    if (nl < 0) break;
    start = nl + 1;
  }
  return out;
}

function spanOf(
  raw: { text: string; start: number },
  lineNo: number,
  from: number,
  to: number
): Span {
  return {
    start: raw.start + from,
    end: raw.start + to,
    line: lineNo,
    column: from + 1,
    endLine: lineNo,
    endColumn: to + 1,
  };
}

const START = /^\s*@start([a-z0-9_]+)\b/i;

/** The preprocessor's block openers and their closing words. */
const PRE_BLOCKS: [RegExp, RegExp][] = [
  [/^!(?:unquoted\s+)?procedure\b/i, /^!end\s*procedure\b/i],
  [/^!(?:unquoted\s+)?function\b/i, /^!end\s*function\b/i],
  [/^!definelong\b/i, /^!enddefinelong\b/i],
  [/^!startsub\b/i, /^!endsub\b/i],
];

/**
 * Finds the first diagram in a text and reads its body into lines. Text
 * before the `@start` line or after the `@end` line is one warning each;
 * a diagram with no `@end` runs to the end of the text, with one more.
 * Undefined when there is no `@start` line.
 */
export function findBlock(text: string, say: Say): Block | undefined {
  const raws = rawLines(text);
  let first = -1;
  let keyword = '';
  for (let i = 0; i < raws.length; i++) {
    const m = START.exec((raws[i] as { text: string }).text);
    if (m) {
      first = i;
      keyword = (m[1] as string).toLowerCase();
      break;
    }
  }
  if (first < 0) return undefined;
  const headRaw = raws[first] as { text: string; start: number };
  const indent = headRaw.text.length - headRaw.text.trimStart().length;
  const header = spanOf(
    headRaw,
    first + 1,
    indent,
    headRaw.text.trimEnd().length
  );
  const before = raws.slice(0, first).find(r => r.text.trim());
  if (before)
    say(
      'text-outside-diagram',
      'info',
      `Text before "@start${keyword}" was skipped.`,
      spanOf(before, raws.indexOf(before) + 1, 0, before.text.length)
    );

  const endRe = new RegExp(`^\\s*@end${keyword}\\b`, 'i');
  let last = raws.length;
  for (let i = first + 1; i < raws.length; i++)
    if (endRe.test((raws[i] as { text: string }).text)) {
      last = i;
      break;
    }
  if (last === raws.length)
    say(
      'unclosed-block',
      'info',
      `There is no "@end${keyword}"; the diagram was read to the end of the text.`,
      header
    );
  else {
    const after = raws.slice(last + 1).find(r => r.text.trim());
    if (after)
      say(
        'text-outside-diagram',
        'info',
        `Text after "@end${keyword}" was skipped.`,
        spanOf(after, raws.indexOf(after) + 1, 0, after.text.length)
      );
  }

  const lines: Line[] = [];
  let inComment = false;
  let preBlock: RegExp | undefined;
  for (let i = first + 1; i < last; i++) {
    const raw = raws[i] as { text: string; start: number };
    let s = raw.text;
    // Block comments, `/' ... '/`, blanked so that columns hold.
    let out = '';
    let k = 0;
    while (k < s.length) {
      if (inComment) {
        const close = s.indexOf("'/", k);
        if (close < 0) {
          out += ' '.repeat(s.length - k);
          k = s.length;
        } else {
          out += ' '.repeat(close + 2 - k);
          k = close + 2;
          inComment = false;
        }
        continue;
      }
      const open = s.indexOf("/'", k);
      if (open < 0) {
        out += s.slice(k);
        break;
      }
      out += s.slice(k, open);
      k = open;
      inComment = true;
    }
    s = out;
    const trimmed = s.trim();
    if (!trimmed) continue;
    // A line comment starts with a quote.
    if (trimmed.startsWith("'")) continue;
    const from = s.length - s.trimStart().length;
    const span = spanOf(raw, i + 1, from, from + trimmed.length);
    if (preBlock) {
      if (preBlock.test(trimmed)) preBlock = undefined;
      continue;
    }
    if (trimmed.startsWith('!')) {
      const block = PRE_BLOCKS.find(([open]) => open.test(trimmed));
      preprocessor(trimmed, span, say);
      if (block) preBlock = block[1];
      continue;
    }
    lines.push({ text: trimmed, span });
  }
  return { keyword, header, lines };
}

/** The warning for one preprocessor line. */
function preprocessor(text: string, at: Span, say: Say): void {
  const word = (/^!\s*([a-z_$]+)/i.exec(text)?.[1] ?? '').toLowerCase();
  const message = word.startsWith('include')
    ? `"!${word}" was not followed: nothing is fetched or read from another file.`
    : word === 'theme'
      ? 'The theme was not applied: nothing is fetched, and the diagram is drawn in the document theme.'
      : word.startsWith('$') || text.startsWith('!$')
        ? 'The variable was not set: the preprocessor is not run, so its uses are kept as written.'
        : `"!${word}" was skipped: the preprocessor is not run, so what it would make is not drawn.`;
  say('preprocessor', 'warning', message, at);
}
