// Building a face's metric tables from a font file, for a font of the
// host's own: the code the repository's own faces are built with, which
// `drawsmith font add` runs. HarfBuzz is the caller's (`harfbuzzjs`), and so
// are zlib and Brotli for WOFF files, so this imports nothing.
import {
  LIGATURE_BASE,
  SCRIPT_ARABIC,
  SCRIPT_CYRILLIC,
  SCRIPT_GREEK,
  SCRIPT_LATIN,
  SCRIPT_OTHER,
} from '../format';
import type { FaceData } from '../types';
import { tableValues, toVlq } from './encode';
import type { HarfBuzz } from './hb';
import {
  embeddingPermission,
  type FontAxis,
  type FontFileFormat,
  type FontInfo,
  fontFileFormat,
  readFontInfo,
  toSfnt,
  type Unpackers,
} from './sfnt';
import { buildTable, COVERAGE, type CodeRange } from './table';

export { compressKerning, tableValues, toLeb128, toVlq } from './encode';
export {
  createShaper,
  type HarfBuzz,
  type HbBuffer,
  type HbFace,
  type HbFont,
  type HbHandle,
  loadShapingFont,
  type Shaper,
  type ShapingFont,
  scriptOf,
  scriptRuns,
} from './hb';
export { type HbSubsetExports, instanceFont } from './instance';
export {
  embeddingPermission,
  type FontAxis,
  type FontFileFormat,
  type FontInfo,
  fontFileFormat,
  readFontInfo,
  sfntTables,
  toSfnt,
  type Unpackers,
  woff2ToSfnt,
  woffToSfnt,
  writeSfnt,
} from './sfnt';
export {
  type BuildTableOptions,
  type BuiltTable,
  buildTable,
  COVERAGE,
  type CodeRange,
} from './table';

/** Options for `buildFace`. */
export interface BuildFaceOptions extends Unpackers {
  /** The `harfbuzzjs` module. */
  harfbuzz: HarfBuzz;
  /** The family name. Absent: the font's own (its `name` table). */
  family?: string;
  /** The CSS weight. For a variable font with a `wght` axis, the instance
   *  measured. Absent: the font's own (`OS/2`), or the axis default. */
  weight?: number;
  /** Whether the face is italic. Absent: the font's own. */
  italic?: boolean;
  /** Only these code points are measured from this file, as the page's
   *  `unicode-range` lets it draw only those: a CSS `unicode-range` value
   *  (`U+0000-00FF, U+0131`) or ranges. Absent: all the file has. */
  unicodeRange?: string | readonly CodeRange[];
  /** Build even when the font's embedding bits forbid embedding it. */
  allowRestricted?: boolean;
}

/** What went into a face, for a person to read. */
export interface FaceReport {
  /** What the font says about itself. */
  info: FontInfo;
  /** What the file is. */
  format: FontFileFormat;
  /** What the embedding bits allow, in words. */
  permission: string;
  /** Characters measured from the table, by script. */
  scripts: {
    latin: number;
    greek: number;
    cyrillic: number;
    arabic: number;
    other: number;
  };
  /** Code points the font has that no table can measure (outside what the
   *  measurer shapes: Hebrew, Indic, CJK, emoji and so on), counted; they
   *  are estimated when measured. */
  notCovered: number;
  /** The variation instance measured, by axis; empty for a static font. */
  instance: Record<string, number>;
  /** Axes of a variable font held at their default, which a page drawing
   *  another value of would draw differently from the measure. */
  heldAxes: FontAxis[];
  /** Characters in the table string. */
  tableLength: number;
}

/** A face built from one font file, with what went into it. */
export interface BuiltFace {
  face: FaceData;
  report: FaceReport;
}

/** Thrown when a face cannot be built; `message` says why. */
export class FontBuildError extends Error {
  /** `restricted`: the font forbids embedding; `unreadable`: the file is
   *  not a font this reads; `bad-option`: an option does not fit it. */
  readonly code: 'restricted' | 'unreadable' | 'bad-option';
  constructor(code: FontBuildError['code'], message: string) {
    super(message);
    this.name = 'FontBuildError';
    this.code = code;
  }
}

