/*
 * `@drawsmith/icons/cloud`: icon sets for AWS, Azure and Google Cloud made
 * from files the user has downloaded from the provider. Their terms let
 * customers draw architecture diagrams with the icons but do not let us
 * hand the icons on, so Drawsmith never bundles or ships them: the user
 * fetches the official archive, unpacks it, and passes the SVG files in.
 * The icons keep their own colours, since Azure's terms forbid changing
 * them, and any icon whose SVG holds anything but drawing is refused.
 */
import { type GlyphColors, readGlyph } from './read/svg';
import type { HostIconSet, IconGlyph } from './types';

/** One file of a downloaded icon archive: its path inside the archive (or
 *  folder) and its text. */
export interface CloudIconFile {
  path: string;
  svg: string;
}

/** Options for `cloudIconSet`. */
export interface CloudIconOptions {
  /** The prefix of every name, such as `aws`: `aws:amazon-s3`. Lower-case
   *  letters, digits and dashes. */
  prefix: string;
  /** Absent: `keep`, the provider's own colours. `mono` draws every icon in
   *  the node's icon colour, which providers' terms may not allow. */
  glyphColors?: GlyphColors;
}

/** Most files read into one set. */
const MAX_FILES = 20_000;

/**
 * The name an icon file gets: its file name in lower case with the
 * providers' decorations taken off (`Arch_`, `Res_`, Azure's number and
 * `-icon-service-`, a trailing size such as `_64` or `-512-color`), every
 * other run of characters but letters and digits made a dash.
 *
 *   Arch_Amazon-Simple-Storage-Service_64.svg   amazon-simple-storage-service
 *   10021-icon-service-Virtual-Machine.svg      virtual-machine
 *   BigQuery-512-color.svg                      bigquery
 */
export function cloudIconName(path: string): string {
  const file = path.split(/[\\/]/).pop() ?? '';
  return file
    .replace(/\.svg$/i, '')
    .replace(/^(arch|res|arch-category)_/i, '')
    .replace(/^\d+-icon-service-/i, '')
    .replace(/[-_](\d+)(-color)?$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** The size a file name ends with (`_64`), for choosing among the sizes
 *  of one icon: larger is drawn more carefully. */
function sizeOf(path: string): number {
  const m = /[-_](\d+)(-color)?\.svg$/i.exec(path);
  return m ? Number(m[1]) : 0;
}

/**
 * An icon set from the SVG files of a provider's icon archive. Files that
 * are not `.svg` are ignored; where several files give one name (the same
 * icon at 16, 32, 48 and 64), the largest is used. Each file is read when
 * its icon is first drawn.
 *
 * In Node, after unpacking the archive the provider publishes:
 *
 *   import { readFileSync, readdirSync } from 'node:fs';
 *   import { join } from 'node:path';
 *   const dir = 'Asset-Package';   // where the archive was unpacked
 *   const files = readdirSync(dir, { recursive: true })
 *     .map(String)
 *     .filter(p => p.endsWith('.svg'))
 *     .map(p => ({ path: p, svg: readFileSync(join(dir, p), 'utf8') }));
 *   const aws = cloudIconSet(files, { prefix: 'aws' });
 *
 * In a browser, the same list can come from a folder or archive the user
 * picks (an `<input type="file" webkitdirectory>`, or any zip reader).
 */
export function cloudIconSet(
  files: Iterable<CloudIconFile>,
  options: CloudIconOptions
): HostIconSet {
  const prefix = options.prefix;
  if (typeof prefix !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(prefix))
    throw new Error(
      'A cloud icon set needs a `prefix` of lower-case letters, digits and dashes, such as "aws".'
    );
  const mode = options.glyphColors ?? 'keep';
  const chosen = new Map<string, CloudIconFile>();
  let count = 0;
  for (const file of files) {
    if (++count > MAX_FILES)
      throw new Error(`Too many files for one icon set (over ${MAX_FILES}).`);
    if (
      file === null ||
      typeof file !== 'object' ||
      typeof file.path !== 'string' ||
      typeof file.svg !== 'string' ||
      !/\.svg$/i.test(file.path)
    )
      continue;
    const name = cloudIconName(file.path);
    if (name === '') continue;
    const had = chosen.get(name);
    if (!had || sizeOf(file.path) > sizeOf(had.path)) chosen.set(name, file);
  }
  const read = new Map<string, IconGlyph | string>();
  const load = (name: string): IconGlyph | string => {
    const cached = read.get(name);
    if (cached !== undefined) return cached;
    const file = chosen.get(name);
    let out: IconGlyph | string;
    if (!file) out = `the set "${prefix}" has no icon "${name}"`;
    else {
      const g = readGlyph(file.svg, { mode });
      out = g.ok ? g.glyph : `${file.path}: ${g.reason}`;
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
      return [...chosen.keys()].map(n => `${prefix}:${n}`);
    },
  };
}
