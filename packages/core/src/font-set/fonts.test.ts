import { describe, expect, it } from 'vitest';
import { renderDiagram } from '../render';
import { shapeRegistry } from '../shapes';
import { measure } from '../svg';
import { createTableMeasurer } from '../text';
import { FUSTAT_700 } from '../text/faces/700';
import { DEFAULT_FACES } from '../text/faces/default';
import { fontSetTheme } from '../theme';
import { DEFAULT_THEME } from '../theme/theme';
import {
  createFontSet,
  fontChoices,
  fontFaceCss,
  fontSetFamilies,
  fontSetForPage,
  fontSetMeasurer,
} from '.';
import { fustatFace, fustatUnits } from './test-fustat';

// Building Fustat's tables shapes every pair of its letters with HarfBuzz.
const BUILD = 120_000;

const BASE = createTableMeasurer(DEFAULT_FACES);
const LIMIT_PX = 0.01;
const AT = 15;

const LATIN = [
  'Payment service',
  'Checkout -> Ledger: “quoted”',
  'AVAWAY, To: "Wolf" & Co.',
  'Kafka (v2.3) 99%',
];
const ARABIC = ['مرحبا بالعالم', 'خدمة الدفع', 'لا إله، لأن', 'طلب ١٢٣ جديد'];

/** The bundled bold, under another name and weight: a second family to
 *  measure where its widths need not be real. */
const SECOND = {
  ...FUSTAT_700,
  family: 'Second',
  weight: 400,
  tables: FUSTAT_700.tables.slice(0, 1),
  unicodeRange: FUSTAT_700.unicodeRange?.slice(0, 1) ?? [],
};

describe('a font set', () => {
  it('groups faces into families and sorts them', () => {
    const set = createFontSet({
      faces: [
        { face: { ...SECOND, weight: 700 } },
        { face: { ...SECOND, family: 'second' }, url: '/s.woff2' },
        { face: { ...SECOND, italic: true } },
      ],
      keys: { mono: 'SECOND' },
    });
    expect(set.families.map(f => f.name)).toEqual(['Second']);
    expect(set.families[0]?.faces.map(f => [f.weight, f.italic])).toEqual([
      [400, false],
      [700, false],
      [400, true],
    ]);
    expect(set.keys).toEqual({ mono: 'Second' });
    expect(fontSetFamilies(set)).toEqual(['Second']);
    expect(fontChoices(set)).toEqual([
      {
        family: 'Second',
        faces: [
          { weight: 400, italic: false },
          { weight: 700, italic: false },
          { weight: 400, italic: true },
        ],
        keys: ['mono'],
      },
    ]);
    expect(set.id).toMatch(/^[0-9a-f]{16}$/);
  });

  it('refuses what cannot be right', () => {
    expect(() =>
      createFontSet({ faces: [{ face: SECOND }, { face: SECOND }] })
    ).toThrow(/two 400 faces/);
    expect(() =>
      createFontSet({ faces: [{ face: SECOND }], keys: { mono: 'Other' } })
    ).toThrow(/no face of/);
    expect(() =>
      createFontSet({ faces: [{ face: SECOND, url: ['a', 'b'] }] })
    ).toThrow(/1 tables and 2 URLs/);
    for (const family of ['Fustat', 'inter arabic'])
      expect(() =>
        createFontSet({ faces: [{ face: { ...SECOND, family } }] })
      ).toThrow(/bundled/);
  });

  it('gives the page its @font-face rules, the last file first', () => {
    const set = createFontSet({
      faces: [
        {
          face: {
            ...SECOND,
            tables: ['a', 'b'],
            unicodeRange: ['U+0020-007E', 'U+0600-06FF'],
          },
          url: ['/latin.woff2', '/arabic.woff2'],
        },
      ],
    });
    expect(fontFaceCss(set)).toBe(
      '@font-face {\n  font-family: "Second";\n  src: url("/arabic.woff2") format("woff2");\n  font-weight: 400;\n  font-style: normal;\n  font-display: block;\n  unicode-range: U+0600-06FF;\n}\n' +
        '@font-face {\n  font-family: "Second";\n  src: url("/latin.woff2") format("woff2");\n  font-weight: 400;\n  font-style: normal;\n  font-display: block;\n  unicode-range: U+0020-007E;\n}\n'
    );
  });

  it('leaves its files out for a page', () => {
    const set = createFontSet({
      faces: [{ face: SECOND, file: new Uint8Array(4), url: '/s.woff2' }],
    });
    const page = fontSetForPage(set);
    expect(page.families[0]?.faces[0]?.files).toBeUndefined();
    expect(page.families[0]?.faces[0]?.urls).toEqual(['/s.woff2']);
    expect(page.id).toBe(set.id);
  });

  it('names its families first in the stacks of the keys it gives', () => {
    const set = createFontSet({
      faces: [{ face: SECOND }],
      keys: { mono: 'Second' },
    });
    const theme = fontSetTheme(set, DEFAULT_THEME);
    expect(theme.fonts.mono).toBe(`'Second', ${DEFAULT_THEME.fonts.mono}`);
    expect(theme.fonts.sans).toBe(DEFAULT_THEME.fonts.sans);
    const none = createFontSet({ faces: [{ face: SECOND }] });
    expect(fontSetTheme(none, DEFAULT_THEME)).toBe(DEFAULT_THEME);
  });
});

