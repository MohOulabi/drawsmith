// A font set: the families a host adds, each with its faces, made once and
// given to everything that measures, draws or exports, so they cannot
// disagree. Plain data (a server can send it to a page; `forPage` leaves out
// the font files first). Everything else is derived from it in this folder.

import type { FontKey } from '../model/types';
import type { FaceData } from '../text/types';

/** One face as a host adds it: its metric tables (a `FaceData`, as
 *  `drawsmith font add` writes it) and where its font files are. A face
 *  built from several files (a font split into subsets) has one table, one
 *  URL and one file per file, in the same order. */
export interface FontFaceInput {
  /** The face's tables, family, weight and style. */
  face: FaceData;
  /** Where a page loads each file from, for `fontFaceCss`. */
  url?: string | readonly string[];
  /** Each file as TrueType, OpenType or WOFF bytes, or a path or `file:`
   *  URL a server reads, for PNG export. A variable font is drawn by the PNG renderer
   *  at its default instance only, so give a static instance of the face's
   *  weight here (`drawsmith font add --instance`). */
  file?: Uint8Array | string | readonly (Uint8Array | string)[];
}

/** What `createFontSet` takes. */
export interface FontSetInput {
  /** Every face of every family, in any order. */
  faces: readonly FontFaceInput[];
  /** Theme font keys this set's families stand for: `{ mono: 'Brand
   *  Mono' }` measures, draws and exports text set in `mono` in that
   *  family. `sans` makes it the diagram's own font. */
  keys?: Partial<Record<FontKey, string>>;
}

/** One face of a font set. */
export interface FontSetFace {
  weight: number;
  italic: boolean;
  /** The metric tables, a font stack: the first that has a character
   *  measures it. */
  tables: readonly string[];
  /** For each table, the code points it measures, as a CSS
   *  `unicode-range`. */
  unicodeRange?: readonly string[];
  /** For each table, where a page loads its file. */
  urls?: readonly string[];
  /** For each table, its file as bytes, or a path or `file:` URL, for PNG
   *  export. */
  files?: readonly (Uint8Array | string)[];
}

/** One family of a font set, its faces upright first, by weight. */
export interface FontSetFamily {
  name: string;
  faces: readonly FontSetFace[];
}

/** Families a host adds, each with its faces; see `createFontSet`. */
export interface FontSet {
  families: readonly FontSetFamily[];
  /** Theme font keys the families stand for. */
  keys: Partial<Record<FontKey, string>>;
  /** A print of the families, faces, tables and keys, the same wherever it
   *  is made: what caches of measured text are keyed by. */
  id: string;
}

const FONT_KEY_NAMES: readonly FontKey[] = ['sans', 'serif', 'mono', 'rounded'];

/** The families `@drawsmith/core/fonts.css` declares, lower case: a set's
 *  faces under either name would join the bundled faces on a page. */
const BUNDLED_FAMILIES: readonly string[] = ['fustat', 'inter arabic'];

/** FNV-1a over UTF-16 code units, as 8 hex digits. */
function fnv(s: string, seed = 0x811c9dc5): string {
  let h = seed >>> 0;
  for (let i = 0; i < s.length; i++)
    h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
}

function list<T>(value: T | readonly T[] | undefined): T[] | undefined {
  if (value === undefined) return undefined;
  return Array.isArray(value) ? [...(value as T[])] : [value as T];
}

/**
 * Makes a font set from faces: groups them into families (names matched
 * without regard to case, as CSS does, and kept as first written), sorts
 * each family's faces, and checks what can be checked. Throws, saying why,
 * for a face with no table, two faces of one family with the same weight
 * and style, a URL or file list that does not match the tables, a key that
 * names no family of the set, or a bundled family's name (Fustat or Inter
 * Arabic).
 *
 *   const fonts = createFontSet({
 *     faces: [
 *       { face: BRAND_400, url: '/fonts/brand-400.woff2', file: 'fonts/brand-400.ttf' },
 *       { face: BRAND_700, url: '/fonts/brand-700.woff2', file: 'fonts/brand-700.ttf' },
 *     ],
 *     keys: { mono: 'Brand' },
 *   });
 */
