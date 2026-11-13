// Fustat as a host's own font, for the tests only, never part of an entry:
// faces built from `@fontsource-variable/fustat` (dev only) with the table
// builder, as `drawsmith font add` builds them. Fustat is also the bundled
// family, whose name a font set may not take, so these faces carry the
// package's own name, Fustat Variable.
import { createFontSet, type FontSet } from '@drawsmith/core/font-set';
import type { FaceData } from '@drawsmith/core/text';
import {
  buildFace,
  type HarfBuzz,
  stackFaces,
} from '@drawsmith/core/text/build';
import * as hb from 'harfbuzzjs';

// The package compiles without Node's types: Node is reached through
// dynamic imports typed with just the calls made.
const FS: string = 'node:fs';
const ZLIB: string = 'node:zlib';
const MODULE: string = 'node:module';
const { readFileSync } = (await import(FS)) as {
  readFileSync(path: string): Uint8Array;
};
const { brotliDecompressSync } = (await import(ZLIB)) as {
  brotliDecompressSync(data: Uint8Array): Uint8Array;
};
const { createRequire } = (await import(MODULE)) as {
  createRequire(from: string): { resolve(id: string): string };
};
const resolve = createRequire(import.meta.url).resolve;

const SUBSETS: readonly [string, string][] = [
  [
    'latin',
    'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD',
  ],
  [
    'arabic',
    'U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC',
  ],
];

/** The family the faces are named. */
export const FUSTAT_FAMILY = 'Fustat Variable';

/** The Fustat face at a weight, Latin then Arabic. */
export function fustatFace(weight: number): FaceData {
  return stackFaces(
    SUBSETS.map(
      ([name, range]) =>
        buildFace(
          new Uint8Array(
            readFileSync(
              resolve(
                `@fontsource-variable/fustat/files/fustat-${name}-wght-normal.woff2`
              )
            )
          ),
          {
            harfbuzz: hb as unknown as HarfBuzz,
            brotli: d => new Uint8Array(brotliDecompressSync(d)),
            family: FUSTAT_FAMILY,
            weight,
            unicodeRange: range,
          }
        ).face
    )
  );
}

/** Fustat at 400 and 700. */
export function fustatSet(
  keys: Parameters<typeof createFontSet>[0]['keys'] = {}
): FontSet {
  return createFontSet({
    faces: [{ face: fustatFace(400) }, { face: fustatFace(700) }],
    keys,
  });
}
