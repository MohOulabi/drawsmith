import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ReferenceModel } from './model';
import type { TypeDoc } from './type-doc';

/*
 * The reference's data, made once before the build by
 * `scripts/reference-data.ts` from the packages' built declarations and
 * the reference pages, and read here by every page and the MDX plugin.
 * Reading the declarations with the TypeScript compiler inside the build
 * would do it again in each of the build's workers.
 */

/** Where one name's entry is. */
export interface NameEntry {
  /** The page's address and the entry's anchor. */
  href: string;
  /** The page's address alone. */
  page: string;
}

/** A field's entry, by the docs section that gives it. */
export interface FieldEntry {
  section: string;
  name: string;
  entry: NameEntry;
}

/** Everything the reference pages and links read. */
export interface ReferenceData {
  /** Every name with an entry, and its place. */
  names: Record<string, NameEntry>;
  /** Fields by section, for a field named alone. */
  fields: FieldEntry[];
  /** Each name the pages show opened out, by `<entry>:<name>`. */
  docs: Record<string, TypeDoc>;
  /** The functions each entry's code exports for the package's own
   *  entries, which its published types leave out. */
  internal: Record<string, string[]>;
  /** What the other reference pages read from the declarations (the
   *  commands, the hooks, a type's fields), by `recordKey`. */
  records: Record<string, unknown>;
  /** The reference area: every package, its pages and every entry. */
  model: ReferenceModel;
  /** A hash of everything the data is made from, so a run with nothing
   *  changed keeps the file it made before. */
  hash: string;
}

/** The data file, from the site's folder. */
export const REFERENCE_DATA: string = join(
  process.cwd(),
  '.reference/reference.json'
);

/** The index of names alone, written beside the data. The MDX plugins
 *  read only this: they run in a pool of processes while the site is
 *  compiled, and each would otherwise hold the whole reference area. */
export const REFERENCE_NAMES: string = join(
  process.cwd(),
  '.reference/names.json'
);

/** What the index of names file holds: the data's `names` and `fields`. */
export type ReferenceNames = Pick<ReferenceData, 'names' | 'fields'>;

let data: ReferenceData | undefined;
let names: ReferenceNames | undefined;

/** The reference data, read once. */
export function referenceData(): ReferenceData {
  if (data) return data;
  if (!existsSync(REFERENCE_DATA))
    throw new Error(
      'The reference data is not made: run `bun scripts/reference-data.ts` from site/ (the site’s own build does) before building the site.'
    );
  data = JSON.parse(readFileSync(REFERENCE_DATA, 'utf8')) as ReferenceData;
  return data;
}

/** The index of names, read once: from the data when it is read already,
 *  else from its own smaller file. */
export function referenceNames(): ReferenceNames {
  if (data) return data;
  if (names) return names;
  if (!existsSync(REFERENCE_NAMES)) return referenceData();
  names = JSON.parse(readFileSync(REFERENCE_NAMES, 'utf8')) as ReferenceNames;
  return names;
}

/** The reference area, from the data. */
export function referenceModel(): ReferenceModel {
  return referenceData().model;
}

/** A name opened out, from the data: `entry` when given, else the first
 *  entry the data holds it for. */
export function describeData(name: string, entry?: string): TypeDoc {
  const docs = referenceData().docs;
  const exact = docs[`${entry ?? ''}:${name}`];
  if (exact) return exact;
  const key = Object.keys(docs).find(k => k.endsWith(`:${name}`));
  const found = key ? docs[key] : undefined;
  if (!found)
    throw new Error(
      `the reference data has no ${name}: run \`bun scripts/reference-data.ts\` from site/`
    );
  return found;
}

/** The key a read of the declarations is kept under. */
export function recordKey(kind: string, ...parts: string[]): string {
  return [kind, ...parts].join(':');
}

/** A read of the declarations, as the data keeps it. */
export function recorded<T>(kind: string, ...parts: string[]): T {
  const key = recordKey(kind, ...parts);
  const value = referenceData().records[key];
  if (value === undefined)
    throw new Error(
      `the reference data has no ${key}: run \`bun scripts/reference-data.ts\` from site/`
    );
  return value as T;
}
