import { describe, expect, it } from 'vitest';
import { fontBytes } from '../test-fonts';
import { PdfWriter } from '../writer';
import { EmbeddedFont } from './embed';
import { readFontFile, type Sfnt } from './sfnt';
import { subsetTrueType, withParts } from './subset';

function bundled(file: string): Sfnt {
  return readFontFile(fontBytes(file))[0] as Sfnt;
}

const fustat = bundled('Fustat-Regular.ttf');

/** The glyph data of each glyph of a TrueType face, by its loca. */
function glyphData(face: Sfnt): Uint8Array[] {
  const view = new DataView(face.file.buffer, face.file.byteOffset);
  const head = face.tables.get('head')?.offset as number;
  const loca = face.tables.get('loca')?.offset as number;
  const glyf = face.tables.get('glyf')?.offset as number;
  const long = view.getInt16(head + 50) === 1;
  const at = (g: number) =>
    long ? view.getUint32(loca + g * 4) : view.getUint16(loca + g * 2) * 2;
  const out: Uint8Array[] = [];
  for (let g = 0; g < face.glyphCount; g++)
    out.push(face.file.subarray(glyf + at(g), glyf + at(g + 1)));
  return out;
}

describe('reading a font', () => {
  it('reads names, weight, metrics and the character map', () => {
    expect(fustat.families).toEqual(['Fustat']);
    expect(fustat.weight).toBe(400);
    expect(fustat.upem).toBe(1000);
    expect(fustat.outlines).toBe('glyf');
    expect(fustat.variable).toBe(false);
    expect(fustat.glyphOf(0x41)).toBeGreaterThan(0);
    expect(fustat.glyphOf(0x0628)).toBeGreaterThan(0);
    expect(fustat.glyphOf(0x4e2d)).toBe(0);
    expect(fustat.advance(fustat.glyphOf(0x41))).toBeGreaterThan(0);
    const bold = bundled('InterArabicFallback-Bold.ttf');
    expect(bold.families).toEqual(['Inter Arabic']);
    expect(bold.weight).toBe(700);
    // the cut Inter has Greek, which Fustat lacks
    expect(bold.glyphOf(0x3b1)).toBeGreaterThan(0);
    expect(fustat.glyphOf(0x3b1)).toBe(0);
  });

  it('reads the emoji face, whose map goes past the first plane', () => {
    const emoji = bundled('NotoEmoji-emoji.ttf');
    expect(emoji.families).toEqual(['Noto Emoji']);
    const hits = [0x1f600, 0x1f680, 0x2764].filter(c => emoji.glyphOf(c) > 0);
    expect(hits.length).toBeGreaterThan(0);
  });
});

describe('cutting a TrueType font down', () => {
  const a = fustat.glyphOf(0x41);
  const accented = fustat.glyphOf(0xc1);

  it('keeps the glyphs asked for, their parts and .notdef, each by its own number', () => {
    const parts = withParts(fustat, [accented]);
    expect(parts.has(0)).toBe(true);
    expect(parts.has(accented)).toBe(true);
    // Á is a composite of A and an accent
    expect(parts.size).toBeGreaterThan(2);
    const cut = readFontFile(subsetTrueType(fustat, [a, accented]))[0] as Sfnt;
    expect(cut.glyphCount).toBe(fustat.glyphCount);
    const before = glyphData(fustat);
    const after = glyphData(cut);
    const kept = withParts(fustat, [a, accented]);
    for (let g = 0; g < fustat.glyphCount; g++) {
      const was = before[g] as Uint8Array;
      const now = after[g] as Uint8Array;
      if (kept.has(g))
        expect(
          Buffer.from(now.subarray(0, was.length)).equals(Buffer.from(was))
        ).toBe(true);
      else expect(now.length).toBe(0);
    }
    expect(cut.advance(a)).toBe(fustat.advance(a));
  });

  it('writes a file whose checksums hold, with no character map or layout tables', () => {
    const bytes = subsetTrueType(fustat, [a]);
    const cut = readFontFile(bytes)[0] as Sfnt;
    expect([...cut.tables.keys()].sort()).toEqual(
      ['OS/2', 'glyf', 'head', 'hhea', 'hmtx', 'loca', 'maxp', 'prep'].filter(
        t => fustat.tables.has(t)
      )
    );
    const view = new DataView(bytes.buffer);
    let sum = 0;
    for (let i = 0; i < bytes.length; i += 4)
      sum = (sum + view.getUint32(i)) >>> 0;
    expect(sum).toBe(0xb1b0afba);
    expect(bytes.length).toBeLessThan(fustat.file.length / 4);
  });

  it('gives the same bytes for the same glyphs', () => {
    const one = subsetTrueType(fustat, [a, accented]);
    const two = subsetTrueType(fustat, [accented, a, a]);
    expect(Buffer.from(one).equals(Buffer.from(two))).toBe(true);
  });
});

describe('a font in the PDF', () => {
  it('gives one code for each glyph and the text it stands for', () => {
    const font = new EmbeddedFont(fustat);
    const g = fustat.glyphOf(0x41);
    const first = font.code(g, 'A');
    expect(font.code(g, 'A')).toBe(first);
    expect(font.code(g, 'Á')).not.toBe(first);
    expect(first).toBeGreaterThan(0);
  });

  it('writes a Type0 font over a cut TrueType font, with widths and a text map', () => {
    const font = new EmbeddedFont(fustat);
    const a = fustat.glyphOf(0x41);
    const b = fustat.glyphOf(0x42);
    const ca = font.code(a, 'A');
    const cb = font.code(b, 'B');
    const w = new PdfWriter();
    w.alloc(); // stands in for the objects a page writes first
    const n = font.write(w);
    w.put(1, `<<>>`);
    const parts: string[] = [];
    // read back the objects as written, uncompressed where they are short
    const bodies = (w as unknown as { bodies: Uint8Array[] }).bodies;
    for (const b of bodies) parts.push(new TextDecoder('latin1').decode(b));
    const all = parts.join('');
    expect(all).toContain(`${n} 0 obj\n<</Type /Font /Subtype /Type0`);
    expect(all).toContain('/Encoding /Identity-H');
    expect(all).toContain('/Subtype /CIDFontType2');
    expect(all).toMatch(/\/BaseFont \/[A-Z]{6}\+Fustat-Regular/);
    expect(all).toContain(
      `/W [${ca} [${font.width(a)}] ${cb} [${font.width(b)}]]`
    );
    expect(all).toContain('/FontFile2');
    expect(all).toContain('/CIDToGIDMap');
    expect(font.width(a)).toBe((fustat.advance(a) * 1000) / fustat.upem);
  });
});
