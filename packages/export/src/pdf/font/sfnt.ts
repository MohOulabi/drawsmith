/*
 * What the PDF writer reads from a TrueType or OpenType file: its tables,
 * the character map, the advances, the metrics a font descriptor gives,
 * and the names, weight and style it calls itself. A collection gives one
 * face per font in it.
 */

/** One table of a font: where it starts in the file and its length. */
export interface TableRecord {
  offset: number;
  length: number;
}

/** A face of a font file, read. */
export interface Sfnt {
  /** The whole file it was read from, and the face's index in it (0 for
   *  a file that is not a collection). */
  file: Uint8Array;
  index: number;
  tables: ReadonlyMap<string, TableRecord>;
  /** `glyf` outlines (TrueType) or `CFF ` (OpenType with PostScript
   *  outlines, embedded whole). */
  outlines: 'glyf' | 'cff';
  /** Whether the file is a variable font (it has `fvar`). */
  variable: boolean;
  upem: number;
  glyphCount: number;
  ascent: number;
  descent: number;
  capHeight: number;
  bbox: readonly [number, number, number, number];
  italicAngle: number;
  /** `usWeightClass`, 400 when the file gives none. */
  weight: number;
  italic: boolean;
  /** The family names the `name` table gives (ids 1 and 16). */
  families: readonly string[];
  /** The PostScript name, or one made from the family. */
  postscriptName: string;
  /** The glyph a code point maps to, 0 when it has none. */
  glyphOf(codePoint: number): number;
  /** A glyph's advance, in font units. */
  advance(glyph: number): number;
}

function tag(view: DataView, at: number): string {
  return String.fromCharCode(
    view.getUint8(at),
    view.getUint8(at + 1),
    view.getUint8(at + 2),
    view.getUint8(at + 3)
  );
}

/** Reads a font file: one face, or one per font of a collection. Throws
 *  for bytes that are not such a file. */
export function readFontFile(file: Uint8Array): Sfnt[] {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  if (file.length < 12) throw new Error('not a font file');
  if (tag(view, 0) === 'ttcf') {
    const count = view.getUint32(8);
    const out: Sfnt[] = [];
    for (let i = 0; i < count; i++)
      out.push(readFace(file, view, view.getUint32(12 + i * 4), i));
    return out;
  }
  return [readFace(file, view, 0, 0)];
}

function readFace(
  file: Uint8Array,
  view: DataView,
  start: number,
  index: number
): Sfnt {
  const version = view.getUint32(start);
  if (
    version !== 0x00010000 &&
    version !== 0x4f54544f &&
    version !== 0x74727565
  )
    throw new Error('not a TrueType or OpenType font');
  const count = view.getUint16(start + 4);
  const tables = new Map<string, TableRecord>();
  for (let i = 0; i < count; i++) {
    const rec = start + 12 + i * 16;
    const offset = view.getUint32(rec + 8);
    const length = view.getUint32(rec + 12);
    if (offset + length > file.length)
      throw new Error('a table runs past the file');
    tables.set(tag(view, rec), { offset, length });
  }
  const need = (t: string): TableRecord => {
    const r = tables.get(t);
    if (!r) throw new Error(`the font has no ${t.trim()} table`);
    return r;
  };
  const head = need('head').offset;
  const hhea = need('hhea').offset;
  const maxp = need('maxp').offset;
  const hmtx = need('hmtx');
  const upem = view.getUint16(head + 18);
  const bbox: [number, number, number, number] = [
    view.getInt16(head + 36),
    view.getInt16(head + 38),
    view.getInt16(head + 40),
    view.getInt16(head + 42),
  ];
  const macStyle = view.getUint16(head + 44);
  const glyphCount = view.getUint16(maxp + 4);
  const metrics = view.getUint16(hhea + 34);
  let ascent = view.getInt16(hhea + 4);
  let descent = view.getInt16(hhea + 6);
  let weight = 400;
  let italic = (macStyle & 2) !== 0;
  let capHeight = ascent;
  const os2 = tables.get('OS/2');
  if (os2 && os2.length >= 78) {
    const o = os2.offset;
    weight = view.getUint16(o + 4) || 400;
    const selection = view.getUint16(o + 62);
    italic = (selection & 1) !== 0 || (selection & 0x200) !== 0;
    ascent = view.getInt16(o + 68);
    descent = view.getInt16(o + 70);
    if (view.getUint16(o) >= 2 && os2.length >= 90)
      capHeight = view.getInt16(o + 88) || ascent;
  }
  let italicAngle = 0;
  const post = tables.get('post');
  if (post) italicAngle = view.getInt32(post.offset + 4) / 65536;
  const advance = (g: number): number => {
    if (metrics === 0) return 0;
    const i = Math.min(g, metrics - 1);
    const at = hmtx.offset + i * 4;
    return at + 2 <= hmtx.offset + hmtx.length ? view.getUint16(at) : 0;
  };
  const families = readNames(view, tables.get('name'), [16, 1]);
  const ps = readNames(view, tables.get('name'), [6])[0];
  return {
    file,
    index,
    tables,
    outlines: tables.has('glyf') ? 'glyf' : 'cff',
    variable: tables.has('fvar'),
    upem,
    glyphCount,
    ascent,
    descent,
    capHeight,
    bbox,
    italicAngle,
    weight,
    italic,
    families,
    postscriptName: (ps ?? families[0] ?? 'Font').replace(
      /[^\x21-\x7e]|[[\](){}<>/%]/g,
      ''
    ),
    glyphOf: cmapOf(view, tables.get('cmap')),
    advance,
  };
}

