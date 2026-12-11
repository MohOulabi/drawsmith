// The font files the default faces are built from and drawn with.
//
// The default family is Fustat, which has Latin, Latin Extended and Arabic.
// What it lacks of Greek, Cyrillic and the symbols (arrows, maths,
// superscripts, punctuation) comes from Inter Arabic, the merged Inter and
// Noto Sans Arabic files, as a second table in each face: the page draws it
// as a second family after Fustat in the stack, each file limited by
// `unicode-range`. Latin and Arabic letters Fustat lacks are not taken from
// Inter: a word set in two designs reads badly, and their kerning would
// double the table.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COVERAGE } from '../../../src/text/build/index.ts';
import { HB, loadHbFont, type StackedFont } from './hb.ts';

export const FONTS_DIR: string = fileURLToPath(
  new URL('../../../fonts', import.meta.url)
);
/** The default family, which labels are measured and drawn in. */
export const FAMILY = 'Fustat';
/** The family after it in the stack, for what Fustat has no glyph for. */
export const FALLBACK_FAMILY = 'Inter Arabic';

/** One default face: its Fustat file and the Inter Arabic file behind it. */
export interface DefaultFaceFiles {
  /** The style's name in file names: `Regular`, `Bold`. */
  face: string;
  weight: number;
  /** Fustat's static instance at the weight. */
  file: string;
  /** The merged Inter Arabic file of the same weight. */
  fallback: string;
  /** Inter Arabic cut to what Fustat lacks, for pages. */
  fallbackPage: string;
}

/** The four default faces. Fustat has no italic: an italic label is the
 *  upright face slanted by the renderer, which keeps its advances. */
export const DEFAULT_FACE_FILES: DefaultFaceFiles[] = [
  ['Regular', 400],
  ['Medium', 500],
  ['SemiBold', 600],
  ['Bold', 700],
].map(([face, weight]) => ({
  face: face as string,
  weight: weight as number,
  file: `Fustat-${face}.ttf`,
  fallback: `InterArabic-${face}.ttf`,
  fallbackPage: `InterArabicFallback-${face}.woff2`,
}));

/** The default faces as file, CSS weight and italic, for the checks that
 *  read the Fustat file of each face. */
export const FACE_FILES: [string, number, boolean][] = DEFAULT_FACE_FILES.map(
  f => [f.file, f.weight, false]
);

/** The code points of a file in fonts/ that the table builder measures. */
export function measurable(file: string): Set<number> {
  const face = new HB.Face(new HB.Blob(readFileSync(join(FONTS_DIR, file))));
  return new Set(
    face
      .collectUnicodes()
      .filter(cp => COVERAGE.some(([a, b]) => cp >= a && cp <= b))
  );
}

const LETTER = /[\p{L}\p{M}]/u;

/** Greek and Cyrillic, with Greek Extended. */
function greekOrCyrillic(cp: number): boolean {
  return (cp >= 0x370 && cp <= 0x52f) || (cp >= 0x1f00 && cp <= 0x1fff);
}

/** The code points the tables measure from the fallback file: those the
 *  table builder covers that the fallback has and Fustat does not, of
 *  Greek, Cyrillic and every character that is not a letter or a mark. */
export function fallbackCodePoints(f: DefaultFaceFiles): number[] {
  const main = measurable(f.file);
  return [...measurable(f.fallback)]
    .filter(
      cp =>
        !main.has(cp) &&
        (greekOrCyrillic(cp) || !LETTER.test(String.fromCodePoint(cp)))
    )
    .sort((a, b) => a - b);
}

/** Sorted code points as ranges. */
export function rangesOf(cps: readonly number[]): [number, number][] {
  const out: [number, number][] = [];
  for (const cp of cps) {
    const last = out[out.length - 1];
    if (last && last[1] === cp - 1) last[1] = cp;
    else out.push([cp, cp]);
  }
  return out;
}

/** A default face as HarfBuzz shapes it: Fustat, then Inter Arabic for the
 *  code points its table measures. */
export function defaultFaceFonts(f: DefaultFaceFiles): StackedFont[] {
  return [
    { font: loadHbFont(join(FONTS_DIR, f.file)) },
    {
      font: loadHbFont(join(FONTS_DIR, f.fallback)),
      ranges: rangesOf(fallbackCodePoints(f)),
    },
  ];
}

/** One face of the optional monospace font set: Cascadia Mono, whose npm
 *  package splits each face into one file per script. The Latin, Latin
 *  Extended and Arabic files are joined into one, cut to what the bundled
 *  face of the same weight measures. */
export interface MonoFaceFiles {
  /** The style's name in file names: `Regular`, `Bold`. */
  face: string;
  weight: number;
  /** The joined, cut file (`.woff2` beside it for pages). */
  file: string;
  /** The bundled face whose measured characters it is cut to. */
  cutTo: string;
}

/** The family of the optional monospace font set. */
export const MONO_FAMILY = 'Cascadia Mono';

/** The package's files of one face that are joined, in the order their
 *  characters are taken. */
export const MONO_SCRIPTS: readonly string[] = ['latin', 'latin-ext', 'arabic'];

/** The four faces of the optional monospace font set. */
export const MONO_FACE_FILES: MonoFaceFiles[] = [
  ['Regular', 400],
  ['Medium', 500],
  ['SemiBold', 600],
  ['Bold', 700],
].map(([face, weight]) => ({
  face: face as string,
  weight: weight as number,
  file: `CascadiaMono-${face}.ttf`,
  cutTo: `Fustat-${face}.ttf`,
}));
