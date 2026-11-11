// Builds the metric tables from the merged fonts, with HarfBuzz (dev only).
//
//   bun scripts/text/build-tables.ts          (from packages/core)
//
// Needs fonts/InterArabic-*.ttf (scripts/text/merge-fonts.py). Writes one module
// per face to src/text/faces/, and prints the sizes of each encoding tried.
//
// What it extracts, in font units, all shaped with 'calt' and 'liga' off (as
// the renderer draws):
// - the advance of every covered code point, shaped alone;
// - its kind: script (Latin, Greek, Cyrillic, Arabic, or weak for Common and
//   Inherited) and whether it is a combining mark. The runtime itemises text
//   into script runs from this, as Chrome and HarfBuzz do;
// - kerning inside Latin, Greek and Cyrillic runs: every ordered pair of the
//   script's letters and the weak characters is shaped with that script, and
//   the difference from the two advances is the kerning. This catches GPOS
//   pair and class kerning and a legacy kern table alike, without parsing
//   them. The pairs are compressed into left and right classes;
// - for Arabic runs: each character's joining type, its isolated, final,
//   initial and medial advance (shaped next to ZWJ), lam-alef as four extra
//   units, and a correction for every pair of units in every joining context
//   (the shaped pair minus the sum of its forms). Weak characters (spaces,
//   digits, punctuation) are units too: inside an Arabic run they are shaped
//   with the Arabic script, which in the merged font drops Inter's kerning.
//
// Adding a face is one more entry in FACES (and its font file): see README.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import {
  JT_BREAK,
  JT_CAUSING,
  JT_DUAL,
  JT_NONE,
  JT_RIGHT,
  JT_TRANSPARENT,
  LAM,
  LAM_ALEF,
  LIGATURE_BASE,
  MARK,
  type MetricTable,
  SCRIPT_ARABIC,
  SCRIPT_CYRILLIC,
  SCRIPT_GREEK,
  SCRIPT_LATIN,
  SCRIPT_OTHER,
  SCRIPT_WEAK,
} from '../../src/text/format.ts';
import { compressKerning, tableValues, toLeb128, toVlq } from './lib/encode.ts';
import { createShaper, loadHbFont, scriptOf } from './lib/hb.ts';

const ROOT = join(import.meta.dir, '..', '..');
const FONTS = join(ROOT, 'fonts');
const OUT = join(ROOT, 'src', 'text', 'faces');

type Range = [number, number];

/** Decision 14.5: Latin, Greek, Cyrillic and symbols from Inter; the Arabic
 *  block from Noto Sans Arabic. Only code points the font has are kept. */
export const COVERAGE: Range[] = [
  [0x20, 0x7e],
  [0xa0, 0x52f], // Latin-1 to Cyrillic Supplement (with IPA, combining, Greek)
  [0x600, 0x6ff], // Arabic
  [0x1e00, 0x1fff], // Latin Extended Additional, Greek Extended
  [0x2000, 0x2bff], // punctuation, currency, letterlike, arrows, maths, shapes
];

export interface FaceJob {
  /** module file name under src/text/faces, and the subpath export */
  name: string;
  /** exported constant */
  constant: string;
  family: string;
  file: string;
  weight: number;
  italic: boolean;
}

export const FACES: FaceJob[] = [
  ['400', 'Regular', 400, false],
  ['500', 'Medium', 500, false],
  ['600', 'SemiBold', 600, false],
  ['700', 'Bold', 700, false],
  ['400-italic', 'Italic', 400, true],
].map(([name, face, weight, italic]) => ({
  name: name as string,
  constant: `INTER_ARABIC_${String(name).replace('-', '_').toUpperCase()}`,
  family: 'Inter Arabic',
  file: `InterArabic-${face}.ttf`,
  weight: weight as number,
  italic: italic as boolean,
}));

const SCRIPT_TAGS: Record<string, number> = {
  Latn: SCRIPT_LATIN,
  Grek: SCRIPT_GREEK,
  Cyrl: SCRIPT_CYRILLIC,
  Arab: SCRIPT_ARABIC,
  '': SCRIPT_WEAK,
  Zzzz: SCRIPT_OTHER,
};
const TAG_OF = ['', 'Latn', 'Grek', 'Cyrl', 'Arab', 'Zzzz'];
const ZWJ = 0x200d;
const ZWNJ = 0x200c;

