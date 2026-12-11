import type { FontName } from '../../model/types';
import { roundPx } from '../../text/rules';
import type { TextMeasurer, TextStyle } from '../../text/types';
import { wrap } from '../../text/wrap';
import type { TextRole } from '../../theme/theme';
import type { BlockRun, RichSource } from './rich';
import { clampRich } from './rich';

/** The font one block of text is set in. */
export interface TextFont {
  /** In canvas units. */
  size: number;
  weight: number;
  /** A font key or a host family name; absent for the default `sans`. */
  family?: FontName;
  italic?: boolean;
  /** Set when the measurer has no face for `family`: the text was measured
   *  with the default face, and is drawn so that a reader without the
   *  family sees that face (see `fonts.ts`). */
  unmeasured?: true;
}

/**
 * A label broken into lines and measured: everything the scene needs to
 * draw it without measuring again.
 * @internal
 */
export interface TextBlock {
  /** The lines, in logical order. An empty label has one empty line. */
  lines: string[];
  /** The measured width of each line. */
  widths: number[];
  /** The widest line. */
  w: number;
  /** Every line's height together. */
  h: number;
  font: TextFont;
  /** Distance from one baseline to the next. */
  lineHeight: number;
  /** Distance from the top of a line's box to its baseline. */
  baseline: number;
  /** Whether the label reads right to left (its first strong letter is
   *  Arabic, Hebrew or another right-to-left script). */
  rtl: boolean;
  /** A label in several looks (`labelRuns`): each line cut into runs, in
   *  the order the text is typed. Absent: every line in `font`. */
  runs?: BlockRun[][];
  /** With `runs`: where each line starts in the label's text. */
  starts?: number[];
  /** Where each line's box starts from the top of the block, when a run's
   *  size or face makes lines differ in height. Absent: line `i` starts at
   *  `i * lineHeight`. */
  tops?: number[];
  /** With `tops`: each line's baseline from the top of its box. */
  baselines?: number[];
}

/** The top of line `i` of a block, from the block's top. @internal */
export function lineTop(block: TextBlock, i: number): number {
  return block.tops?.[i] ?? i * block.lineHeight;
}

/** The baseline of line `i` of a block, from the block's top. @internal */
export function lineBaseline(block: TextBlock, i: number): number {
  return lineTop(block, i) + (block.baselines?.[i] ?? block.baseline);
}

const LETTER = /\p{L}/u;
const RTL_LETTER =
  /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u;

/** The base direction of a label by the first-strong rule, as HTML's
 *  `dir="auto"` decides it: digits and punctuation do not count. */
export function isRtl(text: string): boolean {
  const first = LETTER.exec(text);
  return first !== null && RTL_LETTER.test(first[0]);
}

/** The measurer's style for a font. The default `sans` key is left out, so
 *  the measurer uses its own default faces. */
export function textStyle(font: TextFont): TextStyle {
  const style: TextStyle = { size: font.size, weight: font.weight };
  if (font.family !== undefined && font.family !== 'sans')
    style.family = font.family;
  if (font.italic) style.italic = true;
  return style;
}

/** A font from a theme role, with a node's or edge's own choices on top;
 *  `fallback` is the font where the element names none (`defaultFont`). */
export function fontFor(
  role: TextRole,
  own: {
    font?: FontName;
    fontSize?: number;
    fontWeight?: number;
    italic?: boolean;
  },
  fallback: FontName
): TextFont {
  const font: TextFont = {
    size: own.fontSize ?? role.fontSize,
    weight: own.fontWeight ?? role.fontWeight,
  };
  const name = own.font ?? fallback;
  if (name !== 'sans') font.family = name;
  if (own.italic) font.italic = true;
  return font;
}

/** Breaks `text` into lines no wider than `maxWidth` and measures them. */
export function layoutText(
  text: string,
  maxWidth: number,
  font: TextFont,
  lineHeight: number,
  measurer: TextMeasurer
): TextBlock {
  const style = textStyle(font);
  const { lines, widths } = wrap(text, Math.max(1, maxWidth), style, measurer);
  const drawn =
    style.family !== undefined && measurer.hasFamily?.(style.family) === false
      ? { ...font, unmeasured: true as const }
      : font;
  const lh = roundPx(font.size * lineHeight);
  const m = measurer.metrics(style);
  return {
    lines,
    widths,
    w: widths.reduce((a, b) => Math.max(a, b), 0),
    h: roundPx(lh * lines.length),
    font: drawn,
    lineHeight: lh,
    baseline: roundPx((lh - (m.ascent + m.descent)) / 2 + m.ascent),
    rtl: isRtl(text),
  };
}

const ELLIPSIS = '…';

/** `line` cut at a grapheme so that it and an ellipsis fit `maxWidth`. */
function ellipsize(
  line: string,
  maxWidth: number,
  font: TextFont,
  measurer: TextMeasurer
): string {
  const style = textStyle(font);
  const fits = (s: string): boolean =>
    roundPx(measurer.measure(s, style)) <= roundPx(maxWidth);
  if (fits(line)) return line;
  const graphemes = Array.from(
    new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(line),
    g => g.segment
  );
  for (let n = graphemes.length - 1; n > 0; n--) {
    const cut = `${graphemes.slice(0, n).join('').trimEnd()}${ELLIPSIS}`;
    if (fits(cut)) return cut;
  }
  return ELLIPSIS;
}

/**
 * The block cut down to fit `maxWidth` by `maxHeight`: lines that do not fit
 * are dropped and the last one kept ends in an ellipsis. At least one line
 * is always kept, so a box too small for any text still shows that it has
 * a label.
 */
export function clampText(
  block: TextBlock,
  maxWidth: number,
  maxHeight: number,
  measurer: TextMeasurer,
  words?: string | RichSource
): TextBlock {
  let fitLines = Math.max(1, Math.floor((maxHeight + 0.01) / block.lineHeight));
  if (block.tops) {
    // Lines of their own heights: as many as end within the height.
    fitLines = 1;
    while (
      fitLines < block.lines.length &&
      (block.tops[fitLines + 1] ?? block.h) <= maxHeight + 0.01
    )
      fitLines++;
  }
  const tooWide = block.widths.some(w => w > roundPx(maxWidth));
  if (block.lines.length <= fitLines && !tooWide) return block;
  if (block.runs && words !== undefined && typeof words !== 'string')
    return clampRich(block, words, block.font, fitLines, maxWidth, measurer);
  const style = textStyle(block.font);
  const lines = block.lines.slice(0, fitLines);
  const cut = lines.length < block.lines.length;
  for (let i = 0; i < lines.length; i++) {
    const last = i === lines.length - 1;
    const text = last && cut ? `${lines[i]}${ELLIPSIS}` : (lines[i] as string);
    lines[i] = ellipsize(text, maxWidth, block.font, measurer);
  }
  const widths = lines.map(l => roundPx(measurer.measure(l, style)));
  return {
    ...block,
    lines,
    widths,
    w: widths.reduce((a, b) => Math.max(a, b), 0),
    h: roundPx(block.lineHeight * lines.length),
  };
}
