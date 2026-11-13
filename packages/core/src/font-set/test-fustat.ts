/**
 * Fustat as a host's own font, for tests only (nothing in an entry imports
 * this): an open-licence design with Latin and Arabic in one family, from
 * the dev dependency `@fontsource-variable/fustat`, which ships it as
 * variable WOFF 2.0 files split by script with a `unicode-range` each. It
 * is also the bundled family, whose name a font set may not take, so these
 * faces carry the package's own name, Fustat Variable. Faces are built here with
 * the table builder, as `drawsmith font add` builds them, and HarfBuzz
 * measures the same files for comparison, splitting text by file as a page
 * does by `unicode-range`. Node is reached through dynamic imports, since
 * core compiles without Node's types.
 */

import {
  buildFace,
  type HarfBuzz,
  loadShapingFont,
  parseUnicodeRange,
  type ShapingFont,
  scriptRuns,
  stackFaces,
  toSfnt,
} from '../text/build';
import { createShaper } from '../text/build/hb';
import type { FaceData } from '../text/types';

interface NodeFs {
  readFileSync(path: string): Uint8Array;
}
interface NodeZlib {
  brotliDecompressSync(data: Uint8Array): Uint8Array;
}
interface NodeModule {
  createRequire(from: string): { resolve(id: string): string };
}

const FS: string = 'node:fs';
const ZLIB: string = 'node:zlib';
const MODULE: string = 'node:module';
const HB: string = 'harfbuzzjs';

const fs = (await import(FS)) as NodeFs;
const zlib = (await import(ZLIB)) as NodeZlib;
const nodeModule = (await import(MODULE)) as NodeModule;

/** The `harfbuzzjs` module. */
export const harfbuzz: HarfBuzz = (await import(HB)) as unknown as HarfBuzz;

const resolve = nodeModule.createRequire(
  (import.meta as unknown as { url: string }).url
).resolve;

/** The family the faces are named. */
export const FUSTAT_FAMILY = 'Fustat Variable';

/** The script subsets, in the order the measurer reads them, with the
 *  `unicode-range` the package's own stylesheet gives each. */
export const FUSTAT_SUBSETS: readonly { name: string; range: string }[] = [
  {
    name: 'latin',
    range:
      'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD',
  },
  {
    name: 'arabic',
    range:
      'U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC',
  },
];

/** A Fustat subset's WOFF 2.0 file. */
export function fustatFile(subset: string): Uint8Array {
  return new Uint8Array(
    fs.readFileSync(
      resolve(
        `@fontsource-variable/fustat/files/fustat-${subset}-wght-normal.woff2`
      )
    )
  );
}

const brotli = (d: Uint8Array): Uint8Array =>
  new Uint8Array(zlib.brotliDecompressSync(d));

/** A subset as TrueType. */
export function fustatSfnt(subset: string): Uint8Array {
  return toSfnt(fustatFile(subset), { brotli });
}

const faces = new Map<number, FaceData>();

/** The Fustat face at a weight, Latin then Arabic, built once. */
export function fustatFace(weight: number): FaceData {
  let face = faces.get(weight);
  if (!face) {
    face = stackFaces(
      FUSTAT_SUBSETS.map(
        s =>
          buildFace(fustatFile(s.name), {
            harfbuzz,
            brotli,
            family: FUSTAT_FAMILY,
            weight,
            unicodeRange: s.range,
          }).face
      )
    );
    faces.set(weight, face);
  }
  return face;
}

/** HarfBuzz's width of a line in Fustat at a weight, in font units: the
 *  line split into runs by the first subset whose range and font have
 *  each character, as a page picks a file, then by script. */
const shaping = new Map<
  number,
  { ranges: ReturnType<typeof parseUnicodeRange>; font: ShapingFont }[]
>();

export function fustatUnits(text: string, weight: number): number {
  let fonts = shaping.get(weight);
  if (!fonts) {
    fonts = FUSTAT_SUBSETS.map(s => ({
      ranges: parseUnicodeRange(s.range),
      font: loadShapingFont(harfbuzz, fustatSfnt(s.name), { wght: weight }),
    }));
    shaping.set(weight, fonts);
  }
  const list = fonts;
  const pick = (cp: number): number =>
    list.findIndex(
      f => f.font.cmap.has(cp) && f.ranges.some(([a, b]) => cp >= a && cp <= b)
    );
  let units = 0;
  let run = '';
  let runFont = -2;
  const flush = () => {
    if (!run) return;
    const f = list[runFont]?.font as ShapingFont;
    const shaper = createShaper(harfbuzz, f);
    for (const r of scriptRuns(run)) units += shaper.units(r.cps, r.script);
    run = '';
  };
  for (const ch of text.normalize('NFC')) {
    const i = pick(ch.codePointAt(0) as number);
    if (i !== runFont) {
      flush();
      runFont = i;
    }
    run += ch;
  }
  flush();
  return units;
}
