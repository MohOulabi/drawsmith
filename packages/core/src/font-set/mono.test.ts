import { describe, expect, it } from 'vitest';
import { renderDiagram } from '../render';
import { createTableMeasurer } from '../text';
import { DEFAULT_FACES } from '../text/faces/default';
import { DEFAULT_THEME } from '../theme/theme';
import { fontFaceCss, fontSetMeasurer } from '.';
import { MONO_FONT_SET } from './mono';

interface NodeFs {
  existsSync(path: string): boolean;
}
interface NodeUrl {
  fileURLToPath(url: string): string;
}
// core compiles without Node's types
const FS: string = 'node:fs';
const URL_MODULE: string = 'node:url';

const CODE = 'const total = order.sum(42);';
const ARABIC = 'مجموع الطلب ٤٢';

function docOf(labels: string[], weight?: 400 | 500 | 600 | 700) {
  return {
    version: 1 as const,
    nodes: labels.map((label, i) => ({
      id: `n${i}`,
      label,
      style: { font: 'mono', ...(weight ? { fontWeight: weight } : {}) },
    })),
    edges: [],
  };
}

describe('the monospace font set', () => {
  it('is Cascadia Mono for the mono key, four faces with their files', async () => {
    expect(MONO_FONT_SET.keys).toEqual({ mono: 'Cascadia Mono' });
    const [family] = MONO_FONT_SET.families;
    expect(MONO_FONT_SET.families).toHaveLength(1);
    expect(family?.name).toBe('Cascadia Mono');
    expect(family?.faces.map(f => [f.weight, f.italic])).toEqual([
      [400, false],
      [500, false],
      [600, false],
      [700, false],
    ]);
    const fs = (await import(FS)) as NodeFs;
    const url = (await import(URL_MODULE)) as NodeUrl;
    for (const [face, name] of [
      [family?.faces[0], 'Regular'],
      [family?.faces[1], 'Medium'],
      [family?.faces[2], 'SemiBold'],
      [family?.faces[3], 'Bold'],
    ] as const) {
      expect(face?.urls).toEqual([
        expect.stringMatching(new RegExp(`/CascadiaMono-${name}\\.woff2$`)),
      ]);
      expect(face?.files).toEqual([
        expect.stringMatching(new RegExp(`/CascadiaMono-${name}\\.ttf$`)),
      ]);
      for (const file of [face?.urls?.[0], face?.files?.[0]])
        expect(
          fs.existsSync(url.fileURLToPath(file as string)),
          String(file)
        ).toBe(true);
    }
  });

  it('measures mono labels from its tables, Latin and Arabic, in every weight', async () => {
    for (const weight of [400, 500, 600, 700] as const) {
      const doc = docOf([CODE, ARABIC], weight);
      const result = await renderDiagram(doc, {
        fontSet: MONO_FONT_SET,
        colors: 'light',
      });
      if (result.status !== 'ok') throw new Error(result.status);
      expect(result.deterministic).toBe(true);
      expect(result.warnings).toEqual([]);
      expect(result.svg).toContain(
        `--drawsmith-font-mono:${DEFAULT_THEME.fonts.mono};`
      );
      expect(DEFAULT_THEME.fonts.mono).toMatch(/^'Cascadia Mono', /);
      const plain = await renderDiagram(doc, { colors: 'light' });
      if (plain.status !== 'ok') throw new Error(plain.status);
      expect(plain.warnings.map(w => w.code)).toContain('font-not-measured');
    }
    // a label at the node's own weight, 500, has its own face
    const result = await renderDiagram(docOf([CODE, ARABIC]), {
      fontSet: MONO_FONT_SET,
      colors: 'light',
    });
    if (result.status !== 'ok') throw new Error(result.status);
    expect(result.deterministic).toBe(true);
    expect(result.warnings).toEqual([]);
  });

  it('gives every character it has one width, as a monospace face does', () => {
    const measurer = fontSetMeasurer(
      MONO_FONT_SET,
      createTableMeasurer(DEFAULT_FACES)
    );
    for (const weight of [400, 500, 600, 700]) {
      const style = { family: 'Cascadia Mono', size: 20, weight };
      for (const text of [CODE, 'iiiiWWWW', 'كتاب١٢٣', 'İŁŚŞĞ'])
        expect(measurer.covers?.(text, style), text).toBe(true);
      // every cell alike: the same width for any text of the same length
      const cells = (n: number) => measurer.measure('x'.repeat(n), style);
      expect(measurer.measure('i', style)).toBeGreaterThan(0);
      expect(measurer.measure('iiiiWWWW', style)).toBe(cells(8));
      expect(measurer.measure(CODE, style)).toBe(cells(CODE.length));
      expect(measurer.measure('İŁŚŞĞ', style)).toBe(cells(5));
      expect(measurer.measure('كتاب', style)).toBe(cells(4));
      // the lam and alef ligature takes one cell, as the face draws it
      expect(measurer.measure('سلام', style)).toBe(cells(3));
    }
  });

  it("gives the page CSS naming each face's file", () => {
    const css = fontFaceCss(MONO_FONT_SET);
    for (const [weight, name] of [
      [400, 'Regular'],
      [500, 'Medium'],
      [600, 'SemiBold'],
      [700, 'Bold'],
    ] as const)
      expect(css).toMatch(
        new RegExp(
          `font-family: "Cascadia Mono";\\n  src: url\\("[^"]*/CascadiaMono-${name}\\.woff2"\\) format\\("woff2"\\);\\n  font-weight: ${weight};`
        )
      );
    expect(css.match(/unicode-range: U\+0020-007E,/g)).toHaveLength(4);
  });
});
