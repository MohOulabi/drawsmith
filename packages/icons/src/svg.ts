/*
 * `@drawsmith/icons/svg`: a host's own icons, from their SVG text. Each
 * icon is named `prefix:name`, read when it is first drawn and reduced to
 * plain path data (see `read/svg.ts`), and any icon whose SVG holds
 * anything but drawing is refused.
 */
import { type GlyphColors, readGlyph } from './read/svg';
import type { HostIconSet, IconGlyph } from './types';

/** Options for `svgIconSet`. */
export interface SvgIconOptions {
  /** The prefix of every name, such as `acme`: `acme:gateway`. Lower-case
   *  letters, digits and dashes. */
  prefix: string;
  /** What an icon picker shows for the set, such as `Acme`. */
  label?: string;
  /** Absent: `mono`, every icon drawn in the node's icon colour. `keep`
   *  keeps the colours the files give. */
  glyphColors?: GlyphColors;
}

/** Most icons in one set. */
const MAX_ICONS = 20_000;

/**
 * An icon set from SVG text, by name:
 *
 *   import { svgIconSet } from '@drawsmith/icons/svg';
 *   import gateway from './icons/gateway.svg?raw';
 *   const acme = svgIconSet({ gateway }, { prefix: 'acme', label: 'Acme' });
 *   // a node's `icon: 'acme:gateway'`
 *
 * Each value is a whole `<svg>` file as text, however the host came by it:
 * a bundler's raw import, a file read on a server, a string in the code.
 * A picker is offered the names in the order given. An icon that cannot be
 * drawn is still listed, and `explain` says why it is not drawn. Throws
 * when the prefix is not a plain one or there are too many icons.
 */
export function svgIconSet(
  icons: Readonly<Record<string, string>>,
  options: SvgIconOptions
): HostIconSet {
  const prefix = options?.prefix;
  if (typeof prefix !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(prefix))
    throw new Error(
      'An icon set needs a `prefix` of lower-case letters, digits and dashes, such as "acme".'
    );
  const source = new Map<string, string>(
    icons !== null && typeof icons === 'object' ? Object.entries(icons) : []
  );
  source.delete('');
  if (source.size > MAX_ICONS)
    throw new Error(`Too many icons for one icon set (over ${MAX_ICONS}).`);
  const mode = options.glyphColors ?? 'mono';
  const names = [...source.keys()].map(n => `${prefix}:${n}`);
  const read = new Map<string, IconGlyph | string>();
  const load = (name: string): IconGlyph | string => {
    const cached = read.get(name);
    if (cached !== undefined) return cached;
    let out: IconGlyph | string;
    if (!source.has(name)) out = `the set "${prefix}" has no icon "${name}"`;
    else {
      const g = readGlyph(source.get(name) as string, { mode });
      out = g.ok ? g.glyph : g.reason;
    }
    read.set(name, out);
    return out;
  };
  const local = (name: string): string | undefined =>
    typeof name === 'string' && name.startsWith(`${prefix}:`)
      ? name.slice(prefix.length + 1)
      : undefined;
  return {
    prefix,
    label: options.label,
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
    names: () => names,
  };
}
