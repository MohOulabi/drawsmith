// Fustat for the tests and the scripts, never part of an entry: faces
// built from `@fontsource-variable/fustat` (dev only) with the table
// builder, and static instances of each weight, which resvg needs to draw
// a weight other than the variable font's default.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { brotliDecompressSync } from 'node:zlib';
import { createFontSet, type FontSet } from '@drawsmith/core/font-set';
import type { FaceData } from '@drawsmith/core/text';
import {
  buildFace,
  type HarfBuzz,
  type HbSubsetExports,
  instanceFont,
  stackFaces,
  toSfnt,
} from '@drawsmith/core/text/build';
import * as hb from 'harfbuzzjs';

const resolve = createRequire(import.meta.url).resolve;
const harfbuzz = hb as unknown as HarfBuzz;
const brotli = (d: Uint8Array): Uint8Array =>
  new Uint8Array(brotliDecompressSync(d));

/** Fustat's script subsets in the order a face reads them, with the
 *  `unicode-range` the package's stylesheet gives each. */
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

/** A subset's WOFF 2.0 file and its path. */
export function fustatFile(subset: string): {
  path: string;
  bytes: Uint8Array;
} {
  const path = resolve(
    `@fontsource-variable/fustat/files/fustat-${subset}-wght-normal.woff2`
  );
  return { path, bytes: new Uint8Array(readFileSync(path)) };
}

let subsetter: HbSubsetExports | undefined;

/** A subset as a static TrueType instance at a weight. */
export async function fustatInstance(
  subset: string,
  weight: number
): Promise<Uint8Array> {
  if (!subsetter) {
    // the export package's types leave out the DOM, where WebAssembly is
    const wasm = (
      globalThis as unknown as {
        WebAssembly: {
          instantiate(bytes: Uint8Array): Promise<{
            instance: { exports: unknown };
          }>;
        };
      }
    ).WebAssembly;
    const made = await wasm.instantiate(
      readFileSync(resolve('harfbuzzjs/dist/harfbuzz-subset.wasm'))
    );
    subsetter = made.instance.exports as HbSubsetExports;
  }
  return instanceFont(subsetter, toSfnt(fustatFile(subset).bytes, { brotli }), {
    wght: weight,
  });
}

/** The Fustat face at a weight, Latin then Arabic. */
export function fustatFace(weight: number): FaceData {
  return stackFaces(
    FUSTAT_SUBSETS.map(
      s =>
        buildFace(fustatFile(s.name).bytes, {
          harfbuzz,
          brotli,
          weight,
          unicodeRange: s.range,
        }).face
    )
  );
}

/**
 * A font set of Fustat at 400 and 700. `files`: `latin` gives each face
 * its Latin instance only, `all` its Latin and Arabic instances, `none`
 * no file. URLs name the package's WOFF 2.0 files.
 */
export async function fustatSet(
  files: 'latin' | 'all' | 'none',
  keys: Parameters<typeof createFontSet>[0]['keys'] = {}
): Promise<FontSet> {
  const faces = [];
  for (const weight of [400, 700]) {
    const face = fustatFace(weight);
    const take =
      files === 'none'
        ? []
        : files === 'latin'
          ? ['latin']
          : ['latin', 'arabic'];
    const instances = await Promise.all(
      take.map(s => fustatInstance(s, weight))
    );
    faces.push({
      face:
        files === 'latin'
          ? {
              ...face,
              tables: face.tables.slice(0, 1),
              unicodeRange: face.unicodeRange?.slice(0, 1) ?? [],
            }
          : face,
      ...(files === 'none' ? {} : { file: instances }),
    });
  }
  return createFontSet({ faces, keys });
}
