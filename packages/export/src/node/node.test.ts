import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderDiagram } from '@drawsmith/core/render';
import { Resvg } from '@resvg/resvg-js';
import { describe, expect, it } from 'vitest';
import { flattenSvg } from '../flatten/flatten';
import { corpusScenes, svgOf } from '../flatten/test-corpus';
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
  family = "'Inter Arabic', 'Noto Emoji'"
): string {
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60" viewBox="0 0 120 60">' +
    '<rect width="120" height="60" fill="#ffffff"/>' +
    `<text x="10" y="44" font-size="36" font-family="${family}" fill="#000000">${text}</text></svg>`
  );
}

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
    const a = await renderPng(svg, { scale: 2, mode: 'dark' });
    const b = await renderPng(svg, { scale: 2, mode: 'dark' });
    expect(Buffer.from(a.png).equals(Buffer.from(b.png))).toBe(true);
  });

  it('keeps an alpha channel with a transparent background', async () => {
    const svg = await svgOfText(FLOW);
    const clear = decodePng(
      (await renderPng(svg, { background: 'transparent' })).png
    );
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
    const dark = decodePng((await renderPng(svg, { mode: 'dark' })).png);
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
    const inter = bundledFontFiles().filter(f => f.includes('InterArabic'));
    const without = new Resvg(flattenSvg(svg), {
      font: {
        fontFiles: inter,
        loadSystemFonts: false,
        defaultFontFamily: 'Inter Arabic',
      },
      logLevel: 'off',
    }).render().pixels;
    let differ = 0;
    for (let i = 0; i < withEmoji.data.length; i += 4)
      if (withEmoji.data[i] !== without[i]) differ++;
    expect(differ).toBeGreaterThan(200);
  });

  it('uses a font a host registers, under a family of its own', async () => {
    const bold = readFileSync(join(bundledFontDir(), 'InterArabic-Bold.ttf'));
    const brand = renameFont(new Uint8Array(bold), 'Test Brand');
    const svg = textSvg('Hello', "'Test Brand'");
    const plain = decodePng((await renderPng(svg)).png);
    const own = decodePng((await renderPng(svg, { fonts: [brand] })).png);
    /* Without it the text falls back to Inter Arabic Regular; with it the
       bold outlines are drawn. */
    expect(ink(own)).toBeGreaterThan(ink(plain) * 1.15);
  });

  it('reads extra fonts as files and as WOFF', async () => {
    const path = join(bundledFontDir(), 'InterArabic-Bold.ttf');
    const svg = textSvg('Hi');
    const a = await renderPng(svg, { fonts: [path] });
    expect(a.width).toBe(120);
    await expect(
      renderPng(svg, {
        fonts: [new Uint8Array([0x77, 0x4f, 0x46, 0x32, 0, 0])],
      })
    ).rejects.toThrow(/WOFF2/);
  });
});

describe('renderDiagramPng', () => {
  it('draws Mermaid text to a PNG with what renderDiagram gives', async () => {
    const r = await renderDiagramPng(FLOW, {
      scale: 2,
      mode: 'dark',
      background: 'transparent',
    });
    if (r.status !== 'ok') throw new Error(r.status);
    expect(r.width).toBe(Math.ceil(r.unitsWide * 2));
    expect(r.height).toBe(Math.ceil(r.unitsHigh * 2));
    expect(r.doc.nodes.map(n => n.id)).toEqual(['A', 'B', 'C']);
    expect(r.description.text.length).toBeGreaterThan(0);
    expect(pixel(decodePng(r.png), 0, 0)[3]).toBe(0);
  });

  it('gives the statuses renderDiagram gives, and never throws', async () => {
    expect((await renderDiagramPng('')).status).toBe('empty');
    expect((await renderDiagramPng('Just some prose.')).status).toBe('empty');
    expect((await renderDiagramPng('gantt\n  title A plan')).status).toBe(
      'unsupported'
    );
    expect((await renderDiagramPng('{ not json')).status).toBe('invalid');
  });

  it('says a picture over the limit is invalid, with the reason', async () => {
    const r = await renderDiagramPng(FLOW, { scale: 4, maxPixels: 1000 });
    expect(r.status).toBe('invalid');
    if (r.status === 'invalid') expect(r.reason).toMatch(/over the limit/);
    const bad = await renderDiagramPng(FLOW, { scale: -1 });
    expect(bad.status).toBe('invalid');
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
