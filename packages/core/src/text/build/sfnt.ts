/*
 * Font files as the table builder reads them: TrueType and OpenType as they
 * are, WOFF 1.0 and WOFF 2.0 unpacked to the sfnt they were made from, and
 * what a font says about itself (its family, weight, style, embedding
 * permission and variation axes) from its `name`, `OS/2`, `head` and
 * `fvar` tables. No dependency: zlib and Brotli are the caller's, so this
 * runs wherever they are at hand (`node:zlib` has both).
 */

/** What a file holds, read from its first four bytes. */
export type FontFileFormat =
  | 'truetype'
  | 'opentype'
  | 'woff'
  | 'woff2'
  | 'collection';

/** The format of a font file, or undefined for bytes that are none. */
export function fontFileFormat(bytes: Uint8Array): FontFileFormat | undefined {
  if (bytes.length < 12) return undefined;
  const t = tagAt(bytes, 0);
  if (t === 'wOFF') return 'woff';
  if (t === 'wOF2') return 'woff2';
  if (t === 'ttcf') return 'collection';
  if (t === 'OTTO') return 'opentype';
  if (t === 'true' || (bytes[0] === 0 && bytes[1] === 1 && bytes[2] === 0))
    return 'truetype';
  return undefined;
}

/** Decompressors a WOFF file needs: zlib's for WOFF 1.0
 *  (`zlib.inflateSync`), Brotli's for WOFF 2.0
 *  (`zlib.brotliDecompressSync`). */
export interface Unpackers {
  inflate?: (data: Uint8Array) => Uint8Array;
  brotli?: (data: Uint8Array) => Uint8Array;
}

/**
 * The TrueType or OpenType bytes of a font file: given as they are, or
 * unpacked from WOFF or WOFF 2.0. Throws, saying why, for a collection, a
 * file that is not a font, or a WOFF file without its decompressor.
 */
export function toSfnt(bytes: Uint8Array, unpack: Unpackers = {}): Uint8Array {
  const format = fontFileFormat(bytes);
  if (format === 'truetype' || format === 'opentype') return bytes;
  if (format === 'woff') {
    if (!unpack.inflate) throw new Error('WOFF needs zlib to unpack');
    return woffToSfnt(bytes, unpack.inflate);
  }
  if (format === 'woff2') {
    if (!unpack.brotli) throw new Error('WOFF 2.0 needs Brotli to unpack');
    return woff2ToSfnt(bytes, unpack.brotli);
  }
  if (format === 'collection')
    throw new Error('a font collection holds several fonts; give one');
  throw new Error('not a TrueType, OpenType, WOFF or WOFF 2.0 font');
}

function tagAt(bytes: Uint8Array, at: number): string {
  return String.fromCharCode(
    bytes[at] ?? 0,
    bytes[at + 1] ?? 0,
    bytes[at + 2] ?? 0,
    bytes[at + 3] ?? 0
  );
}

function tagNumber(tag: string): number {
  return (
    ((tag.charCodeAt(0) << 24) |
      (tag.charCodeAt(1) << 16) |
      (tag.charCodeAt(2) << 8) |
      tag.charCodeAt(3)) >>>
    0
  );
}

/** One table of an sfnt being written. */
interface SfntTable {
  tag: string;
  data: Uint8Array;
}

/** The OpenType checksum of a table: its big-endian 32-bit words summed. */
function checksum(data: Uint8Array): number {
  let sum = 0;
  const n = data.length;
  for (let i = 0; i < n; i += 4)
    sum =
      (sum +
        (((data[i] ?? 0) << 24) |
          ((data[i + 1] ?? 0) << 16) |
          ((data[i + 2] ?? 0) << 8) |
          (data[i + 3] ?? 0))) >>>
      0;
  return sum;
}

/** An sfnt from its tables: sorted by tag, four-byte aligned, with every
 *  checksum and the head table's adjustment worked out again. */
