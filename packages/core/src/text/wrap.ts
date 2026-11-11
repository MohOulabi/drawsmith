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
 *  than the line gets a line of its own. */
function splitLong(
  word: string,
  max: number,
  width: (s: string) => number
): string[] {
  const out: string[] = [];
  let gs = Array.from(GRAPHEMES.segment(word), g => g.segment);
  while (gs.length && width(gs.join('')) > max) {
    let fit = 0;
    let acc = '';
    for (const g of gs) {
      if (width(acc + g) > max) break;
      acc += g;
      fit++;
    }
    let cut = fit || 1;
    for (let i = fit; i > 0; i--)
      if (SOFT_AFTER.test(gs[i - 1] ?? '') && !SOFT_AFTER.test(gs[i] ?? '')) {
        cut = i;
        break;
      }
    out.push(gs.slice(0, cut).join(''));
    gs = gs.slice(cut);
  }
  if (gs.length) out.push(gs.join(''));
  return out;
}

/** Greedy wrap over any width function. 4. Explicit newlines (\n, \r\n)
 *  always break. 5. Trailing white space does not count towards a line's
 *  width and is trimmed from the line. Widths are compared after roundPx,
 *  with `<=`. */
export function wrapLines(
  text: string,
  maxWidth: number,
  width: (s: string) => number
): string[] {
  const lines: string[] = [];
  const max = roundPx(maxWidth);
  const w = (s: string) => roundPx(width(s.trimEnd()));
  for (const para of text.split(/\r?\n/)) {
    let cur = '';
    for (const u of breakUnits(para)) {
      const test = cur + u;
      if (w(test) <= max) {
        cur = test;
        continue;
      }
      if (cur) lines.push(cur.trimEnd());
      cur = u;
      if (w(u) > max) {
        const parts = splitLong(u, max, w);
        cur = parts.pop() ?? '';
        for (const p of parts) lines.push(p.trimEnd());
      }
    }
    lines.push(cur.trimEnd());
  }
  return lines;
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
