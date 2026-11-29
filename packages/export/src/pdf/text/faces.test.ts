import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fontSources } from '../sources';
import { FONT_DIR, fontBytes } from '../test-fonts';
import { FaceBook, faceSource, pickWeight } from './faces';

describe('finding a face', () => {
  it('matches weights as CSS does', () => {
    const faces = [400, 500, 600, 700];
    expect(pickWeight(500, faces)).toBe(500);
    expect(pickWeight(450, faces)).toBe(500);
    expect(pickWeight(300, faces)).toBe(400);
    expect(pickWeight(800, faces)).toBe(700);
    expect(pickWeight(400, [300, 600])).toBe(300);
    expect(pickWeight(500, [300, 600])).toBe(300);
    expect(pickWeight(650, [300, 600])).toBe(600);
  });

  it('takes the style first, then the weight, and reads a file only when asked', async () => {
    let reads = 0;
    const read = (file: string) => async () => {
      reads++;
      return fontBytes(file);
    };
    const book = new FaceBook([
      faceSource('Fustat', 400, false, read('Fustat-Regular.ttf')),
      faceSource('Fustat', 700, false, read('Fustat-Bold.ttf')),
    ]);
    expect(book.facesFor('fustat', 650, false).map(f => f.weight)).toEqual([
      700,
    ]);
    expect(book.facesFor('Fustat', 400, true).map(f => f.weight)).toEqual([
      400,
    ]);
    expect(book.facesFor('Missing', 400, false)).toEqual([]);
    expect(reads).toBe(0);
    const [regular] = book.facesFor('Fustat', 400, false);
    expect(await book.covers(regular as never, 0x41)).toBeDefined();
    expect(await book.covers(regular as never, 0x3b1)).toBeUndefined();
    expect(reads).toBe(1);
  });

  it('keeps to a file’s range', async () => {
    const book = new FaceBook([
      faceSource(
        'Fustat',
        400,
        false,
        async () => fontBytes('Fustat-Regular.ttf'),
        [[0x600, 0x6ff]]
      ),
    ]);
    const [face] = book.facesFor('Fustat', 400, false);
    expect(await book.covers(face as never, 0x41)).toBeUndefined();
    expect(await book.covers(face as never, 0x628)).toBeDefined();
  });

  it('passes over a file it cannot read and says why', async () => {
    const book = new FaceBook([
      faceSource('Broken', 400, false, async () => new Uint8Array([1, 2, 3])),
    ]);
    const [face] = book.facesFor('Broken', 400, false);
    expect(await book.covers(face as never, 0x41)).toBeUndefined();
    expect(book.failures.get('Broken')).toMatch(/font/);
  });
});

describe('the faces a PDF can use', () => {
  it('reads the bundled fonts from beside the entry, or from a folder named', async () => {
    for (const fontFolder of [undefined, FONT_DIR]) {
      const { sources, fallbacks } = await fontSources(
        fontFolder === undefined ? {} : { fontFolder }
      );
      expect(fallbacks).toEqual(['Fustat', 'Inter Arabic', 'Noto Emoji']);
      const book = new FaceBook(sources);
      const [bold] = book.facesFor('Fustat', 700, false);
      const face = await book.load(bold as never);
      expect(face?.weight).toBe(700);
    }
  });

  it('reads a host’s WOFF file and files by path, under their own families', async () => {
    const woff = new Uint8Array(
      readFileSync(
        new URL(
          '../../../node_modules/@fontsource/noto-emoji/files/noto-emoji-0-400-normal.woff',
          import.meta.url
        )
      )
    );
    const { sources, fallbacks } = await fontSources({
      fallbackFonts: [woff, `${FONT_DIR}InterArabicFallback-Regular.ttf`],
    });
    // both families are bundled already, so they are tried once
    expect(fallbacks).toEqual(['Fustat', 'Inter Arabic', 'Noto Emoji']);
    const given = sources.slice(-2);
    expect(given.map(s => s.family)).toEqual(['Noto Emoji', 'Inter Arabic']);
    expect((await given[0]?.load())?.outlines).toBe('glyf');
  });

  it('refuses a WOFF2 file plainly', async () => {
    const woff2 = new Uint8Array(
      readFileSync(
        new URL(
          '../../../node_modules/@fontsource/noto-emoji/files/noto-emoji-0-400-normal.woff2',
          import.meta.url
        )
      )
    );
    await expect(fontSources({ fallbackFonts: [woff2] })).rejects.toThrow(
      /WOFF2/
    );
  });
});
