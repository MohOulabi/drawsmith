import { describe, expect, it } from 'vitest';
import { INTER_ARABIC_400 } from './faces/400';
import { INTER_ARABIC_400_ITALIC } from './faces/400-italic';
import { DEFAULT_FACES } from './faces/default';
import { decodeTable, JT_DUAL, JT_RIGHT, LAM, LIGATURE_BASE } from './format';
import { createTableMeasurer } from './measure';
import { roundPx, snapWeight } from './rules';
import type { FaceData } from './types';

// Expected widths come from HarfBuzz shaping the merged font file with 'calt'
// and 'liga' off (scripts/text/self-check.ts). At size 2048 one font unit is
// one px, so these are exact font units of InterArabic-Regular.
const m = createTableMeasurer(DEFAULT_FACES);
const units = (text: string, weight = 400, italic = false) =>
  m.measure(text, { size: 2048, weight, italic });
const px14 = (text: string) => m.measure(text, { size: 14 });

describe('decoding', () => {
  const t = decodeTable(INTER_ARABIC_400.tables[0] ?? '');

  it('reads the header and the code points', () => {
    expect(t.upem).toBe(2048);
    expect([t.ascender, t.descender, t.lineGap]).toEqual([2814, -1511, 0]);
    expect(t.cps.length).toBe(t.adv.length);
    expect(
      [...t.cps].every((cp, i) => i === 0 || cp > (t.cps[i - 1] ?? 0))
    ).toBe(true);
    expect(t.cps).toContain(0x41);
    expect(t.cps).toContain(0x628);
    expect(t.cps).toContain(LIGATURE_BASE + 3);
  });

  it('reads advances and Arabic joining types', () => {
    expect(t.adv[t.cps.indexOf(0x41)]).toBe(1413);
    const a = t.arabic;
    expect(a).toBeDefined();
    expect(a?.joining[t.cps.indexOf(0x628)]).toBe(JT_DUAL); // beh
    expect(a?.joining[t.cps.indexOf(0x627)]).toBe(JT_RIGHT); // alef
    expect(a?.joining[t.cps.indexOf(LAM)]).toBe(JT_DUAL);
  });

  it('rejects anything that is not a table', () => {
    expect(() => decodeTable('hello')).toThrow();
  });

  it('decodes a face only when a style asks for it', () => {
    let reads = 0;
    const counted: FaceData = {
      ...INTER_ARABIC_400,
      get tables() {
        reads++;
        return INTER_ARABIC_400.tables;
      },
    };
    const lazy = createTableMeasurer([counted]);
    expect(reads).toBe(1); // the id hashes the data once
    lazy.measure('a', { size: 12 });
    lazy.measure('b', { size: 13 });
    expect(reads).toBe(2);
  });
});

describe('Latin', () => {
  it('sums advances and applies pair kerning', () => {
    expect(units('A')).toBe(1413);
    expect(units('V')).toBe(1413);
    expect(units('AV')).toBe(2686);
    expect(units('To')).toBe(2390);
    expect(units('Typography, AV')).toBe(15352);
  });

  it('kerns per weight', () => {
    expect(units('AV', 600)).toBe(2826);
  });

  it('measures arrows without contextual alternates', () => {
    expect(units('x -> y')).toBe(5718);
  });

  it('composes a base and its mark as HarfBuzz does (NFC)', () => {
    expect(units('é')).toBe(units('é'));
    expect(units('é')).toBe(1194);
  });
});

describe('Arabic', () => {
  it('picks joining forms', () => {
    expect(units('ب')).toBe(2034);
    expect(units('بب')).toBe(2789);
    expect(units('بيت')).toBe(3553);
    expect(units('سلام')).toBe(3824);
    expect(units('بب')).toBeLessThan(2 * units('ب'));
  });

  it('treats lam-alef as one unit, with marks between', () => {
    expect(units('لا')).toBe(1192);
    expect(units('لا')).toBeLessThan(units('ل') + units('ا'));
    expect(units('لَا')).toBe(1192);
  });

  it('stops joining at ZWNJ but keeps the pair context', () => {
    expect(units('ه')).toBe(1376);
    expect(units('و‌ه')).toBe(1744);
    expect(units('ب‌ه')).toBe(2863);
  });

  it('measures mixed-direction labels by script run', () => {
    expect(units('API v2 بوابة')).toBe(10374);
    // weak characters inside an Arabic run use the merged font's Arabic
    // glyphs for them (its locl), not Inter's
    expect(units('تحويل 2,500 ريال')).toBe(14610);
  });
});

describe('text outside the tables', () => {
  it('uses deterministic estimates', () => {
    expect(px14('😀')).toBe(roundPx(1.29 * 14));
    expect(px14('👩‍💻')).toBe(roundPx(1.29 * 14));
    expect(px14('用户')).toBe(28);
    expect(px14('א')).toBe(roundPx(0.6 * 14));
    expect(px14('a😀')).toBe(roundPx(px14('a') + 1.29 * 14));
  });

  it('honours custom fallbacks', () => {
    const custom = createTableMeasurer(DEFAULT_FACES, {
      fallback: { cjk: 0.5 },
    });
    expect(custom.measure('用', { size: 10 })).toBe(5);
  });

  it('reports coverage', () => {
    expect(m.covers?.('Hello, مرحبا', { size: 14 })).toBe(true);
    expect(m.covers?.('Hello 😀', { size: 14 })).toBe(false);
    expect(m.covers?.('用户', { size: 14 })).toBe(false);
    expect(m.covers?.('⚠', { size: 14 })).toBe(true); // Inter has U+26A0
    expect(m.covers?.('⚠️', { size: 14 })).toBe(false); // emoji presentation
  });

  it('gives empty text no width', () => {
    expect(px14('')).toBe(0);
  });
});

