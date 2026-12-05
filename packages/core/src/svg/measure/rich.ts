/**
 * A label in several looks, measured and broken into lines. Line breaks
 * come from the plain text by the same rules as a plain label
 * (`wrapRanges`): a run's edge is never a break. A line's width is the sum
 * of its stretches of one face, each measured once. Where a stretch ends
 * between two Arabic letters that join, each side is measured, and drawn,
 * with a zero width joiner at that edge, so the letters keep their joined
 * forms in every engine and no measurer or renderer has to see across it.
 */

import type { Color, TextRun } from '../../model/types';
import { roundPx } from '../../text/rules';
import type { TextMeasurer } from '../../text/types';
import { wrapRanges } from '../../text/wrap';
import type { TextBlock, TextFont } from './text-block';
import { isRtl, textStyle } from './text-block';

/** What a run carries beyond its font, as a block keeps it. @internal */
export interface RunLook {
  textColor?: Color;
  underline?: boolean;
  strikethrough?: boolean;
  link?: string;
}

/**
 * A stretch of one line of a label with one look, as sizing laid it out.
 * @internal
 */
export interface BlockRun {
  /** Its characters, as in the label. */
  text: string;
  /** The face it is measured and drawn in. */
  font: TextFont;
  /** Its colour, lines and link, where it has any. */
  look?: RunLook;
  /** A zero width joiner is drawn before it, after it, or both, because a
   *  joined Arabic letter lies across the edge with another face. */
  join?: 'before' | 'after' | 'both';
}

/** A label's text and its runs, as sizing reads them. @internal */
export interface RichSource {
  text: string;
  runs: readonly TextRun[];
}

/** A stretch of the label's text with one resolved look. */
interface Span {
  from: number;
  to: number;
  font: TextFont;
  look?: RunLook;
}

/* Which Arabic letters join the letter after them, and which the letter
   before: fixed data, the same in every engine. Letters that join only
   the one before (alef, dal, ra, waw and their kin) are listed; the
   hamza joins neither way. */
const RIGHT_ONLY = new Set([
  0x622, 0x623, 0x624, 0x625, 0x627, 0x629, 0x62f, 0x630, 0x631, 0x632, 0x648,
  0x671, 0x672, 0x673, 0x675, 0x676, 0x677, 0x6c0, 0x6c3, 0x6c4, 0x6c5, 0x6c6,
  0x6c7, 0x6c8, 0x6c9, 0x6ca, 0x6cb, 0x6cd, 0x6cf, 0x6d2, 0x6d3, 0x6d5, 0x6ee,
  0x6ef, 0x759, 0x75a, 0x75b, 0x76b, 0x76c, 0x771, 0x773, 0x774, 0x778, 0x779,
  0x8aa, 0x8ab, 0x8ac, 0x8ae, 0x8b1, 0x8b2, 0x8b9,
]);

function arabicLetter(c: number): boolean {
  return (
    (c >= 0x620 && c <= 0x64a && c !== 0x621) ||
    (c >= 0x66e && c <= 0x6d3 && c !== 0x674 && c !== 0x6d4) ||
    c === 0x6d5 ||
    c === 0x6ee ||
    c === 0x6ef ||
    (c >= 0x6fa && c <= 0x6fc) ||
    c === 0x6ff ||
    (c >= 0x750 && c <= 0x77f) ||
    (c >= 0x8a0 && c <= 0x8c9)
  );
}

/** Whether the character before `at` and the one from `at` are Arabic
 *  letters that join across it (marks between are passed over). */
export function joinsAcross(text: string, at: number): boolean {
  let i = at - 1;
  while (i >= 0 && /\p{M}/u.test(text[i] as string)) i--;
  let j = at;
  while (j < text.length && /\p{M}/u.test(text[j] as string)) j++;
  const a = text.charCodeAt(i);
  const b = text.charCodeAt(j);
  return (
    i >= 0 &&
    j < text.length &&
    arabicLetter(a) &&
    !RIGHT_ONLY.has(a) &&
    arabicLetter(b)
  );
}

