/**
 * Text in the PDF: set in the bundled fonts by HarfBuzz, readable back by
 * pdf.js, Arabic in its own order, and as wide as the engine measured it.
 */
import { createTableMeasurer } from '@drawsmith/core/text';
import { DEFAULT_FACES } from '@drawsmith/core/text/faces/default';
import { beforeAll, describe, expect, it } from 'vitest';
import { flattenSvg } from '../../flatten/flatten';
import {
  type CorpusScene,
  corpusScenes,
  readText,
  svgOf,
} from '../../flatten/test-corpus';
import { parseXml, type XmlElement, type XmlNode } from '../../flatten/xml';
import { rootOf } from '../../png/prepare';
import { textStyles } from '../draw';
import { renderPdf } from '../index';
import { fontSources } from '../sources';
import { dumpPdf, pdfObjects } from '../test-dump';
import { readPdf } from '../test-read';
import { FaceBook } from './faces';
import { setText } from './index';
import { loadHarfBuzz } from './shape';

const BIDI = /[؜‎‏‪-‮⁦-⁩]/g;

function golden(name: string): string {
  return readText(`../../../core/src/svg/__golden__/${name}.svg`);
}

/** The stretches of a line by face: its text with the size and weight
 *  each `tspan` gives, neighbours of one face joined. */
function facesOf(
  el: XmlElement,
  base: { size: number; weight: number }
): { text: string; style: { size: number; weight: number } }[] {
  const out: { text: string; style: { size: number; weight: number } }[] = [];
  const walk = (node: XmlElement, style: { size: number; weight: number }) => {
    for (const c of node.children)
      if (c.kind === 'text') {
        const last = out[out.length - 1];
        if (
          last &&
          last.style.size === style.size &&
          last.style.weight === style.weight
        )
          last.text += c.text;
        else out.push({ text: c.text, style });
      } else if (c.kind === 'element') {
        const a = (n: string) => c.attrs.find(x => x.name === n)?.value;
        walk(c, {
          size: Number.parseFloat(a('font-size') ?? '') || style.size,
          weight: Number.parseFloat(a('font-weight') ?? '') || style.weight,
        });
      }
  };
  walk(el, base);
  return out
    .map(p => ({ ...p, text: p.text.replace(BIDI, '') }))
    .filter(p => p.text !== '');
}

function textOf(el: XmlElement): string {
  return el.children
    .map(c =>
      c.kind === 'text' ? c.text : c.kind === 'element' ? textOf(c) : ''
    )
    .join('');
}

/** Each text element of an SVG, as it reads. */
function lines(svg: string): string[] {
  const out: string[] = [];
  const walk = (nodes: XmlNode[]) => {
    for (const n of nodes)
      if (n.kind === 'element') {
        if (n.name === 'text')
          out.push(textOf(n).replace(BIDI, '').replace(/\s+/g, ' ').trim());
        else if (n.name !== 'title' && n.name !== 'desc') walk(n.children);
      }
  };
  walk(parseXml(svg));
  return out.filter(Boolean);
}

/** The `/ActualText` strings of a PDF's content, decoded. */
function actualTexts(pdf: Uint8Array): string[] {
  const out: string[] = [];
  for (const o of pdfObjects(pdf)) {
    if (!o.stream) continue;
    const s = new TextDecoder('latin1').decode(o.stream);
    for (const m of s.matchAll(/\/ActualText <feff([0-9a-f]*)>/g)) {
      const hex = m[1] as string;
      let t = '';
      for (let i = 0; i < hex.length; i += 4)
        t += String.fromCharCode(Number.parseInt(hex.slice(i, i + 4), 16));
      out.push(t);
    }
    for (const m of s.matchAll(/\/ActualText \(([^)]*)\)/g))
      out.push(m[1] as string);
  }
  return out;
}

const isLatin = (s: string) =>
  /^[\p{Script=Latin}\p{Script=Common}]+$/u.test(s);
const isArabic = (s: string) => /\p{Script=Arabic}/u.test(s);

