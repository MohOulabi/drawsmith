// Makes the default family's font files from the source fonts (dev only).
//
//   bun scripts/text/build-fonts.ts          (from packages/core)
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
//
// Then `bun run tables` builds the metric tables from these files.
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import {
  type HbSubsetExports,
  instanceFont,
} from '../../src/text/build/index.ts';
import {
  DEFAULT_FACE_FILES,
  FONTS_DIR,
  fallbackCodePoints,
} from './lib/fonts.ts';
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

const wasm = readFileSync(
  createRequire(import.meta.url).resolve('harfbuzzjs/dist/harfbuzz-subset.wasm')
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

const variable = new Uint8Array(readFileSync(join(SRC, 'Fustat-Variable.ttf')));
const write = (file: string, bytes: Uint8Array) => {
  writeFileSync(join(FONTS_DIR, file), bytes);
  console.log(`${file}: ${bytes.length} bytes`);
};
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
