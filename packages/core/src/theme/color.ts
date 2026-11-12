/**
 * The little colour maths the theme needs: reading and writing hex colours
 * and mixing two of them in Oklab, the space CSS `color-mix(in oklab, ...)`
 * uses. Tints are computed here once, as plain hex, so the stylesheet and a
 * standalone SVG never depend on a browser to mix colours.
 *
 * Only `Math.sqrt`, `Math.cbrt` and arithmetic are used; the result is
 * rounded to 8-bit channels, so every engine writes the same hex.
 */

/** Red, green and blue from 0 to 1, and alpha from 0 to 1. */
interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

const HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/** Whether `value` is a hex colour: `#rgb`, `#rgba`, `#rrggbb` or
 *  `#rrggbbaa`. */
export function isHexColor(value: string): boolean {
  return HEX_RE.test(value);
}

function parseHex(hex: string): Rgba {
  const m = HEX_RE.exec(hex);
  if (!m) throw new Error(`not a hex colour: ${hex}`);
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

function toHex({ r, g, b, a }: Rgba): string {
  const byte = (v: number): string =>
    Math.round(Math.min(1, Math.max(0, v)) * 255)
      .toString(16)
      .padStart(2, '0');
  const alpha = a < 1 ? byte(a) : '';
  return `#${byte(r)}${byte(g)}${byte(b)}${alpha}`;
}

function toLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function fromLinear(c: number): number {
  return c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;
}

/** sRGB to Oklab (Björn Ottosson's matrices). */
function toOklab(c: Rgba): [number, number, number] {
  const r = toLinear(c.r);
  const g = toLinear(c.g);
  const b = toLinear(c.b);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function fromOklab([L, A, B]: [number, number, number], a: number): Rgba {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return {
    r: fromLinear(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    g: fromLinear(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    b: fromLinear(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
    a,
  };
}

/**
 * `amount` of `color` mixed into `base`, in Oklab, as a hex colour: what
 * `color-mix(in oklab, color amount, base)` gives for opaque colours. An
 * `amount` of 0 gives `base`, 1 gives `color`. Alpha is mixed linearly.
 */
export function mixOklab(color: string, base: string, amount: number): string {
  const c = parseHex(color);
  const b = parseHex(base);
  const t = Math.min(1, Math.max(0, amount));
  const lc = toOklab(c);
  const lb = toOklab(b);
  const mixed: [number, number, number] = [
    lb[0] + (lc[0] - lb[0]) * t,
    lb[1] + (lc[1] - lb[1]) * t,
    lb[2] + (lc[2] - lb[2]) * t,
  ];
  return toHex(fromOklab(mixed, b.a + (c.a - b.a) * t));
}

/** WCAG 2 relative luminance of an opaque colour, from 0 (black) to 1
 *  (white). Alpha is ignored. */
export function luminance(hex: string): number {
  const { r, g, b } = parseHex(hex);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

/** WCAG 2 contrast ratio of two opaque colours, from 1 to 21. */
export function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** The alpha of a hex colour, from 0 to 1. */
export function alphaOf(hex: string): number {
  return parseHex(hex).a;
}

/** `color` painted over the opaque `base`, as an opaque hex colour. */
export function over(color: string, base: string): string {
  const c = parseHex(color);
  const b = parseHex(base);
  const mix = (x: number, y: number): number => x * c.a + y * (1 - c.a);
  return toHex({ r: mix(c.r, b.r), g: mix(c.g, b.g), b: mix(c.b, b.b), a: 1 });
}
