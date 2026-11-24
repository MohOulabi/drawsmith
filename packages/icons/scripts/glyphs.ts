// Reads the built-in icons from the icon libraries, which are dev
// dependencies only: the generated files are plain data, so the published
// package depends on neither library.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readGlyph } from '../src/read/svg.ts';
import type { BuiltinIcon } from '../src/types.ts';
import { CATALOG, type CatalogEntry } from './catalog.ts';

const MODULES = join(import.meta.dirname, '..', 'node_modules');

type LucideNode = [string, Record<string, string>][];

function escapeAttr(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

/** A Lucide icon as the SVG Lucide itself draws: a 24 box, stroked in the
 *  current colour at width 2, nothing filled unless the icon says so. */
async function lucideMarkup(original: string): Promise<string> {
  const mod = await import(
    join(MODULES, 'lucide', 'dist', 'esm', 'icons', `${original}.mjs`)
  );
  const node = mod.default as LucideNode;
  const body = node
    .map(
      ([tag, attrs]) =>
        `<${tag}${Object.entries(attrs)
          .map(([k, v]) => ` ${k}="${escapeAttr(String(v))}"`)
          .join('')}/>`
    )
    .join('');
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">${body}</svg>`;
}

function phosphorMarkup(original: string): string {
  return readFileSync(
    join(
      MODULES,
      '@phosphor-icons',
      'core',
      'assets',
      'regular',
      `${original}.svg`
    ),
    'utf8'
  );
}

/** The SVG a library gives for a catalogue entry, before it is read. */
export async function sourceMarkup(entry: CatalogEntry): Promise<string> {
  return entry.library === 'lucide'
    ? await lucideMarkup(entry.original)
    : phosphorMarkup(entry.original);
}

/** One catalogue entry read from its library. */
export async function readEntry(entry: CatalogEntry): Promise<BuiltinIcon> {
  const markup = await sourceMarkup(entry);
  const read = readGlyph(markup, { mode: 'mono' });
  if (!read.ok)
    throw new Error(`${entry.library} ${entry.original}: ${read.reason}`);
  return {
    name: entry.name,
    library: entry.library,
    original: entry.original,
    ...read.glyph,
  };
}

/** Every built-in icon, in catalogue order. */
export async function readAll(): Promise<BuiltinIcon[]> {
  return Promise.all(CATALOG.map(readEntry));
}

/** The versions of the libraries the icons are read from. */
export function versions(): { lucide: string; phosphor: string } {
  const v = (dir: string): string =>
    JSON.parse(readFileSync(join(MODULES, dir, 'package.json'), 'utf8'))
      .version;
  return { lucide: v('lucide'), phosphor: v('@phosphor-icons/core') };
}
