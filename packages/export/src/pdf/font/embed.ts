/*
 * A face as a PDF font: a Type0 font with the Identity-H encoding over a
 * CID font, so the page shows glyphs by two-byte codes.
 *
 * A TrueType face is cut down to the glyphs drawn (CIDFontType2). Its
 * codes are given out in the order glyphs are drawn, one for each glyph
 * and the text it stands for, and `/CIDToGIDMap` takes each code to its
 * glyph: a glyph a font shares between letters (the dotless body of
 * several Arabic letters, say) gets one code per letter, so `/ToUnicode`
 * can say which letter each one is. An OpenType face with PostScript
 * outlines is embedded whole (CIDFontType0); its codes are its CIDs when
 * it is CID-keyed, else its glyph numbers, and a glyph keeps the first
 * text it stood for. `/W` gives each code's advance.
 */
import { hex, name, num } from '../format';
import { type PdfWriter, ref } from '../writer';
import { cidsOf } from './cff';
import type { Sfnt } from './sfnt';
import { subsetTrueType } from './subset';

/** What a code shows: a glyph, and the text it stands for (empty for the
 *  dots and marks a cluster's base already stands for). */
interface Coded {
  glyph: number;
  text: string;
}

/** A face and what a page draws with it. */
export class EmbeddedFont {
  readonly face: Sfnt;
  /** The name the font is written under, before its subset tag: the
   *  face's PostScript name, unless the page set another. */
  baseName: string;
  private readonly cids: Map<number, number> | undefined;
  private readonly codes = new Map<string, number>();
  private readonly byCode = new Map<number, Coded>();

  constructor(face: Sfnt) {
    this.face = face;
    this.baseName = face.postscriptName;
    this.cids = face.outlines === 'cff' ? cidsOf(face) : undefined;
  }

  /** The two-byte code that shows `glyph` standing for `text`. */
  code(glyph: number, text: string): number {
    if (this.face.outlines === 'cff') {
      const c = this.cids ? (this.cids.get(glyph) ?? 0) : glyph;
      const had = this.byCode.get(c);
      if (!had || (!had.text && text)) this.byCode.set(c, { glyph, text });
      return c;
    }
    const key = `${glyph}:${text}`;
    let c = this.codes.get(key);
    if (c === undefined) {
      // code 0 stays the .notdef glyph's
      c = this.codes.size + 1;
      this.codes.set(key, c);
      this.byCode.set(c, { glyph, text });
    }
    return c;
  }

  /** A glyph's advance in thousandths of an em, as `/W` gives it and the
   *  page's positions count it. */
  width(glyph: number): number {
    return Number(num((this.face.advance(glyph) * 1000) / this.face.upem));
  }

  /** Writes the font's objects and gives the Type0 font's number. */
  write(w: PdfWriter): number {
    const face = this.face;
    const codes = [...this.byCode.keys()].sort((a, b) => a - b);
    const glyphs = [
      ...new Set(codes.map(c => (this.byCode.get(c) as Coded).glyph)),
    ].sort((a, b) => a - b);
    const font = w.alloc();
    const cid = w.alloc();
    const descriptor = w.alloc();
    const file = w.alloc();
    const toUnicode = w.alloc();
    const whole = face.outlines === 'cff';
    const map = whole ? 0 : w.alloc();
    const tagged = `${subsetTag(face, glyphs)}+${this.baseName}`;
    w.put(
      font,
      `<</Type /Font /Subtype /Type0 /BaseFont ${name(tagged)} /Encoding /Identity-H /DescendantFonts [${ref(cid)}] /ToUnicode ${ref(toUnicode)}>>`
    );
    const widths = codes
      .map(
        c => `${c} [${num(this.width((this.byCode.get(c) as Coded).glyph))}]`
      )
      .join(' ');
    w.put(
      cid,
      `<</Type /Font /Subtype /${whole ? 'CIDFontType0' : 'CIDFontType2'} /BaseFont ${name(tagged)} /CIDSystemInfo <</Registry (Adobe) /Ordering (Identity) /Supplement 0>> /FontDescriptor ${ref(descriptor)} /DW 0 /W [${widths}]${whole ? '' : ` /CIDToGIDMap ${ref(map)}`}>>`
    );
    const k = 1000 / face.upem;
    const flags = 4 | (face.italic ? 64 : 0);
    w.put(
      descriptor,
      `<</Type /FontDescriptor /FontName ${name(tagged)} /Flags ${flags} /FontBBox [${face.bbox.map(v => num(v * k)).join(' ')}] /ItalicAngle ${num(face.italicAngle)} /Ascent ${num(face.ascent * k)} /Descent ${num(face.descent * k)} /CapHeight ${num(face.capHeight * k)} /StemV 80 /${whole ? 'FontFile3' : 'FontFile2'} ${ref(file)}>>`
    );
    if (whole) {
      const bytes = wholeFace(face);
      w.stream(file, '/Subtype /OpenType', bytes);
    } else {
      const bytes = subsetTrueType(face, glyphs);
      w.stream(file, `/Length1 ${bytes.length}`, bytes);
      const last = codes[codes.length - 1] ?? 0;
      const gids = new Uint8Array((last + 1) * 2);
      for (const c of codes) {
        const g = (this.byCode.get(c) as Coded).glyph;
        gids[c * 2] = g >> 8;
        gids[c * 2 + 1] = g & 0xff;
      }
      w.stream(map, '', gids);
    }
    w.stream(toUnicode, '', new TextEncoder().encode(this.cmap(codes)));
    return font;
  }