describe('faces, weights and rounding', () => {
  it('snaps weights by CSS Fonts 4', () => {
    const have = [400, 500, 600, 700];
    expect(snapWeight(550, have)).toBe(600);
    expect(snapWeight(650, have)).toBe(700);
    expect(snapWeight(450, have)).toBe(500);
    expect(snapWeight(300, have)).toBe(400);
    expect(snapWeight(900, have)).toBe(700);
    expect(snapWeight(450, [400, 700])).toBe(400);
    expect(snapWeight(500, [400, 700])).toBe(400);
    expect(snapWeight(350, [400, 700])).toBe(400);
    expect(snapWeight(600, [400, 500])).toBe(500);
  });

  it('measures snapped weights with the snapped face', () => {
    const s = 'Weighted label';
    expect(m.measure(s, { size: 15, weight: 550 })).toBe(
      m.measure(s, { size: 15, weight: 600 })
    );
    expect(m.measure(s, { size: 15, weight: 650 })).toBe(
      m.measure(s, { size: 15, weight: 700 })
    );
    expect(m.measure(s, { size: 15 })).toBe(
      m.measure(s, { size: 15, weight: 400 })
    );
  });

  it('chooses italic before weight, and an unknown family as the default', () => {
    const s = 'Stereotype';
    const italic = m.measure(s, { size: 11, italic: true });
    expect(italic).not.toBe(m.measure(s, { size: 11 }));
    expect(m.measure(s, { size: 11, italic: true, weight: 700 })).toBe(italic);
    expect(m.measure(s, { size: 11, family: 'Nope' })).toBe(
      m.measure(s, { size: 11 })
    );
  });

  it('says which families it has a face for', () => {
    expect(m.hasFamily?.('Inter Arabic')).toBe(true);
    expect(m.hasFamily?.('inter arabic')).toBe(true);
    expect(m.hasFamily?.('Courier New')).toBe(false);
    expect(m.hasFamily?.('mono')).toBe(false);
    expect(m.covers?.('Label', { size: 14, family: 'Inter Arabic' })).toBe(
      true
    );
    // measured with the default face, so the width is an estimate
    expect(m.covers?.('Label', { size: 14, family: 'Courier New' })).toBe(
      false
    );
  });

  it('measures a second family with its own face, by weight and italic', () => {
    // The bundled italic's widths under a family name of their own stand in
    // for a second font: they differ from the upright's on Latin text.
    const slanted: FaceData = {
      ...INTER_ARABIC_400_ITALIC,
      family: 'Slanted Face',
      italic: false,
    };
    const two = createTableMeasurer([...DEFAULT_FACES, slanted]);
    const s = 'Payment service';
    const own = two.measure(s, { size: 15, family: 'Slanted Face' });
    expect(own).toBe(m.measure(s, { size: 15, italic: true }));
    expect(own).not.toBe(m.measure(s, { size: 15 }));
    expect(two.hasFamily?.('Slanted Face')).toBe(true);
    // its only face serves every weight and style asked of it
    expect(
      two.measure(s, {
        size: 15,
        family: 'slanted face',
        weight: 700,
        italic: true,
      })
    ).toBe(own);
    // the default family keeps its own faces
    expect(two.measure(s, { size: 15 })).toBe(m.measure(s, { size: 15 }));
    expect(two.measure(s, { size: 15, weight: 700 })).toBe(
      m.measure(s, { size: 15, weight: 700 })
    );
  });

  it('uses only the faces it was given', () => {
    const one = createTableMeasurer([INTER_ARABIC_400]);
    expect(one.measure('Label', { size: 14, weight: 700 })).toBe(
      m.measure('Label', { size: 14, weight: 400 })
    );
    expect(one.id).not.toBe(m.id);
    expect(createTableMeasurer(DEFAULT_FACES).id).toBe(m.id);
    expect(createTableMeasurer([], { id: 'x' }).id).toBe('x');
    expect(() => createTableMeasurer([]).measure('a', { size: 1 })).toThrow();
  });

  it('rounds to 0.01 px once per measurement', () => {
    expect(roundPx(1.234)).toBe(1.23);
    expect(roundPx(1.235)).toBe(1.24);
    expect(roundPx(-0.004)).toBe(-0);
    expect(px14('Typography, AV')).toBe(roundPx((15352 * 14) / 2048));
    for (const text of ['Label', 'مرحبا', 'API v2 بوابة'])
      for (const size of [11, 12.5, 13, 14, 15]) {
        const w = m.measure(text, { size });
        expect(Math.round(w * 100) / 100).toBe(w);
      }
  });

  it('returns vertical metrics in px', () => {
    expect(m.metrics({ size: 2048 })).toEqual({
      ascent: 2814,
      descent: 1511,
      lineGap: 0,
    });
    expect(m.metrics({ size: 14 })).toEqual({
      ascent: roundPx((2814 * 14) / 2048),
      descent: roundPx((1511 * 14) / 2048),
      lineGap: 0,
    });
    expect(m.deterministic).toBe(true);
  });
});
