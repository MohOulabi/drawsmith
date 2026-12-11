import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { brotliDecompressSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { toSfnt } from '../../src/text/build/index.ts';
import { FONTS_DIR, MONO_FACE_FILES, MONO_SCRIPTS } from './lib/fonts.ts';
import { HB } from './lib/hb.ts';

const PACKAGE = dirname(
  createRequire(import.meta.url).resolve('@fontsource/cascadia-mono/LICENSE')
);

interface Shaped {
  advance: number;
  dx: number;
  dy: number;
  cluster: number;
}

/** How HarfBuzz sets `text` in a font, without the glyph numbers, which
 *  differ between files: advances, offsets and clusters. */
function shape(sfnt: Uint8Array, text: string): Shaped[] {
  const face = new HB.Face(new HB.Blob(sfnt));
  const font = new HB.Font(face);
  const buffer = new HB.Buffer() as unknown as {
    addText(text: string): void;
    guessSegmentProperties(): void;
    getGlyphPositions(): {
      xAdvance: number;
      xOffset: number;
      yOffset: number;
    }[];
    getGlyphInfos(): { codepoint: number; cluster: number }[];
  };
  buffer.addText(text);
  buffer.guessSegmentProperties();
  const features = ['calt=0', 'liga=0'].flatMap(
    f => HB.Feature.fromString(f) ?? []
  );
  HB.shape(font, buffer as never, features);
  const infos = buffer.getGlyphInfos();
  return buffer.getGlyphPositions().map((p, i) => {
    if (infos[i]?.codepoint === 0) throw new Error(`no glyph in ${text}`);
    return {
      advance: p.xAdvance,
      dx: p.xOffset,
      dy: p.yOffset,
      cluster: infos[i]?.cluster ?? -1,
    };
  });
}

function slice(script: string, weight: number): Uint8Array {
  return toSfnt(
    new Uint8Array(
      readFileSync(
        join(PACKAGE, 'files', `cascadia-mono-${script}-${weight}-normal.woff2`)
      )
    ),
    { brotli: data => new Uint8Array(brotliDecompressSync(data)) }
  );
}

// each sample with the file of the package it is set from there, in
// characters that file has, combining marks written as escapes
const SAMPLES: [string, string][] = [
  ['latin', 'Hello, world 123 {x: y}'],
  ['latin', 'é ä ñ ñé'],
  ['latin-ext', 'İŁŚŞĞŵřč'],
  ['latin-ext', 'ā̈ő'],
  ['arabic', 'مرحبا'],
  ['arabic', 'بالعالم'],
  ['arabic', 'لالأ'],
  ['arabic', 'مُحَمَّدٌ'],
  ['arabic', 'كتاب١٢٣،'],
];

describe('the monospace set, joined from the package files', () => {
  for (const f of MONO_FACE_FILES)
    it(`sets text in the ${f.weight} face as the file it came from does`, () => {
      const joined = new Uint8Array(readFileSync(join(FONTS_DIR, f.file)));
      for (const [script, text] of SAMPLES) {
        expect(MONO_SCRIPTS).toContain(script);
        expect(shape(joined, text), text).toEqual(
          shape(slice(script, f.weight), text)
        );
      }
    });
});
