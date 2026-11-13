/*
 * Fonts in a flat SVG: every family is one the renderer was given, and
 * every weight is one a face exists for. A strict renderer picks whatever
 * system font matches a stack such as `system-ui`, or none, and draws a
 * weight with no face of its own (550) at 400.
 */

/** The family Drawsmith measures labels with: Fustat, which has Latin and
 *  Arabic in one file, so a label mixing the two is set from one font. */
export const DEFAULT_FONT_FAMILY = 'Fustat';

/** The family listed after the default one, for the characters Fustat
 *  has no glyph for (Greek, Cyrillic, some symbols), which its tables
 *  measure from Inter merged with Noto Sans Arabic. A strict renderer
 *  falls back to it glyph by glyph, as a browser does. */
export const DEFAULT_FALLBACK_FAMILY = 'Inter Arabic';

/** The family a monochrome emoji font is registered under, listed after
 *  the main family so emoji fall back to it. */
export const DEFAULT_EMOJI_FAMILY = 'Noto Emoji';

/** The weights the bundled upright faces ship. */
export const DEFAULT_WEIGHTS: readonly number[] = [400, 500, 600, 700];

/** The weights an italic is drawn at. The bundled family has no italic
 *  face: italic text is the upright face, slanted by a browser, so it has
 *  every upright weight. */
export const DEFAULT_ITALIC_WEIGHTS: readonly number[] = DEFAULT_WEIGHTS;

/** The family names a flat SVG is written with, one per font key of the
 *  theme. Absent keys use `sans`. */
export interface FlattenFonts {
  /** The diagram's own text, and any family the input names that is not a
   *  theme key. Absent: `Fustat`, with `Inter Arabic` after it. */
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
  /** The weights an italic face exists for. Absent: those of the upright
   *  faces. */
  italicWeights?: readonly number[];
  /**
   * Families a face is given for besides the bundled ones, such as a
   * brand font registered with the PNG renderer (which fills this in from
   * the fonts it is given). Text whose font names one of them first keeps
   * it, with the `sans` family after it for what it lacks; text in any
   * other family is drawn in its key's family. Matched without regard to
   * case. Absent: none.
   */
  available?: readonly string[];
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

/** The first family of a CSS family list, without its quotes:
 *  `'IBM Plex Sans', var(--drawsmith-font)` gives `IBM Plex Sans`. */
function firstFamily(list: string): string {
  const m = /^\s*(?:"([^"]*)"|'([^']*)'|([^,]*))/.exec(list);
  return (m?.[1] ?? m?.[2] ?? m?.[3] ?? '').trim().replace(/\s+/g, ' ');
}

/**
 * The `font-family` value written for a value the SVG gives. A family
 * list that names first a family a face was given for keeps it, with the
 * `sans` family after it; so does a key whose stack (`stack`, the value
 * its variable has) names one first, when no family is set for the key.
 * Anything else is written as its key's family: a host family no face
 * was given for is drawn in the bundled family, which is what measured
 * it.
 */
export function familyOf(
  value: string,
  fonts: FlattenFonts,
  stack: (key: FontKey) => string | undefined
): string {
  const key = fontKey(value);
  const named = /^\s*var\(/.test(value)
    ? key !== 'sans' && fonts[key] === undefined
      ? stack(key)
      : undefined
    : value;
  const first = named === undefined ? '' : firstFamily(named).toLowerCase();
  const own = fonts.available?.find(f => f.toLowerCase() === first);
  return own === undefined
    ? familyFor(key, fonts)
    : `${quoteFamily(own)}, ${familyFor('sans', fonts)}`;
}

/** The `font-family` value written for a theme font key. */
export function familyFor(key: FontKey, fonts: FlattenFonts): string {
  const main = fonts[key] ?? fonts.sans;
  const names =
    main === undefined
      ? [DEFAULT_FONT_FAMILY, DEFAULT_FALLBACK_FAMILY]
      : [main];
  const emoji = fonts.emoji === undefined ? DEFAULT_EMOJI_FAMILY : fonts.emoji;
  if (emoji) names.push(emoji);
  return names.map(quoteFamily).join(', ');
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
