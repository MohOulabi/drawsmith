import { describe, expect, it } from 'vitest';
import { flattenSvg } from '../flatten/flatten';
import {
  base64,
  coversAny,
  drawsUsed,
  embeddedFaces,
  type FaceDescriptors,
  faceOfRule,
  faceRule,
  fontFormat,
  readUnicodeRange,
  usedFaces,
} from './fonts';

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

describe('the faces a page declares, as the page draws with them', () => {
  const base = 'https://example.test/app/';
  const rule = (over: Partial<FaceDescriptors>): FaceDescriptors => ({
    family: "'Fustat Variable'",
    weight: '200 800',
    style: 'normal',
    src: "url(./files/fustat-latin-wght-normal.woff2) format('woff2-variations')",
    unicodeRange: 'U+0000-00FF, U+0131, U+2000-206F',
    ...over,
  });

  it('keeps a variable face with its weight range and its unicode-range', () => {
    expect(faceOfRule(rule({}), base)).toEqual({
      family: 'Fustat Variable',
      weight: [200, 800],
      style: 'normal',
      src: 'https://example.test/app/files/fustat-latin-wght-normal.woff2',
      unicodeRange: 'U+0000-00FF, U+0131, U+2000-206F',
    });
  });

  it('reads one weight, a keyword, and passes over what it cannot read', () => {
    expect(faceOfRule(rule({ weight: '600' }), base)?.weight).toBe(600);
    expect(faceOfRule(rule({ weight: 'bold' }), base)?.weight).toBe(700);
    expect(faceOfRule(rule({ weight: '400 400' }), base)?.weight).toBe(400);
    expect(faceOfRule(rule({ weight: 'lighter' }), base)).toBeUndefined();
    expect(faceOfRule(rule({ src: 'local(Arial)' }), base)).toBeUndefined();
    expect(
      faceOfRule(rule({ unicodeRange: '' }), base)?.unicodeRange
    ).toBeUndefined();
  });

  it('reads a unicode-range, wildcards included', () => {
    expect(readUnicodeRange('U+0000-00FF, u+0131,U+4??, nonsense')).toEqual([
      [0, 0xff],
      [0x131, 0x131],
      [0x400, 0x4ff],
    ]);
  });

  it('takes a face split by script only for the scripts drawn', () => {
    const latin = 'U+0000-00FF';
    const arabic = 'U+0600-06FF';
    const used = usedFaces(
      '<svg><text font-weight="600">Ship &amp; pay</text></svg>'
    );
    expect(coversAny(latin, used.chars)).toBe(true);
    expect(coversAny(arabic, used.chars)).toBe(false);
    expect(coversAny(undefined, used.chars)).toBe(true);
    const both = usedFaces('<svg><text>Pay دفع</text></svg>');
    expect(coversAny(arabic, both.chars)).toBe(true);
  });

  it('takes a variable face for any weight drawn inside its range', () => {
    const used = usedFaces('<svg><text font-weight="600">a</text></svg>');
    expect(drawsUsed([200, 800], 'normal', used)).toBe(true);
    expect(drawsUsed([700, 900], 'normal', used)).toBe(false);
    expect(drawsUsed([200, 800], 'italic', used)).toBe(false);
    expect(drawsUsed(600, 'normal', used)).toBe(true);
    expect(drawsUsed(500, 'normal', used)).toBe(false);
  });

  it('embeds each file once, with its range, and only for the text drawn', async () => {
    const ttf = new Uint8Array([0, 1, 0, 0, 1]);
    const used = usedFaces(
      '<svg><text font-family="\'Fustat Variable\'" font-weight="600">Ship</text></svg>'
    );
    const css = await embeddedFaces(
      [
        {
          family: 'Fustat Variable',
          weight: [200, 800],
          src: ttf,
          unicodeRange: 'U+0000-00FF',
        },
        {
          family: 'Fustat Variable',
          weight: [200, 800],
          src: ttf,
          unicodeRange: 'U+0600-06FF',
        },
        { family: 'Other', weight: 600, src: ttf },
      ],
      used
    );
    expect(css).toBe(
      "@font-face{font-family:'Fustat Variable';src:url(data:font/ttf;base64,AAEAAAE=) format('truetype');font-weight:200 800;font-style:normal;unicode-range:U+0000-00FF}"
    );
  });

  it('writes a variable face with its weight range', () => {
    const rule = faceRule(
      'V',
      [100, 900],
      'normal',
      new Uint8Array([0, 1, 0, 0])
    );
    expect(rule).toContain('font-weight:100 900;font-style:normal');
  });
});