  /** The `/ToUnicode` CMap: each glyph's code to its text. */
  private cmap(codes: readonly number[]): string {
    const lines: string[] = [];
    for (const c of codes) {
      // a glyph that stands for no text of its own (a dot, a mark, the
      // tail of a ligature) reads as a zero-width space, since a reader
      // would otherwise make up a character from its code
      const t = (this.byCode.get(c) as Coded).text || '\u200b';
      const units: number[] = [];
      for (let i = 0; i < t.length; i++) {
        const u = t.charCodeAt(i);
        units.push(u >> 8, u & 0xff);
      }
      lines.push(`${hex([c >> 8, c & 0xff])} ${hex(units)}`);
    }
    let body = '';
    for (let i = 0; i < lines.length; i += 100) {
      const chunk = lines.slice(i, i + 100);
      body += `${chunk.length} beginbfchar\n${chunk.join('\n')}\nendbfchar\n`;
    }
    return (
      '/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n' +
      '/CIDSystemInfo <</Registry (Adobe) /Ordering (UCS) /Supplement 0>> def\n' +
      '/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n' +
      '1 begincodespacerange\n<0000> <ffff>\nendcodespacerange\n' +
      body +
      'endcmap\nCMapName currentdict /CIDFont defineresource pop\nend\nend\n'
    );
  }
}

/** The face's own file: the whole file, or for a face of a collection,
 *  the face's tables as a file of their own. */
function wholeFace(face: Sfnt): Uint8Array {
  const view = new DataView(
    face.file.buffer,
    face.file.byteOffset,
    face.file.byteLength
  );
  if (face.file.length >= 4 && view.getUint32(0) !== 0x74746366)
    return face.file;
  const tags = [...face.tables.keys()].sort();
  let size = 12 + 16 * tags.length;
  for (const t of tags) size += ((face.tables.get(t)?.length ?? 0) + 3) & ~3;
  const out = new Uint8Array(size);
  const o = new DataView(out.buffer);
  o.setUint32(0, 0x4f54544f);
  o.setUint16(4, tags.length);
  let at = 12 + 16 * tags.length;
  tags.forEach((t, i) => {
    const rec = face.tables.get(t) as { offset: number; length: number };
    for (let k = 0; k < 4; k++) o.setUint8(12 + i * 16 + k, t.charCodeAt(k));
    o.setUint32(12 + i * 16 + 8, at);
    o.setUint32(12 + i * 16 + 12, rec.length);
    out.set(face.file.subarray(rec.offset, rec.offset + rec.length), at);
    at += (rec.length + 3) & ~3;
  });
  return out;
}

/** Six capital letters naming a subset, from the face and its glyphs, so
 *  the same subset always gets the same tag. */
function subsetTag(face: Sfnt, glyphs: readonly number[]): string {
  let h = 0x811c9dc5;
  const feed = (n: number) => {
    h = Math.imul(h ^ (n & 0xffff), 0x01000193) >>> 0;
  };
  for (const c of face.postscriptName) feed(c.charCodeAt(0));
  feed(face.glyphCount);
  for (const g of glyphs) feed(g);
  let tag = '';
  for (let i = 0; i < 6; i++) {
    tag += String.fromCharCode(65 + (h % 26));
    h = (Math.floor(h / 26) + Math.imul(h, 7)) >>> 0;
  }
  return tag;
}