const ZWJ = '‍';

/** The look of each run over the element's font, in the order the runs
 *  are. Neighbours that come out the same are joined. */
function spansOf(source: RichSource, base: TextFont): Span[] {
  const out: Span[] = [];
  let at = 0;
  for (const run of source.runs) {
    const font: TextFont = {
      size:
        run.fontScale === undefined
          ? base.size
          : roundPx(base.size * run.fontScale),
      weight: run.fontWeight ?? base.weight,
    };
    const family = run.font ?? base.family;
    if (family !== undefined && family !== 'sans') font.family = family;
    if (run.italic ?? base.italic) font.italic = true;
    const look: RunLook = {};
    if (run.textColor !== undefined) look.textColor = run.textColor;
    if (run.underline !== undefined) look.underline = run.underline;
    if (run.strikethrough !== undefined) look.strikethrough = run.strikethrough;
    if (run.link !== undefined) look.link = run.link;
    const span: Span = { from: at, to: at + run.text.length, font };
    if (Object.keys(look).length > 0) span.look = look;
    at = span.to;
    out.push(span);
  }
  return out;
}

function sameFont(a: TextFont, b: TextFont): boolean {
  return (
    a.size === b.size &&
    a.weight === b.weight &&
    a.family === b.family &&
    !a.italic === !b.italic
  );
}

/** The width of `from` up to `to` of the text on one line: each stretch
 *  of one face measured once, with a joiner where a joined letter lies
 *  across its edge, then added and rounded. */
function widthOf(
  text: string,
  spans: readonly Span[],
  from: number,
  to: number,
  measurer: TextMeasurer
): number {
  let px = 0;
  let start = from;
  let font: TextFont | undefined;
  const flush = (end: number): void => {
    if (!font || end <= start) return;
    let s = text.slice(start, end);
    if (start > from && joinsAcross(text, start)) s = ZWJ + s;
    if (end < to && joinsAcross(text, end)) s += ZWJ;
    px += measurer.measure(s, textStyle(font));
  };
  for (const span of spans) {
    const a = Math.max(from, span.from);
    const b = Math.min(to, span.to);
    if (a >= b) continue;
    if (font && sameFont(font, span.font)) continue;
    flush(a);
    start = a;
    font = span.font;
  }
  flush(to);
  return roundPx(px);
}

/** The runs of `from` up to `to` of the text, cut at both ends, with the
 *  joiners each needs. Stretches of one look are one run. */
function runsOf(
  text: string,
  spans: readonly Span[],
  from: number,
  to: number
): BlockRun[] {
  const out: BlockRun[] = [];
  for (const span of spans) {
    const a = Math.max(from, span.from);
    const b = Math.min(to, span.to);
    if (a >= b) continue;
    const run: BlockRun = { text: text.slice(a, b), font: span.font };
    if (span.look) run.look = span.look;
    out.push(run);
  }
  for (let i = 1; i < out.length; i++) {
    const prev = out[i - 1] as BlockRun;
    const run = out[i] as BlockRun;
    if (sameFont(prev.font, run.font)) continue;
    const edge = from + out.slice(0, i).reduce((n, r) => n + r.text.length, 0);
    if (!joinsAcross(text, edge)) continue;
    prev.join = prev.join === 'before' ? 'both' : 'after';
    run.join = 'before';
  }
  return out;
}

/** A run's text as it is measured and drawn: with its joiners. */
export function joinedText(run: BlockRun): string {
  const before = run.join === 'before' || run.join === 'both' ? ZWJ : '';
  const after = run.join === 'after' || run.join === 'both' ? ZWJ : '';
  return `${before}${run.text}${after}`;
}

/** Whether a measurer has a face for a font's family; the font marked
 *  `unmeasured` when it does not, as `layoutText` marks a block's. */
