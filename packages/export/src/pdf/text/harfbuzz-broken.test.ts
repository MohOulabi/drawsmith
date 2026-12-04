import { describe, expect, it, vi } from 'vitest';

// As in a server bundle that moved the wasm file away from the code.
vi.mock('harfbuzzjs', () => {
  throw new Error(
    "Aborted(Error: ENOENT: no such file or directory, open '/_next/static/media/harfbuzz.wasm')"
  );
});

describe('harfbuzzjs that is installed but cannot start', () => {
  it('says why, and not that it is missing', async () => {
    const { renderDiagramPdf, MissingHarfBuzz } = await import('../index');
    const result = await renderDiagramPdf('flowchart LR\n  A --> B');
    expect(result.status).toBe('error');
    if (result.status !== 'error') return;
    expect(result.message).toMatch(
      /could not start harfbuzzjs.*ENOENT.*harfbuzz\.wasm.*serverExternalPackages/
    );
    expect(result.message).not.toMatch(/npm install/);
    expect(MissingHarfBuzz).toBeDefined();
  });
});