export function writeSfnt(flavor: number, given: SfntTable[]): Uint8Array {
  const tables = [...given].sort((a, b) => tagNumber(a.tag) - tagNumber(b.tag));
  const count = tables.length;
  const pad = (n: number): number => (n + 3) & ~3;
  const head = 12 + 16 * count;
  const out = new Uint8Array(
    tables.reduce((size, t) => size + pad(t.data.length), head)
  );
  const o = new DataView(out.buffer);
  let power = 1;
  let log = 0;
  while (power * 2 <= count) {
    power *= 2;
    log++;
  }
  o.setUint32(0, flavor);
  o.setUint16(4, count);
  o.setUint16(6, power * 16);
  o.setUint16(8, log);
  o.setUint16(10, count * 16 - power * 16);
  let at = head;
  let headAt = -1;
  tables.forEach((t, i) => {
    const data = t.data;
    if (t.tag === 'head' && data.length >= 12) {
      headAt = at;
      // the adjustment is left out of the head table's own checksum
      data.fill(0, 8, 12);
    }
    const entry = 12 + i * 16;
    o.setUint32(entry, tagNumber(t.tag));
    o.setUint32(entry + 4, checksum(data));
    o.setUint32(entry + 8, at);
    o.setUint32(entry + 12, data.length);
    out.set(data, at);
    at += pad(data.length);
  });
  if (headAt >= 0) o.setUint32(headAt + 8, (0xb1b0afba - checksum(out)) >>> 0);
  return out;
}

/** The sfnt a WOFF 1.0 file was made from: each table inflated where it
 *  was compressed. */
export function woffToSfnt(
  woff: Uint8Array,
  inflate: (data: Uint8Array) => Uint8Array
): Uint8Array {
  const view = new DataView(woff.buffer, woff.byteOffset, woff.byteLength);
  const count = view.getUint16(12);
  const tables: SfntTable[] = [];
  for (let i = 0; i < count; i++) {
    const at = 44 + i * 20;
    const offset = view.getUint32(at + 4);
    const compressed = view.getUint32(at + 8);
    const length = view.getUint32(at + 12);
    const raw = woff.subarray(offset, offset + compressed);
    const data =
      compressed < length ? new Uint8Array(inflate(raw)) : raw.slice();
    if (data.length !== length)
      throw new Error(`WOFF table ${i} does not unpack to its length`);
    tables.push({ tag: tagAt(woff, at), data });
  }
  return writeSfnt(view.getUint32(4), tables);
}

/** The tags WOFF 2.0 names by index (its "known tags"). */
const KNOWN_TAGS: readonly string[] = (
  'cmap head hhea hmtx maxp name OS/2 post cvt_ fpgm glyf loca prep CFF_ ' +
  'VORG EBDT EBLC gasp hdmx kern LTSH PCLT VDMX vhea vmtx BASE GDEF GPOS ' +
  'GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL SVG_ sbix acnt avar bdat bloc ' +
  'bsln cvar fdsc feat fmtx fvar gvar hsty just lcar mort morx opbd prop ' +
  'trak Zapf Silf Glat Gloc Feat Sill'
)
  .split(' ')
  .map(t => t.replace('_', ' '));

/** A cursor over bytes, reading big-endian numbers as WOFF 2.0 writes
 *  them. */
class Reader {
  at = 0;
  readonly bytes: Uint8Array;
  private readonly view: DataView;
  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  u8(): number {
    if (this.at >= this.bytes.length)
      throw new Error('WOFF 2.0 data ends early');
    return this.bytes[this.at++] as number;
  }
  u16(): number {
    const v = this.view.getUint16(this.at);
    this.at += 2;
    return v;
  }
  i16(): number {
    const v = this.view.getInt16(this.at);
    this.at += 2;
    return v;
  }
  u32(): number {
    const v = this.view.getUint32(this.at);
    this.at += 4;
    return v;
  }
  take(n: number): Uint8Array {
    if (this.at + n > this.bytes.length)
      throw new Error('WOFF 2.0 data ends early');
    const out = this.bytes.subarray(this.at, this.at + n);
    this.at += n;
    return out;
  }
  base128(): number {
    let v = 0;
    for (let i = 0; i < 5; i++) {
      const b = this.u8();
      if (i === 0 && b === 0x80) throw new Error('bad UIntBase128');
      v = v * 128 + (b & 0x7f);
      if (!(b & 0x80)) return v;
    }
    throw new Error('bad UIntBase128');
  }
  u255(): number {
    const code = this.u8();
    if (code === 253) return this.u16();
    if (code === 255) return 253 + this.u8();
    if (code === 254) return 506 + this.u8();
    return code;
  }
}

interface Woff2Entry {
  tag: string;
  version: number;
  length: number;
  /** what is stored in the stream, transformed or not */
  stored: number;
}

