/*
 * An oblique face made from an upright TrueType face: every outline
 * leant by a quarter of its height above the baseline, as a browser leans
 * an upright face for an italic it has none of, with the same advances,
 * so text measured with the upright tables still fits. The file calls
 * itself italic, so a renderer that picks a face by its style (resvg)
 * draws a run asked for in italic with it, beside upright runs in the
 * same line. Hinting is left out, since the leant outlines would not
 * match it. Pure arithmetic over the file's bytes: the same face gives
 * the same bytes everywhere.
 */
import { readFontFile } from '../pdf/font/sfnt';
import { locations, writeSfnt } from './sfnt-write';

/** How far an oblique face leans: a quarter of the height above the
 *  baseline, as the flattener leans a whole italic line. */
export const OBLIQUE_SLANT = 0.25;

/* Simple glyph point flags, and composite glyph flags. */
const ON_CURVE = 0x01;
const X_SHORT = 0x02;
const Y_SHORT = 0x04;
const REPEAT = 0x08;
const X_SAME = 0x10;
const Y_SAME = 0x20;
const ARG_WORDS = 0x0001;
const XY_VALUES = 0x0002;
const HAS_SCALE = 0x0008;
const MORE = 0x0020;
const XY_SCALE = 0x0040;
const TWO_BY_TWO = 0x0080;
const INSTRUCTIONS = 0x0100;

/** Tables whose content depends on the hinting left out. */
const DROPPED = new Set([
  'cvt ',
  'fpgm',
  'prep',
  'gasp',
  'hdmx',
  'LTSH',
  'VDMX',
  'DSIG',
]);

function lean(x: number, y: number): number {
  return x + Math.round(OBLIQUE_SLANT * y);
}

/** A simple glyph leant, with its points written whole and no hinting,
 *  and its new least x. */
function simple(data: DataView, contours: number): [Uint8Array, number] {
  let at = 10;
  const ends: number[] = [];
  for (let i = 0; i < contours; i++, at += 2) ends.push(data.getUint16(at));
  const points = contours === 0 ? 0 : (ends[contours - 1] as number) + 1;
  at += 2 + data.getUint16(at);
  const flags: number[] = [];
  while (flags.length < points) {
    const f = data.getUint8(at++);
    flags.push(f);
    if (f & REPEAT) {
      const n = data.getUint8(at++);
      for (let k = 0; k < n; k++) flags.push(f);
    }
  }
  const xs: number[] = [];
  let x = 0;
  for (const f of flags) {
    if (f & X_SHORT)
      x += f & X_SAME ? data.getUint8(at++) : -data.getUint8(at++);
    else if (!(f & X_SAME)) {
      x += data.getInt16(at);
      at += 2;
    }
    xs.push(x);
  }
  const ys: number[] = [];
  let y = 0;
  for (const f of flags) {
    if (f & Y_SHORT)
      y += f & Y_SAME ? data.getUint8(at++) : -data.getUint8(at++);
    else if (!(f & Y_SAME)) {
      y += data.getInt16(at);
      at += 2;
    }
    ys.push(y);
  }
  const lx = xs.map((v, i) => lean(v, ys[i] as number));
  const out = new Uint8Array(12 + 2 * contours + points * 5);
  const view = new DataView(out.buffer);
  const min = (a: number[]) => (a.length ? Math.min(...a) : 0);
  const max = (a: number[]) => (a.length ? Math.max(...a) : 0);
  view.setInt16(0, contours);
  view.setInt16(2, min(lx));
  view.setInt16(4, min(ys));
  view.setInt16(6, max(lx));
  view.setInt16(8, max(ys));
  let w = 10;
  for (const e of ends) {
    view.setUint16(w, e);
    w += 2;
  }
  view.setUint16(w, 0);
  w += 2;
  for (const f of flags) out[w++] = f & ON_CURVE;
  let px = 0;
  for (const v of lx) {
    view.setInt16(w, v - px);
    px = v;
    w += 2;
  }
  let py = 0;
  for (const v of ys) {
    view.setInt16(w, v - py);
    py = v;
    w += 2;
  }
  return [out, min(lx)];
}

/** A composite glyph with each part's offset leant, written in words and
 *  without hinting, and its new least x. */
