/*
 * The smallest TrueType file that draws the glyphs a page uses. Glyph
 * numbers stay as they are, so the page's glyph ids need no map: every
 * glyph not drawn is left empty, the parts of a composite glyph are kept
 * with it, and the tables a PDF reader does not use (the character map,
 * GSUB, GPOS, names and the rest) are left out. What is kept is what a
 * TrueType font in a PDF needs: head, hhea, hmtx, maxp, loca and glyf,
 * with the hinting tables (cvt, fpgm, prep) and OS/2 when the file has
 * them.
 */
import type { Sfnt } from './sfnt';

const KEPT = [
  'OS/2',
  'cvt ',
  'fpgm',
  'glyf',
  'head',
  'hhea',
  'hmtx',
  'loca',
  'maxp',
  'prep',
];

/* Composite glyph flags. */
const ARG_WORDS = 0x0001;
const HAS_SCALE = 0x0008;
const MORE = 0x0020;
const XY_SCALE = 0x0040;
const TWO_BY_TWO = 0x0080;

function checksum(data: Uint8Array): number {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let sum = 0;
  const whole = data.length & ~3;
  for (let i = 0; i < whole; i += 4) sum = (sum + view.getUint32(i)) >>> 0;
  if (whole < data.length) {
    let last = 0;
    for (let i = whole; i < whole + 4; i++)
      last = (last << 8) | (i < data.length ? (data[i] as number) : 0);
    sum = (sum + (last >>> 0)) >>> 0;
  }
  return sum;
}

/** The glyph offsets of the `loca` table, one more than the glyphs. */
function locations(font: Sfnt, view: DataView): number[] {
  const head = font.tables.get('head')?.offset as number;
  const loca = font.tables.get('loca');
  if (!loca) throw new Error('the font has no loca table');
  const long = view.getInt16(head + 50) === 1;
  const out: number[] = [];
  for (let g = 0; g <= font.glyphCount; g++)
    out.push(
      long
        ? view.getUint32(loca.offset + g * 4)
        : view.getUint16(loca.offset + g * 2) * 2
    );
  return out;
}

/** The glyphs `glyphs` draw with, their composite parts included, and
 *  glyph 0 always. */
export function withParts(font: Sfnt, glyphs: Iterable<number>): Set<number> {
  const view = new DataView(
    font.file.buffer,
    font.file.byteOffset,
    font.file.byteLength
  );
  const loca = locations(font, view);
  const glyf = font.tables.get('glyf')?.offset as number;
  const out = new Set<number>();
  const todo = [0, ...glyphs];
  while (todo.length) {
    const g = todo.pop() as number;
    if (g >= font.glyphCount || out.has(g)) continue;
    out.add(g);
    const start = glyf + (loca[g] as number);
    const end = glyf + (loca[g + 1] as number);
    if (end - start < 10 || view.getInt16(start) >= 0) continue;
    let at = start + 10;
    for (;;) {
      const flags = view.getUint16(at);
      const part = view.getUint16(at + 2);
      if (!out.has(part)) todo.push(part);
      at += 4 + (flags & ARG_WORDS ? 4 : 2);
      if (flags & HAS_SCALE) at += 2;
      else if (flags & XY_SCALE) at += 4;
      else if (flags & TWO_BY_TWO) at += 8;
      if (!(flags & MORE)) break;
    }
  }
  return out;
}

/**
 * A TrueType file holding only `glyphs` (and their parts), each under its
 * own number. Throws for a font without TrueType outlines.
 */
export function subsetTrueType(
  font: Sfnt,
  glyphs: Iterable<number>
): Uint8Array {
  if (font.outlines !== 'glyf')
    throw new Error('only TrueType outlines are cut down');
  const view = new DataView(
    font.file.buffer,
    font.file.byteOffset,
    font.file.byteLength
  );
  const keep = withParts(font, glyphs);
  const loca = locations(font, view);
  const glyfAt = font.tables.get('glyf')?.offset as number;
  // the new glyf: kept glyphs as they are, four-byte aligned
  const pieces: Uint8Array[] = [];
  const newLoca = new Uint8Array((font.glyphCount + 1) * 4);
  const locaView = new DataView(newLoca.buffer);
  let at = 0;
  for (let g = 0; g < font.glyphCount; g++) {
    locaView.setUint32(g * 4, at);
    if (!keep.has(g)) continue;
    const start = loca[g] as number;
    const end = loca[g + 1] as number;
    if (end <= start) continue;
    const data = font.file.subarray(glyfAt + start, glyfAt + end);
    const padded = new Uint8Array((data.length + 3) & ~3);
    padded.set(data);
    pieces.push(padded);
    at += padded.length;
  }
  locaView.setUint32(font.glyphCount * 4, at);
  const glyf = new Uint8Array(at);
  let p = 0;
  for (const piece of pieces) {
    glyf.set(piece, p);
    p += piece.length;
  }
  const tables = new Map<string, Uint8Array>();
  for (const t of KEPT) {
    const rec = font.tables.get(t);
    if (t === 'glyf') tables.set(t, glyf);
    else if (t === 'loca') tables.set(t, newLoca);
    else if (rec) {
      const copy = font.file.slice(rec.offset, rec.offset + rec.length);
      if (t === 'head') {
        const h = new DataView(copy.buffer);
        h.setUint32(8, 0); // checkSumAdjustment, set below
        h.setInt16(50, 1); // long offsets in loca
      }
      tables.set(t, copy);
    }
  }
  return writeSfnt(tables);
}

/** An sfnt file of `tables`, sorted by tag, with their checksums and the
 *  head table's adjustment. */
function writeSfnt(tables: Map<string, Uint8Array>): Uint8Array {
  const tags = [...tables.keys()].sort();
  const n = tags.length;
  let power = 1;
  let log = 0;
  while (power * 2 <= n) {
    power *= 2;
    log++;
  }
  const headerSize = 12 + 16 * n;
  let size = headerSize;
  for (const t of tags) size += ((tables.get(t) as Uint8Array).length + 3) & ~3;
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, n);
  view.setUint16(6, power * 16);
  view.setUint16(8, log);
  view.setUint16(10, n * 16 - power * 16);
  let offset = headerSize;
  let headAt = -1;
  tags.forEach((t, i) => {
    const data = tables.get(t) as Uint8Array;
    const rec = 12 + i * 16;
    for (let k = 0; k < 4; k++) view.setUint8(rec + k, t.charCodeAt(k));
    view.setUint32(rec + 4, checksum(data));
    view.setUint32(rec + 8, offset);
    view.setUint32(rec + 12, data.length);
    out.set(data, offset);
    if (t === 'head') headAt = offset;
    offset += (data.length + 3) & ~3;
  });
  if (headAt >= 0)
    view.setUint32(headAt + 8, (0xb1b0afba - checksum(out)) >>> 0);
  return out;
}
