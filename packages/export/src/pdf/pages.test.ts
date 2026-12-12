/**
 * A PDF of several pages: a page each with its own size or the paper,
 * the fonts once for the whole file, links between pages as jumps inside
 * it, and the pages' names as its outline.
 */
import type { DiagramFile } from '@drawsmith/core/file';
import { renderDiagram } from '@drawsmith/core/render';
import { describe, expect, it } from 'vitest';
import { renderDiagramPdf, renderPdf } from './index';
import { PAPER_SIZES } from './page';
import { dumpPdf, pdfObjects } from './test-dump';
import { readPdfPages } from './test-read';

/** Three pages: two that link to each other and to a page that is not
 *  there, and a third, unnamed, in Arabic. */
const FILE: DiagramFile = {
  version: 1,
  pages: [
    {
      id: 'overview',
      name: 'Overview',
      doc: {
        version: 1,
        nodes: [
          { id: 'a', label: 'Start', link: '#page=details' },
          { id: 'b', label: 'Gone', link: '#page=gone' },
          { id: 'c', label: 'Site', link: 'https://example.com/' },
        ],
        edges: [{ id: 'e', from: 'a', to: 'b' }],
      },
    },
    {
      id: 'details',
      name: 'Details',
      doc: {
        version: 1,
        nodes: [
          {
            id: 'x',
            label: 'Back to the start',
            link: '#page=overview&node=a',
          },
          { id: 'y', label: 'One more step' },
          { id: 'z', label: 'And the last' },
        ],
        edges: [
          { id: 'e1', from: 'x', to: 'y' },
          { id: 'e2', from: 'y', to: 'z' },
        ],
      },
    },
    {
      id: 'page:3',
      doc: {
        version: 1,
        nodes: [{ id: 'q', label: 'مرحبا' }],
        edges: [],
      },
    },
  ],
};

async function svgOf(doc: DiagramFile['pages'][number]['doc']) {
  const drawn = await renderDiagram(doc, { colors: 'light' });
  if (drawn.status !== 'ok') throw new Error(drawn.status);
  return drawn.svg;
}

describe('a PDF of several pages', () => {
  it('writes a page each, sized to each, with jumps between them and an outline', async () => {
    const result = await renderDiagramPdf(FILE);
    if (result.status !== 'ok') throw new Error(result.status);
    const read = await readPdfPages(result.pdf);
    expect(read.pages).toHaveLength(3);
    expect(result.pages?.map(p => p.id)).toEqual([
      'overview',
      'details',
      'page:3',
    ]);
    read.pages.forEach((page, i) => {
      const size = result.pages?.[i];
      expect(page.view[2]).toBeCloseTo(size?.width ?? 0, 2);
      expect(page.view[3]).toBeCloseTo(size?.height ?? 0, 2);
    });
    // each page its own size
    expect(new Set(read.pages.map(p => p.view.join(' '))).size).toBe(3);
    expect(read.pages[0]?.links).toEqual([
      { page: 1 },
      { url: 'https://example.com/' },
    ]);
    expect(read.pages[1]?.links).toEqual([{ page: 0 }]);
    expect(read.outline).toEqual([
      { title: 'Overview', page: 0 },
      { title: 'Details', page: 1 },
      { title: 'Page 3', page: 2 },
    ]);
    expect(result.warnings.filter(w => w.code === 'page-link-missing')).toEqual(
      [
        {
          from: 'pdf',
          code: 'page-link-missing',
          severity: 'warning',
          message:
            'A link to the page "gone" was left out: the PDF has no page with that id.',
          page: 'overview',
        },
      ]
    );
    // the first page's document and size, and every page's sizes
    expect(result.doc).toEqual(FILE.pages[0]?.doc);
    expect(result.width).toBe(result.pages?.[0]?.width);
  });

  it('holds the file of three pages to its golden', async () => {
    const result = await renderDiagramPdf(FILE);
    if (result.status !== 'ok') throw new Error(result.status);
    await expect(dumpPdf(result.pdf)).toMatchFileSnapshot(
      './__golden__/pages.txt'
    );
  });

  it('embeds each font once for the whole file', async () => {
    const pages = await Promise.all(FILE.pages.map(p => svgOf(p.doc)));
    const { pdf } = await renderPdf(pages.map(svg => ({ svg })));
    const once = await renderPdf(pages[1] as string);
    const fonts = (bytes: Uint8Array) =>
      pdfObjects(bytes).filter(o => o.dict.includes('/Subtype /Type0')).length;
    // the three pages, Arabic included, are set in Fustat, written once
    expect(fonts(pdf)).toBe(1);
    expect(fonts(once.pdf)).toBe(1);
    // and every page names them
    const resources = pdfObjects(pdf).filter(o => o.dict.includes('/ProcSet'));
    expect(resources).toHaveLength(3);
    for (const r of resources) expect(r.dict).toContain('/Font <<');
  });

  it('lays every page on the paper chosen', async () => {
    const pages = await Promise.all(FILE.pages.map(p => svgOf(p.doc)));
    const file = await renderPdf(
      pages.map((svg, i) => ({ svg, id: `p${i}` })),
      { paper: { size: 'a4', orientation: 'portrait' } }
    );
    const [w, h] = PAPER_SIZES.a4;
    expect(file.pages).toEqual([
      { width: w, height: h, id: 'p0' },
      { width: w, height: h, id: 'p1' },
      { width: w, height: h, id: 'p2' },
    ]);
    const read = await readPdfPages(file.pdf);
    for (const page of read.pages) expect(page.view[2]).toBeCloseTo(w, 2);
  });

  it('keeps a page link of one SVG an address, as before', async () => {
    const svg = await svgOf(
      FILE.pages[1]?.doc as DiagramFile['pages'][0]['doc']
    );
    const { pdf, warnings } = await renderPdf(svg);
    const read = await readPdfPages(pdf);
    // pdf.js gives no address for a link with no scheme: read the file
    expect(read.pages[0]?.links).toHaveLength(1);
    expect(new TextDecoder('latin1').decode(pdf)).toContain(
      '/S /URI /URI (#page=overview&node=a)'
    );
    expect(read.outline).toEqual([]);
    expect(warnings).toEqual([]);
  });

  it('reads the file from its JSON text, and names the page that cannot be drawn', async () => {
    const fromText = await renderDiagramPdf(JSON.stringify(FILE));
    const fromValue = await renderDiagramPdf(FILE);
    if (fromText.status !== 'ok' || fromValue.status !== 'ok')
      throw new Error('not drawn');
    expect(fromText.pdf).toEqual(fromValue.pdf);
    const empty = await renderDiagramPdf({
      version: 1,
      pages: [
        FILE.pages[0] as DiagramFile['pages'][number],
        { id: 'blank', doc: { version: 1, nodes: [], edges: [] } },
      ],
    });
    expect(empty).toMatchObject({ status: 'empty', page: 'blank' });
  });

  it('carries the page on what the drawing and the repair said', async () => {
    const result = await renderDiagramPdf({
      version: 1,
      pages: [
        {
          id: 'one',
          doc: {
            version: 1,
            nodes: [{ id: 'n', label: 'N', shape: 'no-such-shape' }],
            edges: [],
          },
        },
      ],
    });
    if (result.status !== 'ok') throw new Error(result.status);
    const repaired = result.warnings.find(w => w.from === 'document');
    expect(repaired).toMatchObject({
      page: 'one',
      path: 'pages[0].doc.nodes[0].shape',
    });
  });

  it('refuses an empty list', async () => {
    await expect(renderPdf([])).rejects.toThrow(RangeError);
  });
});
