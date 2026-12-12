/*
 * `@drawsmith/icons/iconify`: a host's own icons, from a set in Iconify's
 * JSON format (one file of `@iconify/json`, or a set a design team keeps
 * in that format). Icons are named `prefix:name`.
 *
 * A set says its licence; a set whose licence is not on the allowed list
 * is refused with an error, so copyleft or non-commercial icons never end
 * up in a diagram by accident. Each icon's markup is read when first drawn
 * and reduced to plain path data (see `read/svg.ts`).
 */
import { IDENTITY, type Matrix, multiply } from './read/path';
import { applyMatrix, type GlyphColors, readGlyph } from './read/svg';
import type { HostIconSet, IconGlyph } from './types';

/** One icon of an Iconify set. */
export interface IconifyIcon {
  body: string;
  left?: number;
  top?: number;
  width?: number;
  height?: number;
  rotate?: number;
  hFlip?: boolean;
  vFlip?: boolean;
  hidden?: boolean;
}

/** An alias of an icon, possibly turned or flipped. */
export interface IconifyAlias {
  parent: string;
  rotate?: number;
  hFlip?: boolean;
  vFlip?: boolean;
}

/** An icon set in Iconify's JSON format, as much of it as is read. */
export interface IconifyJson {
  prefix: string;
  icons: Record<string, IconifyIcon>;
  aliases?: Record<string, IconifyAlias>;
  width?: number;
  height?: number;
  left?: number;
  top?: number;
  info?: {
    name?: string;
    author?: { name?: string; url?: string };
    license?: { title?: string; spdx?: string; url?: string };
    /** True for multi-colour sets. */
    palette?: boolean;
  };
}

/**
 * Licences a set may have without asking. Each lets a set be used, changed
 * and shipped in a diagram, commercial or not, with no condition stronger
 * than keeping a notice. CC-BY-4.0 is not here: it asks for visible credit,
 * which a host must show before adding it.
 */
export const DEFAULT_ICON_LICENSES: readonly string[] = [
  'MIT',
  'ISC',
  'Apache-2.0',
  'CC0-1.0',
  'OFL-1.1',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'Unlicense',
];

/** Options for `iconifyIconSet`. */
export interface IconifyOptions {
  /** SPDX identifiers of the licences allowed. Absent:
   *  `DEFAULT_ICON_LICENSES`. */
  licenses?: readonly string[];
  /** `mono`: every icon takes the node's icon colour. `keep`: colours the
   *  icons give are kept. Absent: `keep` for a set that says it is
   *  multi-colour (`info.palette`), `mono` otherwise. */
  glyphColors?: GlyphColors;
  /** What an icon picker shows for the set. Absent: the name the set gives
   *  itself (`info.name`), if any. */
  label?: string;
}

/** A set refused for its licence. */
export class IconLicenseError extends Error {
  /** The licence the set states, or undefined when it states none. */
  readonly license: string | undefined;
  constructor(message: string, license: string | undefined) {
    super(message);
    this.name = 'IconLicenseError';
    this.license = license;
  }
}

/** Most aliases followed from one name, so a loop in a set ends. */
const MAX_ALIAS_DEPTH = 8;

/** Most icons read from one set. */
const MAX_ICONS = 100_000;

function flips(
  t: { rotate?: number; hFlip?: boolean; vFlip?: boolean },
  box: [number, number, number, number]
): Matrix {
  const [x, y, w, h] = box;
  const cx = x + w / 2;
  const cy = y + h / 2;
  let m: Matrix = IDENTITY;
  const turns = (((t.rotate ?? 0) % 4) + 4) % 4;
  if (turns) {
    const r = (turns * Math.PI) / 2;
    const c = Math.round(Math.cos(r));
    const s = Math.round(Math.sin(r));
    m = [c, s, -s, c, cx - c * cx + s * cy, cy - s * cx - c * cy];
  }
  if (t.hFlip) m = multiply([-1, 0, 0, 1, 2 * cx, 0], m);
  if (t.vFlip) m = multiply([1, 0, 0, -1, 0, 2 * cy], m);
  return m;
}

