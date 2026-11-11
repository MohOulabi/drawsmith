// Checks the merged fonts against the original Inter and Noto Sans Arabic
// files, face by face:
//   1. Inter's glyphs: every covered code point's advance and every kerning
//      pair inside Latin, Greek and Cyrillic runs, in font units (both 2048
//      per em). Must be identical.
//   2. Noto Sans Arabic's glyphs: every Arabic block character's four joining
//      forms and every letter pair in every joining context. Noto is 1000 per
//      em and is rescaled to 2048 by the merge, so values are compared in em;
//      the rescale rounds each value to a whole unit, so up to 0.5 unit per
//      rounded value is expected: a form is up to two values (advance and a
//      positioning adjustment), a pair up to four.
//   3. Whole lines: every corpus line shaped as Chrome draws it with the two
//      original files as a font stack (fallback by character, then script
//      runs) and with the merged file (script runs only). These differ, and
//      not because of any glyph: where both fonts map a code point, fontTools'
//      Merger keeps Inter's glyph and adds a 'locl' lookup for the Arabic
//      script that swaps in Noto's. So inside an Arabic run, U+0020, U+0021,
//      U+002C to U+002E, the digits, U+003A, U+00A0, U+00AB, U+00BB, U+2009,
//      U+2010, U+202F, U+204F and U+221A are drawn with Noto's glyphs, and
//      Inter's kerning does not apply to them. Chrome and the tables both
//      follow the merged font. The lines are listed, with the size at 15 px.
//
//   bun scripts/text/check-merge.ts       (needs fonts/.cache/src, scripts/text/fetch-fonts.sh)
import { join } from 'node:path';
import { LAM, LAM_ALEF } from '../../src/text/format.ts';
import { FACE_FILES, FONTS_DIR } from './lib/fonts.ts';
import {
  createHbMeasurer,
  createShaper,
  type HbFont,
  loadHbFont,
  scriptOf,
  scriptRuns,
} from './lib/hb.ts';
import { loadLabels } from './lib/labels.ts';

const SRC = join(FONTS_DIR, '.cache', 'src');
const ORIGINALS: Record<string, [string, string]> = {
  'InterArabic-Regular.ttf': [
    'Inter-Regular.ttf',
    'NotoSansArabic-Regular.ttf',
  ],
  'InterArabic-Medium.ttf': ['Inter-Medium.ttf', 'NotoSansArabic-Medium.ttf'],
  'InterArabic-SemiBold.ttf': [
    'Inter-SemiBold.ttf',
    'NotoSansArabic-SemiBold.ttf',
  ],
  'InterArabic-Bold.ttf': ['Inter-Bold.ttf', 'NotoSansArabic-Bold.ttf'],
  'InterArabic-Italic.ttf': ['Inter-Italic.ttf', 'NotoSansArabic-Regular.ttf'],
};
const LGC: [number, number][] = [
  [0x20, 0x7e],
  [0xa0, 0x52f],
  [0x1e00, 0x1fff],
  [0x2000, 0x2bff],
];
const ZWJ = 0x200d;

const labels = loadLabels();
const lines = [...new Set(labels.flatMap(l => l.split(/\r?\n/)))].filter(
  Boolean
);

/** Width of a line as Chrome draws it from a stack of separate fonts. */
function stackMeasurer(fonts: HbFont[]) {
  const shapers = fonts.map(f => createShaper(f));
  return (text: string, size: number) => {
    let px = 0;
    const runs: { f: number; s: string }[] = [];
    for (const ch of text) {
      const cp = ch.codePointAt(0) ?? 0;
      const f = fonts.findIndex(x => x.cmap.has(cp));
      const last = runs[runs.length - 1];
      if (last && (last.f === f || cp === ZWJ || cp === 0x200c)) last.s += ch;
      else runs.push({ f, s: ch });
    }
    for (const r of runs) {
      const font = fonts[r.f];
      const shaper = shapers[r.f];
      if (!font || !shaper) continue;
      for (const sr of scriptRuns(r.s))
        px += (shaper.units(sr.cps, sr.script) * size) / font.upem;
    }
    return Math.round(px * 100) / 100;
  };
}