/**
 * The sfnt a WOFF 2.0 file was made from. The table data is one Brotli
 * stream (`brotli` undoes it); a transformed `glyf` and `loca` are rebuilt
 * from their streams (the triplet encoding of points, explicit or computed
 * bounding boxes) and a transformed `hmtx` from its advances, with left
 * side bearings taken from the rebuilt glyphs where they were dropped.
 * Glyphs come out with plain flags (no repeats, no short coordinates), so
 * the file can be larger than the original; what it draws and measures is
 * the same. Collections are not read.
 */
export function woff2ToSfnt(
  woff2: Uint8Array,
  brotli: (data: Uint8Array) => Uint8Array
): Uint8Array {
  const r = new Reader(woff2);
  r.at = 4;
  const flavor = r.u32();
  if (flavor === tagNumber('ttcf'))
    throw new Error('a WOFF 2.0 collection holds several fonts; give one');
  r.at = 12;
  const count = r.u16();
  r.at = 20;
  const compressedSize = r.u32();
  r.at = 48;
  const entries: Woff2Entry[] = [];
  for (let i = 0; i < count; i++) {
    const flags = r.u8();
    const known = flags & 0x3f;
    const tag = known === 63 ? tagAt(r.take(4), 0) : (KNOWN_TAGS[known] ?? '');
    const version = flags >> 6;
    const length = r.base128();
    const glyphLike = tag === 'glyf' || tag === 'loca';
    const transformed = glyphLike ? version === 0 : version !== 0;
    const stored = transformed ? r.base128() : length;
    entries.push({ tag, version: transformed ? 1 : 0, length, stored });
  }
  const data = new Uint8Array(
    brotli(woff2.subarray(r.at, r.at + compressedSize))
  );
  const raw = new Map<string, { entry: Woff2Entry; data: Uint8Array }>();
  let at = 0;
  for (const entry of entries) {
    raw.set(entry.tag, { entry, data: data.subarray(at, at + entry.stored) });
    at += entry.stored;
  }
  if (at > data.length) throw new Error('WOFF 2.0 tables run past their data');
  const tables: SfntTable[] = [];
  const glyf = raw.get('glyf');
  let xMins: Int16Array | undefined;
  if (glyf?.entry.version) {
    const rebuilt = rebuildGlyf(glyf.data);
    tables.push({ tag: 'glyf', data: rebuilt.glyf });
    tables.push({ tag: 'loca', data: rebuilt.loca });
    xMins = rebuilt.xMins;
  }
  for (const [tag, { entry, data: d }] of raw) {
    if (xMins && (tag === 'glyf' || tag === 'loca')) continue;
    if (tag === 'hmtx' && entry.version) {
      tables.push({ tag, data: rebuildHmtx(d, raw, xMins) });
      continue;
    }
    if (entry.version)
      throw new Error(`WOFF 2.0 table ${tag} uses a transform not read here`);
    tables.push({ tag, data: d.slice() });
  }
  return writeSfnt(flavor, tables);
}

const WITH_SIGN = (flag: number, base: number): number =>
  flag & 1 ? base : -base;

