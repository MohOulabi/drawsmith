import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DiagramDoc } from '@drawsmith/core';
import type { FontSet } from '@drawsmith/core/font-set';
import { renderDiagram } from '@drawsmith/core/render';
import type {
  SceneElement,
  SceneItem,
  SceneTransform,
} from '@drawsmith/core/svg';
import { createTableMeasurer, type FaceData } from '@drawsmith/core/text';
import { FUSTAT_700 } from '@drawsmith/core/text/faces/700';
import { DEFAULT_FACES } from '@drawsmith/core/text/faces/default';
import { Resvg } from '@resvg/resvg-js';
import { describe, expect, it } from 'vitest';
import { flattenSvg } from '../flatten/flatten';
import { corpusScenes, svgOf } from '../flatten/test-corpus';
import { fontFamilies } from '../fonts/names';
import {
  bundledFontDir,
  bundledFontFiles,
  renderDiagramPng,
  renderPng,
} from './index';
import { renameFont } from './test-fonts';
import { PIXEL_CASES, pixelHash, recordedHashes } from './test-pixels';
import { decodePng, type Image } from './test-png';

const FLOW = 'flowchart LR\n  A[Start] --> B{Ready?}\n  B -->|yes| C[Ship]';

async function svgOfText(text: string): Promise<string> {
  const r = await renderDiagram(text);
  if (r.status !== 'ok') throw new Error(r.status);
  return r.svg;
}

function pixel(image: Image, x: number, y: number): number[] {
  const i = (y * image.width + x) * 4;
  return [...image.data.subarray(i, i + 4)];
}

/** How many pixels in a box are not the colour of its corner. */
function ink(
  image: Image,
  x0 = 0,
  y0 = 0,
  x1 = image.width,
  y1 = image.height
): number {
  const bg = pixel(image, x0, y0).join();
  let n = 0;
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) if (pixel(image, x, y).join() !== bg) n++;
  return n;
}

function textSvg(
  text: string,
  family = "Fustat, 'Inter Arabic', 'Noto Emoji'"
): string {
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60" viewBox="0 0 120 60">' +
    '<rect width="120" height="60" fill="#ffffff"/>' +
    `<text x="10" y="44" font-size="36" font-family="${family}" fill="#000000">${text}</text></svg>`
  );
}

/** Inter Arabic's whole bold file from core: a font with Latin letters
 *  that are not the bundled family's (the PNG entries ship Inter Arabic
 *  cut to what Fustat lacks). */
const INTER_BOLD = new URL(
  '../../../core/fonts/InterArabic-Bold.ttf',
  import.meta.url
).pathname;

