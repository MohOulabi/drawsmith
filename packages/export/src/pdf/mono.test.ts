import { MONO_FONT_SET } from '@drawsmith/core/font-set/mono';
import { describe, expect, it } from 'vitest';
import { renderDiagramPdf } from './index';
import { pdfObjects } from './test-dump';
import { readPdf } from './test-read';

const DOC = {
  version: 1 as const,
  direction: 'LR' as const,
  nodes: [
    {
      id: 'code',
      label: 'const total = 42;',
      style: { font: 'mono', fontWeight: 400 },
    },
    {
      id: 'arabic',
      label: 'مجموع الطلب',
      style: { font: 'mono', fontWeight: 400 },
    },
    { id: 'plain', label: 'let rate = 7;', style: { font: 'mono' } },
    {
      id: 'bold',
      label: 'return total;',
      style: { font: 'mono', fontWeight: 700 },
    },
  ],
  edges: [],
};

describe('the monospace set in a PDF', () => {
  it('sets mono labels, Latin and Arabic, in its own faces', async () => {
    const result = await renderDiagramPdf(DOC, { fontSet: MONO_FONT_SET });
    if (result.status !== 'ok') throw new Error(result.status);
    expect(result.warnings).toEqual([]);
    expect(result.deterministic).toBe(true);
    const names = pdfObjects(result.pdf)
      .filter(o => o.dict.includes('/Subtype /Type0'))
      .map(f => /\/BaseFont \/[A-Z]{6}\+(\S+)/.exec(f.dict)?.[1])
      .sort();
    expect(names).toEqual([
      'CascadiaMono-Bold',
      'CascadiaMono-Medium',
      'CascadiaMono-Regular',
    ]);
    const { text } = await readPdf(result.pdf);
    const all = text.join(' ');
    for (const word of ['const', 'total', 'rate', 'return', 'مجموع', 'الطلب'])
      expect(all).toContain(word);
  });
});
