// Makes the bundled font files from the source fonts (dev only).
//
//   bun scripts/text/build-fonts.ts          (from packages/core)
//   bun scripts/text/build-fonts.ts mono     the monospace set's files only
//
// Reads Fustat's variable font from fonts/.cache/src (sh
// scripts/text/fetch-fonts.sh) and the merged fonts/InterArabic-*.ttf
// (scripts/text/merge-fonts.py), and writes into fonts/:
//
//   Fustat-<Face>.ttf     Fustat's static instance at each weight the
//                         engine bundles, made with HarfBuzz's subsetter
//                         (instanceFont, as `drawsmith font add --instance`
//                         makes them): resvg draws a variable font at its
//                         default instance whatever weight is asked. Its
//                         'calt' and 'liga' lookups are left out: labels
//                         are drawn with both off, which the tables
//                         measure, and resvg cannot turn them off (it
//                         would join lam and hah, for one).
//   Fustat-<Face>.woff2   the same, for pages.
//   InterArabicFallback-<Face>.ttf and .woff2
//                         Inter Arabic cut to the code points the tables
//                         measure from it (what Fustat lacks: Greek,
//                         Cyrillic, some symbols), without its 'calt' and
//                         'liga' lookups either, for exports and pages.
//   Fustat-OFL.txt        Fustat's licence.
//   CascadiaMono-<Face>.ttf and .woff2
//                         the optional monospace font set's faces: the
//                         Latin, Latin Extended and Arabic files of
//                         @fontsource/cascadia-mono joined into one
//                         (scripts/text/lib/merge-slices.ts), cut to the
//                         characters the bundled face of the same weight
//                         measures, without 'calt' and 'liga' either.
//   CascadiaMono-OFL.txt  its licence.
//
// Then `bun run tables` builds the metric tables from these files.
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { brotliDecompressSync } from 'node:zlib';
import {
  type HbSubsetExports,
  instanceFont,
  toSfnt,
} from '../../src/text/build/index.ts';
import {
  DEFAULT_FACE_FILES,
  FONTS_DIR,
  fallbackCodePoints,
  MONO_FACE_FILES,
  MONO_FAMILY,
  MONO_SCRIPTS,
  measurable,
} from './lib/fonts.ts';
import { mergeSlices, nameFace } from './lib/merge-slices.ts';
import { toWoff2 } from './lib/woff2.ts';

const SRC = join(FONTS_DIR, '.cache', 'src');

/** The subsetter's exports this script calls beyond the instancer's. */
interface SubsetExports extends HbSubsetExports {
  hb_set_add(set: number, value: number): void;
  hb_set_del(set: number, value: number): void;
  hb_set_clear(set: number): void;
  hb_set_invert(set: number): void;
  hb_subset_input_unicode_set(input: number): number;
  hb_subset_input_set(input: number, which: number): number;
}
// hb_subset_sets_t
const LAYOUT_FEATURE_TAGS = 6;

const require = createRequire(import.meta.url);
const wasm = readFileSync(
  require.resolve('harfbuzzjs/dist/harfbuzz-subset.wasm')
);
const hb = (await WebAssembly.instantiate(wasm)).instance
  .exports as unknown as SubsetExports;

/** Features labels are drawn without (`font-feature-settings`). */
const OFF = ['calt', 'liga'];

const tag = (t: string): number =>
  ((t.charCodeAt(0) << 24) |
    (t.charCodeAt(1) << 16) |
    (t.charCodeAt(2) << 8) |
    t.charCodeAt(3)) >>>
  0;

/** The font cut to some code points (all it has when none are given),
 *  every layout feature kept but those in `drop`, so what it draws of them
 *  is what the whole file draws with those features off. */
