import type { Rect } from '../../geometry/types';
import { PALETTE_KEYS } from '../../model/constants';
import type {
  Color,
  GradientDirection,
  PaletteKey,
  Point,
} from '../../model/types';
import { contrast, isHexColor, mixOklab, over } from '../../theme/color';
import {
  type ColorMode,
  faintTint,
  onTint,
  softTint,
  type Theme,
} from '../../theme/theme';
import { round2 } from '../format';
import { hash } from '../render/shadow';
import type { ColorResolver } from './colors';
import { INK, MUTED } from './colors';
import type { SceneGradient } from './types';

/*
 * A fill that fades from one colour to another across a box: the record
 * its paths paint with, and what lies on it reads (the ink for its words,
 * and the colour at a point, for a label backing over it).
 */

/** How a colour fills: as itself, or as its soft or faint tint. */
export type FillTint = 'solid' | 'soft' | 'faint';

/** A gradient as the builder keeps it beside its record. */
export interface Blend {
  /** The record, first among its item's elements. */
  element: SceneGradient;
  /** The paint its paths are filled with: the reference, then the first
   *  stop for a writer that paints no gradient. */
  paint: string;
  /** The first stop and the last, as the scene writes colours. */
  from: string;
  to: string;
  /** Text on it: the ink that reads on both stops, and its muted form. */
  ink: string;
  muted: string;
  /** Where the coordinates its line is given in start, on the page: a
   *  shape's paths are drawn in a group moved to its box. */
  origin: Point;
}

const KEYS: ReadonlySet<string> = new Set(PALETTE_KEYS);

/** The line a gradient runs along across `box`: from the middle of the
 *  side across from `direction` to the middle of that side, swapped where
 *  the box is mirrored that way. */
function lineOf(
  box: Rect,
  direction: GradientDirection | undefined,
  flipX: boolean,
  flipY: boolean
): [number, number, number, number] {
  let d = direction ?? 'bottom';
  if (flipX && (d === 'left' || d === 'right'))
    d = d === 'left' ? 'right' : 'left';
  if (flipY && (d === 'top' || d === 'bottom'))
    d = d === 'top' ? 'bottom' : 'top';
  const { x, y, w, h } = box;
  const cx = round2(x + w / 2);
  const cy = round2(y + h / 2);
  const line: Record<GradientDirection, [number, number, number, number]> = {
    bottom: [cx, round2(y), cx, round2(y + h)],
    top: [cx, round2(y + h), cx, round2(y)],
    right: [round2(x), cy, round2(x + w), cy],
    left: [round2(x + w), cy, round2(x), cy],
  };
  return line[d];
}

/** A colour as each mode paints it, light then dark, in plain hex. */
function inModes(
  theme: Theme,
  color: Color,
  tint: FillTint,
  fallback: PaletteKey
): [string, string] {
  const value = KEYS.has(color) || isHexColor(color) ? color : fallback;
  const one = (mode: ColorMode): string => {
    const c = theme[mode];
    if (KEYS.has(value)) {
      const key = value as PaletteKey;
      return tint === 'soft'
        ? softTint(theme, mode, key)
        : tint === 'faint'
          ? faintTint(theme, mode, key)
          : c.palette[key];
    }
    return tint === 'soft'
      ? mixOklab(value, c.surface, theme.tint.soft)
      : tint === 'faint'
        ? mixOklab(value, c.background, theme.tint.faint)
        : over(value, c.background);
  };
  return [one('light'), one('dark')];
}

/** The lower of `ink`'s contrasts on `grounds`. */
function worst(ink: string, grounds: readonly string[]): number {
  return Math.min(...grounds.map(g => contrast(ink, g)));
}

/**
 * The ink for words on a gradient whose stops each mode paints as
 * `a` and `b`: in each mode, of the theme's two inks, the one whose worse
 * contrast on the two stops is higher. Where a variable a page re-themes
 * gives exactly those (the theme's ink, or a stop's `-on` form) it is that
 * variable; else, where one ink wins in both modes, that ink; else the
 * one ink whose worst contrast on all four is highest.
 */
