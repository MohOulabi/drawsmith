import { describe, expect, it } from 'vitest';
import { coerceDoc } from '../coerce';
import { fromMermaid } from '../mermaid';
import { FONT_FAMILY_RE } from './patterns';
import { validateDoc } from './validate';

/** Family names a host may give, in any script. */
const ACCEPTED = [
  // every form the pattern took before
  'Inter',
  'IBM Plex Sans',
  '"IBM Plex Sans", sans-serif',
  "'Noto Sans', serif",
  'Source_Code-Pro.v2',
  '3270 Condensed',
  // other scripts
  'خط النسخ',
  'Noto Naskh Arabic, نسخ',
  'אריאל',
  '源ノ角ゴシック',
  '思源黑体',
  'メイリオ',
  '맑은 고딕',
  'ＭＳ ゴシック',
  'नोटो संस्कृत',
  'Шрифт 2',
  // digits and common punctuation
  'M+ 1p',
  'Fira Code & Friends',
  'Font #2',
  'Studio@Type',
];

/** Strings that could end a CSS declaration or break out of an attribute,
 *  and others no family name needs. */
const REFUSED = [
  '',
  ' Inter',
  ',Inter',
  'Arial;} *{x',
  'Arial; color: red',
  'a{b}',
  'url(evil)',
  'Arial, url(x)',
  'a<script>',
  'a>b',
  'back\\slash',
  'line\nbreak',
  'tab\there',
  'nul\u0000',
  'bidi‮override',
  'zero​width',
  'expression(1)',
  'Arial !important',
  'x'.repeat(129),
];

function withFont(font: string): unknown {
  return {
    version: 1,
    nodes: [{ id: 'a', label: 'A', style: { font } }],
    edges: [],
  };
}

describe('font family names', () => {
  it('accept letters and digits of any script, and common punctuation', () => {
    for (const name of ACCEPTED) {
      expect(FONT_FAMILY_RE.test(name), name).toBe(true);
      expect(validateDoc(withFont(name)).ok, name).toBe(true);
      const { doc, notes } = coerceDoc(withFont(name));
      expect(notes, name).toEqual([]);
      expect(doc.nodes[0]?.style?.font, name).toBe(name);
    }
  });

  it('refuse anything that could break out of CSS or an attribute', () => {
    for (const name of REFUSED) {
      expect(FONT_FAMILY_RE.test(name), JSON.stringify(name)).toBe(false);
      expect(validateDoc(withFont(name)).ok, JSON.stringify(name)).toBe(false);
      expect(coerceDoc(withFont(name)).doc.nodes[0]?.style?.font).toBe(
        undefined
      );
    }
  });

  it('count characters, not UTF-16 units, towards the length', () => {
    expect(FONT_FAMILY_RE.test('𠀀'.repeat(128))).toBe(true);
    expect(FONT_FAMILY_RE.test('𠀀'.repeat(129))).toBe(false);
  });

  it('are read from Mermaid in any script', () => {
    const r = fromMermaid(
      'flowchart LR\n  a[نص]\n  style a font-family:خط النسخ\n'
    );
    expect(r.status === 'ok' && r.doc.nodes[0]?.style?.font).toBe('خط النسخ');
  });
});