/** A CSS `unicode-range` value as ranges: `U+0000-00FF, U+0131, U+04??`. */
export function parseUnicodeRange(value: string): CodeRange[] {
  const out: CodeRange[] = [];
  for (const part of value.split(',')) {
    const p = part.trim();
    if (!p) continue;
    const m = /^u\+([0-9a-f?]{1,6})(?:-([0-9a-f]{1,6}))?$/i.exec(p);
    if (!m) throw new FontBuildError('bad-option', `bad unicode-range "${p}"`);
    const a = m[1] as string;
    if (a.includes('?'))
      out.push([
        Number.parseInt(a.replace(/\?/g, '0'), 16),
        Number.parseInt(a.replace(/\?/g, 'f'), 16),
      ]);
    else out.push([Number.parseInt(a, 16), Number.parseInt(m[2] ?? a, 16)]);
  }
  return out;
}

/** The code points of sorted numbers as a CSS `unicode-range` value. */
export function unicodeRangeOf(cps: Iterable<number>): string {
  const sorted = [...new Set(cps)].sort((a, b) => a - b);
  const parts: string[] = [];
  const hex = (n: number) => n.toString(16).toUpperCase().padStart(4, '0');
  for (let i = 0; i < sorted.length; ) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === (sorted[j] as number) + 1)
      j++;
    const a = sorted[i] as number;
    const b = sorted[j] as number;
    parts.push(a === b ? `U+${hex(a)}` : `U+${hex(a)}-${hex(b)}`);
    i = j + 1;
  }
  return parts.join(',');
}

/**
 * Builds the metric table of a font file: TrueType, OpenType, WOFF (with
 * `inflate`) or WOFF 2.0 (with `brotli`). The family, weight and style are
 * the font's own unless given. A variable font is measured at one
 * instance: `weight` sets its `wght` axis, and every other axis stays at
 * its default. Throws a `FontBuildError` for a file it cannot read, and for
 * a font whose embedding bits forbid embedding, unless `allowRestricted`.
 */
export function buildFace(
  bytes: Uint8Array,
  options: BuildFaceOptions
): BuiltFace {
  const format = fontFileFormat(bytes);
  if (!format)
    throw new FontBuildError(
      'unreadable',
      'not a TrueType, OpenType, WOFF or WOFF 2.0 font'
    );
  let sfnt: Uint8Array;
  try {
    sfnt = toSfnt(bytes, options);
  } catch (error) {
    throw new FontBuildError(
      'unreadable',
      error instanceof Error ? error.message : String(error)
    );
  }
  const info = readFontInfo(sfnt);
  const permission = embeddingPermission(info.fsType);
  if (!permission.allowed && !options.allowRestricted)
    throw new FontBuildError(
      'restricted',
      `the font does not allow embedding (${permission.says})`
    );
  const wght = info.axes.find(a => a.tag === 'wght');
  const instance: Record<string, number> = {};
  let weight = options.weight ?? info.weight;
  if (wght) {
    weight = options.weight ?? wght.default;
    if (weight < wght.min || weight > wght.max)
      throw new FontBuildError(
        'bad-option',
        `weight ${weight} is outside the font's range, ${wght.min} to ${wght.max}`
      );
    instance.wght = weight;
  }
  for (const a of info.axes) if (a.tag !== 'wght') instance[a.tag] = a.default;
  const family = options.family ?? info.family;
  if (!family)
    throw new FontBuildError(
      'bad-option',
      'the font names no family; give one'
    );
  const ranges =
    typeof options.unicodeRange === 'string'
      ? parseUnicodeRange(options.unicodeRange)
      : options.unicodeRange;
  const { table } = buildTable(options.harfbuzz, sfnt, {
    ...(wght ? { variations: { wght: weight } } : {}),
    ...(ranges ? { ranges } : {}),
  });
  const data = toVlq(tableValues(table));
  const scripts = { latin: 0, greek: 0, cyrillic: 0, arabic: 0, other: 0 };
  const real: number[] = [];
  for (let i = 0; i < table.cps.length; i++) {
    const cp = table.cps[i] as number;
    if (cp >= LIGATURE_BASE) continue;
    real.push(cp);
    const s = (table.kind[i] as number) & 7;
    if (s === SCRIPT_LATIN) scripts.latin++;
    else if (s === SCRIPT_GREEK) scripts.greek++;
    else if (s === SCRIPT_CYRILLIC) scripts.cyrillic++;
    else if (s === SCRIPT_ARABIC) scripts.arabic++;
    else if (s === SCRIPT_OTHER) scripts.other++;
  }
  // what the font maps that the measurer cannot shape
  const cmap = new Set(
    new options.harfbuzz.Face(new options.harfbuzz.Blob(sfnt)).collectUnicodes()
  );
  let notCovered = 0;
  for (const cp of cmap)
    if (cp > 0x20 && !COVERAGE.some(([a, b]) => cp >= a && cp <= b))
      notCovered++;
  return {
    face: {
      family,
      weight,
      italic: options.italic ?? info.italic,
      tables: [data],
      unicodeRange: [unicodeRangeOf(real)],
    },
    report: {
      info,
      format,
      permission: permission.says,
      scripts,
      notCovered,
      instance,
      heldAxes: info.axes.filter(a => a.tag !== 'wght'),
      tableLength: data.length,
    },
  };
}