describe('a font set with Fustat', () => {
  const set = (): ReturnType<typeof createFontSet> =>
    createFontSet({
      faces: [{ face: fustatFace(400) }, { face: fustatFace(700) }],
    });

  it(
    'measures Latin and Arabic as HarfBuzz shapes them',
    () => {
      const m = fontSetMeasurer(set(), BASE);
      for (const weight of [400, 700])
        for (const line of [...LATIN, ...ARABIC]) {
          const style = { family: 'Fustat Variable', size: 1000, weight };
          expect(m.covers?.(line, style), line).toBe(true);
          const diff = m.measure(line, style) - fustatUnits(line, weight);
          expect(
            (Math.abs(diff) * AT) / 1000,
            `${line} at ${weight}`
          ).toBeLessThanOrEqual(LIMIT_PX);
        }
    },
    BUILD
  );

  it(
    'measures each block in its own face, and the rest as before',
    () => {
      const doc = {
        version: 1 as const,
        nodes: [
          {
            id: 'f',
            label: 'Payment service',
            style: { font: 'Fustat Variable' },
          },
          { id: 'a', label: 'خدمة الدفع', style: { font: 'Fustat Variable' } },
          { id: 'd', label: 'Payment service' },
        ],
        edges: [],
      };
      const measurer = fontSetMeasurer(set(), BASE);
      const withSet = measure(doc, { shapes: shapeRegistry(), measurer });
      const without = measure(
        { ...doc, nodes: [doc.nodes[2] as (typeof doc.nodes)[number]] },
        { shapes: shapeRegistry(), measurer: BASE }
      );
      const width = (id: string) =>
        withSet.nodes.find(n => n.id === id)?.label.widths[0];
      const size = DEFAULT_THEME.node.fontSize;
      const weight = DEFAULT_THEME.node.fontWeight;
      expect(width('f')).toBe(
        measurer.measure('Payment service', {
          family: 'Fustat Variable',
          size,
          weight,
        })
      );
      expect(width('f')).not.toBe(width('d'));
      expect(width('a')).toBe(
        measurer.measure('خدمة الدفع', {
          family: 'Fustat Variable',
          size,
          weight,
        })
      );
      expect(withSet.sizes.nodes[2]).toEqual(without.sizes.nodes[0]);
      expect(withSet.deterministic).toBe(true);
      // 500 has no face of its own: drawn and measured from 400
      expect(withSet.notes.map(n => [n.code, n.id])).toEqual([
        ['font-face-missing', 'f'],
      ]);
    },
    BUILD
  );

  it(
    'draws the family in the SVG and warns once per face it lacks',
    async () => {
      const result = await renderDiagram(
        {
          version: 1,
          nodes: [
            { id: 'a', label: 'Fustat', style: { font: 'Fustat Variable' } },
            {
              id: 'b',
              label: 'Bold',
              style: { font: 'Fustat Variable', fontWeight: 600 },
            },
            {
              id: 'c',
              label: 'Bold too',
              style: { font: 'Fustat Variable', fontWeight: 600 },
            },
            { id: 'd', label: 'Default' },
          ],
          edges: [],
        },
        {
          fontSet: createFontSet({
            faces: [{ face: fustatFace(400) }, { face: fustatFace(700) }],
          }),
          colors: 'light',
        }
      );
      expect(result.status).toBe('ok');
      if (result.status !== 'ok') return;
      expect(result.svg).toContain('font-family="Fustat Variable"');
      expect(result.deterministic).toBe(true);
      const notes = result.warnings.filter(w => w.code === 'font-face-missing');
      expect(notes.map(n => n.id)).toEqual(['a', 'b']);
      expect(notes[1]?.message).toBe(
        '"Fustat Variable" 600 has no face, so its 700 face draws it, as it was measured (b, c).'
      );
    },
    BUILD
  );

  it(
    'names a face a browser would make up',
    () => {
      const m = fontSetMeasurer(
        createFontSet({ faces: [{ face: fustatFace(400) }] }),
        BASE
      );
      const at = (weight: number, italic = false) =>
        m.missingFace?.({
          family: 'Fustat Variable',
          size: 15,
          weight,
          italic,
        });
      expect(at(400)).toBeUndefined();
      expect(at(700)).toBe(
        '"Fustat Variable" 700 has no face, so a browser thickens its 400 face, which may draw wider than it was measured'
      );
      expect(at(400, true)).toMatch(/slants its 400 face/);
      expect(at(700, true)).toMatch(/thickens and slants/);
      // the bundled family says nothing
      expect(m.missingFace?.({ size: 15, weight: 700, italic: true })).toBe(
        undefined
      );
    },
    BUILD
  );

  it(
    'measures and draws a theme key the set gives in its family',
    async () => {
      const doc = {
        version: 1 as const,
        nodes: [
          {
            id: 'm',
            label: 'Payment service and its ledger of record',
            style: { font: 'mono' },
          },
        ],
        edges: [],
      };
      const fontSet = createFontSet({
        faces: [{ face: fustatFace(400) }, { face: fustatFace(700) }],
        keys: { mono: 'Fustat Variable' },
      });
      const result = await renderDiagram(doc, { fontSet, colors: 'light' });
      if (result.status !== 'ok') throw new Error(result.status);
      expect(result.svg).toContain('font-family="var(--drawsmith-font-mono)"');
      expect(result.svg).toContain(
        `--drawsmith-font-mono:'Fustat Variable', ${DEFAULT_THEME.fonts.mono}`
      );
      expect(result.warnings.map(w => w.code)).toEqual(['font-face-missing']);
      const plain = await renderDiagram(doc, { colors: 'light' });
      if (plain.status !== 'ok') throw new Error(plain.status);
      expect(plain.warnings.map(w => w.code)).toEqual(['font-not-measured']);
      expect(result.width).not.toBe(plain.width);
    },
    BUILD
  );
});
