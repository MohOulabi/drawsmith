/*
 * Fonts in a flat SVG: every family is one the renderer was given, and
 * every weight is one a face exists for. A strict renderer picks whatever
 * system font matches a stack such as `system-ui`, or none, and draws a
 * weight with no face of its own (550) at 400.
 */

/** The family of the fonts Drawsmith measures labels with: Inter merged
 *  with Noto Sans Arabic, so a label mixing Latin and Arabic is set from
 *  one font file. */
export const DEFAULT_FONT_FAMILY = 'Inter Arabic';

/** The family a monochrome emoji font is registered under, listed after
 *  the main family so emoji fall back to it. */
export const DEFAULT_EMOJI_FAMILY = 'Noto Emoji';

/** The weights the bundled upright faces ship. */
export const DEFAULT_WEIGHTS: readonly number[] = [400, 500, 600, 700];

/** The weights the bundled italic faces ship. */
export const DEFAULT_ITALIC_WEIGHTS: readonly number[] = [400];

/** The family names a flat SVG is written with, one per font key of the
 *  theme. Absent keys use `sans`. */
export interface FlattenFonts {
  /** The diagram's own text, and any family the input names that is not a
   *  theme key. Absent: `Inter Arabic`. */
  sans?: string;
  /** Text set in the theme's serif stack. Absent: `sans`. */
  serif?: string;
  /** Text set in the theme's monospace stack. Absent: `sans`. */
  mono?: string;
  /** Text set in the theme's rounded stack. Absent: `sans`. */
  rounded?: string;
  /** The emoji family listed after each of the above, or `false` for none.
   *  Absent: `Noto Emoji`. */
  emoji?: string | false;
  /** The weights an upright face exists for. Absent: 400, 500, 600 and
   *  700. */
  weights?: readonly number[];
  /** The weights an italic face exists for. Absent: 400. */
  italicWeights?: readonly number[];
}

type FontKey = 'sans' | 'serif' | 'mono' | 'rounded';

/** A family name as CSS writes it: quoted when it is more than one plain
 *  word. */
export function quoteFamily(name: string): string {
  return /^[a-z][\w-]*$/i.test(name) ? name : `'${name.replace(/'/g, "\\'")}'`;
}

/** The theme font key a `font-family` value names: a `var(--drawsmith-font-*)`
 *  reference, else `sans`. */
export function fontKey(value: string): FontKey {
  const m =
    /^\s*var\(\s*--drawsmith-font(?:-(serif|mono|rounded))?\s*[,)]/.exec(value);
  return (m?.[1] as FontKey | undefined) ?? 'sans';
}

/** The `font-family` value written for a theme font key. */
export function familyFor(key: FontKey, fonts: FlattenFonts): string {
  const main = fonts[key] ?? fonts.sans ?? DEFAULT_FONT_FAMILY;
  const emoji = fonts.emoji === undefined ? DEFAULT_EMOJI_FAMILY : fonts.emoji;
  return emoji
    ? `${quoteFamily(main)}, ${quoteFamily(emoji)}`
    : quoteFamily(main);
}

/** A CSS `font-weight` as a number; keywords other than `normal` and
 *  `bold` (the relative ones) and anything unreadable are undefined. */
export function weightNumber(value: string): number | undefined {
  const v = value.trim().toLowerCase();
  if (v === 'normal') return 400;
  if (v === 'bold') return 700;
  const n = Number(v);
  return Number.isFinite(n) && v !== '' ? n : undefined;
}

/**
 * The face weight CSS font matching picks for `wanted` among `faces`:
 * from 400 to 500, heavier faces up to 500, then lighter ones, then
 * heavier; below 400, lighter then heavier; above 500, heavier then
 * lighter. So 550 is drawn at 600 and 650 at 700.
 */
export function snapWeight(wanted: number, faces: readonly number[]): number {
  if (faces.length === 0 || faces.includes(wanted)) return wanted;
  const sorted = [...faces].sort((a, b) => a - b);
  const below = sorted.filter(w => w < wanted).reverse();
  const above = sorted.filter(w => w > wanted);
  let order: number[];
  if (wanted >= 400 && wanted <= 500) {
    const upTo = above.filter(w => w <= 500);
    order = [...upTo, ...below, ...above.filter(w => w > 500)];
  } else if (wanted < 400) order = [...below, ...above];
  else order = [...above, ...below];
  return order[0] as number;
}
