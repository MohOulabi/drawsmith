// Fustat as a host's own font, for the tests and the scripts, never part
// of an entry: faces built from `@fontsource-variable/fustat` (dev only)
// with the table builder, and static instances of each weight, which resvg
// needs to draw a weight other than the variable font's default. Fustat is
// also the bundled family, whose name a font set may not take, so these
// faces and files carry the package's own name, Fustat Variable.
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
  sfntTables,
  stackFaces,
  toSfnt,
  writeSfnt,
} from '@drawsmith/core/text/build';
import * as hb from 'harfbuzzjs';

const resolve = createRequire(import.meta.url).resolve;
const harfbuzz = hb as unknown as HarfBuzz;
const brotli = (d: Uint8Array): Uint8Array =>
  new Uint8Array(brotliDecompressSync(d));

/** The family the faces and files are named. */
export const FUSTAT_FAMILY = 'Fustat Variable';

/** A font with its family named `family` in a `name` table of its own
 *  (family, style, full and PostScript names, typographic family), so a
 *  renderer registers it under that name. */
export function renamed(sfnt: Uint8Array, family: string): Uint8Array {
  const records: [number, string][] = [
    [1, family],
    [2, 'Regular'],
    [4, family],
    [6, family.replace(/\s+/g, '')],
    [16, family],
  ];
  const strings = records.map(([, text]) => {
    const bytes = new Uint8Array(text.length * 2);
    for (let i = 0; i < text.length; i++) {
      bytes[2 * i] = text.charCodeAt(i) >> 8;
      bytes[2 * i + 1] = text.charCodeAt(i) & 0xff;
    }
    return bytes;
  });
  const head = 6 + 12 * records.length;
  const table = new Uint8Array(strings.reduce((n, b) => n + b.length, head));
  const v = new DataView(table.buffer);
  v.setUint16(2, records.length);
  v.setUint16(4, head);
  let at = 0;
  records.forEach(([id], i) => {
    const r = 6 + 12 * i;
    v.setUint16(r, 3); // Windows
    v.setUint16(r + 2, 1); // Unicode BMP
    v.setUint16(r + 4, 0x409); // English
    v.setUint16(r + 6, id);
    v.setUint16(r + 8, (strings[i] as Uint8Array).length);
    v.setUint16(r + 10, at);
    table.set(strings[i] as Uint8Array, head + at);
    at += (strings[i] as Uint8Array).length;
  });
  const tables = [...sfntTables(sfnt)].map(([tag, data]) => ({
    tag,
    data: tag === 'name' ? table : data.slice(),
  }));
  return writeSfnt(
    new DataView(sfnt.buffer, sfnt.byteOffset).getUint32(0),
    tables
  );
}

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
  return renamed(
    instanceFont(subsetter, toSfnt(fustatFile(subset).bytes, { brotli }), {
      wght: weight,
    }),
    FUSTAT_FAMILY
  );
}

/** The Fustat face at a weight, Latin then Arabic. */
export function fustatFace(weight: number): FaceData {
  return stackFaces(
    FUSTAT_SUBSETS.map(
      s =>
        buildFace(fustatFile(s.name).bytes, {
          harfbuzz,
          brotli,
          family: FUSTAT_FAMILY,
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