/** A transformed `glyf` table back to `glyf` and `loca`. */
function rebuildGlyf(t: Uint8Array): {
  glyf: Uint8Array;
  loca: Uint8Array;
  xMins: Int16Array;
} {
  const h = new Reader(t);
  h.u16();
  const options = h.u16();
  const numGlyphs = h.u16();
  const indexFormat = h.u16();
  const sizes = Array.from({ length: 7 }, () => h.u32());
  let start = h.at;
  const streams = sizes.map(size => {
    const s = new Reader(t.subarray(start, start + size));
    start += size;
    return s;
  });
  const [nContour, nPoints, flagStream, glyphStream, composite, bbox, instr] =
    streams as [Reader, Reader, Reader, Reader, Reader, Reader, Reader];
  const overlap =
    options & 1 ? t.subarray(start, start + ((numGlyphs + 7) >> 3)) : undefined;
  const bitmapBytes = ((numGlyphs + 31) >> 5) << 2;
  const bboxBitmap = bbox.take(bitmapBytes);
  const glyphs: Uint8Array[] = [];
  const xMins = new Int16Array(numGlyphs);
  for (let g = 0; g < numGlyphs; g++) {
    const contours = nContour.i16();
    const explicit = ((bboxBitmap[g >> 3] ?? 0) & (0x80 >> (g & 7))) !== 0;
    if (contours === 0) {
      glyphs.push(new Uint8Array(0));
      continue;
    }
    const out: number[] = [];
    const u16 = (v: number) => out.push((v >> 8) & 0xff, v & 0xff);
    if (contours < 0) {
      // composite: its records as stored, then instructions if any asks
      if (!explicit) throw new Error('a composite glyph has no bounding box');
      const box = [bbox.i16(), bbox.i16(), bbox.i16(), bbox.i16()];
      const begin = composite.at;
      let more = true;
      let instructions = false;
      while (more) {
        const flags = composite.u16();
        composite.u16();
        composite.take(flags & 1 ? 4 : 2);
        if (flags & 0x8) composite.take(2);
        else if (flags & 0x40) composite.take(4);
        else if (flags & 0x80) composite.take(8);
        instructions ||= (flags & 0x100) !== 0;
        more = (flags & 0x20) !== 0;
      }
      u16(0xffff);
      for (const v of box) u16(v & 0xffff);
      out.push(...composite.bytes.subarray(begin, composite.at));
      if (instructions) {
        const n = glyphStream.u255();
        u16(n);
        out.push(...instr.take(n));
      }
      xMins[g] = box[0] as number;
      glyphs.push(Uint8Array.from(out));
      continue;
    }
    const ends: number[] = [];
    let total = 0;
    for (let c = 0; c < contours; c++) {
      total += nPoints.u255();
      ends.push(total - 1);
    }
    const xs = new Int32Array(total);
    const ys = new Int32Array(total);
    const on = new Uint8Array(total);
    let x = 0;
    let y = 0;
    for (let i = 0; i < total; i++) {
      const raw = flagStream.u8();
      on[i] = raw >> 7 ? 0 : 1;
      const flag = raw & 0x7f;
      let dx: number;
      let dy: number;
      if (flag < 10) {
        dx = 0;
        dy = WITH_SIGN(flag, ((flag & 14) << 7) + glyphStream.u8());
      } else if (flag < 20) {
        dx = WITH_SIGN(flag, (((flag - 10) & 14) << 7) + glyphStream.u8());
        dy = 0;
      } else if (flag < 84) {
        const b0 = flag - 20;
        const b1 = glyphStream.u8();
        dx = WITH_SIGN(flag, 1 + (b0 & 0x30) + (b1 >> 4));
        dy = WITH_SIGN(flag >> 1, 1 + ((b0 & 0x0c) << 2) + (b1 & 0x0f));
      } else if (flag < 120) {
        const b0 = flag - 84;
        const b1 = glyphStream.u8();
        const b2 = glyphStream.u8();
        dx = WITH_SIGN(flag, 1 + (Math.floor(b0 / 12) << 8) + b1);
        dy = WITH_SIGN(flag >> 1, 1 + (((b0 % 12) >> 2) << 8) + b2);
      } else if (flag < 124) {
        const b1 = glyphStream.u8();
        const b2 = glyphStream.u8();
        const b3 = glyphStream.u8();
        dx = WITH_SIGN(flag, (b1 << 4) + (b2 >> 4));
        dy = WITH_SIGN(flag >> 1, ((b2 & 0x0f) << 8) + b3);
      } else {
        const b1 = glyphStream.u8();
        const b2 = glyphStream.u8();
        const b3 = glyphStream.u8();
        const b4 = glyphStream.u8();
        dx = WITH_SIGN(flag, (b1 << 8) + b2);
        dy = WITH_SIGN(flag >> 1, (b3 << 8) + b4);
      }
      x += dx;
      y += dy;
      xs[i] = x;
      ys[i] = y;
    }
    const n = glyphStream.u255();
    const code = instr.take(n);
    let box: number[];
    if (explicit) box = [bbox.i16(), bbox.i16(), bbox.i16(), bbox.i16()];
    else {
      box = [xs[0] ?? 0, ys[0] ?? 0, xs[0] ?? 0, ys[0] ?? 0];
      for (let i = 1; i < total; i++) {
        box[0] = Math.min(box[0] as number, xs[i] as number);
        box[1] = Math.min(box[1] as number, ys[i] as number);
        box[2] = Math.max(box[2] as number, xs[i] as number);
        box[3] = Math.max(box[3] as number, ys[i] as number);
      }
    }
    xMins[g] = box[0] as number;
    u16(contours);
    for (const v of box) u16(v & 0xffff);
    for (const e of ends) u16(e);
    u16(n);
    out.push(...code);
    const overlaps = overlap && (overlap[g >> 3] ?? 0) & (0x80 >> (g & 7));
    for (let i = 0; i < total; i++)
      out.push((on[i] ? 1 : 0) | (i === 0 && overlaps ? 0x40 : 0));
    let px = 0;
    for (let i = 0; i < total; i++) {
      u16(((xs[i] as number) - px) & 0xffff);
      px = xs[i] as number;
    }
    let py = 0;
    for (let i = 0; i < total; i++) {
      u16(((ys[i] as number) - py) & 0xffff);
      py = ys[i] as number;
    }
    glyphs.push(Uint8Array.from(out));
  }
  // glyphs are padded to four bytes, which both loca formats can address
  const offsets: number[] = [0];
  let size = 0;
  for (const g of glyphs) {
    size += (g.length + 3) & ~3;
    offsets.push(size);
  }
  const glyf = new Uint8Array(size);
  let at = 0;
  for (const g of glyphs) {
    glyf.set(g, at);
    at += (g.length + 3) & ~3;
  }
  const loca = new Uint8Array(offsets.length * (indexFormat ? 4 : 2));
  const lv = new DataView(loca.buffer);
  offsets.forEach((o, i) => {
    if (indexFormat) lv.setUint32(i * 4, o);
    else lv.setUint16(i * 2, o / 2);
  });
  return { glyf, loca, xMins };
}