export function buildTable(file: string) {
  const t0 = performance.now();
  const font = loadHbFont(file);
  const shaper = createShaper(font);
  const shape = shaper.units;
  // forms and pairs are shaped next to ZWJ and include its advance
  if (shape([ZWJ], 'Arab') !== 0) throw new Error('ZWJ has an advance');
  const cps = [...font.cmap]
    .filter(cp => COVERAGE.some(([a, b]) => cp >= a && cp <= b))
    .sort((a, b) => a - b);
  if (cps.includes(LAM))
    LAM_ALEF.forEach((a, k) => {
      if (cps.includes(a)) cps.push(LIGATURE_BASE + k);
    });
  const seq = (cp: number) =>
    cp >= LIGATURE_BASE ? [LAM, LAM_ALEF[cp - LIGATURE_BASE] ?? 0] : [cp];
  const n = cps.length;
  const kind = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const cp = cps[i] ?? 0;
    if (cp >= LIGATURE_BASE) {
      kind[i] = SCRIPT_ARABIC;
      continue;
    }
    const ch = String.fromCodePoint(cp);
    const s = SCRIPT_TAGS[scriptOf(ch)];
    kind[i] =
      (s ?? SCRIPT_WEAK) | (/[\p{Mn}\p{Me}\p{Cf}]/u.test(ch) ? MARK : 0);
  }
  const script = (i: number) => (kind[i] ?? 0) & 7;
  const isMark = (i: number) => ((kind[i] ?? 0) & MARK) !== 0;
  const adv = new Int32Array(n);
  for (let i = 0; i < n; i++)
    adv[i] = shape(seq(cps[i] ?? 0), TAG_OF[script(i)]);

  // ------------------------------------------- Latin, Greek, Cyrillic kerning
  const pairs = new Map<number, number>();
  let shaped = 0;
  let weakConflicts = 0;
  const weak = [...Array(n).keys()].filter(
    i => script(i) === SCRIPT_WEAK && !isMark(i)
  );
  const weakKern = (tag: string | undefined) => {
    const m = new Map<number, number>();
    for (const i of weak)
      for (const j of weak) {
        const v =
          shape([cps[i] ?? 0, cps[j] ?? 0], tag) -
          (adv[i] ?? 0) -
          (adv[j] ?? 0);
        shaped++;
        if (v) m.set(i * n + j, v);
      }
    return m;
  };
  const latnWeak = weakKern('Latn');
  for (const [k, v] of latnWeak) pairs.set(k, v);
  // weak pairs shaped under Greek, Cyrillic and no script (a run of weak
  // characters only) must agree with Latin, or one matrix cannot hold them
  for (const tag of ['Grek', 'Cyrl', undefined]) {
    const other = weakKern(tag);
    for (const k of new Set([...other.keys(), ...latnWeak.keys()]))
      if ((other.get(k) ?? 0) !== (latnWeak.get(k) ?? 0)) weakConflicts++;
  }
  for (const s of [SCRIPT_LATIN, SCRIPT_GREEK, SCRIPT_CYRILLIC]) {
    const tag = TAG_OF[s];
    const strong = [...Array(n).keys()].filter(
      i => script(i) === s && !isMark(i)
    );
    const all = [...strong, ...weak];
    for (const i of all)
      for (const j of all) {
        if (script(i) === SCRIPT_WEAK && script(j) === SCRIPT_WEAK) continue;
        const v =
          shape([cps[i] ?? 0, cps[j] ?? 0], tag) -
          (adv[i] ?? 0) -
          (adv[j] ?? 0);
        shaped++;
        if (v) pairs.set(i * n + j, v);
      }
  }
  const table: MetricTable = {
    upem: font.upem,
    ascender: font.font.hExtents().ascender,
    descender: font.font.hExtents().descender,
    lineGap: font.font.hExtents().lineGap,
    cps: Uint32Array.from(cps),
    adv,
    kind,
    kern: compressKerning(n, pairs),
  };

  // ------------------------------------------------------------- Arabic runs
  // Units of an Arabic run: Arabic characters and weak ones.
  const inArabicRun = (i: number) =>
    script(i) === SCRIPT_ARABIC || script(i) === SCRIPT_WEAK;
  const joining = new Uint8Array(n);
  const forms = new Int32Array(n * 4);
  // the letter's own glyphs, without the ZWJ glyph the font draws next to it
  const zwjGlyph = shaper.glyphs([ZWJ], 'Arab').join();
  const glyphs = (cs: number[]) =>
    shaper
      .glyphs(cs, 'Arab')
      .filter(g => String(g) !== zwjGlyph)
      .join();
  for (let i = 0; i < n; i++) {
    const cp = cps[i] ?? 0;
    const ch = String.fromCodePoint(cp);
    let jt = JT_NONE;
    if (cp >= LIGATURE_BASE) jt = JT_RIGHT;
    else if (cp === 0x640 || cp === ZWJ) jt = JT_CAUSING;
    else if (cp === ZWNJ) jt = JT_BREAK;
    else if (/[\p{Mn}\p{Me}\p{Cf}]/u.test(ch)) jt = JT_TRANSPARENT;
    else if (script(i) === SCRIPT_ARABIC && /\p{L}/u.test(ch)) {
      const s = seq(cp);
      const iso = glyphs(s);
      const ini = glyphs([...s, ZWJ]);
      const fin = glyphs([ZWJ, ...s]);
      // a letter joins on a side when ZWJ on that side changes its glyph
      if (ini !== iso) jt = JT_DUAL;
      else if (fin !== iso) jt = JT_RIGHT;
    }
    joining[i] = jt;
    const s = seq(cp);
    const iso = inArabicRun(i) ? shape(s, 'Arab') : (adv[i] ?? 0);
    const joinsPrev = jt === JT_RIGHT || jt === JT_DUAL || jt === JT_CAUSING;
    const joinsNext = jt === JT_DUAL || jt === JT_CAUSING;
    forms[i * 4] = iso;
    forms[i * 4 + 1] = joinsPrev ? shape([ZWJ, ...s], 'Arab') : iso;
    forms[i * 4 + 2] = joinsNext ? shape([...s, ZWJ], 'Arab') : iso;
    forms[i * 4 + 3] =
      joinsPrev && joinsNext ? shape([ZWJ, ...s, ZWJ], 'Arab') : iso;
  }
  const joinsRight = (i: number) => {
    const j = joining[i];
    return j === JT_RIGHT || j === JT_DUAL || j === JT_CAUSING;
  };
  const joinsLeft = (i: number) => {
    const j = joining[i];
    return j === JT_DUAL || j === JT_CAUSING;
  };
  const form = (i: number, p: boolean, x: boolean) =>
    forms[i * 4 + (p && x ? 3 : x ? 2 : p ? 1 : 0)] ?? 0;
  const units = [...Array(n).keys()].filter(
    i =>
      inArabicRun(i) && joining[i] !== JT_TRANSPARENT && joining[i] !== JT_BREAK
  );
  const bp = new Map<number, number>();
  const ap = new Map<number, number>();
  const zwj = [ZWJ];
  for (const i of units)
    for (const j of units) {
      if (cps[i] === LAM && LAM_ALEF.includes(seq(cps[j] ?? 0)[0] ?? 0))
        continue;
      const ij = joinsLeft(i) && joinsRight(j);
      for (let variant = 0; variant < 4; variant++) {
        const prev = (variant & 1) === 1;
        const next = (variant & 2) === 2;
        if (prev && !joinsRight(i)) continue;
        if (next && !joinsLeft(j)) continue;
        const s = [
          ...(prev ? zwj : []),
          ...seq(cps[i] ?? 0),
          ...seq(cps[j] ?? 0),
          ...(next ? zwj : []),
        ];
        const v = shape(s, 'Arab') - form(i, prev, ij) - form(j, ij, next);
        shaped++;
        const key = (2 * i + (prev ? 1 : 0)) * 2 * n + 2 * j + (next ? 1 : 0);
        if (v) ap.set(key, v);
        if (!ij) continue;
        // the same pair with ZWNJ between: both keep their outer joins only
        const sb = [
          ...(prev ? zwj : []),
          ...seq(cps[i] ?? 0),
          ZWNJ,
          ...seq(cps[j] ?? 0),
          ...(next ? zwj : []),
        ];
        const vb =
          shape(sb, 'Arab') - form(i, prev, false) - form(j, false, next);
        shaped++;
        if (vb) bp.set(key, vb);
      }
    }
  table.arabic = {
    joining,
    forms,
    pairs: compressKerning(2 * n, ap),
    broken: compressKerning(2 * n, bp),
  };

  return {
    table,
    stats: {
      codePoints: n,
      kernPairs: pairs.size,
      kernClasses: [
        table.kern.matrix.length / table.kern.nRight - 1,
        table.kern.nRight - 1,
      ],
      weakConflicts,
      arabicCorrections: ap.size,
      zwnjCorrections: bp.size,
      arabicClasses: [
        table.arabic.pairs.matrix.length / table.arabic.pairs.nRight - 1,
        table.arabic.pairs.nRight - 1,
      ],
      pairsShaped: shaped,
      buildMs: Math.round(performance.now() - t0),
    },
  };
}

