/**
 * draw.io's style strings (`rounded=1;whiteSpace=wrap;fillColor=#dae8fc;`)
 * and the values in them.
 */
import type { HexColor } from '../model/types';

/** A style read: the names written without a value (`ellipse`, `text`),
 *  in order, and the `key=value` pairs, the last of a key winning. */
export interface Style {
  readonly names: readonly string[];
  readonly values: ReadonlyMap<string, string>;
}

/** Reads a style string. */
export function parseStyle(text: string | undefined): Style {
  const names: string[] = [];
  const values = new Map<string, string>();
  for (const part of (text ?? '').split(';')) {
    const token = part.trim();
    if (!token) continue;
    const eq = token.indexOf('=');
    if (eq < 0) names.push(token);
    else values.set(token.slice(0, eq).trim(), token.slice(eq + 1).trim());
  }
  return { names, values };
}

/** Whether a style key is set to a true value (`1`, `true`). */
export function isOn(style: Style, key: string): boolean {
  const v = style.values.get(key);
  return v === '1' || v === 'true';
}

/** A number in a style or attribute, or undefined when it is absent or
 *  not a finite number. */
export function readNumber(value: string | undefined): number | undefined {
  if (value === undefined || value.trim() === '') return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

/** The colour names draw.io's colour fields accept beyond hex, as hex. */
const NAMED: Record<string, HexColor> = {
  white: '#ffffff',
  black: '#000000',
  red: '#ff0000',
  green: '#008000',
  blue: '#0000ff',
  yellow: '#ffff00',
  orange: '#ffa500',
  gray: '#808080',
  grey: '#808080',
  purple: '#800080',
};

/** A colour read: hex, `none` (nothing drawn), or absent (`default`, or
 *  not written), and `invalid` for anything else. */
export type ReadColor = HexColor | 'none' | 'invalid' | undefined;

/** Reads a colour value. `light-dark(a, b)` gives its light colour. */
export function readColor(value: string | undefined): ReadColor {
  if (value === undefined) return undefined;
  let v = value.trim().toLowerCase();
  if (v === '' || v === 'default' || v === 'inherit') return undefined;
  if (v === 'none' || v === 'transparent') return 'none';
  const pair = /^light-dark\(\s*([^,]+?)\s*,/.exec(v);
  if (pair) v = pair[1] as string;
  if (/^#[0-9a-f]{6}$/.test(v)) return v as HexColor;
  if (/^#[0-9a-f]{3}$/.test(v))
    return `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`;
  return NAMED[v] ?? 'invalid';
}

/** A hex colour with an opacity from 0 to 100 written in, or as it is at
 *  100. */
export function withOpacity(color: HexColor, opacity: number): HexColor {
  if (opacity >= 100) return color;
  const a = Math.round((Math.max(0, opacity) / 100) * 255);
  return `${color.slice(0, 7)}${a.toString(16).padStart(2, '0')}` as HexColor;
}