/** A transformed `hmtx` table back to advances and left side bearings. */
function rebuildHmtx(
  t: Uint8Array,
  raw: Map<string, { data: Uint8Array }>,
  xMins: Int16Array | undefined
): Uint8Array {
  const hhea = raw.get('hhea')?.data;
  const maxp = raw.get('maxp')?.data;
  if (!hhea || !maxp) throw new Error('WOFF 2.0 hmtx without hhea or maxp');
  const metrics = new DataView(hhea.buffer, hhea.byteOffset).getUint16(34);
  const glyphs = new DataView(maxp.buffer, maxp.byteOffset).getUint16(4);
  const r = new Reader(t);
  const flags = r.u8();
  const advances = Array.from({ length: metrics }, () => r.u16());
  const lsb = (g: number, absent: boolean): number => {
    if (!absent) return r.i16();
    if (!xMins) throw new Error('WOFF 2.0 hmtx needs the glyphs it came from');
    return xMins[g] ?? 0;
  };
  const out = new Uint8Array(metrics * 4 + (glyphs - metrics) * 2);
  const o = new DataView(out.buffer);
  const proportional = advances.map((_, g) => lsb(g, (flags & 1) !== 0));
  advances.forEach((a, g) => {
    o.setUint16(g * 4, a);
    o.setInt16(g * 4 + 2, proportional[g] as number);
  });
  for (let g = metrics; g < glyphs; g++)
    o.setInt16(metrics * 4 + (g - metrics) * 2, lsb(g, (flags & 2) !== 0));
  return out;
}

/** One variation axis of a variable font, from its `fvar` table. */
export interface FontAxis {
  tag: string;
  min: number;
  default: number;
  max: number;
}

/** What a font says about itself. */
export interface FontInfo {
  /** The family: the typographic family (name id 16) when given, else the
   *  family (id 1). Empty when the font names none. */
  family: string;
  /** The style name: typographic (17) when given, else id 2. */
  style: string;
  /** `OS/2.usWeightClass`, else 700 for a bold `head.macStyle`, else 400. */
  weight: number;
  /** From `OS/2.fsSelection` (italic or oblique) or `head.macStyle`. */
  italic: boolean;
  /** `OS/2.fsType`, the embedding permission bits; 0 (installable) when
   *  the font has no `OS/2` table. */
  fsType: number;
  /** The variation axes, empty for a static font. */
  axes: FontAxis[];
  /** Font units per em. */
  upem: number;
}

/** The tables of an sfnt by tag. */
export function sfntTables(sfnt: Uint8Array): Map<string, Uint8Array> {
  const view = new DataView(sfnt.buffer, sfnt.byteOffset, sfnt.byteLength);
  const count = view.getUint16(4);
  const out = new Map<string, Uint8Array>();
  for (let i = 0; i < count; i++) {
    const rec = 12 + i * 16;
    const offset = view.getUint32(rec + 8);
    const length = view.getUint32(rec + 12);
    out.set(tagAt(sfnt, rec), sfnt.subarray(offset, offset + length));
  }
  return out;
}

