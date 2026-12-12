import { PALETTE_KEYS } from '../../model/constants';
import type { Color, PaletteKey } from '../../model/types';
import { isHexColor } from '../../theme/color';
import { hexInkShare, inkOnFill, type Theme } from '../../theme/theme';

/*
 * Document colours to CSS values. A palette key becomes its theme variable,
 * so the diagram follows the page's theme; a hex colour is used as written.
 *
 * Tints: a palette key's soft and faint tints are theme variables too, whose
 * values the theme computes as plain hex for light and for dark. A hex
 * colour has no variable, so its tint is the same mix written as CSS,
 * `color-mix(in oklab, <hex> <amount>%, var(--drawsmith-surface))`: modern browsers
 * draw it, it follows light and dark through the surface variable, and a
 * flattener resolves it to a plain colour with the same Oklab mix the theme
 * uses for palette keys.
 *
 * Text in a colour: text that names a coloured thing (a frame's title) is
 * drawn in the colour's text form, which reads on the colour's tints and
 * the ground. A palette key's is the theme variable `--drawsmith-<key>-ink`;
 * a hex colour's is the colour mixed towards `var(--drawsmith-ink)` by the
 * share the theme works out for both modes (`hexInkShare`), or the muted ink
 * when no share keeps it looking like the colour.
 */

const KEYS: ReadonlySet<string> = new Set(PALETTE_KEYS);

function isKey(c: string): c is PaletteKey {
  return KEYS.has(c);
}

function percent(n: number): string {
  return `${Math.round(n * 1000) / 10}%`;
}

/** Resolves colours for one theme. */
export interface ColorResolver {
  /** A colour as an outline, line or text colour. */
  solid(c: Color): string;
  /** The soft tint of a colour, filling a node. */
  soft(c: Color): string;
  /** The faint tint of a colour, filling a frame. */
  faint(c: Color): string;
  /** The colour's text form, for text in the colour on its tints or the
   *  ground. */
  text(c: Color): string;
  /** Text on the colour used as a solid fill: the theme's ink that reads
   *  on it, or for a hex fill the fixed ink `inkOnFill` gives; undefined
   *  where that leaves the theme's own ink. */
  on(c: Color): string | undefined;
}

/** Colour resolution for `theme`. `fallback` stands in for a value that is
 *  neither a palette key nor a hex colour. */
export function colors(theme: Theme, fallback: PaletteKey): ColorResolver {
  const valid = (c: string): string =>
    isKey(c) || isHexColor(c) ? c : fallback;
  return {
    solid(c) {
      const v = valid(c);
      return isKey(v) ? `var(--drawsmith-${v})` : v;
    },
    soft(c) {
      const v = valid(c);
      return isKey(v)
        ? `var(--drawsmith-${v}-soft)`
        : `color-mix(in oklab, ${v} ${percent(theme.tint.soft)}, var(--drawsmith-surface))`;
    },
    faint(c) {
      const v = valid(c);
      return isKey(v)
        ? `var(--drawsmith-${v}-faint)`
        : `color-mix(in oklab, ${v} ${percent(theme.tint.faint)}, var(--drawsmith-background))`;
    },
    text(c) {
      const v = valid(c);
      if (isKey(v)) return `var(--drawsmith-${v}-ink)`;
      const share = hexInkShare(theme, v);
      if (share === undefined) return MUTED;
      return share === 0
        ? v
        : `color-mix(in oklab, ${v} ${percent(1 - share)}, var(--drawsmith-ink))`;
    },
    on(c) {
      const v = valid(c);
      return isKey(v) ? `var(--drawsmith-${v}-on)` : inkOnFill(theme, v)?.ink;
    },
  };
}

/** Theme colours that are not in the palette. */
export const INK = 'var(--drawsmith-ink)';
export const MUTED = 'var(--drawsmith-muted)';
export const EDGE = 'var(--drawsmith-edge)';
export const BACKGROUND = 'var(--drawsmith-background)';