function composite(data: DataView): [Uint8Array, number] {
  const parts: number[] = [];
  let at = 10;
  for (;;) {
    let flags = data.getUint16(at);
    const glyph = data.getUint16(at + 2);
    let dx: number;
    let dy: number;
    // offsets are signed; point numbers are not
    const signed = (flags & XY_VALUES) !== 0;
    if (flags & ARG_WORDS) {
      dx = signed ? data.getInt16(at + 4) : data.getUint16(at + 4);
      dy = signed ? data.getInt16(at + 6) : data.getUint16(at + 6);
      at += 8;
    } else {
      dx = signed ? data.getInt8(at + 4) : data.getUint8(at + 4);
      dy = signed ? data.getInt8(at + 5) : data.getUint8(at + 5);
      at += 6;
    }
    const more =
      flags & HAS_SCALE ? 2 : flags & XY_SCALE ? 4 : flags & TWO_BY_TWO ? 8 : 0;
    if (flags & XY_VALUES) dx = lean(dx, dy);
    flags = (flags | ARG_WORDS) & ~INSTRUCTIONS;
    parts.push(flags >> 8, flags & 0xff, glyph >> 8, glyph & 0xff);
    for (const v of [dx, dy]) parts.push((v >> 8) & 0xff, v & 0xff);
    for (let k = 0; k < more; k++) parts.push(data.getUint8(at + k));
    at += more;
    if (!(flags & MORE)) break;
  }
  const out = new Uint8Array(10 + parts.length);
  const view = new DataView(out.buffer);
  const yMin = data.getInt16(4);
  const yMax = data.getInt16(8);
  const xMin = lean(data.getInt16(2), Math.min(0, yMin));
  view.setInt16(0, -1);
  view.setInt16(2, xMin);
  view.setInt16(4, yMin);
  view.setInt16(6, lean(data.getInt16(6), Math.max(0, yMax)));
  view.setInt16(8, yMax);
  out.set(parts, 10);
  return [out, xMin];
}

/**
 * The oblique face of an upright TrueType face, as a TrueType file that
 * calls itself italic. Throws for a file without TrueType outlines.
 */
export function obliqueFont(file: Uint8Array): Uint8Array {
  const font = readFontFile(file)[0];
  if (font?.outlines !== 'glyf')
    throw new Error('only TrueType outlines are leant');
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const loca = locations(font, view);
  const glyfAt = font.tables.get('glyf')?.offset as number;
  const pieces: Uint8Array[] = [];
  const lsb: number[] = [];
  const newLoca = new Uint8Array((font.glyphCount + 1) * 4);
  const locaView = new DataView(newLoca.buffer);
  let size = 0;
  for (let g = 0; g < font.glyphCount; g++) {
    locaView.setUint32(g * 4, size);
    const start = glyfAt + (loca[g] as number);
    const end = glyfAt + (loca[g + 1] as number);
    if (end - start < 10) {
      lsb.push(0);
      continue;
    }
    const data = new DataView(
      file.buffer,
      file.byteOffset + start,
      end - start
    );
    const contours = data.getInt16(0);
    const [glyph, x] = contours >= 0 ? simple(data, contours) : composite(data);
    const padded = new Uint8Array((glyph.length + 3) & ~3);
    padded.set(glyph);
    pieces.push(padded);
    lsb.push(x);
    size += padded.length;
  }
  locaView.setUint32(font.glyphCount * 4, size);
  const glyf = new Uint8Array(size);
  let p = 0;
  for (const piece of pieces) {
    glyf.set(piece, p);
    p += piece.length;
  }
  const tables = new Map<string, Uint8Array>();
  for (const [tag, rec] of font.tables) {
    if (DROPPED.has(tag)) continue;
    const copy = file.slice(rec.offset, rec.offset + rec.length);
    const t = new DataView(copy.buffer);
    if (tag === 'head') {
      t.setUint32(8, 0);
      t.setInt16(36, lean(t.getInt16(36), Math.min(0, t.getInt16(38))));
      t.setInt16(40, lean(t.getInt16(40), Math.max(0, t.getInt16(42))));
      t.setUint16(44, t.getUint16(44) | 2); // macStyle: italic
      t.setInt16(50, 1); // long offsets in loca
    } else if (tag === 'hhea') {
      t.setInt16(18, 4); // caret slope: rise 4 over run 1
      t.setInt16(20, 1);
    } else if (tag === 'hmtx') {
      const metrics = new DataView(
        file.buffer,
        file.byteOffset + (font.tables.get('hhea')?.offset as number)
      ).getUint16(34);
      for (let g = 0; g < font.glyphCount; g++) {
        const at = g < metrics ? g * 4 + 2 : metrics * 4 + (g - metrics) * 2;
        if (at + 2 <= copy.length) t.setInt16(at, lsb[g] as number);
      }
    } else if (tag === 'OS/2') {
      // italic on, regular off
      t.setUint16(62, (t.getUint16(62) | 1) & ~0x40);
    } else if (tag === 'post') {
      // -14.04 degrees, the angle of a lean of a quarter, as 16.16
      t.setInt32(
        4,
        Math.round(-Math.atan(OBLIQUE_SLANT) * (180 / Math.PI) * 65536)
      );
    }
    tables.set(tag, copy);
  }
  tables.set('glyf', glyf);
  tables.set('loca', newLoca);
  return writeSfnt(tables);
}

/** The file name of a bundled face's oblique: `Fustat-Bold.ttf` gives
 *  `Fustat-BoldItalic.ttf`, and `Fustat-Regular.ttf` `Fustat-Italic.ttf`. */
export function obliqueName(file: string): string {
  return file
    .replace(/-Regular\.ttf$/, '-Italic.ttf')
    .replace(/(-\w+)\.ttf$/, (m, face) =>
      face === '-Italic' ? m : `${face}Italic.ttf`
    );
}
