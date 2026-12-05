/*
 * Reading a TrueType face's glyph places and writing a face's tables back
 * as a file: shared by the PDF writer's subsetter and the oblique faces.
 */
import type { Sfnt } from '../pdf/font/sfnt';

export function checksum(data: Uint8Array): number {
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
export function locations(font: Sfnt, view: DataView): number[] {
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

/** An sfnt file of `tables`, sorted by tag, with their checksums and the
 *  head table's adjustment. */
export function writeSfnt(tables: Map<string, Uint8Array>): Uint8Array {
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
