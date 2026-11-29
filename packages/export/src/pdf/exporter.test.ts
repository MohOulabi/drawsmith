import { fromMermaid } from '@drawsmith/core/mermaid';
import { describe, expect, it } from 'vitest';
import { sceneOf } from '../flatten/test-corpus';
import { type ExportContext, PDF_PAPER_WORDS_AR, pdfExporter } from './index';
import { readPdf } from './test-read';

async function context(paper?: string): Promise<ExportContext> {
  const read = fromMermaid('flowchart LR\n  A[Order] --> B[طلب جديد]');
  if (read.status !== 'ok') throw new Error('unread');
  const scene = await sceneOf(read.doc);
  const inputs: Record<string, string> = paper === undefined ? {} : { paper };
  return {
    doc: read.doc,
    session: null,
    scene: scene ?? null,
    colorMode: 'dark',
    background: false,
    scale: 2,
    inputs,
  };
}

describe('the PDF format an export dialog takes', () => {
  it('takes the ground, colours and live states, and a page of its own', () => {
    const format = pdfExporter();
    expect(format.options).toEqual(['background', 'colors', 'marks']);
    expect(format.type).toBe('application/pdf');
    expect(format.extension).toBe('pdf');
    const [page] = format.inputs;
    expect(page?.id).toBe('paper');
    expect(page?.choices.map(c => c.value)).toEqual([
      'fit',
      'a4',
      'letter',
      'a3',
    ]);
    expect(page?.initial).toBe('fit');
    const arabic = pdfExporter({
      paperWords: PDF_PAPER_WORDS_AR,
      initialPaper: 'a4',
    });
    expect(arabic.inputs[0]?.label).toBe('الورق');
    expect(arabic.inputs[0]?.initial).toBe('a4');
  });

  it('draws the dialog’s picture on the page chosen', async () => {
    const format = pdfExporter();
    const fit = await format.create(await context());
    expect(fit.content.type).toBe('application/pdf');
    expect(fit.warnings).toEqual([]);
    const bytes = new Uint8Array(await fit.content.arrayBuffer());
    const read = await readPdf(bytes);
    expect(read.text.join(' ')).toContain('Order');
    const a4 = await format.create(await context('a4'));
    const view = (await readPdf(new Uint8Array(await a4.content.arrayBuffer())))
      .view;
    // a wide diagram gets the sheet turned
    expect(view.map(v => Math.round(v))).toEqual([0, 0, 842, 595]);
  });

  it('says so when the dialog gives it nothing to draw', async () => {
    const format = pdfExporter({ emptyMessage: 'Nothing here.' });
    await expect(
      format.create({ ...(await context()), scene: null })
    ).rejects.toThrow('Nothing here.');
  });
});