describe('renderPng on a server', () => {
  it('draws an SVG from renderDiagram at the scale asked', async () => {
    const svg = await svgOfText(FLOW);
    const one = await renderPng(svg);
    const two = await renderPng(svg, { scale: 2 });
    const image = decodePng(two.png);
    expect([image.width, image.height]).toEqual([two.width, two.height]);
    expect(two.width).toBe(one.width * 2);
    expect(two.height).toBe(one.height * 2);
    expect(ink(image)).toBeGreaterThan(1000);
  });

  it('gives the same bytes for the same input, run after run', async () => {
    const svg = await svgOfText(FLOW);
    const a = await renderPng(svg, { scale: 2, colors: 'dark' });
    const b = await renderPng(svg, { scale: 2, colors: 'dark' });
    expect(Buffer.from(a.png).equals(Buffer.from(b.png))).toBe(true);
  });

  it('keeps an alpha channel with a transparent background', async () => {
    const svg = await svgOfText(FLOW);
    const clear = decodePng((await renderPng(svg, { background: false })).png);
    expect(pixel(clear, 0, 0)[3]).toBe(0);
    expect(pixel(clear, clear.width - 1, clear.height - 1)[3]).toBe(0);
    const drawn = decodePng((await renderPng(svg)).png);
    expect(pixel(drawn, 0, 0)[3]).toBe(255);
    const red = decodePng(
      (await renderPng(svg, { background: '#ff0000' })).png
    );
    expect(pixel(red, 0, 0)).toEqual([255, 0, 0, 255]);
  });

  it('draws in dark colours when asked', async () => {
    const svg = await svgOfText(FLOW);
    const light = decodePng((await renderPng(svg)).png);
    const dark = decodePng((await renderPng(svg, { colors: 'dark' })).png);
    const lum = (p: number[]) => (p[0] ?? 0) + (p[1] ?? 0) + (p[2] ?? 0);
    expect(lum(pixel(light, 1, 1))).toBeGreaterThan(600);
    expect(lum(pixel(dark, 1, 1))).toBeLessThan(150);
  });

  it('refuses a picture over the limit with a clear error', async () => {
    const svg = await svgOfText(FLOW);
    await expect(renderPng(svg, { scale: 2, maxPixels: 100 })).rejects.toThrow(
      /over the limit of 100 pixels \(maxPixels\)/
    );
  });

  it('throws on what is not an SVG', async () => {
    await expect(renderPng('<html>')).rejects.toThrow();
  });

  it('draws emoji as outlines from the bundled emoji face', async () => {
    const emoji = decodePng((await renderPng(textSvg('🚀'))).png);
    const cjk = decodePng((await renderPng(textSvg('中'))).png);
    const box: [number, number, number, number] = [8, 8, 52, 52];
    const area = 44 * 44;
    const drawn = ink(emoji, ...box);
    /* Not empty: a fair part of its square is inked. */
    expect(drawn).toBeGreaterThan(area * 0.15);
    /* Not a box: the empty box a missing glyph draws (as for Chinese
       here) is another shape altogether. */
    let differ = 0;
    for (let y = box[1]; y < box[3]; y++)
      for (let x = box[0]; x < box[2]; x++)
        if (pixel(emoji, x, y).join() !== pixel(cjk, x, y).join()) differ++;
    expect(differ).toBeGreaterThan(area * 0.15);
  });

  it('draws the corpus emoji, which a renderer without the face leaves out', async () => {
    const scene = (await corpusScenes()).find(
      s => s.name === 'flowchart-cjk-emoji-release'
    )?.scene;
    if (!scene) throw new Error('corpus diagram missing');
    const svg = svgOf(scene);
    const withEmoji = decodePng((await renderPng(svg)).png);
    const text = bundledFontFiles().filter(f => !f.includes('NotoEmoji'));
    const without = new Resvg(flattenSvg(svg), {
      font: {
        fontFiles: text,
        loadSystemFonts: false,
        defaultFontFamily: 'Fustat',
      },
      logLevel: 'off',
    }).render().pixels;
    let differ = 0;
    for (let i = 0; i < withEmoji.data.length; i += 4)
      if (withEmoji.data[i] !== without[i]) differ++;
    expect(differ).toBeGreaterThan(200);
  });

  it('uses a font a host registers, under a family of its own', async () => {
    const bold = readFileSync(INTER_BOLD);
    const brand = renameFont(new Uint8Array(bold), 'Test Brand');
    const svg = textSvg('Hello', "'Test Brand'");
    const plain = decodePng((await renderPng(svg)).png);
    const own = decodePng(
      (await renderPng(svg, { fallbackFonts: [brand] })).png
    );
    /* Without it the text falls back to the bundled Fustat Regular; with it
       Inter's bold outlines are drawn. */
    expect(ink(own)).toBeGreaterThan(ink(plain) * 1.15);
  });

  it('draws a block set in a second family in that family', async () => {
    // The bundled bold under a family name and weight of its own stands
    // in for a second font: its tables measure the block, its file draws
    // it.
    const bold = readFileSync(join(bundledFontDir(), 'Fustat-Bold.ttf'));
    const slanted = renameFont(new Uint8Array(bold), 'Slanted Face');
    expect(fontFamilies(slanted)).toEqual(['Slanted Face']);
    const face: FaceData = {
      ...FUSTAT_700,
      family: 'Slanted Face',
      weight: 500,
    };
    const drawn = await renderDiagram(
      {
        version: 1,
        nodes: [
          { id: 'a', label: 'Slanted words', style: { font: 'Slanted Face' } },
        ],
        edges: [],
      },
      {
        colors: 'light',
        measurer: createTableMeasurer([...DEFAULT_FACES, face]),
      }
    );
    if (drawn.status !== 'ok') throw new Error(drawn.status);
    expect(drawn.warnings).toEqual([]);
    const svg = drawn.svg;
    expect(svg).toContain('font-family="Slanted Face"');
    const own = await renderPng(svg, { fallbackFonts: [slanted], scale: 2 });
    // the same text in the bundled medium face, and in the bundled bold
    const bundled = await renderPng(svg, { scale: 2 });
    const asBold = await renderPng(
      svg
        .replace('font-family="Slanted Face" ', '')
        .replace('font-weight="500"', 'font-weight="700"'),
      { scale: 2 }
    );
    const pixels = (png: Uint8Array) => decodePng(png).data;
    expect(Buffer.compare(pixels(own.png), pixels(bundled.png))).not.toBe(0);
    // glyphs, not boxes: the very outlines of the face it was given
    expect(Buffer.compare(pixels(own.png), pixels(asBold.png))).toBe(0);
    expect(ink(decodePng(own.png))).toBeGreaterThan(0);
  });

  it('reads extra fonts as files and as WOFF', async () => {
    const path = INTER_BOLD;
    const svg = textSvg('Hi');
    const a = await renderPng(svg, { fallbackFonts: [path] });
    expect(a.width).toBe(120);
    await expect(
      renderPng(svg, {
        fallbackFonts: [new Uint8Array([0x77, 0x4f, 0x46, 0x32, 0, 0])],
      })
    ).rejects.toThrow(/WOFF2/);
  });

  it('says which font given it left out, and why', async () => {
    const svg = textSvg('Hi');
    const notThere = join(bundledFontDir(), 'No-Such-Font.ttf');
    const notAFont = new URL('../../package.json', import.meta.url).pathname;
    const plain = await renderPng(svg);
    expect(plain.warnings).toEqual([]);
    const given = await renderPng(svg, {
      fallbackFonts: [notThere, notAFont, new Uint8Array(64)],
    });
    expect(given.warnings.map(w => [w.from, w.code])).toEqual([
      ['png', 'font-unreadable'],
      ['png', 'font-unreadable'],
      ['png', 'font-unreadable'],
    ]);
    expect(given.warnings[0]?.message).toContain(notThere);
    expect(given.warnings[0]?.message).toContain('is not there');
    expect(given.warnings[1]?.message).toContain(notAFont);
    expect(given.warnings[1]?.message).toContain('not a TrueType');
    expect(given.warnings[2]?.message).toContain('fallbackFonts[2]');
    // drawn with the fonts that could be read, as before
    expect(Buffer.compare(given.png, plain.png)).toBe(0);
  });

  it('says which characters no font given has', async () => {
    const japanese = await renderPng(textSvg('Hi 日本日'));
    expect(japanese.warnings.map(w => w.code)).toEqual(['glyph-missing']);
    expect(japanese.warnings[0]?.message).toContain('日 (U+65E5), 本 (U+672C)');
    expect(japanese.warnings[0]?.message).toContain('fallbackFonts');
    // Ĉ is in Inter Arabic in full and in none of the bundled files
    const svg = textSvg('Ĉu?');
    expect((await renderPng(svg)).warnings.map(w => w.code)).toEqual([
      'glyph-missing',
    ]);
    expect(
      (await renderPng(svg, { fallbackFonts: [INTER_BOLD] })).warnings
    ).toEqual([]);
    // the machine's fonts may have them: nothing can be said
    expect(
      (await renderPng(textSvg('日本'), { systemFonts: true })).warnings
    ).toEqual([]);
    // emoji, Arabic, Greek and their joiners are all in the bundled fonts
    expect(
      (await renderPng(textSvg('مرحبا αβγ 👍🏽 👩‍💻 ❤️'))).warnings
    ).toEqual([]);
  });
});