describe('text in a PDF', () => {
  for (const name of ['labels', 'sequence-rtl', 'scene-words', 'sequence-free'])
    it(`sets ${name} as it did`, async () => {
      const { pdf } = await renderPdf(golden(name));
      await expect(dumpPdf(pdf)).toMatchFileSnapshot(
        `../__golden__/${name}.txt`
      );
    });

  it('reads back as the SVG wrote it, line by line', async () => {
    for (const name of ['labels', 'class-and-er', 'sequence', 'shapes']) {
      const svg = golden(name);
      const { pdf, warnings } = await renderPdf(svg);
      expect(warnings).toEqual([]);
      const read = await readPdf(pdf);
      const got = new Set(read.text.map(t => t.trim()));
      for (const line of lines(flattenSvg(svg)).filter(isLatin))
        expect(got.has(line), `${name}: ${line}`).toBe(true);
    }
  });

  it('gives each right-to-left line its text in the order it was written', async () => {
    for (const name of ['labels', 'sequence-rtl']) {
      const svg = golden(name);
      const { pdf } = await renderPdf(svg);
      const actual = actualTexts(pdf);
      const arabic = lines(flattenSvg(svg)).filter(isArabic);
      expect(arabic.length).toBeGreaterThan(0);
      for (const line of arabic)
        expect(actual, `${name}: ${line}`).toContain(line);
      // a reader that knows no /ActualText still finds each letter
      const read = (await readPdf(pdf)).text.join(' ');
      for (const line of arabic)
        for (const word of line
          .split(' ')
          .map(w => w.replace(/[^\p{L}\p{M}]/gu, ''))
          .filter(w => isArabic(w) && !/ل[اأإآ]/.test(w)))
          expect(read, word).toContain(word);
    }
  });

  it('marks the language only where the script tells it, or as given', async () => {
    const rtl = await readPdf((await renderPdf(golden('sequence-rtl'))).pdf);
    expect(rtl.info.Language).toBe('ar');
    const hebrew = await renderPdf(
      '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="20"><text x="2" y="14">שלום</text></svg>'
    );
    expect((await readPdf(hebrew.pdf)).info.Language).toBe('he');
    // Latin text may be in any of many languages: none is claimed
    const ltr = await renderPdf(golden('shapes'));
    expect((await readPdf(ltr.pdf)).info.Language ?? null).toBeNull();
    expect(new TextDecoder('latin1').decode(ltr.pdf)).not.toContain('/Lang');
    const given = await readPdf(
      (await renderPdf(golden('shapes'), { lang: 'fr' })).pdf
    );
    expect(given.info.Language).toBe('fr');
  });

  it('embeds each face once, cut down, with no font name left to chance', async () => {
    const { pdf } = await renderPdf(golden('labels'));
    const fonts = pdfObjects(pdf).filter(o =>
      o.dict.includes('/Subtype /Type0')
    );
    const names = fonts.map(
      f => /\/BaseFont \/([A-Z]{6})\+(\S+)/.exec(f.dict)?.[2]
    );
    expect(new Set(names).size).toBe(names.length);
    expect(names).toContain('Fustat-Regular');
    const files = pdfObjects(pdf).filter(o => o.dict.includes('/Length1'));
    for (const f of files) expect(f.stream?.length ?? 0).toBeLessThan(60_000);
  });
});

/**
 * How far a shaped line may be from the width the engine measured, in SVG
 * units. The engine's tables hold HarfBuzz's advances rounded to a
 * hundredth of a unit, and lines are measured to the hundredth too, so
 * two hundredths of a unit is the most two honest sums can be apart.
 */
const WIDTH_TOLERANCE = 0.02;

describe('shaped widths against the engine', () => {
  let scenes: CorpusScene[] = [];
  beforeAll(async () => {
    scenes = await corpusScenes();
  }, 60_000);

  it('sets every corpus line as wide as the engine measured it', async () => {
    const measurer = createTableMeasurer(DEFAULT_FACES);
    const { sources, fallbacks } = await fontSources({});
    const book = new FaceBook(sources);
    const mismatches: string[] = [];
    let compared = 0;
    let arabic = 0;
    for (const { name, scene } of scenes) {
      const root = rootOf(
        parseXml(flattenSvg(svgOf(scene), { colors: 'light' }))
      );
      const { layouts } = await setText(root, book, fallbacks, loadHarfBuzz);
      for (const [el, style] of textStyles(root)) {
        const placed = layouts.get(el);
        const text = textOf(el).replace(BIDI, '').replace(/\s+/g, ' ').trim();
        if (!placed || !text) continue;
        const weight = Number.parseFloat(style.weight) || 400;
        const measured = { size: style.size, weight };
        if (measurer.covers && !measurer.covers(text, measured)) continue;
        /* A line in several looks is measured as the engine measures it:
           each stretch of one face apart, its joiners with it, added and
           rounded. A line one run covers whole is in that run's face, which
           may not be the line's own (a bold label of a weight 500 line). */
        const pieces = facesOf(el, measured);
        const want =
          pieces.length > 1
            ? Math.round(
                pieces.reduce(
                  (n, p) => n + measurer.measure(p.text, p.style),
                  0
                ) * 100
              ) / 100
            : measurer.measure(text, pieces[0]?.style ?? measured);
        compared++;
        if (isArabic(text)) arabic++;
        const off = placed.width - want;
        if (Math.abs(off) > WIDTH_TOLERANCE)
          mismatches.push(
            `${name}: "${text}" ${style.size}px ${weight}: measured ${want}, shaped ${placed.width.toFixed(3)} (${off > 0 ? '+' : ''}${off.toFixed(3)})`
          );
      }
    }
    expect(compared).toBeGreaterThan(500);
    expect(arabic).toBeGreaterThan(10);
    expect(mismatches, mismatches.join('\n')).toEqual([]);
  });
});