function blendInk(
  theme: Theme,
  a: [string, string],
  b: [string, string],
  follow: readonly [string, [string, string]][]
): string {
  const dark = theme.light.ink;
  const light = theme.dark.ink;
  const pick = (grounds: string[]): string =>
    worst(light, grounds) > worst(dark, grounds) ? light : dark;
  const want: [string, string] = [pick([a[0], b[0]]), pick([a[1], b[1]])];
  for (const [name, values] of follow)
    if (values[0] === want[0] && values[1] === want[1]) return name;
  return want[0] === want[1] ? want[0] : pick([...a, ...b]);
}

/** One stop: its colour and how it fills. */
export interface StopSpec {
  color: Color;
  tint: FillTint;
}

/**
 * The gradient a style asks for over `box`, starting from `first`, the
 * fill as the element draws it without one, whose colour and tint are
 * `start`; undefined when the style names none or nothing is filled. With
 * `local` its line is in the coordinates of a group moved to the box's
 * corner, as a shape's paths are drawn.
 */
export function blendOf(
  theme: Theme,
  resolver: ColorResolver,
  fallback: PaletteKey,
  style: { gradient?: Color; gradientDirection?: GradientDirection },
  first: string,
  start: StopSpec,
  box: Rect & { flipX?: true; flipY?: true },
  local = false
): Blend | undefined {
  if (style.gradient === undefined || first === 'none') return undefined;
  const to = resolver.solid(style.gradient);
  const origin = local ? { x: box.x, y: box.y } : { x: 0, y: 0 };
  const line = lineOf(
    { x: box.x - origin.x, y: box.y - origin.y, w: box.w, h: box.h },
    style.gradientDirection,
    box.flipX === true,
    box.flipY === true
  );
  const id = `gradient-${hash(`${line.join(' ')}|${first}|${to}`)}`;
  const a = inModes(theme, start.color, start.tint, fallback);
  const b = inModes(theme, style.gradient, 'solid', fallback);
  const follow: [string, [string, string]][] = [
    [INK, [theme.light.ink, theme.dark.ink]],
  ];
  for (const stop of [start, { color: style.gradient, tint: 'solid' }])
    if (stop.tint === 'solid' && KEYS.has(stop.color)) {
      const key = stop.color as PaletteKey;
      follow.push([
        `var(--drawsmith-${key}-on)`,
        [onTint(theme, 'light', key), onTint(theme, 'dark', key)],
      ]);
    }
  const ink = blendInk(theme, a, b, follow);
  const [x1, y1, x2, y2] = line;
  return {
    element: {
      type: 'linearGradient',
      id,
      gradientUnits: 'userSpaceOnUse',
      x1,
      y1,
      x2,
      y2,
      children: [
        { type: 'stop', offset: 0, stopColor: first },
        { type: 'stop', offset: 1, stopColor: to },
      ],
    },
    paint: `url(#${id}) ${first}`,
    from: first,
    to,
    ink,
    muted: ink === INK ? MUTED : ink,
    origin,
  };
}

/**
 * The colour a gradient paints at `p`, as the scene writes colours: the
 * two stops mixed in sRGB, as a gradient blends them, by how far along
 * its line `p` lies (held to the ends past them).
 */
export function blendAt(blend: Blend, p: Point): string {
  const { x1, y1, x2, y2 } = blend.element;
  const px = p.x - blend.origin.x - x1;
  const py = p.y - blend.origin.y - y1;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = dx * dx + dy * dy;
  const t = len > 0 ? Math.min(1, Math.max(0, (px * dx + py * dy) / len)) : 0;
  const share = Math.round(t * 1000) / 10;
  if (share <= 0) return blend.from;
  if (share >= 100) return blend.to;
  return `color-mix(in srgb, ${blend.to} ${share}%, ${blend.from})`;
}
