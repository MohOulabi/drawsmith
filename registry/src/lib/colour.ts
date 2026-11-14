import type { HexColor } from '@drawsmith/core';

/*
 * The colour sums the picker needs, kept small: a document's colours are
 * palette keys or hex (`#rgb`, `#rrggbb` or `#rrggbbaa`), and the picker
 * works in hue, saturation and value over sRGB, which is what its area
 * and hue track draw.
 */

/** A colour as the picker holds it: hue in degrees from 0 to 360,
 *  saturation and value from 0 to 1. */
export interface Hsv {
  readonly h: number;
  readonly s: number;
  readonly v: number;
}

const HEX = /^#?(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/**
 * Text as a hex colour a document keeps, or null when it is not one:
 * spaces round it and the `#` are optional, three digits are written out
 * as six, letters are made lower case, and eight digits keep their alpha.
 */
export function readHex(text: string): HexColor | null {
  const t = text.trim();
  if (!HEX.test(t)) return null;
  const digits = (t.startsWith('#') ? t.slice(1) : t).toLowerCase();
  return `#${
    digits.length === 3 ? [...digits].map(d => d + d).join('') : digits
  }`;
}

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));

/** The colour of a hex value, with any alpha left out. */
export function hexToHsv(hex: HexColor): Hsv {
  const read = readHex(hex) ?? '#000000';
  const r = Number.parseInt(read.slice(1, 3), 16) / 255;
  const g = Number.parseInt(read.slice(3, 5), 16) / 255;
  const b = Number.parseInt(read.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d > 0)
    h =
      max === r
        ? ((g - b) / d + 6) % 6
        : max === g
          ? (b - r) / d + 2
          : (r - g) / d + 4;
  return { h: h * 60, s: max === 0 ? 0 : d / max, v: max };
}

/** A colour as six hex digits. */
export function hsvToHex({ h, s, v }: Hsv): HexColor {
  const hue = (((h % 360) + 360) % 360) / 60;
  const sat = clamp01(s);
  const val = clamp01(v);
  const channel = (n: number) => {
    const k = (n + hue) % 6;
    const c = val - val * sat * Math.max(0, Math.min(k, 4 - k, 1));
    return Math.round(c * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${channel(5)}${channel(3)}${channel(1)}`;
}

/**
 * Any colour the browser reads (a variable's value, `oklch()`,
 * `color-mix()`) as six hex digits, by painting it into a canvas of one
 * pixel; null outside a browser or for text that is not a colour.
 */
export function cssToHex(colour: string): HexColor | null {
  if (typeof document === 'undefined' || colour === '') return null;
  const ctx = document
    .createElement('canvas')
    .getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.fillStyle = '#000';
  ctx.fillStyle = colour;
  ctx.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0] = ctx.getImageData(0, 0, 1, 1).data;
  return `#${[r, g, b].map(c => c.toString(16).padStart(2, '0')).join('')}`;
}