function drawnAs(font: TextFont, measurer: TextMeasurer): TextFont {
  const style = textStyle(font);
  return style.family !== undefined &&
    measurer.hasFamily?.(style.family) === false
    ? { ...font, unmeasured: true }
    : font;
}

/** The height of a line and its baseline from its top: the tallest of
 *  its runs, and the deepest ascent and descent among them. */
function lineBox(
  fonts: readonly TextFont[],
  lineHeight: number,
  measurer: TextMeasurer
): { h: number; baseline: number } {
  let h = 0;
  let ascent = 0;
  let descent = 0;
  for (const f of fonts) {
    h = Math.max(h, roundPx(f.size * lineHeight));
    const m = measurer.metrics(textStyle(f));
    ascent = Math.max(ascent, m.ascent);
    descent = Math.max(descent, m.descent);
  }
  return { h, baseline: roundPx((h - (ascent + descent)) / 2 + ascent) };
}

/**
 * A label in several looks broken into lines no wider than `maxWidth` and
 * measured, as `layoutText` does a plain one. `font` is the element's;
 * each run's own fields are laid over it.
 */
export function layoutRich(
  source: RichSource,
  maxWidth: number,
  font: TextFont,
  lineHeight: number,
  measurer: TextMeasurer
): TextBlock {
  const { text } = source;
  const spans = spansOf(source, font).map(s => ({
    ...s,
    font: drawnAs(s.font, measurer),
  }));
  const width = (a: number, b: number) => widthOf(text, spans, a, b, measurer);
  const ranges = wrapRanges(text, Math.max(1, maxWidth), width);
  return blockOf(text, spans, ranges, font, lineHeight, measurer);
}

function blockOf(
  text: string,
  spans: readonly Span[],
  ranges: readonly [number, number][],
  font: TextFont,
  lineHeight: number,
  measurer: TextMeasurer
): TextBlock {
  const lines = ranges.map(([a, b]) => text.slice(a, b));
  const widths = ranges.map(([a, b]) => widthOf(text, spans, a, b, measurer));
  const runs = ranges.map(([a, b]) => runsOf(text, spans, a, b));
  const own = drawnAs(font, measurer);
  const lh = roundPx(font.size * lineHeight);
  const m = measurer.metrics(textStyle(font));
  const baseline = roundPx((lh - (m.ascent + m.descent)) / 2 + m.ascent);
  const boxes = runs.map(line =>
    line.length === 0
      ? { h: lh, baseline }
      : lineBox(
          line.map(r => r.font),
          lineHeight,
          measurer
        )
  );
  const even = boxes.every(b => b.h === lh && b.baseline === baseline);
  const block: TextBlock = {
    lines,
    widths,
    w: widths.reduce((x, y) => Math.max(x, y), 0),
    h: even
      ? roundPx(lh * lines.length)
      : roundPx(boxes.reduce((n, b) => n + b.h, 0)),
    font: own,
    lineHeight: lh,
    baseline,
    rtl: isRtl(text),
    runs,
    starts: ranges.map(([a]) => a),
  };
  if (!even) {
    const tops: number[] = [];
    let y = 0;
    for (const b of boxes) {
      tops.push(roundPx(y));
      y += b.h;
    }
    block.tops = tops;
    block.baselines = boxes.map(b => b.baseline);
  }
  return block;
}

/** The width of a stretch of a rich label set on one line: for the
 *  widest word of a text element, and for fitting a cut. @internal */
export function richWidth(
  source: RichSource,
  font: TextFont,
  from: number,
  to: number,
  measurer: TextMeasurer
): number {
  return widthOf(source.text, spansOf(source, font), from, to, measurer);
}

/** A stretch of a line, as the text and looks it is measured in. */
interface Piece {
  text: string;
  spans: Span[];
  from: number;
  to: number;
}