let glyphProblems = 0;
for (const [file] of FACE_FILES) {
  const [interFile, notoFile] = ORIGINALS[file] ?? ['', ''];
  const merged = loadHbFont(join(FONTS_DIR, file));
  const inter = loadHbFont(join(SRC, interFile));
  const noto = loadHbFont(join(SRC, notoFile));
  const sm = createShaper(merged);
  const si = createShaper(inter);
  const sn = createShaper(noto);

  // 1. Inter
  const latin = [...inter.cmap]
    .filter(cp => LGC.some(([a, b]) => cp >= a && cp <= b))
    .sort((a, b) => a - b);
  let advDiff = 0;
  for (const cp of latin) if (sm.units([cp]) !== si.units([cp])) advDiff++;
  let kernPairs = 0;
  let kernDiff = 0;
  for (const tag of ['Latn', 'Grek', 'Cyrl']) {
    const set = latin.filter(cp => {
      const s = scriptOf(String.fromCodePoint(cp));
      return s === tag || s === '';
    });
    for (const a of set)
      for (const b of set) {
        kernPairs++;
        if (sm.units([a, b], tag) !== si.units([a, b], tag)) kernDiff++;
      }
  }

  // 2. Noto Sans Arabic, in em
  const scale = merged.upem / noto.upem;
  const arabic = [...noto.cmap]
    .filter(cp => cp >= 0x600 && cp <= 0x6ff && !inter.cmap.has(cp))
    .sort((a, b) => a - b);
  let formMax = 0;
  let formCount = 0;
  const contexts = (cps: number[]) => [
    cps,
    [ZWJ, ...cps],
    [...cps, ZWJ],
    [ZWJ, ...cps, ZWJ],
  ];
  for (const cp of arabic)
    for (const seq of contexts([cp])) {
      formCount++;
      const d = Math.abs(sm.units(seq, 'Arab') - sn.units(seq, 'Arab') * scale);
      formMax = Math.max(formMax, d);
    }
  const letters = arabic.filter(cp => /\p{L}/u.test(String.fromCodePoint(cp)));
  let pairMax = 0;
  let pairCount = 0;
  let pairOver = 0;
  for (const a of letters)
    for (const b of letters) {
      if (a === LAM && LAM_ALEF.includes(b)) continue;
      for (const seq of contexts([a, b])) {
        pairCount++;
        const d = Math.abs(
          sm.units(seq, 'Arab') - sn.units(seq, 'Arab') * scale
        );
        pairMax = Math.max(pairMax, d);
        if (d > 2) pairOver++;
      }
    }
  if (advDiff || kernDiff || formMax > 1 || pairOver) glyphProblems++;

  // 3. lines
  const mm = createHbMeasurer(merged);
  const om = stackMeasurer([inter, noto]);
  const differ: [string, number][] = [];
  for (const line of lines) {
    if (![...line].every(c => merged.cmap.has(c.codePointAt(0) ?? 0))) continue;
    const d = mm(line, 15) - om(line, 15);
    if (Math.abs(d) > 0.005) differ.push([line, Math.round(d * 100) / 100]);
  }
  differ.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  console.log(
    `${file}:\n` +
      `  Inter: ${latin.length} advances, ${advDiff} differ; ${kernPairs} pairs, ${kernDiff} differ\n` +
      `  Noto Sans Arabic: ${formCount} forms, max ${formMax.toFixed(3)} units apart` +
      ` (rescale rounding); ${pairCount} pairs in context, max ${pairMax.toFixed(3)} units apart, ${pairOver} over 2\n` +
      `  lines: ${differ.length} of ${lines.length} differ from the separate fonts, worst ${differ[0]?.[1] ?? 0} px at 15 px`
  );
  for (const [l, d] of differ.slice(0, 8))
    console.log(`    ${d} px  ${JSON.stringify(l)}`);
}
if (glyphProblems) {
  console.error('merge changed glyph advances or kerning');
  process.exit(1);
}
console.log('glyph advances and kerning unchanged (within rescale rounding)');
