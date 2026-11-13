import { parseUnicodeRange } from '@drawsmith/core/text/build';
import { DEFAULT_FACES } from '@drawsmith/core/text/faces/default';
import { describe, expect, it } from 'vitest';
import { FUSTAT_RANGES, fromFallback, splitFallback } from './fallback';
import { flattenSvg } from './flatten';

const NS = 'xmlns="http://www.w3.org/2000/svg"';

describe('characters drawn from the family behind Fustat', () => {
  it('are the ones the bundled faces measure from it', () => {
    for (const face of DEFAULT_FACES) {
      expect(FUSTAT_RANGES).toEqual(
        parseUnicodeRange(face.unicodeRange?.[0] ?? '')
      );
      // every character its second table measures, but the format
      // characters, which draw nothing and stay where they are
      for (const range of (face.unicodeRange?.[1] ?? '').split(',')) {
        const [a, b] = range.slice(2).split('-');
        const from = Number.parseInt(a ?? '', 16);
        for (let cp = from; cp <= Number.parseInt(b ?? a ?? '', 16); cp++) {
          const ch = String.fromCodePoint(cp);
          expect(fromFallback(ch), ch).toBe(!/\p{Cf}/u.test(ch));
        }
      }
    }
    for (const ch of ['a', 'ب', ' ', '→', '⁧', '😀', '中'])
      expect(fromFallback(ch)).toBe(false);
    for (const ch of ['α', 'ж', '∞', '²']) expect(fromFallback(ch)).toBe(true);
  });

  it('are given a tspan naming Inter Arabic in the bundled family only', () => {
    expect(splitFallback('x² Αλφα', 'F')).toEqual([
      { kind: 'text', text: 'x' },
      {
        kind: 'element',
        name: 'tspan',
        attrs: [{ name: 'font-family', value: 'F' }],
        children: [{ kind: 'text', text: '²' }],
      },
      { kind: 'text', text: ' ' },
      {
        kind: 'element',
        name: 'tspan',
        attrs: [{ name: 'font-family', value: 'F' }],
        children: [{ kind: 'text', text: 'Αλφα' }],
      },
    ]);
    const out = flattenSvg(
      `<svg ${NS} style="font-family:var(--drawsmith-font)"><text font-weight="700">Ωμέγα plan</text><text font-family="'Brand'">Ωμέγα</text></svg>`,
      { families: { available: ['Brand'] } }
    );
    expect(out).toContain(
      `<text font-weight="700"><tspan font-family="'Inter Arabic', 'Noto Emoji'">Ωμέγα</tspan> plan</text>`
    );
    expect(out).toContain(
      `<text font-family="Brand, Fustat, 'Inter Arabic', 'Noto Emoji'">Ωμέγα</text>`
    );
  });
});
