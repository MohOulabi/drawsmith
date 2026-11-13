// A WOFF 2.0 file from an sfnt, for the font files pages load (dev only).
//
// Every table is stored as it is (the null transform: version 3 for `glyf`
// and `loca`, 0 for the rest) in one Brotli stream, so the file holds the
// font's own bytes and draws exactly what the TrueType file draws. The
// glyph transform would save a little more; no WOFF 2.0 encoder that has it
// is a dependency here, and the files stay small enough without it.
import { brotliCompressSync, constants } from 'node:zlib';
import { sfntTables } from '../../../src/text/build/index.ts';

function base128(n: number): number[] {
  const bytes = [n & 0x7f];
  for (let v = n >>> 7; v > 0; v >>>= 7) bytes.unshift(0x80 | (v & 0x7f));
  return bytes;
}

/** The WOFF 2.0 file of a TrueType font. */
export function toWoff2(sfnt: Uint8Array): Uint8Array {
  const flavor = new DataView(sfnt.buffer, sfnt.byteOffset).getUint32(0);
  // `glyf` must come before `loca`; sorted by tag, it does
  const tables = [...sfntTables(sfnt)].sort(([a], [b]) => (a < b ? -1 : 1));
  const directory: number[] = [];
  let sfntSize = 12 + 16 * tables.length;
  for (const [tag, data] of tables) {
    const glyphLike = tag === 'glyf' || tag === 'loca';
    // flag 63: the tag follows in four bytes
    directory.push(glyphLike ? 0xff : 0x3f);
    for (let i = 0; i < 4; i++) directory.push(tag.charCodeAt(i));
    directory.push(...base128(data.length));
    sfntSize += (data.length + 3) & ~3;
  }
  const stream = new Uint8Array(
    tables.reduce((n, [, data]) => n + data.length, 0)
  );
  let at = 0;
  for (const [, data] of tables) {
    stream.set(data, at);
    at += data.length;
  }
  const compressed = brotliCompressSync(stream, {
    params: {
      [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_FONT,
      [constants.BROTLI_PARAM_QUALITY]: 11,
      [constants.BROTLI_PARAM_SIZE_HINT]: stream.length,
    },
  });
  const headerSize = 48 + directory.length;
  const length = (headerSize + compressed.length + 3) & ~3;
  const out = new Uint8Array(length);
  const o = new DataView(out.buffer);
  o.setUint32(0, 0x774f4632); // wOF2
  o.setUint32(4, flavor);
  o.setUint32(8, length);
  o.setUint16(12, tables.length);
  o.setUint32(16, sfntSize);
  o.setUint32(20, compressed.length);
  o.setUint16(24, 1); // version 1.0 of the file
  out.set(directory, 48);
  out.set(compressed, headerSize);
  return out;
}
