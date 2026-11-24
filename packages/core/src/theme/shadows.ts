import { isHexColor } from './color';
import type { ColorMode, Theme } from './theme';

/*
 * The theme's shadows, resolved. A shadow is said in two places: where it
 * falls and how blurred it is are numbers, the same in both modes
 * (`Theme.shadows`), and its colour and strength are one colour per mode
 * (`ThemeColors.shadows`), which a page restyles as any colour, through a
 * variable. One resolution, `shadowLooks`, feeds the stylesheet, the scene
 * and the note for a name the theme lacks.
 */

/** Where one of the theme's shadows falls and how blurred it is. */
export interface Shadow {
  /** How far it falls to the right, in canvas units. Negative: left. */
  x: number;
  /** How far it falls down, in canvas units. Negative: up. */
  y: number;
  /** Blur radius in canvas units, as CSS `box-shadow` counts it. 0 gives
   *  a hard edge. */
  blur: number;
}

/** One of the theme's shadows with everything a drawing needs: its
 *  numbers, and the colour it is cast in in each mode. */
export interface ShadowLook extends Shadow {
  light: string;
  dark: string;
}

/** A name a shadow may have: it is written into a variable's name and an
 *  element's id. */
const NAME = /^[A-Za-z0-9-]{1,32}$/;

/** The furthest a shadow may fall and the most it may be blurred, in
 *  canvas units. A filter's region is sized from these, so a shadow past
 *  them could be cut on a small shape. */
const MOST = 64;

const LOOKS = new WeakMap<Theme, readonly (readonly [string, ShadowLook])[]>();

function hex(colors: unknown, name: string): string | undefined {
  if (typeof colors !== 'object' || colors === null) return undefined;
  if (!Object.hasOwn(colors, name)) return undefined;
  const c = (colors as Record<string, unknown>)[name];
  return typeof c === 'string' && isHexColor(c) ? c : undefined;
}

/**
 * The theme's shadows resolved, in the order the theme lists them. A mode
 * that gives a name no colour uses the other mode's, so a host with one
 * mode writes one colour. Left out: a name that is not letters, digits and
 * hyphens (32 at most), an offset or a blur that is not a number, an
 * offset further than 64 either way, a blur outside 0 to 64, and a name
 * with no hex colour in either mode. Made once per theme object.
 */
export function shadowLooks(
  theme: Theme
): readonly (readonly [string, ShadowLook])[] {
  let looks = LOOKS.get(theme);
  if (!looks) {
    const out: [string, ShadowLook][] = [];
    for (const [name, s] of Object.entries(theme.shadows ?? {})) {
      if (!NAME.test(name) || typeof s !== 'object' || s === null) continue;
      const { x, y, blur } = s;
      if (![x, y, blur].every(n => typeof n === 'number' && Number.isFinite(n)))
        continue;
      if (Math.abs(x) > MOST || Math.abs(y) > MOST || blur < 0 || blur > MOST)
        continue;
      const light = hex(theme.light.shadows, name);
      const dark = hex(theme.dark.shadows, name);
      const one = light ?? dark;
      if (one === undefined) continue;
      out.push([name, { x, y, blur, light: light ?? one, dark: dark ?? one }]);
    }
    looks = out;
    LOOKS.set(theme, looks);
  }
  return looks;
}

/**
 * Why the theme draws no shadow named `name`, in words that finish "The
 * theme …": undefined when it draws one.
 */
export function shadowMissing(theme: Theme, name: string): string | undefined {
  if (shadowLooks(theme).some(([n]) => n === name)) return undefined;
  if (!theme.shadows || !Object.hasOwn(theme.shadows, name))
    return `defines no shadow "${name}"`;
  if (
    hex(theme.light.shadows, name) === undefined &&
    hex(theme.dark.shadows, name) === undefined
  )
    return `gives the shadow "${name}" no colour`;
  return `gives the shadow "${name}" numbers that cannot be drawn`;
}

/**
 * The variables of the theme's shadows in one mode, one per name
 * (`--drawsmith-shadow-<name>`): the colour the shadow is cast in, with
 * its strength as the colour's alpha. With `names`, only those, in the
 * theme's order, which is how a standalone SVG carries the ones it uses
 * and no others.
 */
export function shadowVariables(
  theme: Theme,
  mode: ColorMode,
  names?: readonly string[]
): [string, string][] {
  const out: [string, string][] = [];
  for (const [name, look] of shadowLooks(theme))
    if (!names || names.includes(name))
      out.push([`--drawsmith-shadow-${name}`, look[mode]]);
  return out;
}