/** One face from several built from files of one face (a font split into
 *  subsets, each with its own `unicode-range`): their tables in order, so
 *  the first that has a character measures it, as the page draws it. */
export function stackFaces(faces: readonly FaceData[]): FaceData {
  const first = faces[0];
  if (!first) throw new FontBuildError('bad-option', 'no faces to stack');
  for (const f of faces)
    if (
      f.family !== first.family ||
      f.weight !== first.weight ||
      f.italic !== first.italic
    )
      throw new FontBuildError(
        'bad-option',
        `files of one face disagree: ${first.family} ${first.weight}${first.italic ? ' italic' : ''} and ${f.family} ${f.weight}${f.italic ? ' italic' : ''}`
      );
  return {
    family: first.family,
    weight: first.weight,
    italic: first.italic,
    tables: faces.flatMap(f => f.tables),
    unicodeRange: faces.flatMap(f => f.unicodeRange ?? []),
  };
}

/** How `faceModule` writes a face. */
export interface FaceModuleOptions {
  /** `ts` (a typed module), `js` (an ES module) or `json`. */
  format: 'ts' | 'js' | 'json';
  /** The exported constant. Absent: from the family, weight and style,
   *  `BRAND_SANS_700_ITALIC`. */
  constant?: string;
  /** A line saying where the face came from, written as a comment. */
  source?: string;
}

/** The name a face's constant gets: `FUSTAT_400`, `BRAND_SANS_700_ITALIC`. */
export function faceConstant(face: FaceData): string {
  const name = face.family
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase();
  const base = /^[A-Z]/.test(name) ? name : `FONT_${name}`;
  return `${base}_${face.weight}${face.italic ? '_ITALIC' : ''}`;
}

/** A face as the text of a module (or JSON) a host imports into its font
 *  set. */
export function faceModule(face: FaceData, options: FaceModuleOptions): string {
  const value = {
    family: face.family,
    weight: face.weight,
    italic: face.italic,
    tables: face.tables,
    ...(face.unicodeRange ? { unicodeRange: face.unicodeRange } : {}),
  };
  if (options.format === 'json') return `${JSON.stringify(value, null, 2)}\n`;
  const constant = options.constant ?? faceConstant(face);
  const lines = [
    '// Generated by drawsmith font add. Do not edit.',
    ...(options.source ? [`// ${options.source}`] : []),
  ];
  const body = JSON.stringify(value, null, 2).replace(/"([a-zA-Z]+)":/g, '$1:');
  if (options.format === 'ts')
    return `${lines.join('\n')}\nimport type { FaceData } from '@drawsmith/core/text';\n\nexport const ${constant}: FaceData = ${body};\n`;
  return `${lines.join('\n')}\n/** @type {import('@drawsmith/core/text').FaceData} */\nexport const ${constant} = ${body};\n`;
}
