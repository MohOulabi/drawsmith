/**
 * What a PDF says beyond its drawing: its links, its page, its
 * information, and what it could not set.
 */
import { describe, expect, it } from 'vitest';
import { readText } from '../flatten/test-corpus';
import { readFontFile } from './font/sfnt';
import { renderDiagramPdf, renderPdf } from './index';
import { MAX_PAGE_SIDE, PAPER_SIZES } from './page';
import { flatRoot } from './render';
import { fontBytes } from './test-fonts';
import { readPdf } from './test-read';
import { FaceBook, faceSource } from './text/faces';
import { setText } from './text/index';
import { loadHarfBuzz } from './text/shape';

function golden(name: string): string {
  return readText(`../../../core/src/svg/__golden__/${name}.svg`);
}

/** A flat SVG of `w` by `h` units holding `body`. */
function svg(body: string, w = 200, h = 100): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" style="font-family:Fustat, 'Inter Arabic', 'Noto Emoji'"><title>Plain</title>${body}</svg>`;
}

describe('links', () => {
  it('turns a link into an annotation over what it draws, turned with it', async () => {
    const { pdf } = await renderPdf(golden('scene-words'));
    const { links } = await readPdf(pdf);
    expect(links).toHaveLength(1);
    const link = links[0] as (typeof links)[number];
    expect(link.url).toBe('https://example.com/docs?page=1&tab=2');
    const text = new TextDecoder('latin1').decode(pdf);
    const quad = /\/QuadPoints \[([^\]]+)\]/
      .exec(text)?.[1]
      ?.split(' ')
      .map(Number);
    expect(quad).toHaveLength(8);
    // the four corners of a box turned by 30 degrees
    const [x1, y1, x2, y2] = quad as number[];
    const angle =
      (Math.atan2(
        (y1 as number) - (y2 as number),
        (x2 as number) - (x1 as number)
      ) *
        180) /
      Math.PI;
    expect(angle).toBeCloseTo(30, 0);
    // the node's own box, 150 by 56 units
    const [, , , , x3, y3] = quad as number[];
    const across = Math.hypot(
      (x2 as number) - (x1 as number),
      (y2 as number) - (y1 as number)
    );
    const down = Math.hypot(
      (x3 as number) - (x1 as number),
      (y3 as number) - (y1 as number)
    );
    expect(across / 0.75).toBeCloseTo(150, 0);
    expect(down / 0.75).toBeCloseTo(56, 0);
  });

  it('writes no link a page should not open, and keeps a plain box plain', async () => {
    const body =
      '<a href="javascript:alert(1)"><path d="M0 0 H10 V10 Z"/></a>' +
      '<a href="https://example.com/ü"><path d="M20 20 H60 V40 H20 Z"/></a>';
    const { pdf } = await renderPdf(svg(body));
    const text = new TextDecoder('latin1').decode(pdf);
    expect(text).not.toContain('javascript');
    expect(text).not.toContain('/QuadPoints');
    const { links } = await readPdf(pdf);
    expect(links.map(l => l.url)).toEqual(['https://example.com/%C3%BC']);
    expect(links[0]?.rect).toEqual([15, 45, 45, 60]);
  });
});

