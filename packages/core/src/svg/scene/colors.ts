import { PALETTE_KEYS } from '../../model/constants';
import type { Color, PaletteKey } from '../../model/types';
import { isHexColor } from '../../theme/color';
import type { Theme } from '../../theme/theme';

/*
 * Document colours to CSS values. A palette key becomes its theme variable,
 * so the diagram follows the page's theme; a hex colour is used as written.
 *
 * Tints: a palette key's soft and faint tints are theme variables too, whose
 * values the theme computes as plain hex for light and for dark. A hex
 * colour has no variable, so its tint is the same mix written as CSS,
 * `color-mix(in oklab, <hex> <amount>%, var(--ds-surface))`: modern browsers
 * draw it, it follows light and dark through the surface variable, and a
 * flattener resolves it to a plain colour with the same Oklab mix the theme
 * uses for palette keys.
 */

const KEYS: ReadonlySet<string> = new Set(PALETTE_KEYS);

function isKey(c: string): c is PaletteKey {
  return KEYS.has(c);
}

function percent(n: number): string {
  return `${Math.round(n * 1000) / 10}%`;
}

/** Resolves colours for one theme. */
export interface Colors {
  /** A colour as an outline, line or text colour. */
  solid(c: Color): string;
  /** The soft tint of a colour, filling a node. */
  soft(c: Color): string;
  /** The faint tint of a colour, filling a frame. */
  faint(c: Color): string;
}

/** Colour resolution for `theme`. `fallback` stands in for a value that is
 *  neither a palette key nor a hex colour. */
export function colors(theme: Theme, fallback: PaletteKey): Colors {
  const valid = (c: string): string =>
    isKey(c) || isHexColor(c) ? c : fallback;
  return {
    solid(c) {
      const v = valid(c);
      return isKey(v) ? `var(--ds-${v})` : v;
    },
    soft(c) {
      const v = valid(c);
      return isKey(v)
        ? `var(--ds-${v}-soft)`
        : `color-mix(in oklab, ${v} ${percent(theme.tint.soft)}, var(--ds-surface))`;
    },
    faint(c) {
      const v = valid(c);
      return isKey(v)
        ? `var(--ds-${v}-faint)`
        : `color-mix(in oklab, ${v} ${percent(theme.tint.faint)}, var(--ds-bg))`;
    },
  };
}

/** Theme colours that are not in the palette. */
export const INK = 'var(--ds-ink)';
export const MUTED = 'var(--ds-muted)';
export const EDGE = 'var(--ds-edge)';
export const BACKGROUND = 'var(--ds-bg)';