function nameStrings(name: Uint8Array | undefined): Map<number, string> {
  const out = new Map<number, string>();
  if (!name || name.length < 6) return out;
  const v = new DataView(name.buffer, name.byteOffset, name.byteLength);
  const count = v.getUint16(2);
  const strings = v.getUint16(4);
  // Windows English first, then any Unicode or Windows record, then Mac
  const rank = (platform: number, lang: number): number =>
    platform === 3 && lang === 0x409
      ? 0
      : platform === 3 || platform === 0
        ? 1
        : 2;
  const best = new Map<number, number>();
  for (let r = 0; r < count; r++) {
    const at = 6 + r * 12;
    if (at + 12 > name.length) break;
    const platform = v.getUint16(at);
    const lang = v.getUint16(at + 4);
    const id = v.getUint16(at + 6);
    const length = v.getUint16(at + 8);
    const offset = strings + v.getUint16(at + 10);
    if (offset + length > name.length || platform > 3) continue;
    const k = rank(platform, lang);
    if ((best.get(id) ?? 9) <= k) continue;
    let text = '';
    if (platform === 1)
      for (let i = 0; i < length; i++)
        text += String.fromCharCode(name[offset + i] ?? 0);
    else
      for (let i = 0; i + 1 < length; i += 2)
        text += String.fromCharCode(v.getUint16(offset + i));
    text = text.trim();
    if (!text) continue;
    best.set(id, k);
    out.set(id, text);
  }
  return out;
}

/** What an sfnt says about itself; see `FontInfo`. */
export function readFontInfo(sfnt: Uint8Array): FontInfo {
  const tables = sfntTables(sfnt);
  const names = nameStrings(tables.get('name'));
  const os2 = tables.get('OS/2');
  const head = tables.get('head');
  const view = (t: Uint8Array) =>
    new DataView(t.buffer, t.byteOffset, t.byteLength);
  const macStyle = head && head.length >= 46 ? view(head).getUint16(44) : 0;
  const upem = head && head.length >= 20 ? view(head).getUint16(18) : 1000;
  let weight = macStyle & 1 ? 700 : 400;
  let italic = (macStyle & 2) !== 0;
  let fsType = 0;
  if (os2 && os2.length >= 64) {
    const o = view(os2);
    weight = o.getUint16(4) || weight;
    fsType = o.getUint16(8);
    // bit 0 italic, bit 9 oblique
    italic = (o.getUint16(62) & 0x201) !== 0;
  }
  const axes: FontAxis[] = [];
  const fvar = tables.get('fvar');
  if (fvar && fvar.length >= 16) {
    const f = view(fvar);
    const first = f.getUint16(4);
    const count = f.getUint16(8);
    const size = f.getUint16(10);
    const fixed = (at: number) => f.getInt32(at) / 65536;
    for (let i = 0; i < count; i++) {
      const at = first + i * size;
      if (at + 20 > fvar.length) break;
      axes.push({
        tag: tagAt(fvar, at),
        min: fixed(at + 4),
        default: fixed(at + 8),
        max: fixed(at + 12),
      });
    }
  }
  return {
    family: names.get(16) ?? names.get(1) ?? '',
    style: names.get(17) ?? names.get(2) ?? '',
    weight,
    italic,
    fsType,
    axes,
    upem,
  };
}

/**
 * What an `OS/2.fsType` value allows, in words, and whether it forbids
 * embedding the font in a document. Bits 1 (restricted licence: no
 * embedding without the owner's permission) forbids; 2 (preview and
 * print), 3 (editable) and 0 (installable) allow; bit 9 (bitmap
 * embedding only) forbids embedding the outlines, which is what a
 * drawing needs; bit 8 (no subsetting) is noted.
 */
export function embeddingPermission(fsType: number): {
  allowed: boolean;
  says: string;
} {
  const parts: string[] = [];
  let allowed = true;
  const usage = fsType & 0xf;
  if (usage === 0) parts.push('installable embedding');
  if (usage & 2) {
    parts.push(
      'restricted licence embedding: none without the owner’s permission'
    );
    allowed = false;
  }
  if (usage & 4) parts.push('preview and print embedding');
  if (usage & 8) parts.push('editable embedding');
  if (fsType & 0x100) parts.push('no subsetting');
  if (fsType & 0x200) {
    parts.push('bitmap embedding only');
    allowed = false;
  }
  return { allowed, says: `fsType ${fsType}: ${parts.join('; ')}` };
}