export function createFontSet(input: FontSetInput): FontSet {
  const byName = new Map<string, { name: string; faces: FontSetFace[] }>();
  for (const { face, url, file } of input.faces) {
    const name = face.family.trim();
    if (!name) throw new Error('a face names no family');
    if (BUNDLED_FAMILIES.includes(name.toLowerCase()))
      throw new Error(
        `${name} is a bundled family; give a font of your own another name`
      );
    if (!face.tables.length)
      throw new Error(`the ${name} ${face.weight} face has no table`);
    const urls = list(url);
    const files = list(file);
    for (const [what, items] of [
      ['URLs', urls],
      ['files', files],
    ] as const)
      if (items && items.length !== face.tables.length)
        throw new Error(
          `the ${name} ${face.weight} face has ${face.tables.length} tables and ${items.length} ${what}`
        );
    let family = byName.get(name.toLowerCase());
    if (!family) {
      family = { name, faces: [] };
      byName.set(name.toLowerCase(), family);
    }
    if (
      family.faces.some(
        f => f.weight === face.weight && f.italic === !!face.italic
      )
    )
      throw new Error(
        `${name} has two ${face.weight}${face.italic ? ' italic' : ''} faces`
      );
    family.faces.push({
      weight: face.weight,
      italic: !!face.italic,
      tables: [...face.tables],
      ...(face.unicodeRange ? { unicodeRange: [...face.unicodeRange] } : {}),
      ...(urls ? { urls } : {}),
      ...(files ? { files } : {}),
    });
  }
  const families = [...byName.values()].map(f => ({
    name: f.name,
    faces: f.faces.sort(
      (a, b) => Number(a.italic) - Number(b.italic) || a.weight - b.weight
    ),
  }));
  const keys: Partial<Record<FontKey, string>> = {};
  for (const k of FONT_KEY_NAMES) {
    const wanted = input.keys?.[k];
    if (wanted === undefined) continue;
    const family = byName.get(wanted.trim().toLowerCase());
    if (!family)
      throw new Error(
        `the ${k} key names ${wanted}, which the set has no face of`
      );
    keys[k] = family.name;
  }
  return { families, keys, id: fontSetId(families, keys) };
}

function fontSetId(
  families: readonly FontSetFamily[],
  keys: Partial<Record<FontKey, string>>
): string {
  const text = JSON.stringify([
    families.map(f => [
      f.name,
      f.faces.map(x => [x.weight, x.italic, x.tables, x.unicodeRange ?? []]),
    ]),
    keys,
  ]);
  return `${fnv(text)}${fnv(text, 0x050c5d1f)}`;
}

/** The set without its font files, for sending to a page: a page measures
 *  and draws from the tables and URLs, and never reads a file. */
export function fontSetForPage(set: FontSet): FontSet {
  return {
    ...set,
    families: set.families.map(f => ({
      name: f.name,
      faces: f.faces.map(({ files: _files, ...rest }) => rest),
    })),
  };
}

/** A family and its faces, for an interface to list. */
export interface FontChoice {
  family: string;
  faces: { weight: number; italic: boolean }[];
  /** The theme keys the family stands for. */
  keys: FontKey[];
}

/** The families of a set and their faces, in the set's order, for a font
 *  picker. */
export function fontChoices(set: FontSet): FontChoice[] {
  return set.families.map(f => ({
    family: f.name,
    faces: f.faces.map(x => ({ weight: x.weight, italic: x.italic })),
    keys: FONT_KEY_NAMES.filter(k => set.keys[k] === f.name),
  }));
}

/** The names of the set's families, for an exporter's
 *  `families.available`. */
export function fontSetFamilies(set: FontSet): string[] {
  return set.families.map(f => f.name);
}

/** One font file of a set, for a PNG renderer. */
export interface FontSetFile {
  family: string;
  weight: number;
  italic: boolean;
  /** Bytes, or a path a server reads. */
  file: Uint8Array | string;
}

/** Every font file the set gives, for a PNG renderer to load. */
export function fontSetFiles(set: FontSet): FontSetFile[] {
  return set.families.flatMap(f =>
    f.faces.flatMap(x =>
      (x.files ?? []).map(file => ({
        family: f.name,
        weight: x.weight,
        italic: x.italic,
        file,
      }))
    )
  );
}

/** Whether the set has a family, matched without regard to case. */
export function findFamily(
  set: FontSet,
  name: string
): FontSetFamily | undefined {
  const wanted = name.trim().toLowerCase();
  return set.families.find(f => f.name.toLowerCase() === wanted);
}
