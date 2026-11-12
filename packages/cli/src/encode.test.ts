import { describe, expect, it } from 'vitest';
import { UsageError } from './args';
import { loadEncoder } from './encode';

describe('loadEncoder', () => {
  it('writes SVG as it is', async () => {
    const encode = await loadEncoder('svg');
    expect(
      await encode(
        { svg: '<svg/>', width: 1, height: 1 },
        { format: 'svg', scale: 1, mode: 'light' }
      )
    ).toBe('<svg/>');
  });

  it('is a usage mistake when the export package is not installed', async () => {
    const missing = () => Promise.reject(new Error('Cannot find package'));
    await expect(loadEncoder('png', missing)).rejects.toBeInstanceOf(
      UsageError
    );
    await expect(loadEncoder('png', async () => ({}))).rejects.toThrow(
      /needs @drawsmith\/export/
    );
  });

  it('hands the scale and the mode to the PNG renderer', async () => {
    const seen: unknown[] = [];
    const encode = await loadEncoder('png', async () => ({
      renderPng: async (svg: string, options: unknown) => {
        seen.push([svg, options]);
        return { png: new Uint8Array([1, 2, 3]) };
      },
    }));
    const bytes = await encode(
      { svg: '<svg/>', width: 10, height: 10 },
      { format: 'png', scale: 2, mode: 'dark' }
    );
    expect([...(bytes as Uint8Array)]).toEqual([1, 2, 3]);
    expect(seen).toEqual([['<svg/>', { scale: 2, mode: 'dark' }]]);
  });
});
