/*
 * The one thing the writer reads from an OpenType font with PostScript
 * outlines, which it embeds whole: for a CID-keyed font, the CID each
 * glyph has (its charset), since a PDF reader picks such a font's glyphs
 * by CID and the shaper gives glyph numbers. A font that is not
 * CID-keyed is read by glyph number and needs no map.
 */
import type { Sfnt } from './sfnt';

/** An INDEX's items, as offsets into `view`, and where it ends. */
function readIndex(
  view: DataView,
  at: number
): { items: [number, number][]; end: number } {
  const count = view.getUint16(at);
  if (count === 0) return { items: [], end: at + 2 };
  const size = view.getUint8(at + 2);
  const offset = (i: number): number => {
    let v = 0;
    for (let k = 0; k < size; k++)
      v = v * 256 + view.getUint8(at + 3 + i * size + k);
    return v;
  };
  const data = at + 3 + (count + 1) * size - 1;
  const items: [number, number][] = [];
  for (let i = 0; i < count; i++)
    items.push([data + offset(i), data + offset(i + 1)]);
  return { items, end: data + offset(count) };
}

/** The operators of a DICT with their operands (numbers only). */
function readDict(
  view: DataView,
  start: number,
  end: number
): Map<number, number[]> {
  const out = new Map<number, number[]>();
  let operands: number[] = [];
  let at = start;
  while (at < end) {
    const b0 = view.getUint8(at);
    if (b0 <= 21) {
      let op = b0;
      at++;
      if (b0 === 12) {
        op = 1200 + view.getUint8(at);
        at++;
      }
      out.set(op, operands);
      operands = [];
    } else if (b0 === 28) {
      operands.push(view.getInt16(at + 1));
      at += 3;
    } else if (b0 === 29) {
      operands.push(view.getInt32(at + 1));
      at += 5;
    } else if (b0 === 30) {
      // a real number: its value is not needed here
      at++;
      while (at < end) {
        const b = view.getUint8(at++);
        if ((b & 0x0f) === 0x0f || b >> 4 === 0x0f) break;
      }
      operands.push(0);
    } else if (b0 >= 32 && b0 <= 246) {
      operands.push(b0 - 139);
      at++;
    } else if (b0 >= 247 && b0 <= 250) {
      operands.push((b0 - 247) * 256 + view.getUint8(at + 1) + 108);
      at += 2;
    } else if (b0 >= 251 && b0 <= 254) {
      operands.push(-(b0 - 251) * 256 - view.getUint8(at + 1) - 108);
      at += 2;
    } else at++;
  }
  return out;
}

/**
 * Glyph number to CID for a CID-keyed CFF font, or undefined for one
 * that is not CID-keyed (its glyphs are picked by number). Undefined too
 * when the table cannot be read.
 */
export function cidsOf(font: Sfnt): Map<number, number> | undefined {
  const rec = font.tables.get('CFF ');
  if (!rec) return undefined;
  try {
    const view = new DataView(
      font.file.buffer,
      font.file.byteOffset + rec.offset,
      rec.length
    );
    const header = view.getUint8(2);
    const names = readIndex(view, header);
    const tops = readIndex(view, names.end);
    const top = tops.items[0];
    if (!top) return undefined;
    const dict = readDict(view, top[0], top[1]);
    if (!dict.has(1230)) return undefined; // no ROS: not CID-keyed
    const charset = dict.get(15)?.[0];
    const out = new Map<number, number>([[0, 0]]);
    if (charset === undefined || charset <= 2) return out;
    let at = charset;
    const format = view.getUint8(at++);
    let gid = 1;
    while (gid < font.glyphCount) {
      if (format === 0) {
        out.set(gid++, view.getUint16(at));
        at += 2;
      } else {
        const first = view.getUint16(at);
        const left =
          format === 1 ? view.getUint8(at + 2) : view.getUint16(at + 2);
        at += format === 1 ? 3 : 4;
        for (let k = 0; k <= left && gid < font.glyphCount; k++)
          out.set(gid++, first + k);
      }
    }
    return out;
  } catch {
    return undefined;
  }
}
