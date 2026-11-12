/*
 * Colour values a strict renderer cannot read, worked out to plain sRGB:
 * `color-mix()` (in srgb, srgb-linear, oklab or oklch, with alpha and
 * percentages as CSS Color 5 mixes them), `oklab()` and `oklch()`. Hex,
 * `rgb()`, `rgba()`, `hsl()` and `hsla()` are read as inputs to a mix.
 *
 * The theme's own Oklab mix in `@drawsmith/core` handles opaque hex colours
 * only and is not part of a public entry, so this module carries the
 * general one. Only arithmetic, `Math.cbrt`, `Math.atan2`, `Math.sin`,
 * `Math.cos` and powers are used, and the result is rounded to 8-bit
 * channels, so engines agree on the bytes.
 */

import { splitTop } from './css';

/** sRGB channels from 0 to 1 (possibly outside, before clamping) and
 *  alpha from 0 to 1. */
export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

type Triple = [number, number, number];

const HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

function hex(value: string): Rgba | undefined {
  const m = HEX_RE.exec(value);
  if (!m) return undefined;
  let h = (m[1] as string).toLowerCase();
  if (h.length <= 4)
    h = h
      .split('')
      .map(c => c + c)
      .join('');
  const byte = (i: number): number => Number.parseInt(h.slice(i, i + 2), 16);
  return {
    r: byte(0) / 255,
    g: byte(2) / 255,
    b: byte(4) / 255,
    a: h.length === 8 ? byte(6) / 255 : 1,
  };
}

/** A number, a percentage of `whole`, or `none` (as 0). */
function num(token: string, whole: number): number | undefined {
  if (token === 'none') return 0;
  const pct = token.endsWith('%');
  const n = Number(pct ? token.slice(0, -1) : token);
  if (!Number.isFinite(n) || token === '') return undefined;
  return pct ? (n / 100) * whole : n;
}

function angle(token: string): number | undefined {
  if (token === 'none') return 0;
  const m = /^(-?[\d.]+(?:e-?\d+)?)(deg|grad|rad|turn)?$/.exec(token);
  if (!m) return undefined;
  const n = Number(m[1]);
  const unit = m[2] ?? 'deg';
  if (unit === 'rad') return (n * 180) / Math.PI;
  if (unit === 'grad') return n * 0.9;
  if (unit === 'turn') return n * 360;
  return n;
}

/** The channels of a functional notation, with commas or spaces, and the
 *  alpha after a slash or fourth comma. */
function channels(args: string): { c: string[]; alpha?: string } | undefined {
  const commas = splitTop(args, ',').map(s => s.trim());
  if (commas.length >= 3)
    return {
      c: commas.slice(0, 3),
      ...(commas[3] !== undefined && { alpha: commas[3] }),
    };
  const [main, alpha] = splitTop(args, '/').map(s => s.trim());
  const c = (main ?? '').split(/\s+/).filter(Boolean);
  if (c.length !== 3) return undefined;
  return { c, ...(alpha !== undefined && { alpha }) };
}

function alphaOf(token: string | undefined): number | undefined {
  if (token === undefined) return 1;
  return num(token, 1);
}

function hslToRgb(h: number, s: number, l: number): Triple {
  const k = (n: number): number => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number): number =>
    l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0), f(8), f(4)];
}

function toLinear(c: number): number {
  const s = Math.abs(c);
  const v = s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  return c < 0 ? -v : v;
}

function fromLinear(c: number): number {
  const s = Math.abs(c);
  const v = s <= 0.0031308 ? s * 12.92 : 1.055 * s ** (1 / 2.4) - 0.055;
  return c < 0 ? -v : v;
}