function subsetFont(
  sfnt: Uint8Array,
  cps: readonly number[] | undefined,
  drop: readonly string[] = []
): Uint8Array {
  const at = hb.malloc(sfnt.length);
  new Uint8Array(hb.memory.buffer).set(sfnt, at);
  const blob = hb.hb_blob_create(at, sfnt.length, 2, 0, 0);
  const face = hb.hb_face_create(blob, 0);
  hb.hb_blob_destroy(blob);
  const input = hb.hb_subset_input_create_or_fail();
  try {
    if (!input) throw new Error('the subsetter could not start');
    if (cps) {
      const unicodes = hb.hb_subset_input_unicode_set(input);
      for (const cp of cps) hb.hb_set_add(unicodes, cp);
    } else hb.hb_subset_input_keep_everything(input);
    const features = hb.hb_subset_input_set(input, LAYOUT_FEATURE_TAGS);
    hb.hb_set_clear(features);
    hb.hb_set_invert(features);
    for (const t of drop) hb.hb_set_del(features, tag(t));
    const out = hb.hb_subset_or_fail(face, input);
    if (!out) throw new Error('the subsetter could not cut the font');
    const data = hb.hb_face_reference_blob(out);
    const start = hb.hb_blob_get_data(data, 0);
    const bytes = new Uint8Array(hb.memory.buffer)
      .subarray(start, start + hb.hb_blob_get_length(data))
      .slice();
    hb.hb_blob_destroy(data);
    hb.hb_face_destroy(out);
    return bytes;
  } finally {
    if (input) hb.hb_subset_input_destroy(input);
    hb.hb_face_destroy(face);
    hb.free(at);
  }
}

const write = (file: string, bytes: Uint8Array) => {
  writeFileSync(join(FONTS_DIR, file), bytes);
  console.log(`${file}: ${bytes.length} bytes`);
};
if (process.argv[2] !== 'mono') buildDefaultFiles();

function buildDefaultFiles(): void {
  const variable = new Uint8Array(
    readFileSync(join(SRC, 'Fustat-Variable.ttf'))
  );
  for (const f of DEFAULT_FACE_FILES) {
    const instance = subsetFont(
      instanceFont(hb, variable, { wght: f.weight }),
      undefined,
      OFF
    );
    write(f.file, instance);
    write(f.file.replace(/\.ttf$/, '.woff2'), toWoff2(instance));
  }
  // after the Fustat files, which the code points are worked out against
  for (const f of DEFAULT_FACE_FILES) {
    const cps = fallbackCodePoints(f);
    const whole = new Uint8Array(readFileSync(join(FONTS_DIR, f.fallback)));
    const cut = subsetFont(whole, cps, OFF);
    write(f.fallbackPage.replace(/\.woff2$/, '.ttf'), cut);
    write(f.fallbackPage, toWoff2(cut));
  }
  copyFileSync(join(SRC, 'Fustat-OFL.txt'), join(FONTS_DIR, 'Fustat-OFL.txt'));
}

// The optional monospace font set, after the Fustat files it is cut to.
const MONO = dirname(require.resolve('@fontsource/cascadia-mono/LICENSE'));
for (const f of MONO_FACE_FILES) {
  const slices = MONO_SCRIPTS.map(script =>
    toSfnt(
      new Uint8Array(
        readFileSync(
          join(
            MONO,
            'files',
            `cascadia-mono-${script}-${f.weight}-normal.woff2`
          )
        )
      ),
      { brotli: data => new Uint8Array(brotliDecompressSync(data)) }
    )
  );
  const cps = [...measurable(f.cutTo)].sort((a, b) => a - b);
  const cut = nameFace(
    subsetFont(mergeSlices(slices, cps), cps, OFF),
    MONO_FAMILY,
    f.face,
    f.weight === 700
  );
  write(f.file, cut);
  write(f.file.replace(/\.ttf$/, '.woff2'), toWoff2(cut));
}
// The package's licence file opens with its own name for the holder; the
// font's name table says Microsoft holds the copyright.
const licence = readFileSync(join(MONO, 'LICENSE'), 'utf8').replace(
  /^.*\n/,
  'Copyright 2021 Microsoft Corporation (https://github.com/microsoft/cascadia-code)\n'
);
writeFileSync(join(FONTS_DIR, 'CascadiaMono-OFL.txt'), licence);