const gz = (b: Uint8Array | string) => gzipSync(b, { level: 9 }).length;

function moduleSource(job: FaceJob, data: string): string {
  return `// Generated by scripts/text/build-tables.ts from fonts/${job.file}. Do not edit.
// Inter 4.1 and Noto Sans Arabic 2.013, SIL Open Font License 1.1 (fonts/).
import type { FaceData } from '../types';

export const ${job.constant}: FaceData = {
  family: '${job.family}',
  weight: ${job.weight},
  italic: ${job.italic},
  tables: [
    '${data}',
  ],
};
`;
}

if (import.meta.main) {
  mkdirSync(OUT, { recursive: true });
  const only = process.argv[2];
  for (const job of FACES.filter(j => !only || j.name === only)) {
    const { table, stats } = buildTable(join(FONTS, job.file));
    const values = tableValues(table);
    const vlq = toVlq(values);
    const src = moduleSource(job, vlq);
    writeFileSync(join(OUT, `${job.name}.ts`), src);
    const leb = toLeb128(values);
    const b64Module = `export default '${Buffer.from(leb).toString('base64')}';\n`;
    const json = JSON.stringify(values);
    console.log(
      JSON.stringify({
        face: job.name,
        ...stats,
        sizes: {
          vlqModule: { raw: src.length, gzip: gz(src) },
          base64Module: { raw: b64Module.length, gzip: gz(b64Module) },
          binary: { raw: leb.length, gzip: gz(leb) },
          jsonArray: { raw: json.length, gzip: gz(json) },
        },
      })
    );
  }
}