describe('a font set face given as several files', () => {
  // One face of one family in two files, as a font split by script is
  // given: Fustat, which has no Ĉ, and Inter Arabic in full, which has.
  const named = (file: string) =>
    renameFont(new Uint8Array(readFileSync(file)), 'Split Brand');
  const latin = named(join(bundledFontDir(), 'Fustat-Regular.ttf'));
  const wide = named(
    new URL('../../../core/fonts/InterArabic-Regular.ttf', import.meta.url)
      .pathname
  );
  const set = (files: Uint8Array[]): FontSet => ({
    families: [
      {
        name: 'Split Brand',
        faces: [{ weight: 400, italic: false, tables: [], files }],
      },
    ],
    keys: {},
    id: 'split',
  });
  const svg = textSvg('ĈĈ', "'Split Brand'");

  it('says which file is drawn and which characters it lacks', async () => {
    const both = await renderPng(svg, { fontSet: set([latin, wide]) });
    expect(both.warnings).toEqual([
      {
        from: 'png',
        code: 'glyph-missing',
        severity: 'warning',
        message:
          "The font set's Split Brand 400 is given as several files, and a PNG is drawn from one file per face: file 1 of the font set's Split Brand 400, which lacks the character Ĉ (U+0108); it is drawn as an empty box. Give the face as one file that holds every script it is used for.",
      },
    ]);
    // drawn from the first file alone: the second is never reached
    const first = await renderPng(svg, { fontSet: set([latin]) });
    expect(Buffer.compare(both.png, first.png)).toBe(0);
  });

  it('says nothing when the file drawn has every character', async () => {
    const wideFirst = await renderPng(svg, { fontSet: set([wide, latin]) });
    expect(wideFirst.warnings).toEqual([]);
    const alone = await renderPng(svg, { fontSet: set([wide]) });
    expect(Buffer.compare(wideFirst.png, alone.png)).toBe(0);
  });
});

