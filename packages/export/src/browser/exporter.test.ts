import { describe, expect, it } from 'vitest';
import { DEFAULT_MAX_PIXELS, MAX_SIDE, pngExporter } from './index';

describe('the PNG format an export dialog takes', () => {
  it('takes every picture choice and states its limits', () => {
    const format = pngExporter({ label: 'PNG', maxPixels: 1000 });
    expect(format.options).toEqual(['background', 'colors', 'scale', 'marks']);
    expect(format.maxPixels).toBe(1000);
    expect(format.maxSide).toBe(MAX_SIDE);
    expect(pngExporter().maxPixels).toBe(DEFAULT_MAX_PIXELS);
  });

  it('says so when the dialog gives it nothing to draw', async () => {
    const format = pngExporter({ emptyMessage: 'Nothing here.' });
    await expect(
      format.create({
        doc: { version: 1, nodes: [], edges: [] },
        session: null,
        scene: null,
        colorMode: 'light',
        background: true,
        scale: 1,
        inputs: {},
      })
    ).rejects.toThrow('Nothing here.');
  });
});
