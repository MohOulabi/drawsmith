/* Building a host's font into a module its font set imports: the metric
   tables, from the same builder the bundled faces are built with
   (@drawsmith/core/text/build), and, for a variable font, a static
   instance a PNG renderer can draw. HarfBuzz comes from harfbuzzjs, an
   optional peer of the command line, loaded only here. */

import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { brotliDecompressSync, gzipSync, inflateSync } from 'node:zlib';
import type { FaceData } from '@drawsmith/core/text';
import type {
  FaceReport,
  HarfBuzz,
  HbSubsetExports,
} from '@drawsmith/core/text/build';

/** One font file to build from. */
export interface FontInput {
  /** TrueType, OpenType, WOFF or WOFF 2.0 bytes. */
  bytes: Uint8Array;
  /** What to call it in messages: its path, usually. */
  name: string;
  /** The characters to measure from it, as a CSS `unicode-range`, for a
   *  file that is one subset of a face. Absent: all it has. */
  unicodeRange?: string;
}

/** Options for `buildFontModule`. */
export interface BuildFontOptions {
  /** The family. Absent: the font's own. */
  family?: string;
  /** The weight; for a variable font, the instance built. Absent: the
   *  font's own, or its default instance. */
  weight?: number;
  /** Whether the face is italic. Absent: the font's own. */
  italic?: boolean;
  /** How the module is written. `js` is an ES module, named `.mjs` so
   *  Node reads it as one in a project without `"type": "module"`.
   *  Absent: `ts`. */
  format?: 'ts' | 'js' | 'json';
  /** The exported constant. Absent: from the family, weight and style. */
  constant?: string;
  /** Build even when a font's embedding bits forbid embedding it. */
  allowRestricted?: boolean;
  /** Also make a static TrueType instance of each file, for PNG export:
   *  needed for a variable font, whose default instance is all a PNG
   *  renderer draws. */
  instance?: boolean;
}

/** A face built from font files. */
export interface BuiltFontModule {
  face: FaceData;
  /** The module (or JSON) text. */
  module: string;
  /** A file name for it: `fustat-700.ts`, `brand-sans-400-italic.json`,
   *  and `.mjs` for `js`. */
  fileName: string;
  /** What went into each file's table. */
  reports: FaceReport[];
  /** The module's gzipped size in bytes, what a page pays to load it. */
  gzipBytes: number;
  /** Static TrueType instances, one per file, when asked for. */
  instances?: Uint8Array[];
}

/** Thrown when harfbuzzjs is not installed. */
export class MissingHarfBuzz extends Error {
  override readonly name: string = 'MissingHarfBuzz';
}

let harfbuzz: Promise<HarfBuzz> | undefined;

/** The harfbuzzjs module, loaded once. */
async function loadHarfBuzz(): Promise<HarfBuzz> {
  harfbuzz ??= import('harfbuzzjs').then(
    m => m as unknown as HarfBuzz,
    () => {
      harfbuzz = undefined;
      throw new MissingHarfBuzz(
        'font add needs harfbuzzjs, which builds the tables: install it beside @drawsmith/cli (npm install harfbuzzjs)'
      );
    }
  );
  return harfbuzz;
}

let subsetter: Promise<HbSubsetExports> | undefined;

/** HarfBuzz's subsetter, from the wasm file harfbuzzjs ships. */
async function loadSubsetter(): Promise<HbSubsetExports> {
  subsetter ??= (async () => {
    await loadHarfBuzz();
    const path = createRequire(import.meta.url).resolve(
      'harfbuzzjs/dist/harfbuzz-subset.wasm'
    );
    // Node's own WebAssembly, which its types for Node 22 leave out
    const wasm = (
      globalThis as unknown as {
        WebAssembly: {
          instantiate(
            bytes: Uint8Array
          ): Promise<{ instance: { exports: unknown } }>;
        };
      }
    ).WebAssembly;
    const made = await wasm.instantiate(await readFile(path));
    return made.instance.exports as HbSubsetExports;
  })();
  return subsetter;
}

function kebab(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
}

/**
 * Builds a face from font files (one, or several files of one face split
 * by script, in the order the face reads them) and writes it as a module
 * a host imports into its font set. Throws `MissingHarfBuzz` when
 * harfbuzzjs is not installed, and the builder's `FontBuildError` for a
 * file it cannot read, a font that forbids embedding (unless
 * `allowRestricted`) or files that disagree on their face.
 *
 *   const built = await buildFontModule(
 *     [{ bytes: await readFile('Brand-Bold.ttf'), name: 'Brand-Bold.ttf' }],
 *     { format: 'js' }
 *   );
 *   await writeFile(built.fileName, built.module);
 */
export async function buildFontModule(
  inputs: readonly FontInput[],
  options: BuildFontOptions = {}
): Promise<BuiltFontModule> {
  const hb = await loadHarfBuzz();
  const build = await import('@drawsmith/core/text/build');
  const unpack = {
    inflate: (d: Uint8Array) => new Uint8Array(inflateSync(d)),
    brotli: (d: Uint8Array) => new Uint8Array(brotliDecompressSync(d)),
  };
  const built = inputs.map(input =>
    build.buildFace(input.bytes, {
      harfbuzz: hb,
      ...unpack,
      ...(options.family !== undefined ? { family: options.family } : {}),
      ...(options.weight !== undefined ? { weight: options.weight } : {}),
      ...(options.italic !== undefined ? { italic: options.italic } : {}),
      ...(input.unicodeRange ? { unicodeRange: input.unicodeRange } : {}),
      ...(options.allowRestricted ? { allowRestricted: true } : {}),
    })
  );
  const face = build.stackFaces(built.map(b => b.face));
  const format = options.format ?? 'ts';
  const module = build.faceModule(face, {
    format,
    ...(options.constant ? { constant: options.constant } : {}),
    source: `From ${inputs.map(i => i.name.split(/[\\/]/).pop()).join(', ')}.`,
  });
  const out: BuiltFontModule = {
    face,
    module,
    fileName: `${kebab(face.family)}-${face.weight}${face.italic ? '-italic' : ''}.${format === 'js' ? 'mjs' : format}`,
    reports: built.map(b => b.report),
    gzipBytes: gzipSync(module, { level: 9 }).length,
  };
  if (options.instance) {
    const sub = await loadSubsetter();
    out.instances = inputs.map((input, i) => {
      const sfnt = build.toSfnt(input.bytes, unpack);
      const axes = built[i]?.report.instance ?? {};
      return Object.keys(axes).length
        ? build.instanceFont(sub, sfnt, axes)
        : sfnt;
    });
  }
  return out;
}