/** The text from `from` to `end` with an ellipsis after it, measured and
 *  drawn as one more run in the look of the character before it. */
function ellipsized(
  source: string,
  spans: readonly Span[],
  base: TextFont,
  from: number,
  end: number
): Piece {
  const look = spans.find(s => s.from < end && s.to >= end) ??
    spans[spans.length - 1] ?? { from, to: end, font: base };
  const more: Span[] = spans
    .filter(s => s.from < end)
    .map(s => ({ ...s, to: Math.min(s.to, end) }));
  const tail: Span = { from: end, to: end + 1, font: look.font };
  if (look.look) tail.look = look.look;
  more.push(tail);
  return {
    text: `${source.slice(0, end)}\u2026`,
    spans: more,
    from,
    to: end + 1,
  };
}

/** A frame title's first line cut short after `end` characters of it and
 *  ended with an ellipsis: its width, and its runs to draw. @internal */
export function richCut(
  source: RichSource,
  base: TextFont,
  end: number,
  measurer: TextMeasurer
): { w: number; runs: BlockRun[] } {
  const spans = spansOf(source, base).map(s => ({
    ...s,
    font: drawnAs(s.font, measurer),
  }));
  const p = ellipsized(source.text, spans, base, 0, end);
  return {
    w: widthOf(p.text, p.spans, p.from, p.to, measurer),
    runs: runsOf(p.text, p.spans, p.from, p.to),
  };
}

/**
 * A rich block cut to `fit` lines, the last one ended with an ellipsis in
 * the look of the character before it and every line cut short at a
 * grapheme until it and its ellipsis are no wider than `maxWidth`, as
 * `clampText` cuts a plain block.
 */
export function clampRich(
  block: TextBlock,
  source: RichSource,
  base: TextFont,
  fit: number,
  maxWidth: number,
  measurer: TextMeasurer
): TextBlock {
  const spans = spansOf(source, base).map(s => ({
    ...s,
    font: drawnAs(s.font, measurer),
  }));
  const max = roundPx(maxWidth);
  const at = block.starts ?? [];
  const kept = block.lines.slice(0, fit);
  const cut = kept.length < block.lines.length;
  const withEllipsis = (from: number, end: number) =>
    ellipsized(source.text, spans, base, from, end);
  const out: Piece[] = [];
  kept.forEach((line, i) => {
    const from = at[i] as number;
    const end = from + line.length;
    const last = i === kept.length - 1;
    const fits = (t: Piece) =>
      widthOf(t.text, t.spans, t.from, t.to, measurer) <= max;
    const whole =
      last && cut
        ? withEllipsis(from, end)
        : { text: source.text, spans, from, to: end };
    if (fits(whole)) {
      out.push(whole);
      return;
    }
    const gs = Array.from(
      new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(line),
      g => g.segment
    );
    for (let n = gs.length - 1; n >= 0; n--) {
      let stop = from + gs.slice(0, n).join('').length;
      while (stop > from && /\s/.test(source.text[stop - 1] as string)) stop--;
      const t = withEllipsis(from, stop);
      if (n === 0 || fits(t)) {
        out.push(t);
        return;
      }
    }
  });
  const lines = out.map(t => t.text.slice(t.from, t.to));
  const widths = out.map(t => widthOf(t.text, t.spans, t.from, t.to, measurer));
  const result: TextBlock = {
    ...block,
    lines,
    widths,
    runs: out.map(t => runsOf(t.text, t.spans, t.from, t.to)),
    starts: at.slice(0, lines.length),
    w: widths.reduce((x, y) => Math.max(x, y), 0),
    h: block.tops
      ? (block.tops[lines.length] ?? block.h)
      : roundPx(block.lineHeight * lines.length),
  };
  if (block.tops) result.tops = block.tops.slice(0, lines.length);
  if (block.baselines)
    result.baselines = block.baselines.slice(0, lines.length);
  return result;
}
