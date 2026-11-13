// HarfBuzz as the table builder uses it: the parts of the `harfbuzzjs`
// module it calls, written out here so the builder imports nothing and a
// caller hands the module in (`await import('harfbuzzjs')`). Text is shaped
// the way Chrome does with one font per face: split into script runs
// (Common and Inherited characters take the script of the run they sit in,
// or of the first strong character when they lead), each run shaped with
// its script and direction, the advances summed. 'calt' and 'liga' are
// off, as the renderer sets them.

/** A HarfBuzz object the builder only passes along. */
export interface HbHandle {
  readonly ptr: number;
}

/** The face of a font file. */
export interface HbFace extends HbHandle {
  readonly upem: number;
  collectUnicodes(): Uint32Array;
}

/** A face at a size and, for a variable font, an instance. */
export interface HbFont extends HbHandle {
  hExtents(): { ascender: number; descender: number; lineGap: number };
  setVariations(variations: HbHandle[]): void;
}

/** A buffer of text to shape. */
export interface HbBuffer extends HbHandle {
  reset(): void;
  addCodePoints(codePoints: number[]): void;
  setScript(script: string): void;
  setDirection(direction: number): void;
  guessSegmentProperties(): void;
  getGlyphPositions(): { xAdvance: number }[];
  getGlyphInfos(): { codepoint: number }[];
}

/** The parts of the `harfbuzzjs` module the builder calls. */
export interface HarfBuzz {
  Blob: new (data: Uint8Array) => HbHandle;
  Face: new (blob: HbHandle, index?: number) => HbFace;
  Font: new (face: HbFace) => HbFont;
  Buffer: new () => HbBuffer;
  Feature: { fromString(text: string): HbHandle | undefined };
  Variation: { fromString(text: string): HbHandle | undefined };
  Direction: { LTR: number; RTL: number };
  shape(font: HbFont, buffer: HbBuffer, features?: HbHandle[]): void;
}

/** A loaded font: its HarfBuzz face and font, units per em and the code
 *  points it maps. */
export interface ShapingFont {
  font: HbFont;
  face: HbFace;
  upem: number;
  cmap: Set<number>;
}

/** Loads an sfnt for shaping, set to a variable font's instance when
 *  `variations` names one (`{ wght: 500 }`). */
export function loadShapingFont(
  hb: HarfBuzz,
  sfnt: Uint8Array,
  variations: Readonly<Record<string, number>> = {}
): ShapingFont {
  const face = new hb.Face(new hb.Blob(sfnt));
  const font = new hb.Font(face);
  const settings = Object.entries(variations).map(([tag, value]) => {
    const v = hb.Variation.fromString(`${tag}=${value}`);
    if (!v) throw new Error(`bad variation ${tag}=${value}`);
    return v;
  });
  if (settings.length) font.setVariations(settings);
  return {
    face,
    font,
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

/** Shapes runs of one font. */
export interface Shaper {
  /** Advance sum, in font units, of one run shaped with a given script
   *  (none, '' or 'Zyyy': HarfBuzz guesses, which gives DFLT for weak text). */
  units(cps: number[], script?: string): number;
  /** Glyph ids of the same, in visual order. */
  glyphs(cps: number[], script?: string): number[];
}

/** A shaper over one font, with 'calt' and 'liga' off. */
export function createShaper(hb: HarfBuzz, f: ShapingFont): Shaper {
  const features = ['-calt', '-liga'].map(s => {
    const feature = hb.Feature.fromString(s);
    if (!feature) throw new Error(`bad feature ${s}`);
    return feature;
  });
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