describe('renderDiagramPng', () => {
  it('draws with a scene transform, the same picture as its SVG', async () => {
    // The transform the React package's tests draw in every other output:
    // a second outline on teal nodes, an underline under frame titles.
    const outlined: SceneTransform = (scene, { doc }) => {
      const teal = new Set(
        doc.nodes.filter(n => n.style?.color === 'teal').map(n => n.id)
      );
      return {
        ...scene,
        items: scene.items.map((item): SceneItem => {
          const shape = item.elements[0];
          if (
            item.part === 'node' &&
            item.id &&
            teal.has(item.id) &&
            shape?.type === 'g'
          ) {
            const outline = shape.children.find(c => c.type === 'path');
            if (outline?.type !== 'path') return item;
            const second: SceneElement = {
              ...outline,
              fill: 'none',
              strokeWidth: 0.8,
            };
            return {
              ...item,
              elements: [
                { ...shape, children: [...shape.children, second] },
                ...item.elements.slice(1),
              ],
            };
          }
          const text = item.elements.find(e => e.type === 'text');
          if (item.part === 'frame-title' && text?.type === 'text')
            return {
              ...item,
              elements: [
                ...item.elements,
                {
                  type: 'line',
                  x1: text.x,
                  y1: text.y + 3,
                  x2: text.x + 40,
                  y2: text.y + 3,
                  stroke: text.fill,
                  strokeWidth: 1,
                },
              ],
            };
          return item;
        }),
      };
    };
    const doc: DiagramDoc = {
      version: 1,
      groups: [{ id: 'g', label: 'Team' }],
      nodes: [
        {
          id: 'a',
          label: 'Teal',
          group: 'g',
          x: 0,
          y: 0,
          style: { color: 'teal' },
        },
        { id: 'b', label: 'Rose', x: 260, y: 0, style: { color: 'rose' } },
      ],
      edges: [{ id: 'ab', from: 'a', to: 'b', label: 'go' }],
    };
    const png = await renderDiagramPng(doc, { transformScene: outlined });
    const plain = await renderDiagramPng(doc);
    const svg = await renderDiagram(doc, {
      transformScene: outlined,
      colors: 'light',
    });
    if (png.status !== 'ok' || plain.status !== 'ok' || svg.status !== 'ok')
      throw new Error('not drawn');
    const drawn = decodePng(png.png);
    const again = decodePng((await renderPng(svg.svg)).png);
    expect(Buffer.from(drawn.data).equals(Buffer.from(again.data))).toBe(true);
    const without = decodePng(plain.png);
    let differ = 0;
    for (let i = 0; i < drawn.data.length; i += 4)
      if (drawn.data[i] !== without.data[i]) differ++;
    expect(differ).toBeGreaterThan(40);
  });

  it('draws Mermaid text to a PNG with what renderDiagram gives', async () => {
    const r = await renderDiagramPng(FLOW, {
      scale: 2,
      colors: 'dark',
      background: false,
    });
    if (r.status !== 'ok') throw new Error(r.status);
    expect(r.width).toBe(Math.ceil(r.svgWidth * 2));
    expect(r.height).toBe(Math.ceil(r.svgHeight * 2));
    expect(r.doc.nodes.map(n => n.id)).toEqual(['A', 'B', 'C']);
    expect(r.description.text.length).toBeGreaterThan(0);
    expect(pixel(decodePng(r.png), 0, 0)[3]).toBe(0);
  });

  it('passes on what the PNG says after what renderDiagram says', async () => {
    const notThere = join(bundledFontDir(), 'No-Such-Font.ttf');
    const result = await renderDiagramPng('flowchart LR\n  A[配送] --> B', {
      fallbackFonts: [notThere],
    });
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    const png = result.warnings.filter(w => w.from === 'png');
    expect(png.map(w => w.code)).toEqual(['font-unreadable', 'glyph-missing']);
    expect(png[0]?.message).toContain(notThere);
    // renderDiagram's own come first
    expect(result.warnings.slice(-2)).toEqual(png);
  });

  it('gives the statuses renderDiagram gives, and never throws', async () => {
    expect((await renderDiagramPng('')).status).toBe('empty');
    expect((await renderDiagramPng('Just some prose.')).status).toBe('empty');
    expect((await renderDiagramPng('gantt\n  title A plan')).status).toBe(
      'unsupported'
    );
    expect((await renderDiagramPng('{ not json')).status).toBe('error');
  });

  it('says a picture over the limit is an error, with the reason', async () => {
    const r = await renderDiagramPng(FLOW, { scale: 4, maxPixels: 1000 });
    expect(r.status).toBe('error');
    if (r.status === 'error') expect(r.message).toMatch(/over the limit/);
    const bad = await renderDiagramPng(FLOW, { scale: -1 });
    expect(bad.status).toBe('error');
  });
});

/*
 * What a few small diagrams look like, held as a hash of their decoded
 * pixels rather than as PNG files, for each platform recorded (resvg's
 * anti-aliasing may differ by a level between processors). After a
 * deliberate change to drawing, fonts or resvg, look at the pictures
 * (`bun run --cwd packages/export compare`) and record the hashes again
 * with `bun run --cwd packages/export pixel-hashes`.
 */
describe('pixels of small diagrams', () => {
  const recorded = recordedHashes();
  for (const c of PIXEL_CASES)
    it.skipIf(recorded === undefined)(c.name, async () => {
      expect(await pixelHash(c)).toBe(recorded?.[c.name]);
    });
});
