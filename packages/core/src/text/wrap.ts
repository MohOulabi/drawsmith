// Line breaking with explicit rules over graphemes.
//
// Deliberately NOT Intl.Segmenter's word granularity: Chrome's ICU splits
// "order.created", URLs and file names where Node's and Bun's ICU do not, so
// word boundaries would make wraps differ by engine (text spike, section 5).
// Graphemes plus the rules below gave identical results in all three.
import { roundPx } from './rules';
import type { TextMeasurer, TextStyle, WrapResult } from './types';

export const GRAPHEMES: Intl.Segmenter = new Intl.Segmenter(undefined, {
  granularity: 'grapheme',
});

export const CJK: RegExp =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303f\uff00-\uffef]/u;
const SPACE = /^\s+$/u;
const NO_BREAK_BEFORE = /^[、。，．！？：；）」』】〕〉》ー〜…,.!?:;)\]}]/u;
const NO_BREAK_AFTER = /[\uff08\u300c\u300e\u3010\u3014\u3008\u300a([{]$/u;
const SOFT_AFTER = /^[/._\-:?&=,;@]$/u;

/** Break units of one paragraph. A line may break only at the end of a unit:
 *  1. after a run of white space (the spaces stay on the line before);
 *  2. between two CJK characters, or a CJK character and another one, except
 *     before closing punctuation or after opening punctuation.
 *  Over-long units are split by splitLong. */
export function breakUnits(para: string): string[] {
  const out: string[] = [];
  let cur = '';
  let afterSpace = false;
  let afterCjk = false;
  for (const { segment: g } of GRAPHEMES.segment(para)) {
    if (SPACE.test(g)) {
      cur += g;
      afterSpace = true;
      afterCjk = false;
      continue;
    }
    const cjk = CJK.test(g);
    if (
      cur &&
      (afterSpace ||
        ((cjk || afterCjk) &&
          !NO_BREAK_BEFORE.test(g) &&
          !NO_BREAK_AFTER.test(cur)))
    ) {
      out.push(cur);
      cur = '';
    }
    cur += g;
    afterSpace = false;
    afterCjk = cjk;
  }
  if (cur) out.push(cur);
  return out;
}

/** 3. A unit wider than the line is split: after the last of
 *  / . _ - : ? & = , ; @ (not followed by another of them) within the part
 *  that fits, otherwise at the last grapheme that fits; a grapheme wider
 *  than the line gets a line of its own. Works on offsets of `text`: the
 *  unit is `from` up to `to`, and the pieces are given as their ends. */
function splitLong(
  text: string,
  from: number,
  to: number,
  max: number,
  width: (from: number, to: number) => number
): number[] {
  const out: number[] = [];
  const gs = Array.from(
    GRAPHEMES.segment(text.slice(from, to)),
    g => g.segment
  );
  let start = from;
  let k = 0;
  const end = (n: number): number => {
    let at = start;
    for (let i = k; i < k + n; i++) at += (gs[i] as string).length;
    return at;
  };
  while (k < gs.length && width(start, to) > max) {
    let fit = 0;
    while (k + fit < gs.length && width(start, end(fit + 1)) <= max) fit++;
    let cut = fit || 1;
    for (let i = fit; i > 0; i--)
      if (
        SOFT_AFTER.test(gs[k + i - 1] ?? '') &&
        !SOFT_AFTER.test(gs[k + i] ?? '')
      ) {
        cut = i;
        break;
      }
    const at = end(cut);
    out.push(at);
    start = at;
    k += cut;
  }
  if (k < gs.length) out.push(to);
  return out;
}

/** Where `text` from `from` up to `to` ends without its trailing white
 *  space, as `String.prototype.trimEnd` would cut it. */
function trimmed(text: string, from: number, to: number): number {
  return from + text.slice(from, to).trimEnd().length;
}

/** Greedy wrap over any width function, by offsets of `text`: each line
 *  as its start and its end with trailing white space left out.
 *  4. Explicit newlines (\n, \r\n) always break. 5. Trailing white space
 *  does not count towards a line's width and is trimmed from the line.
 *  Widths are compared after roundPx, with `<=`. `width(from, to)` is the
 *  width of that stretch of `text` set on one line. */
export function wrapRanges(
  text: string,
  maxWidth: number,
  width: (from: number, to: number) => number
): [from: number, to: number][] {
  const lines: [number, number][] = [];
  const max = roundPx(maxWidth);
  const w = (a: number, b: number) => roundPx(width(a, trimmed(text, a, b)));
  const line = (a: number, b: number) => lines.push([a, trimmed(text, a, b)]);
  const breaks = /\r?\n/g;
  let paraStart = 0;
  for (;;) {
    const m = breaks.exec(text);
    const paraEnd = m ? m.index : text.length;
    let cur = paraStart;
    let at = paraStart;
    for (const u of breakUnits(text.slice(paraStart, paraEnd))) {
      const uStart = at;
      at += u.length;
      if (w(cur, at) <= max) continue;
      if (cur < uStart) line(cur, uStart);
      cur = uStart;
      if (w(uStart, at) > max) {
        const ends = splitLong(text, uStart, at, max, w);
        ends.pop();
        for (const e of ends) {
          line(cur, e);
          cur = e;
        }
      }
    }
    line(cur, paraEnd);
    if (!m) break;
    paraStart = paraEnd + m[0].length;
  }
  return lines;
}

/** Greedy wrap over any width function of a string: `wrapRanges`, with
 *  each line given as its text. */
export function wrapLines(
  text: string,
  maxWidth: number,
  width: (s: string) => number
): string[] {
  return wrapRanges(text, maxWidth, (a, b) => width(text.slice(a, b))).map(
    ([a, b]) => text.slice(a, b)
  );
}

/** One wrapper for every measurer, so line breaks never depend on who
 *  measured: the same rules, the same rounding, the measurer's widths. */
export function wrap(
  text: string,
  maxWidth: number,
  style: TextStyle,
  measurer: TextMeasurer
): WrapResult {
  const width = (s: string) => measurer.measure(s, style);
  const lines = wrapLines(text, maxWidth, width);
  return { lines, widths: lines.map(l => roundPx(width(l))) };
}
