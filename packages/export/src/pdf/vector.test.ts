/**
 * Shapes, lines, colours, opacity, shadows and turns as PDF drawing,
 * without text (which has tests of its own). The goldens draw core's own
 * golden SVGs, so they change only when drawing does, never with layout;
 * each is the file in a form a diff can show (`dumpPdf`), its first line
 * a hash of the bytes. After a deliberate change run the tests with `-u`
 * and read the diff.
 */
import { describe, expect, it } from 'vitest';
import { readText } from '../flatten/test-corpus';
import { flatRoot, writePdf } from './render';
import { contentOf, dumpPdf, pdfObjects } from './test-dump';

const GOLDEN = ['rotated', 'scene-words', 'fills', 'shapes', 'arrowheads'];

function source(name: string): string {
  return readText(`../../../core/src/svg/__golden__/${name}.svg`);
}

async function vector(svg: string, background?: boolean | string) {
  const { root } = flatRoot(
    svg,
    background === undefined ? {} : { background }
  );
  return writePdf(root, {}, undefined);
}

describe('vector drawing', () => {
  for (const name of GOLDEN)
    it(`draws ${name} as it did`, async () => {
      const { pdf } = await vector(source(name));
      await expect(dumpPdf(pdf)).toMatchFileSnapshot(
        `./__golden__/${name}.vector.txt`
      );
    });

  it('gives the same bytes twice', async () => {
    const a = await vector(source('scene-words'));
    const b = await vector(source('scene-words'));
    expect(Buffer.from(a.pdf).equals(Buffer.from(b.pdf))).toBe(true);
  });

  it('makes a page the diagram size, three quarters of a point a unit', async () => {
    const svg = source('rotated');
    const w = Number(/width="([\d.]+)"/.exec(svg)?.[1]);
    const h = Number(/height="([\d.]+)"/.exec(svg)?.[1]);
    const out = await vector(svg);
    expect(out.width).toBeCloseTo(w * 0.75, 6);
    expect(out.height).toBeCloseTo(h * 0.75, 6);
    expect(new TextDecoder().decode(out.pdf.slice(0, 9))).toBe('%PDF-1.7\n');
  });

  it('draws a faded item as a transparency group', async () => {
    const { pdf } = await vector(source('scene-words'));
    const objects = pdfObjects(pdf);
    const forms = objects.filter(o => o.dict.includes('/Subtype /Form'));
    expect(forms.length).toBeGreaterThan(0);
    for (const f of forms)
      expect(f.dict).toContain('/Group <</S /Transparency');
    expect(contentOf(pdf)).toMatch(/\/Fm\d+ Do/);
  });

  it('draws shadows as copies with their own alpha', async () => {
    const { pdf } = await vector(source('rotated'));
    const states = pdfObjects(pdf).filter(o => o.dict.includes('/ExtGState'));
    expect(states.some(s => /\/ca 0\.\d+/.test(s.dict))).toBe(true);
    expect(states.some(s => /\/CA 0\.\d+/.test(s.dict))).toBe(true);
  });

  it('turns a turned item with its matrix', async () => {
    const { pdf } = await vector(source('rotated'));
    // rotate(45 ...) and the like: a matrix with both off-diagonal terms
    expect(contentOf(pdf)).toMatch(
      /0\.\d+ 0\.\d+ -0\.\d+ 0\.\d+ [-\d.]+ [-\d.]+ cm/
    );
  });

  it('leaves the background out, or paints the colour asked for', async () => {
    const svg = source('rotated');
    const kept = contentOf((await vector(svg)).pdf);
    const none = contentOf((await vector(svg, false)).pdf);
    const red = contentOf((await vector(svg, '#ff0000')).pdf);
    expect(kept.split('\n').length).toBeGreaterThan(none.split('\n').length);
    expect(red).toContain('1 0 0 rg');
  });

  it('writes no date and an id from the content', async () => {
    const { pdf } = await vector(source('fills'));
    const text = new TextDecoder('latin1').decode(pdf);
    expect(text).not.toContain('CreationDate');
    expect(text).toMatch(/\/ID \[<[0-9a-f]{32}> <[0-9a-f]{32}>\]/);
  });

  it('ends with a cross-reference table that finds every object', async () => {
    const { pdf } = await vector(source('shapes'));
    const text = new TextDecoder('latin1').decode(pdf);
    const start = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(text)?.[1]);
    expect(text.slice(start, start + 4)).toBe('xref');
    const rows = text.slice(start).split('\n').slice(3);
    let n = 1;
    for (const row of rows) {
      const m = /^(\d{10}) 00000 n $/.exec(row);
      if (!m) break;
      expect(text.slice(Number(m[1]), Number(m[1]) + `${n} 0 obj`.length)).toBe(
        `${n} 0 obj`
      );
      n++;
    }
    expect(n).toBeGreaterThan(5);
  });
});