/** Linear sRGB to Oklab (Björn Ottosson's matrices). */
function linearToOklab([r, g, b]: Triple): Triple {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklabToLinear([L, A, B]: Triple): Triple {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

function rgbToOklab(c: Rgba): Triple {
  return linearToOklab([toLinear(c.r), toLinear(c.g), toLinear(c.b)]);
}

function oklabToRgb(lab: Triple, a: number): Rgba {
  const [r, g, b] = oklabToLinear(lab);
  return { r: fromLinear(r), g: fromLinear(g), b: fromLinear(b), a };
}

/** Below this chroma an Oklch hue means nothing. */
const ACHROMATIC = 1e-4;

function labToLch([L, a, b]: Triple): Triple {
  const C = Math.sqrt(a * a + b * b);
  const h = C < ACHROMATIC ? Number.NaN : (Math.atan2(b, a) * 180) / Math.PI;
  return [L, C, Number.isNaN(h) ? h : (h + 360) % 360];
}

function lchToLab([L, C, h]: Triple): Triple {
  if (Number.isNaN(h)) return [L, 0, 0];
  const r = (h * Math.PI) / 180;
  return [L, C * Math.cos(r), C * Math.sin(r)];
}

/** Reads a colour: hex, `rgb()`, `rgba()`, `hsl()`, `hsla()`, `oklab()`,
 *  `oklch()`, `transparent`, `black`, `white` or a `color-mix()` of any of
 *  these. Undefined for anything else. */
export function parseColor(value: string): Rgba | undefined {
  const v = value.trim().toLowerCase();
  if (v.startsWith('#')) return hex(v);
  if (v === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  if (v === 'black') return { r: 0, g: 0, b: 0, a: 1 };
  if (v === 'white') return { r: 1, g: 1, b: 1, a: 1 };
  const m = /^([a-z-]+)\(([\s\S]*)\)$/.exec(v);
  if (!m) return undefined;
  const fn = m[1] as string;
  const args = m[2] as string;
  if (fn === 'color-mix') return mix(args);
  const ch = channels(args);
  if (!ch) return undefined;
  const a = alphaOf(ch.alpha);
  if (a === undefined) return undefined;
  const [x, y, z] = ch.c as [string, string, string];
  if (fn === 'rgb' || fn === 'rgba') {
    const r = num(x, 255);
    const g = num(y, 255);
    const b = num(z, 255);
    if (r === undefined || g === undefined || b === undefined) return;
    return { r: r / 255, g: g / 255, b: b / 255, a };
  }
  if (fn === 'hsl' || fn === 'hsla') {
    const h = angle(x);
    const s = num(y.endsWith('%') ? y : `${y}%`, 1);
    const l = num(z.endsWith('%') ? z : `${z}%`, 1);
    if (h === undefined || s === undefined || l === undefined) return;
    const [r, g, b] = hslToRgb(((h % 360) + 360) % 360, s, l);
    return { r, g, b, a };
  }
  if (fn === 'oklab' || fn === 'oklch') {
    const L = num(x, 1);
    const p = num(y, 0.4);
    if (L === undefined || p === undefined) return;
    if (fn === 'oklab') {
      const q = num(z, 0.4);
      if (q === undefined) return;
      return oklabToRgb([L, p, q], a);
    }
    const h = angle(z);
    if (h === undefined) return;
    return oklabToRgb(lchToLab([L, p, z === 'none' ? Number.NaN : h]), a);
  }
  return undefined;
}

type Space = 'srgb' | 'srgb-linear' | 'oklab' | 'oklch';
type HueMethod = 'shorter' | 'longer' | 'increasing' | 'decreasing';

function toSpace(c: Rgba, space: Space): Triple {
  if (space === 'srgb') return [c.r, c.g, c.b];
  if (space === 'srgb-linear')
    return [toLinear(c.r), toLinear(c.g), toLinear(c.b)];
  const lab = rgbToOklab(c);
  return space === 'oklab' ? lab : labToLch(lab);
}

function fromSpace(t: Triple, space: Space, a: number): Rgba {
  if (space === 'srgb') return { r: t[0], g: t[1], b: t[2], a };
  if (space === 'srgb-linear')
    return {
      r: fromLinear(t[0]),
      g: fromLinear(t[1]),
      b: fromLinear(t[2]),
      a,
    };
  return oklabToRgb(space === 'oklab' ? t : lchToLab(t), a);
}

function hues(h1: number, h2: number, method: HueMethod): [number, number] {
  const d = h2 - h1;
  if (method === 'shorter') {
    if (d > 180) return [h1 + 360, h2];
    if (d < -180) return [h1, h2 + 360];
  } else if (method === 'longer') {
    if (d > 0 && d < 180) return [h1 + 360, h2];
    if (d > -180 && d <= 0) return [h1, h2 + 360];
  } else if (method === 'increasing') {
    if (d < 0) return [h1, h2 + 360];
  } else if (d > 0) return [h1 + 360, h2];
  return [h1, h2];
}

/** One colour argument of a mix: the colour and its percentage, if
 *  given. */
function mixPart(part: string): { color: Rgba; pct?: number } | undefined {
  const s = part.trim();
  const m = /\s(-?[\d.]+)%$/.exec(s);
  const lead = /^(-?[\d.]+)%\s/.exec(s);
  const pct = m?.[1] ?? lead?.[1];
  const text = m ? s.slice(0, m.index) : lead ? s.slice(lead[0].length) : s;
  const color = parseColor(text);
  if (!color) return undefined;
  return pct === undefined ? { color } : { color, pct: Number(pct) / 100 };
}

/** `color-mix(<args>)`, as CSS Color 5 mixes: percentages normalised to a
 *  sum of one (a sum below one scales the alpha), premultiplied alpha, and
 *  hues by the method named, shorter by default. */
function mix(args: string): Rgba | undefined {
  const parts = splitTop(args, ',');
  if (parts.length !== 3) return undefined;
  const how =
    /^in\s+([a-z-]+)(?:\s+(shorter|longer|increasing|decreasing)\s+hue)?$/.exec(
      (parts[0] as string).trim()
    );
  if (!how) return undefined;
  const space = how[1] as Space;
  if (!['srgb', 'srgb-linear', 'oklab', 'oklch'].includes(space)) return;
  const method = (how[2] ?? 'shorter') as HueMethod;
  const one = mixPart(parts[1] as string);
  const two = mixPart(parts[2] as string);
  if (!one || !two) return undefined;
  let p1 = one.pct;
  let p2 = two.pct;
  if (p1 === undefined && p2 === undefined) p1 = p2 = 0.5;
  else if (p1 === undefined) p1 = 1 - (p2 as number);
  else if (p2 === undefined) p2 = 1 - p1;
  const sum = (p1 as number) + (p2 as number);
  if (sum <= 0) return undefined;
  const scale = Math.min(sum, 1);
  const t = (p2 as number) / sum;
  const c1 = toSpace(one.color, space);
  const c2 = toSpace(two.color, space);
  const a1 = one.color.a;
  const a2 = two.color.a;
  const a = a1 + (a2 - a1) * t;
  const out: Triple = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    let x = c1[i] as number;
    let y = c2[i] as number;
    const hue = space === 'oklch' && i === 2;
    if (hue) {
      if (Number.isNaN(x) && Number.isNaN(y)) x = y = 0;
      else if (Number.isNaN(x)) x = y;
      else if (Number.isNaN(y)) y = x;
      [x, y] = hues(x, y, method);
      out[i] = (((x + (y - x) * t) % 360) + 360) % 360;
    } else {
      const v = x * a1 + (y * a2 - x * a1) * t;
      out[i] = a === 0 ? 0 : v / a;
    }
  }
  return fromSpace(out, space, a * scale);
}

/** Whether a value holds colour syntax a strict renderer cannot read. */
export function needsMixing(value: string): boolean {
  return /\b(?:color-mix|oklch|oklab|lab|lch|color)\(/i.test(value);
}

function byte(v: number): number {
  return Math.round(Math.min(1, Math.max(0, v)) * 255);
}

/** A colour written as `#rrggbb`, or `rgba()` when it is not opaque. */
export function writeColor(c: Rgba): string {
  const r = byte(c.r);
  const g = byte(c.g);
  const b = byte(c.b);
  const a = Math.round(Math.min(1, Math.max(0, c.a)) * 1000) / 1000;
  if (a >= 1)
    return `#${[r, g, b].map(n => n.toString(16).padStart(2, '0')).join('')}`;
  return `rgba(${r},${g},${b},${a})`;
}
