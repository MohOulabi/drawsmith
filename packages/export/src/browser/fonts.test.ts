import { describe, expect, it } from 'vitest';
import { flattenSvg } from '../flatten/flatten';
import { base64, faceRule, fontFormat, usedFaces } from './fonts';

const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40">' +
  '<g font-family="var(--drawsmith-font)"><text x="0" y="20" font-weight="550">a</text>' +
  '<text x="0" y="30" font-style="italic">b</text></g></svg>';

describe('the faces an SVG drawn as an image needs', () => {
  it('reads the families, weights and styles a flat SVG draws in', () => {
    const used = usedFaces(flattenSvg(SVG));
    expect([...used.families].sort()).toEqual([
      'Fustat',
      'Inter Arabic',
      'Noto Emoji',
    ]);
    // the bundled family's italic is its upright, leaned
    expect([...used.faces].sort()).toEqual(['400', '600']);
  });

  it('reads them from style attributes too', () => {
    const used = usedFaces(
      '<svg style="font-family:\'Brand\', \'Noto Emoji\';font-weight:700"><text font-style="italic">a</text></svg>'
    );
    expect([...used.families].sort()).toEqual(['Brand', 'Noto Emoji']);
    expect([...used.faces].sort()).toEqual([
      '400',
      '400 italic',
      '700',
      '700 italic',
    ]);
  });

  it('writes a face as data in an @font-face rule', () => {
    const ttf = new Uint8Array([0, 1, 0, 0, 9, 9]);
    const rule = faceRule("Brand's Sans", 600, 'italic', ttf);
    expect(rule).toBe(
      "@font-face{font-family:'Brand\\'s Sans';src:url(data:font/ttf;base64,AAEAAAkJ) format('truetype');font-weight:600;font-style:italic}"
    );
  });

  it('tells font files apart by their first bytes', () => {
    const tag = (s: string) => new Uint8Array([...s].map(c => c.charCodeAt(0)));
    expect(fontFormat(tag('wOF2'))).toBe('woff2');
    expect(fontFormat(tag('wOFF'))).toBe('woff');
    expect(fontFormat(tag('OTTO'))).toBe('opentype');
    expect(fontFormat(new Uint8Array([0, 1, 0, 0]))).toBe('truetype');
  });

  it('writes large files as base64 a chunk at a time', () => {
    const big = new Uint8Array(100_000).map((_, i) => i % 251);
    let binary = '';
    for (const b of big) binary += String.fromCharCode(b);
    expect(base64(big)).toBe(btoa(binary));
  });
});
