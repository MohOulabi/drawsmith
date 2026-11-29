import { describe, expect, it, vi } from 'vitest';

vi.mock('harfbuzzjs', () => {
  throw new Error('Cannot find package harfbuzzjs');
});

describe('without harfbuzzjs', () => {
  it('says what to install, and draws a picture with no text', async () => {
    const { renderPdf, renderDiagramPdf } = await import('../index');
    const text =
      '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><text x="2" y="12">Hi</text></svg>';
    await expect(renderPdf(text)).rejects.toThrow(
      /harfbuzzjs.*npm install harfbuzzjs/
    );
    const shapes =
      '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><path d="M0 0 H10 V10 Z"/></svg>';
    expect((await renderPdf(shapes)).pdf.length).toBeGreaterThan(100);
    const result = await renderDiagramPdf('flowchart LR\n  A --> B');
    expect(result.status).toBe('error');
    if (result.status === 'error')
      expect(result.message).toMatch(/npm install harfbuzzjs/);
  });
});