function finite(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

/**
 * An icon set from Iconify JSON, its icons named `prefix:name`. Throws an
 * `IconLicenseError` when the set's licence is missing or not allowed, and
 * an `Error` when the value is not an Iconify set.
 *
 *   import mdi from '@iconify-json/mdi/icons.json';
 *   const icons = iconifyIconSet(mdi);              // `mdi:server` and so on
 */
export function iconifyIconSet(
  json: IconifyJson,
  options: IconifyOptions = {}
): HostIconSet {
  if (
    json === null ||
    typeof json !== 'object' ||
    typeof json.prefix !== 'string' ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(json.prefix) ||
    json.icons === null ||
    typeof json.icons !== 'object'
  )
    throw new Error(
      'Not an Iconify icon set: it needs a `prefix` of lower-case letters, digits and dashes, and an `icons` object.'
    );
  const prefix = json.prefix;
  const allowed = options.licenses ?? DEFAULT_ICON_LICENSES;
  const spdx = json.info?.license?.spdx;
  const title = json.info?.license?.title;
  if (typeof spdx !== 'string' || spdx === '')
    throw new IconLicenseError(
      `The Iconify set "${prefix}" does not state its licence (info.license.spdx), so it cannot be checked. Add the licence its authors give, after checking it.`,
      undefined
    );
  if (!allowed.includes(spdx))
    throw new IconLicenseError(
      `The Iconify set "${prefix}" is licensed ${spdx}${title && title !== spdx ? ` (${title})` : ''}, which is not on the allowed list (${allowed.join(', ')}). Pass it in \`licenses\` only if you have checked that its terms suit how your diagrams are used and shared.`,
      spdx
    );
  if (Object.keys(json.icons).length > MAX_ICONS)
    throw new Error(`The Iconify set "${prefix}" has too many icons.`);
  const mode: GlyphColors =
    options.glyphColors ?? (json.info?.palette === true ? 'keep' : 'mono');
  const read = new Map<string, IconGlyph | string>();

  /** The icon and the turns and flips on the way to it from `name`. */
  const resolve = (
    name: string
  ): { icon: IconifyIcon; turns: IconifyAlias[] } | string => {
    const turns: IconifyAlias[] = [];
    let at = name;
    for (let depth = 0; depth <= MAX_ALIAS_DEPTH; depth++) {
      if (Object.hasOwn(json.icons, at)) {
        const icon = json.icons[at];
        if (
          icon === null ||
          typeof icon !== 'object' ||
          typeof icon.body !== 'string'
        )
          return 'its entry has no body';
        return { icon, turns };
      }
      const alias =
        json.aliases && Object.hasOwn(json.aliases, at)
          ? json.aliases[at]
          : undefined;
      if (!alias || typeof alias.parent !== 'string')
        return `the set "${prefix}" has no icon "${name}"`;
      turns.unshift(alias);
      at = alias.parent;
    }
    return 'its aliases go round in a loop';
  };

  const load = (name: string): IconGlyph | string => {
    const cached = read.get(name);
    if (cached !== undefined) return cached;
    let out: IconGlyph | string;
    const found = resolve(name);
    if (typeof found === 'string') out = found;
    else {
      const { icon, turns } = found;
      const box: [number, number, number, number] = [
        finite(icon.left, finite(json.left, 0)),
        finite(icon.top, finite(json.top, 0)),
        finite(icon.width, finite(json.width, 16)),
        finite(icon.height, finite(json.height, 16)),
      ];
      const g = readGlyph(icon.body, { mode, viewBox: box });
      if (!g.ok) out = g.reason;
      else {
        /* The icon's own turn and flips, then each alias's on top. */
        const all = [icon, ...turns];
        const m = all.reduce<Matrix>(
          (acc, t) => multiply(flips(t, box), acc),
          IDENTITY
        );
        out =
          applyMatrix(g.glyph, m) ??
          'its turned or flipped form cannot be read';
      }
    }
    read.set(name, out);
    return out;
  };

  const local = (name: string): string | undefined =>
    typeof name === 'string' && name.startsWith(`${prefix}:`)
      ? name.slice(prefix.length + 1)
      : undefined;

  const named = json.info?.name;
  return {
    prefix,
    label: options.label ?? (typeof named === 'string' ? named : undefined),
    has(name) {
      const n = local(name);
      return n !== undefined && typeof load(n) !== 'string';
    },
    get(name) {
      const n = local(name);
      if (n === undefined) return undefined;
      const g = load(n);
      return typeof g === 'string' ? undefined : g;
    },
    explain(name) {
      const n = local(name);
      if (n === undefined) return `"${name}" is not in the set "${prefix}"`;
      const g = load(n);
      return typeof g === 'string' ? g : undefined;
    },
    names() {
      return [
        ...Object.keys(json.icons),
        ...Object.keys(json.aliases ?? {}),
      ].map(n => `${prefix}:${n}`);
    },
  };
}