/** The strings of the `name` table for `ids`, in the order of the ids,
 *  without repeats. */
function readNames(
  view: DataView,
  rec: TableRecord | undefined,
  ids: readonly number[]
): string[] {
  if (!rec) return [];
  const name = rec.offset;
  const count = view.getUint16(name + 2);
  const strings = name + view.getUint16(name + 4);
  const found = new Map<number, string>();
  for (let r = 0; r < count; r++) {
    const at = name + 6 + r * 12;
    const platform = view.getUint16(at);
    const id = view.getUint16(at + 6);
    const length = view.getUint16(at + 8);
    const offset = strings + view.getUint16(at + 10);
    if (!ids.includes(id) || found.has(id)) continue;
    if (offset + length > view.byteLength) continue;
    let text = '';
    if (platform === 0 || platform === 3)
      for (let i = 0; i + 1 < length; i += 2)
        text += String.fromCharCode(view.getUint16(offset + i));
    else if (platform === 1)
      for (let i = 0; i < length; i++)
        text += String.fromCharCode(view.getUint8(offset + i));
    else continue;
    text = text.trim();
    if (text) found.set(id, text);
  }
  const out: string[] = [];
  for (const id of ids) {
    const t = found.get(id);
    if (t && !out.includes(t)) out.push(t);
  }
  return out;
}

/** The character map: the best Unicode subtable (format 12, else 4). */
function cmapOf(
  view: DataView,
  rec: TableRecord | undefined
): (cp: number) => number {
  if (!rec) return () => 0;
  const base = rec.offset;
  const count = view.getUint16(base + 2);
  let best = -1;
  let bestScore = -1;
  for (let i = 0; i < count; i++) {
    const at = base + 4 + i * 8;
    const platform = view.getUint16(at);
    const encoding = view.getUint16(at + 2);
    const offset = base + view.getUint32(at + 4);
    const format = view.getUint16(offset);
    let score = -1;
    if (format === 12 && (platform === 3 || platform === 0)) score = 3;
    else if (format === 4 && platform === 3 && encoding === 1) score = 2;
    else if (format === 4 && platform === 0) score = 1;
    if (score > bestScore) {
      bestScore = score;
      best = offset;
    }
  }
  if (best < 0) return () => 0;
  const table = best;
  if (view.getUint16(table) === 12) {
    const groups = view.getUint32(table + 12);
    return cp => {
      let lo = 0;
      let hi = groups - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const at = table + 16 + mid * 12;
        const start = view.getUint32(at);
        const end = view.getUint32(at + 4);
        if (cp < start) hi = mid - 1;
        else if (cp > end) lo = mid + 1;
        else return view.getUint32(at + 8) + (cp - start);
      }
      return 0;
    };
  }
  const segX2 = view.getUint16(table + 6);
  const ends = table + 14;
  const starts = ends + segX2 + 2;
  const deltas = starts + segX2;
  const ranges = deltas + segX2;
  return cp => {
    if (cp > 0xffff) return 0;
    let lo = 0;
    let hi = segX2 / 2 - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const end = view.getUint16(ends + mid * 2);
      const start = view.getUint16(starts + mid * 2);
      if (cp > end) lo = mid + 1;
      else if (cp < start) hi = mid - 1;
      else {
        const delta = view.getInt16(deltas + mid * 2);
        const range = view.getUint16(ranges + mid * 2);
        if (range === 0) return (cp + delta) & 0xffff;
        const at = ranges + mid * 2 + range + (cp - start) * 2;
        if (at + 2 > view.byteLength) return 0;
        const g = view.getUint16(at);
        return g === 0 ? 0 : (g + delta) & 0xffff;
      }
    }
    return 0;
  };
}
