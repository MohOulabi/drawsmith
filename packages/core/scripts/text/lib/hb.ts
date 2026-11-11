// HarfBuzz reference measurer for the dev checks. Shapes text the way Chrome
// does with one merged font per face: split into script runs (Common and
// Inherited characters take the script of the run they sit in, or of the
// first strong character when they lead), shape each run with its script and
// direction, sum the advances. 'calt' and 'liga' are off, as the renderer
// sets them.
import { readFileSync } from 'node:fs';
import * as hb from 'harfbuzzjs';

export const PLAIN: hb.Feature[] = ['-calt', '-liga'].map(f => {
  const feature = hb.Feature.fromString(f);
  if (!feature) throw new Error(`bad feature ${f}`);
  return feature;
});

export interface HbFont {
  font: hb.Font;
  face: hb.Face;
  upem: number;
  cmap: Set<number>;
}

export function loadHbFont(path: string): HbFont {
  const face = new hb.Face(new hb.Blob(readFileSync(path)));
  return {
    face,
    font: new hb.Font(face),
    upem: face.upem,
    cmap: new Set(face.collectUnicodes()),
  };
}

const SCRIPTS: [RegExp, string][] = [
  [/\p{Script=Arabic}/u, 'Arab'],
  [/\p{Script=Latin}/u, 'Latn'],
  [/\p{Script=Greek}/u, 'Grek'],
  [/\p{Script=Cyrillic}/u, 'Cyrl'],
];
const ARABIC_EXT = /\p{Script_Extensions=Arabic}/u;
const WEAK = /[\p{Script=Common}\p{Script=Inherited}]/u;

/** ISO 15924 script of one character, or '' for Common and Inherited. */
export function scriptOf(ch: string): string {
  for (const [re, tag] of SCRIPTS) if (re.test(ch)) return tag;
  // Common characters that Unicode also lists for Arabic (U+060C, U+061F,
  // U+0640, ...) belong to Arabic, as in Chrome's script itemiser
  if (ARABIC_EXT.test(ch)) return 'Arab';
  if (WEAK.test(ch)) return '';
  return 'Zzzz';
}

/** Script runs, as Chrome itemises them (without bracket pairing). */
export function scriptRuns(text: string): { script: string; cps: number[] }[] {
  const runs: { script: string; cps: number[] }[] = [];
  let lead: number[] = [];
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    const s = scriptOf(ch);
    const cur = runs[runs.length - 1];
    if (s === '') {
      if (cur) cur.cps.push(cp);
      else lead.push(cp);
      continue;
    }
    if (cur && cur.script === s) cur.cps.push(cp);
    else {
      runs.push({ script: s, cps: [...lead, cp] });
      lead = [];
    }
  }
  if (lead.length) runs.push({ script: 'Zyyy', cps: lead });
  return runs;
}

export interface Shaper {
  /** Advance sum, in font units, of one run shaped with a given script
   *  (none, '' or 'Zyyy': HarfBuzz guesses, which gives DFLT for weak text). */
  units(cps: number[], script?: string): number;
  /** Glyph ids of the same, in visual order. */
  glyphs(cps: number[], script?: string): number[];
}

export function createShaper(
  f: HbFont,
  features: hb.Feature[] = PLAIN
): Shaper {
  const buf = new hb.Buffer();
  const run = (cps: number[], script?: string) => {
    buf.reset();
    buf.addCodePoints(cps);
    if (script && script !== 'Zyyy' && script !== 'Zzzz') {
      buf.setScript(script);
      buf.setDirection(script === 'Arab' ? hb.Direction.RTL : hb.Direction.LTR);
    }
    buf.guessSegmentProperties();
    hb.shape(f.font, buf, features);
  };
  return {
    units(cps, script) {
      run(cps, script);
      let sum = 0;
      for (const p of buf.getGlyphPositions()) sum += p.xAdvance;
      return sum;
    },
    glyphs(cps, script) {
      run(cps, script);
      return buf.getGlyphInfos().map(g => g.codepoint);
    },
  };
}

/** px width of `text` in the merged font, rounded like the measurer. */
export function createHbMeasurer(
  f: HbFont
): (text: string, size: number) => number {
  const shaper = createShaper(f);
  return (text, size) => {
    let units = 0;
    for (const run of scriptRuns(text))
      units += shaper.units(run.cps, run.script);
    return Math.round(((units * size) / f.upem) * 100) / 100;
  };
}
