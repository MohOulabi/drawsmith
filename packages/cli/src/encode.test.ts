import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { UsageError } from './args';
import { loadEncoder, readFonts } from './encode';

describe('loadEncoder', () => {
  it('writes SVG as it is', async () => {
    const encode = await loadEncoder('svg');
    expect(
      await encode(
        { svg: '<svg/>', width: 1, height: 1 },
        { format: 'svg', scale: 1, colors: 'light' }
      )
    ).toEqual({ bytes: '<svg/>', warnings: [] });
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

  it('hands the scale and the colour mode to the PNG renderer', async () => {
    const seen: unknown[] = [];
    const encode = await loadEncoder('png', async () => ({
      renderPng: async (svg: string, options: unknown) => {
        seen.push([svg, options]);
        return { png: new Uint8Array([1, 2, 3]) };
      },
    }));
    const { bytes, warnings } = await encode(
      { svg: '<svg/>', width: 10, height: 10 },
      { format: 'png', scale: 2, colors: 'dark' }
    );
    expect([...(bytes as Uint8Array)]).toEqual([1, 2, 3]);
    expect(warnings).toEqual([]);
    expect(seen).toEqual([['<svg/>', { scale: 2, colors: 'dark' }]]);
    await encode(
      { svg: '<svg/>', width: 10, height: 10 },
      {
        format: 'png',
        scale: 1,
        colors: 'light',
        fallbackFonts: ['/f/cjk.ttf'],
      }
    );
    expect(seen[1]).toEqual([
      '<svg/>',
      { scale: 1, colors: 'light', fallbackFonts: ['/f/cjk.ttf'] },
    ]);
  });
});

describe('the warnings of the PNG and PDF writers', () => {
  const said = [
    { from: 'png', code: 'font-unreadable', message: 'Cannot read x.ttf.' },
    { from: 'png', code: 'glyph-missing', message: 'No font has 漢.' },
  ];

  it('are carried with the bytes', async () => {
    const drawn = { svg: '<svg/>', width: 10, height: 10 };
    const png = await loadEncoder('png', async () => ({
      renderPng: async () => ({ png: new Uint8Array([1]), warnings: said }),
    }));
    expect(
      (await png(drawn, { format: 'png', scale: 1, colors: 'light' })).warnings
    ).toEqual(said);
    const pdf = await loadEncoder(
      'pdf',
      async () => ({
        renderPdf: async () => ({ pdf: new Uint8Array([1]), warnings: said }),
      }),
      async () => ({})
    );
    expect(
      (await pdf(drawn, { format: 'pdf', scale: 1, colors: 'light' })).warnings
    ).toEqual(said);
  });
});

describe('the PDF encoder', () => {
  const writer = (seen: unknown[]) => async () => ({
    renderPdf: async (svg: string, options: unknown) => {
      seen.push([svg, options]);
      return { pdf: new Uint8Array([0x25, 0x50]) };
    },
  });

  it('is a usage mistake without the export package or harfbuzzjs', async () => {
    const missing = () => Promise.reject(new Error('Cannot find package'));
    await expect(loadEncoder('pdf', missing)).rejects.toThrow(
      /PDF output needs @drawsmith\/export/
    );
    await expect(loadEncoder('pdf', writer([]), missing)).rejects.toThrow(
      /needs harfbuzzjs.*npm install harfbuzzjs/
    );
    await expect(
      loadEncoder('pdf', writer([]), missing)
    ).rejects.toBeInstanceOf(UsageError);
  });

  it('hands the colours, the paper and the fonts to the PDF writer', async () => {
    const seen: unknown[] = [];
    const encode = await loadEncoder('pdf', writer(seen), async () => ({}));
    const drawn = { svg: '<svg/>', width: 10, height: 10 };
    await encode(drawn, { format: 'pdf', scale: 1, colors: 'dark' });
    await encode(drawn, {
      format: 'pdf',
      scale: 1,
      colors: 'light',
      paper: 'letter',
      fallbackFonts: ['/f/cjk.ttf'],
    });
    expect(seen).toEqual([
      ['<svg/>', { colors: 'dark' }],
      [
        '<svg/>',
        {
          colors: 'light',
          paper: { size: 'letter' },
          fallbackFonts: ['/f/cjk.ttf'],
        },
      ],
    ]);
  });
});

describe('readFonts', () => {
  const dir = mkdtempSync(join(tmpdir(), 'drawsmith-fonts-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const file = (name: string, bytes: number[] | string) => {
    writeFileSync(
      join(dir, name),
      typeof bytes === 'string' ? bytes : new Uint8Array(bytes)
    );
    return name;
  };

  it('gives TrueType and OpenType as paths and WOFF as bytes', async () => {
    const ttf = file('a.ttf', [0, 1, 0, 0, 9, 9]);
    const otf = file('b.otf', 'OTTO....');
    const ttc = file('c.ttc', 'ttcf....');
    const woff = file('d.woff', 'wOFF....');
    const read = await readFonts([ttf, otf, ttc, woff], dir);
    expect(read.slice(0, 3)).toEqual([
      join(dir, 'a.ttf'),
      join(dir, 'b.otf'),
      join(dir, 'c.ttc'),
    ]);
    expect(read[3]).toBeInstanceOf(Uint8Array);
  });

  it('names a file it cannot read, or that is not a font it can draw', async () => {
    const usage = (paths: string[]) =>
      readFonts(paths, dir).then(
        () => '',
        (e: Error) => (e instanceof UsageError ? e.message : 'not usage')
      );
    expect(await usage(['missing.ttf'])).toBe(
      'Cannot read the font missing.ttf.'
    );
    expect(await usage([file('notes.ttf', 'just some text')])).toBe(
      'notes.ttf is not a TrueType, OpenType or WOFF font.'
    );
    expect(await usage([file('e.woff2', 'wOF2....')])).toBe(
      'e.woff2 is a WOFF2 font, which cannot be drawn into a PNG or PDF; give its TrueType, OpenType or WOFF file.'
    );
    expect(await usage([file('short.ttf', [0, 1])])).toMatch(/is not a/);
  });
});
