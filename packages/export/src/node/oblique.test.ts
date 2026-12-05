import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import { describe, expect, it } from 'vitest';
import { obliqueFont, obliqueName } from '../fonts/oblique';
import { readFontFile } from '../pdf/font/sfnt';
import { bundledFontDir } from './index';
import { decodePng, type Image } from './test-png';

const CORE_FONTS = join(import.meta.dirname, '..', '..', '..', 'core', 'fonts');

function bytes(file: string): Uint8Array {
  return new Uint8Array(readFileSync(join(CORE_FONTS, file)));
}

/** The leftmost inked column in each of the top and bottom halves. */
function leftEdges(image: Image): [number, number] {
  const edge = (y0: number, y1: number): number => {
    for (let x = 0; x < image.width; x++)
      for (let y = y0; y < y1; y++)
        if ((image.data[(y * image.width + x) * 4 + 3] as number) > 128)
          return x;
    return image.width;
  };
  return [edge(0, image.height / 2), edge(image.height / 2, image.height)];
}

describe('oblique faces', () => {
  const upright = bytes('Fustat-Regular.ttf');
  const leant = obliqueFont(upright);

  it('keep every glyph and advance, and call themselves italic', () => {
    const [a] = readFontFile(upright);
    const [b] = readFontFile(leant);
    if (!a || !b) throw new Error('not read');
    expect(b.italic).toBe(true);
    expect(b.families).toEqual(a.families);
    expect(b.glyphCount).toBe(a.glyphCount);
    for (const ch of 'Orders طلب 0..*')
      expect(b.advance(b.glyphOf(ch.codePointAt(0) as number))).toBe(
        a.advance(a.glyphOf(ch.codePointAt(0) as number))
      );
    expect(obliqueFont(upright)).toEqual(leant);
  });

  it('draw a run asked for in italic leant, and the rest upright, in resvg', () => {
    const svg = (style: string) =>
      `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="60"><text x="10" y="50" font-family="Fustat" font-size="48"><tspan${style}>l</tspan></text></svg>`;
    const dir = bundledFontDir();
    const draw = (s: string, fonts: string[]): Image => {
      const r = new Resvg(s, {
        font: { fontFiles: fonts, loadSystemFonts: false },
        logLevel: 'off',
      });
      return decodePng(r.render().asPng());
    };
    // The build writes the oblique faces beside the upright ones.
    const fonts = ['Fustat-Regular.ttf', 'Fustat-Italic.ttf'].map(f =>
      join(dir, f)
    );
    expect(new Uint8Array(readFileSync(fonts[1] as string))).toEqual(leant);
    const [top, bottom] = leftEdges(draw(svg(' font-style="italic"'), fonts));
    const [uTop, uBottom] = leftEdges(draw(svg(''), fonts));
    // Upright, an l's stem is as far left at the top as at the bottom;
    // leant, its top stands well to the right of its foot.
    expect(Math.abs(uTop - uBottom)).toBeLessThanOrEqual(1);
    expect(top - bottom).toBeGreaterThan(3);
  });

  it('are named after the face they lean', () => {
    expect(obliqueName('Fustat-Regular.ttf')).toBe('Fustat-Italic.ttf');
    expect(obliqueName('InterArabicFallback-SemiBold.ttf')).toBe(
      'InterArabicFallback-SemiBoldItalic.ttf'
    );
  });
});