describe('the page', () => {
  it('lays the diagram on paper inside the margin, centred, never larger than itself', async () => {
    const wide = svg('<path d="M0 0 H1000 V500 H0 Z" fill="#ccc"/>', 1000, 500);
    const a4 = await renderPdf(wide, { paper: { size: 'a4' } });
    expect([a4.width, a4.height]).toEqual([...PAPER_SIZES.a4].reverse());
    const named = await renderPdf(wide, { paper: 'a4' });
    expect(named.pdf).toEqual(a4.pdf);
    const content = new TextDecoder('latin1').decode(a4.pdf);
    expect(content).toContain(`/MediaBox [0 0 841.89 595.28]`);
    const portrait = await renderPdf(wide, {
      paper: { size: 'letter', orientation: 'portrait', margin: 72 },
    });
    expect([portrait.width, portrait.height]).toEqual([612, 792]);
    const a3 = await renderPdf(svg('<path d="M0 0 H10 V10 Z"/>', 40, 20), {
      paper: { size: 'a3' },
    });
    expect([a3.width, a3.height]).toEqual([1190.55, 841.89]);
    await expect(
      renderPdf(wide, { paper: { size: 'a4', margin: 400 } })
    ).rejects.toThrow(RangeError);
  });

  it('writes a page past the usual limit in larger units', async () => {
    const huge = svg('<path d="M0 0 H30000 V100 Z"/>', 30000, 100);
    const out = await renderPdf(huge);
    expect(out.width).toBeCloseTo(22500, 3);
    const text = new TextDecoder('latin1').decode(out.pdf);
    const unit = Number(/\/UserUnit ([\d.]+)/.exec(text)?.[1]);
    expect(unit).toBeCloseTo(22500 / MAX_PAGE_SIDE, 3);
    expect(text).toContain(`/MediaBox [0 0 ${MAX_PAGE_SIDE} `);
  });
});

describe('the information', () => {
  it('takes the title from the SVG or as given, and a date only when given', async () => {
    const plain = await readPdf((await renderPdf(svg(''))).pdf);
    expect(plain.info.Title).toBe('Plain');
    expect(plain.info.Producer).toBe('Drawsmith');
    expect(plain.info.CreationDate).toBeUndefined();
    const given = await renderPdf(svg(''), {
      title: 'مخطط الطلبات',
      date: new Date(Date.UTC(2026, 10, 29, 8, 30, 0)),
    });
    const read = await readPdf(given.pdf);
    expect(read.info.Title).toBe('مخطط الطلبات');
    expect(read.info.CreationDate).toBe('D:20261129083000Z');
  });

  it('draws a diagram in one call, with every warning in one list', async () => {
    const result = await renderDiagramPdf(
      'flowchart LR\n  A[Start] --> B[中文]',
      {
        paper: { size: 'a4' },
      }
    );
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.width).toBeCloseTo(841.89, 2);
    expect(result.svgWidth).toBeGreaterThan(0);
    const missing = result.warnings.filter(w => w.code === 'glyph-missing');
    expect(missing).toHaveLength(1);
    expect(missing[0]?.message).toContain('U+4E2D');
    expect((await readPdf(result.pdf)).text.join(' ')).toContain('Start');
    const bad = await renderDiagramPdf('not a diagram at all');
    expect(bad.status).not.toBe('ok');
  });
});

describe('what cannot be set', () => {
  it('draws a character no font has as .notdef and says so', async () => {
    const { pdf, warnings } = await renderPdf(
      svg('<text x="10" y="50">A 中 B</text>')
    );
    expect(warnings.map(w => w.code)).toEqual(['glyph-missing']);
    expect(warnings[0]?.message).toContain('中 (U+4E2D)');
    expect(pdf.length).toBeGreaterThan(1000);
  });

  it('says when a variable font is drawn at its default instance', async () => {
    // a static face standing in for a variable one: its STAT table is
    // renamed fvar, which is all the writer looks at
    const bytes = fontBytes('Fustat-Regular.ttf').slice();
    const view = new DataView(bytes.buffer);
    for (let i = 0; i < view.getUint16(4); i++) {
      const at = 12 + i * 16;
      if (String.fromCharCode(...bytes.subarray(at, at + 4)) === 'STAT')
        bytes.set([0x66, 0x76, 0x61, 0x72], at);
    }
    expect(readFontFile(bytes)[0]?.variable).toBe(true);
    const book = new FaceBook([
      faceSource('Varied', 400, false, async () => bytes),
    ]);
    const { root } = flatRoot(
      svg('<text x="1" y="20" font-family="Varied">Hello</text>'),
      {}
    );
    const { notes } = await setText(root, book, [], loadHarfBuzz);
    expect(notes.map(n => n.code)).toEqual(['font-variable']);
  });
});
