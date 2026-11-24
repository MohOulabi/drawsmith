// Every built-in icon is drawn where its library draws it. The library's
// own SVG and the generated glyph are each drawn to pixels by resvg, which
// shares no code with the reader that made the glyph, and the two pictures
// are compared. A piece of a glyph drawn out of place, or a hole filled or
// cut that the source does not have, shows as pixels that differ.
import { Resvg } from '@resvg/resvg-js';
import { describe, expect, it } from 'vitest';
import { BUILTIN_ICONS } from '../src/builtins.ts';
import { readGlyph } from '../src/read/svg.ts';
import type { IconGlyph } from '../src/types.ts';
import { CATALOG } from './catalog.ts';
import { sourceMarkup } from './glyphs.ts';

/** Pixels along each side of a picture. */
const SIDE = 192;

/** How far two pixels' coverage may differ, of 255, and still count as the
 *  same: edges are smoothed a shade differently when numbers are rounded to
 *  three decimals. */
const SAME = 64;

/** The most pixels that may differ. A stroke out of place differs in
 *  hundreds. */
const MOST = 12;

/** The coverage of each pixel of `svg` drawn in black on nothing. */
function coverage(svg: string): Uint8Array {
  const pixels = new Resvg(svg, {
    fitTo: { mode: 'width', value: SIDE },
    font: { loadSystemFonts: false },
  }).render().pixels;
  const out = new Uint8Array(pixels.length / 4);
  for (let i = 0; i < out.length; i++) out[i] = pixels[i * 4 + 3] as number;
  return out;
}

/** A library's SVG as the library draws it: in one colour, and for Lucide
 *  with the round caps and joins its own files carry. */
function asDrawn(markup: string, library: string): string {
  const more =
    library === 'lucide'
      ? ' color="black" stroke-linecap="round" stroke-linejoin="round"'
      : ' color="black"';
  return markup.replace(
    '<svg',
    `<svg xmlns="http://www.w3.org/2000/svg"${more}`
  );
}

/** A glyph as the engine draws it: fills by their rule, strokes with round
 *  caps and joins. */
function glyphSvg(glyph: IconGlyph): string {
  const paths = glyph.paths
    .map(p =>
      p.paint === 'fill'
        ? `<path d="${p.d}" fill="black" fill-rule="${p.fillRule ?? 'nonzero'}"/>`
        : `<path d="${p.d}" fill="none" stroke="black" stroke-width="${p.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"/>`
    )
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${glyph.viewBox.join(' ')}">${paths}</svg>`;
}

/** How many pixels of two pictures differ. */
function differing(a: Uint8Array, b: Uint8Array): number {
  let n = 0;
  for (let i = 0; i < a.length; i++)
    if (Math.abs((a[i] as number) - (b[i] as number)) > SAME) n++;
  return n;
}

describe('every built-in icon', () => {
  it.each(CATALOG.map(e => [e.name, e] as const))(
    '%s is drawn as its library draws it',
    async (name, entry) => {
      const glyph = BUILTIN_ICONS.find(i => i.name === name);
      if (!glyph) throw new Error(`no built-in icon ${name}`);
      const source = coverage(
        asDrawn(await sourceMarkup(entry), entry.library)
      );
      expect(source.some(v => v > 0)).toBe(true);
      expect(differing(source, coverage(glyphSvg(glyph)))).toBeLessThan(MOST);
    }
  );
});

describe('shapes read from one file', () => {
  const draw = (svg: string): Uint8Array => {
    const read = readGlyph(svg, { mode: 'mono' });
    if (!read.ok) throw new Error(read.reason);
    return coverage(glyphSvg(read.glyph));
  };
  const same = (svg: string, library = 'own'): void => {
    expect(differing(coverage(asDrawn(svg, library)), draw(svg))).toBeLessThan(
      MOST
    );
  };

  it('keeps a later piece in place after one that starts relative', () => {
    same(
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">' +
        '<path d="m18 16 4-4-4-4"/><path d="m6 8-4 4 4 4"/><path d="m14.5 4-5 16"/></svg>',
      'lucide'
    );
  });

  it('cuts no hole where two fills wound opposite ways overlap', () => {
    same(
      '<svg viewBox="0 0 24 24" fill="currentColor">' +
        '<path d="M2 2h14v14h-14z"/><path d="M8 8v14h14v-14z"/></svg>'
    );
  });

  it('cuts no hole where two even-odd fills overlap', () => {
    same(
      '<svg viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd">' +
        '<path d="M2 2h14v14h-14z"/><path d="M8 8h14v14h-14z"/></svg>'
    );
  });
});
