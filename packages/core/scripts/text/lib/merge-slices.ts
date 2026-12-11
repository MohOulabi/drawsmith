// One TrueType file from the files a font package splits one face into
// (dev only).
//
// The npm font packages ship a face as one file per script, each cut from
// the same font by HarfBuzz's subsetter, which keeps the font's glyph
// order and names but numbers the glyphs afresh. A page joins the files by
// `unicode-range`, but a PNG renderer takes one file per face, and a word
// measured as one run must be shaped as one. This joins them: glyphs are
// matched by name (a glyph several files have is one glyph, so a mark from
// one file still sits on a letter from another) and put in the order every
// file agrees with, so each file's glyph numbers only grow when moved and
// its coverage tables stay sorted. The layout tables are read into trees,
// their glyphs moved, and written again with the files' scripts, features
// and lookups joined. A character more than one file has is taken from the
// first. The subsetter run afterwards cuts the result and packs its tables.
//
// It handles what the subsetter writes: TrueType outlines, GSUB lookup
// types 1 to 8, GPOS types 1 to 9 without device tables, and a GDEF with
// glyph classes and mark glyph sets. Anything else throws, saying what.
import { sfntTables, writeSfnt } from '../../../src/text/build/index.ts';

/** The item at `i`, which must be there. */
function item<T>(list: ArrayLike<T>, i: number): T {
  const value = list[i];
  if (value === undefined) throw new Error(`nothing at ${i}`);
  return value;
}

/** The value a map holds for `key`, which must be there. */
function need<K, V>(map: ReadonlyMap<K, V>, key: K): V {
  const value = map.get(key);
  if (value === undefined) throw new Error(`nothing for ${String(key)}`);
  return value;
}

const u16 = (b: Uint8Array, at: number): number =>
  ((b[at] ?? 0) << 8) | (b[at + 1] ?? 0);
const i16 = (b: Uint8Array, at: number): number => (u16(b, at) << 16) >> 16;
const u32 = (b: Uint8Array, at: number): number =>
  (((b[at] ?? 0) << 24) |
    ((b[at + 1] ?? 0) << 16) |
    ((b[at + 2] ?? 0) << 8) |
    (b[at + 3] ?? 0)) >>>
  0;
const put16 = (b: Uint8Array, at: number, value: number): void => {
  b[at] = (value >> 8) & 0xff;
  b[at + 1] = value & 0xff;
};

/** A table of a layout tree: 16-bit values, and offsets to other tables
 *  (16-bit, or none when `null`), measured from this table's start. */
interface Node {
  items: (number | { to: Node | null })[];
}

const node = (...items: Node['items']): Node => ({ items });
const off = (to: Node | null): { to: Node | null } => ({ to });

/** A tree as bytes: each table, then the tables it points at, depth first.
 *  A table two others point at is written twice; the subsetter run
 *  afterwards writes it once. */
function serialize(root: Node): number[] {
  const out: number[] = [];
  const write = (n: Node): number => {
    const start = out.length;
    const fixups: [number, Node][] = [];
    for (const item of n.items) {
      if (typeof item === 'number') {
        if (item < 0 || item > 0xffff || !Number.isInteger(item))
          throw new Error(`${item} does not fit in 16 bits`);
        out.push(item >> 8, item & 0xff);
      } else {
        if (item.to) fixups.push([out.length, item.to]);
        out.push(0, 0);
      }
    }
    for (const [at, child] of fixups) {
      const distance = write(child) - start;
      if (distance > 0xffff)
        throw new Error(
          'a layout table grew past what a 16-bit offset reaches'
        );
      out[at] = distance >> 8;
      out[at + 1] = distance & 0xff;
    }
    return start;
  };
  write(root);
  return out;
}

/** A growing byte buffer with big-endian writers. */
class Writer {
  bytes: number[] = [];
  get length(): number {
    return this.bytes.length;
  }
  u16(value: number): this {
    if (value < 0 || value > 0xffff)
      throw new Error(`${value} does not fit in 16 bits`);
    this.bytes.push((value >> 8) & 0xff, value & 0xff);
    return this;
  }
  u32(value: number): this {
    this.bytes.push(
      (value >>> 24) & 0xff,
      (value >>> 16) & 0xff,
      (value >>> 8) & 0xff,
      value & 0xff
    );
    return this;
  }
  tag(tag: string): this {
    for (let i = 0; i < 4; i++) this.bytes.push(tag.charCodeAt(i));
    return this;
  }
  raw(data: ArrayLike<number>): this {
    for (let i = 0; i < data.length; i++) this.bytes.push(item(data, i));
    return this;
  }
  at(position: number, value: number): void {
    this.bytes[position] = (value >> 8) & 0xff;
    this.bytes[position + 1] = value & 0xff;
  }
  done(): Uint8Array {
    return Uint8Array.from(this.bytes);
  }
}

/** One input file, read. */
interface Slice {
  tables: Map<string, Uint8Array>;
  glyphs: Uint8Array[];
  advances: number[];
  lsbs: number[];
  names: string[];
  cmap: Map<number, number>;
  /** Each glyph's number in the joined file. */
  to: number[];
}

function readSlice(sfnt: Uint8Array): Slice {
  const tables = sfntTables(sfnt);
  const table = (tag: string): Uint8Array => {
    const t = tables.get(tag);
    if (!t) throw new Error(`a file has no ${tag} table`);
    return t;
  };
  if (tables.has('CFF ') || tables.has('CFF2'))
    throw new Error('only TrueType outlines can be joined');
  const count = u16(table('maxp'), 4);
  const long = i16(table('head'), 50) === 1;
  const loca = table('loca');
  const glyf = table('glyf');
  const offset = (i: number) =>
    long ? u32(loca, i * 4) : u16(loca, i * 2) * 2;
  const glyphs: Uint8Array[] = [];
  for (let i = 0; i < count; i++)
    glyphs.push(glyf.slice(offset(i), offset(i + 1)));
  const metrics = u16(table('hhea'), 34);
  const hmtx = table('hmtx');
  const advances: number[] = [];
  const lsbs: number[] = [];
  for (let i = 0; i < count; i++) {
    if (i < metrics) {
      advances.push(u16(hmtx, i * 4));
      lsbs.push(i16(hmtx, i * 4 + 2));
    } else {
      advances.push(item(advances, metrics - 1));
      lsbs.push(i16(hmtx, metrics * 4 + (i - metrics) * 2));
    }
  }
  return {
    tables,
    glyphs,
    advances,
    lsbs,
    names: readNames(table('post'), count),
    cmap: readCmap(table('cmap')),
    to: [],
  };
}

/** Each glyph's name from a `post` table of format 2: a standard
 *  Macintosh name by its number, any other by its text. */
function readNames(post: Uint8Array, count: number): string[] {
  if (u32(post, 0) !== 0x00020000)
    throw new Error('glyphs are matched by name, and a file has none');
  if (u16(post, 32) !== count)
    throw new Error('a post table names another number of glyphs');
  const own: string[] = [];
  for (let at = 34 + count * 2; at < post.length; ) {
    const length = item(post, at);
    own.push(String.fromCharCode(...post.subarray(at + 1, at + 1 + length)));
    at += 1 + length;
  }
  const names: string[] = [];
  for (let i = 0; i < count; i++) {
    const index = u16(post, 34 + i * 2);
    names.push(index < 258 ? `#${index}` : item(own, index - 258));
  }
  return names;
}

/** The Unicode character map: format 12 where there is one, else 4. */
function readCmap(cmap: Uint8Array): Map<number, number> {
  const out = new Map<number, number>();
  const count = u16(cmap, 2);
  let best: { format: number; at: number } | undefined;
  for (let i = 0; i < count; i++) {
    const platform = u16(cmap, 4 + i * 8);
    const encoding = u16(cmap, 6 + i * 8);
    const at = u32(cmap, 8 + i * 8);
    const format = u16(cmap, at);
    const unicode = platform === 0 || (platform === 3 && encoding !== 0);
    if (!unicode || (format !== 4 && format !== 12)) continue;
    if (!best || (format === 12 && best.format === 4)) best = { format, at };
  }
  if (!best) throw new Error('a file has no Unicode character map');
  const at = best.at;
  if (best.format === 12) {
    const groups = u32(cmap, at + 12);
    for (let g = 0; g < groups; g++) {
      const r = at + 16 + g * 12;
      const start = u32(cmap, r);
      const end = u32(cmap, r + 4);
      const glyph = u32(cmap, r + 8);
      for (let cp = start; cp <= end; cp++) out.set(cp, glyph + cp - start);
    }
    return out;
  }
  const segments = u16(cmap, at + 6) / 2;
  const ends = at + 14;
  const starts = ends + segments * 2 + 2;
  const deltas = starts + segments * 2;
  const ranges = deltas + segments * 2;
  for (let s = 0; s < segments; s++) {
    const end = u16(cmap, ends + s * 2);
    const start = u16(cmap, starts + s * 2);
    const delta = u16(cmap, deltas + s * 2);
    const range = u16(cmap, ranges + s * 2);
    for (let cp = start; cp <= end && cp !== 0xffff; cp++) {
      let glyph: number;
      if (range === 0) glyph = (cp + delta) & 0xffff;
      else {
        const g = u16(cmap, ranges + s * 2 + range + (cp - start) * 2);
        glyph = g === 0 ? 0 : (g + delta) & 0xffff;
      }
      if (glyph !== 0) out.set(cp, glyph);
    }
  }
  return out;
}

/**
 * The joined glyph order: every name once, in an order each file's own
 * order follows (the files are cut from one font, so there is one), with
 * ties broken by file and then by place, so the same files give the same
 * order. Sets each file's `to`.
 */
function joinOrder(slices: Slice[]): string[] {
  const after = new Map<string, Set<string>>();
  const before = new Map<string, number>();
  const rank = new Map<string, number>();
  slices.forEach((s, k) => {
    s.names.forEach((name, i) => {
      if (!rank.has(name)) rank.set(name, k * 0x10000 + i);
      if (!after.has(name)) after.set(name, new Set());
      if (!before.has(name)) before.set(name, 0);
      const next = s.names[i + 1];
      if (next !== undefined && !need(after, name).has(next)) {
        need(after, name).add(next);
        before.set(next, (before.get(next) ?? 0) + 1);
      }
    });
  });
  const ready = [...before].filter(([, n]) => n === 0).map(([name]) => name);
  const order: string[] = [];
  for (;;) {
    ready.sort((a, b) => need(rank, a) - need(rank, b));
    const name = ready.shift();
    if (name === undefined) break;
    order.push(name);
    for (const next of need(after, name)) {
      const left = need(before, next) - 1;
      before.set(next, left);
      if (left === 0) ready.push(next);
    }
  }
  if (order.length !== before.size)
    throw new Error('the files put their glyphs in orders that disagree');
  const number = new Map(order.map((name, i) => [name, i]));
  for (const s of slices) s.to = s.names.map(name => need(number, name));
  return order;
}

/** A glyph's outline with its components numbered as in the joined file. */
function moveComponents(glyph: Uint8Array, to: number[]): Uint8Array {
  const out = glyph.slice();
  if (out.length === 0 || i16(out, 0) >= 0) return out;
  let at = 10;
  for (;;) {
    const flags = u16(out, at);
    put16(out, at + 2, item(to, u16(out, at + 2)));
    at += 4 + (flags & 0x1 ? 4 : 2);
    if (flags & 0x8) at += 2;
    else if (flags & 0x40) at += 4;
    else if (flags & 0x80) at += 8;
    if (!(flags & 0x20)) break;
  }
  return out;
}

/** A `cmap` table of one format 4 subtable for characters of the Basic
 *  Multilingual Plane, for Unicode and for Windows. */
function writeCmap(map: Map<number, number>): Uint8Array {
  const cps = [...map.keys()].sort((a, b) => a - b);
  if (cps.some(cp => cp > 0xfffe))
    throw new Error('only characters of the Basic Multilingual Plane are kept');
  const segments: { start: number; end: number; glyphs: number[] }[] = [];
  for (const cp of cps) {
    const last = segments[segments.length - 1];
    if (last && last.end === cp - 1) {
      last.end = cp;
      last.glyphs.push(need(map, cp));
    } else segments.push({ start: cp, end: cp, glyphs: [need(map, cp)] });
  }
  const n = segments.length + 1;
  let power = 1;
  let log = 0;
  while (power * 2 <= n) {
    power *= 2;
    log++;
  }
  const sub = new Writer();
  sub
    .u16(4)
    .u16(0)
    .u16(0)
    .u16(n * 2);
  sub
    .u16(power * 2)
    .u16(log)
    .u16(n * 2 - power * 2);
  for (const s of segments) sub.u16(s.end);
  sub.u16(0xffff).u16(0);
  for (const s of segments) sub.u16(s.start);
  sub.u16(0xffff);
  for (const _ of segments) sub.u16(0);
  sub.u16(1);
  // each segment reads its glyphs from the array after the offsets
  let before = 0;
  segments.forEach((s, i) => {
    sub.u16((n - i + before) * 2);
    before += s.glyphs.length;
  });
  sub.u16(0);
  for (const s of segments) for (const g of s.glyphs) sub.u16(g);
  const data = sub.done();
  put16(data, 2, data.length);
  return new Writer()
    .u16(0)
    .u16(2)
    .u16(0)
    .u16(3)
    .u32(20)
    .u16(3)
    .u16(1)
    .u32(20)
    .raw(data)
    .done();
}

/** The glyphs a coverage table lists, in order. */
function readCoverage(b: Uint8Array, at: number): number[] {
  const format = u16(b, at);
  const count = u16(b, at + 2);
  const out: number[] = [];
  if (format === 1)
    for (let i = 0; i < count; i++) out.push(u16(b, at + 4 + i * 2));
  else if (format === 2)
    for (let i = 0; i < count; i++)
      for (let g = u16(b, at + 4 + i * 6); g <= u16(b, at + 6 + i * 6); g++)
        out.push(g);
  else throw new Error(`coverage format ${format} is not known`);
  return out;
}

/** The classes a class definition gives, glyph by glyph. */
function readClassDef(b: Uint8Array, at: number): Map<number, number> {
  const out = new Map<number, number>();
  const format = u16(b, at);
  if (format === 1) {
    const start = u16(b, at + 2);
    for (let i = 0; i < u16(b, at + 4); i++) {
      const c = u16(b, at + 6 + i * 2);
      if (c) out.set(start + i, c);
    }
  } else if (format === 2) {
    for (let i = 0; i < u16(b, at + 2); i++) {
      const r = at + 4 + i * 6;
      for (let g = u16(b, r); g <= u16(b, r + 2); g++)
        out.set(g, u16(b, r + 4));
    }
  } else throw new Error(`class definition format ${format} is not known`);
  return out;
}

function coverageNode(glyphs: number[]): Node {
  for (let i = 1; i < glyphs.length; i++)
    if (item(glyphs, i) <= item(glyphs, i - 1))
      throw new Error('a coverage table would lose its order');
  return node(1, glyphs.length, ...glyphs);
}

function classDefNode(map: Map<number, number>): Node {
  const ranges: [number, number, number][] = [];
  for (const g of [...map.keys()].sort((a, b) => a - b)) {
    const c = need(map, g);
    const last = ranges[ranges.length - 1];
    if (last && last[1] === g - 1 && last[2] === c) last[1] = g;
    else ranges.push([g, g, c]);
  }
  return node(2, ranges.length, ...ranges.flat());
}

/** The GDEF of the joined file: glyph classes and mark glyph sets, each
 *  file's sets after the earlier files'. */
function mergeGdef(slices: Slice[]): { gdef: Uint8Array; setBases: number[] } {
  const classes = new Map<number, number>();
  const sets: number[][] = [];
  const setBases: number[] = [];
  for (const s of slices) {
    setBases.push(sets.length);
    const t = s.tables.get('GDEF');
    if (!t) continue;
    const minor = u16(t, 2);
    if (u16(t, 0) !== 1 || minor > 2)
      throw new Error(`GDEF version 1.${minor} is not joined`);
    if (u16(t, 6) || u16(t, 8) || u16(t, 10))
      throw new Error(
        'a GDEF with attachment points, ligature carets or mark attachment classes is not joined'
      );
    if (u16(t, 4))
      for (const [g, c] of readClassDef(t, u16(t, 4))) {
        const was = classes.get(item(s.to, g));
        if (was !== undefined && was !== c)
          throw new Error('the files give one glyph two classes');
        classes.set(item(s.to, g), c);
      }
    const marks = minor >= 2 ? u16(t, 12) : 0;
    if (marks)
      for (let i = 0; i < u16(t, marks + 2); i++)
        sets.push(
          readCoverage(t, marks + u32(t, marks + 4 + i * 4)).map(g =>
            item(s.to, g)
          )
        );
  }
  const w = new Writer().u32(0x00010002).u16(14).u16(0).u16(0).u16(0).u16(0);
  w.raw(serialize(classDefNode(classes)));
  if (sets.length) {
    w.at(12, w.length);
    const coverages = sets.map(glyphs =>
      serialize(coverageNode([...new Set(glyphs)].sort((a, b) => a - b)))
    );
    w.u16(1).u16(sets.length);
    let at = 4 + sets.length * 4;
    for (const c of coverages) {
      w.u32(at);
      at += c.length;
    }
    for (const c of coverages) w.raw(c);
  }
  return { gdef: w.done(), setBases };
}

/** Reads one file's lookups into trees, glyphs numbered as in the joined
 *  file and lookup indices moved by `lookupBy`. */
function readLookups(
  b: Uint8Array,
  gsub: boolean,
  to: number[],
  lookupBy: number,
  setBy: number
): Node[] {
  const g = (at: number) => {
    const moved = to[u16(b, at)];
    if (moved === undefined)
      throw new Error('a lookup names a glyph past the last');
    return moved;
  };
  const gs = (at: number, count: number) =>
    Array.from({ length: Math.max(0, count) }, (_, i) => g(at + i * 2));
  const vals = (at: number, count: number) =>
    Array.from({ length: Math.max(0, count) }, (_, i) => u16(b, at + i * 2));
  const coverage = (at: number) =>
    coverageNode(readCoverage(b, at).map(x => item(to, x)));
  const classDef = (from: number, field: number) => {
    const o = u16(b, field);
    if (!o) return null;
    const moved = new Map<number, number>();
    for (const [x, c] of readClassDef(b, from + o)) moved.set(item(to, x), c);
    return classDefNode(moved);
  };
  const records = (at: number, count: number) =>
    Array.from({ length: count }, (_, i) => [
      u16(b, at + i * 4),
      u16(b, at + i * 4 + 2) + lookupBy,
    ]).flat();
  const list = (
    from: number,
    at: number,
    count: number,
    f: (to: number) => Node
  ) =>
    Array.from({ length: count }, (_, i) => {
      const o = u16(b, at + i * 2);
      return off(o ? f(from + o) : null);
    });
  const valueSize = (format: number) => {
    if (format & 0xf0)
      throw new Error('device tables in values are not joined');
    let n = 0;
    for (let f = format & 0xf; f; f >>= 1) n += f & 1;
    return n;
  };
  const anchor = (at: number): Node => {
    const format = u16(b, at);
    if (format === 1) return node(...vals(at, 3));
    if (format === 2) return node(...vals(at, 4));
    if (format === 3 && !u16(b, at + 6) && !u16(b, at + 8))
      return node(...vals(at, 3), off(null), off(null));
    throw new Error(`anchor format ${format} with device tables is not joined`);
  };
  const context = (s: number): Node => {
    const format = u16(b, s);
    if (format === 1)
      return node(
        1,
        off(coverage(s + u16(b, s + 2))),
        u16(b, s + 4),
        ...list(s, s + 6, u16(b, s + 4), set =>
          node(
            u16(b, set),
            ...list(set, set + 2, u16(b, set), r => {
              const count = u16(b, r);
              const lookups = u16(b, r + 2);
              return node(
                count,
                lookups,
                ...gs(r + 4, count - 1),
                ...records(r + 4 + (count - 1) * 2, lookups)
              );
            })
          )
        )
      );
    if (format === 2)
      return node(
        2,
        off(coverage(s + u16(b, s + 2))),
        off(classDef(s, s + 4)),
        u16(b, s + 6),
        ...list(s, s + 8, u16(b, s + 6), set =>
          node(
            u16(b, set),
            ...list(set, set + 2, u16(b, set), r => {
              const count = u16(b, r);
              const lookups = u16(b, r + 2);
              return node(
                count,
                lookups,
                ...vals(r + 4, count - 1),
                ...records(r + 4 + (count - 1) * 2, lookups)
              );
            })
          )
        )
      );
    if (format === 3) {
      const count = u16(b, s + 2);
      const lookups = u16(b, s + 4);
      return node(
        3,
        count,
        lookups,
        ...list(s, s + 6, count, coverage),
        ...records(s + 6 + count * 2, lookups)
      );
    }
    throw new Error(`context format ${format} is not known`);
  };
  const chain = (s: number): Node => {
    const format = u16(b, s);
    if (format === 1 || format === 2) {
      const listAt = format === 1 ? s + 4 : s + 10;
      const head: Node['items'] =
        format === 1
          ? [1, off(coverage(s + u16(b, s + 2)))]
          : [
              2,
              off(coverage(s + u16(b, s + 2))),
              off(classDef(s, s + 4)),
              off(classDef(s, s + 6)),
              off(classDef(s, s + 8)),
            ];
      const seq = format === 1 ? gs : vals;
      return node(
        ...head,
        u16(b, listAt),
        ...list(s, listAt + 2, u16(b, listAt), set =>
          node(
            u16(b, set),
            ...list(set, set + 2, u16(b, set), r => {
              const items: Node['items'] = [];
              let at = r;
              for (const less of [0, 1, 0]) {
                const count = u16(b, at);
                items.push(count, ...seq(at + 2, count - less));
                at += 2 + (count - less) * 2;
              }
              const lookups = u16(b, at);
              items.push(lookups, ...records(at + 2, lookups));
              return node(...items);
            })
          )
        )
      );
    }
    if (format === 3) {
      const items: Node['items'] = [3];
      let at = s + 2;
      for (let part = 0; part < 3; part++) {
        const count = u16(b, at);
        items.push(count, ...list(s, at + 2, count, coverage));
        at += 2 + count * 2;
      }
      const lookups = u16(b, at);
      items.push(lookups, ...records(at + 2, lookups));
      return node(...items);
    }
    throw new Error(`chained context format ${format} is not known`);
  };
  const markArray = (at: number): Node =>
    node(
      u16(b, at),
      ...Array.from({ length: u16(b, at) }, (_, i) => [
        u16(b, at + 2 + i * 4),
        off(anchor(at + u16(b, at + 4 + i * 4))),
      ]).flat()
    );
  const anchors = (from: number, at: number, count: number) =>
    list(from, at, count, anchor);
  /** A subtable, with an extension's own type in place of 7 or 9. */
  const subtable = (type: number, s: number): [number, Node] => {
    const format = u16(b, s);
    const cov = () => off(coverage(s + u16(b, s + 2)));
    if ((gsub && type === 7) || (!gsub && type === 9))
      return subtable(u16(b, s + 2), s + u32(b, s + 4));
    if (gsub)
      switch (type) {
        case 1: {
          const covered = readCoverage(b, s + u16(b, s + 2));
          const subs =
            format === 1
              ? covered.map(x => item(to, (x + u16(b, s + 4)) & 0xffff))
              : gs(s + 6, u16(b, s + 4));
          return [1, node(2, cov(), subs.length, ...subs)];
        }
        case 2:
        case 3:
          return [
            type,
            node(
              1,
              cov(),
              u16(b, s + 4),
              ...list(s, s + 6, u16(b, s + 4), q =>
                node(u16(b, q), ...gs(q + 2, u16(b, q)))
              )
            ),
          ];
        case 4:
          return [
            4,
            node(
              1,
              cov(),
              u16(b, s + 4),
              ...list(s, s + 6, u16(b, s + 4), set =>
                node(
                  u16(b, set),
                  ...list(set, set + 2, u16(b, set), lig =>
                    node(
                      g(lig),
                      u16(b, lig + 2),
                      ...gs(lig + 4, u16(b, lig + 2) - 1)
                    )
                  )
                )
              )
            ),
          ];
        case 5:
          return [5, context(s)];
        case 6:
          return [6, chain(s)];
        case 8: {
          const items: Node['items'] = [1, cov()];
          let at = s + 4;
          for (let part = 0; part < 2; part++) {
            const count = u16(b, at);
            items.push(count, ...list(s, at + 2, count, coverage));
            at += 2 + count * 2;
          }
          items.push(u16(b, at), ...gs(at + 2, u16(b, at)));
          return [8, node(...items)];
        }
      }
    else
      switch (type) {
        case 1: {
          const vf = u16(b, s + 4);
          const size = valueSize(vf);
          if (format === 1)
            return [1, node(1, cov(), vf, ...vals(s + 6, size))];
          return [
            1,
            node(
              2,
              cov(),
              vf,
              u16(b, s + 6),
              ...vals(s + 8, size * u16(b, s + 6))
            ),
          ];
        }
        case 2: {
          const vf1 = u16(b, s + 4);
          const vf2 = u16(b, s + 6);
          const size1 = valueSize(vf1);
          const size2 = valueSize(vf2);
          if (format === 1)
            return [
              2,
              node(
                1,
                cov(),
                vf1,
                vf2,
                u16(b, s + 8),
                ...list(s, s + 10, u16(b, s + 8), set => {
                  const items: Node['items'] = [u16(b, set)];
                  const step = 2 + (size1 + size2) * 2;
                  for (let i = 0; i < u16(b, set); i++) {
                    const r = set + 2 + i * step;
                    items.push(g(r), ...vals(r + 2, size1 + size2));
                  }
                  return node(...items);
                })
              ),
            ];
          const c1 = u16(b, s + 12);
          const c2 = u16(b, s + 14);
          return [
            2,
            node(
              2,
              cov(),
              vf1,
              vf2,
              off(classDef(s, s + 8)),
              off(classDef(s, s + 10)),
              c1,
              c2,
              ...vals(s + 16, c1 * c2 * (size1 + size2))
            ),
          ];
        }
        case 3: {
          const count = u16(b, s + 4);
          return [
            3,
            node(
              1,
              cov(),
              count,
              ...Array.from({ length: count }, (_, i) =>
                anchors(s, s + 6 + i * 4, 2)
              ).flat()
            ),
          ];
        }
        case 4:
        case 6: {
          const classes = u16(b, s + 6);
          const bases = s + u16(b, s + 10);
          return [
            type,
            node(
              1,
              cov(),
              off(coverage(s + u16(b, s + 4))),
              classes,
              off(markArray(s + u16(b, s + 8))),
              off(
                node(
                  u16(b, bases),
                  ...anchors(bases, bases + 2, u16(b, bases) * classes)
                )
              )
            ),
          ];
        }
        case 5: {
          const classes = u16(b, s + 6);
          const ligs = s + u16(b, s + 10);
          return [
            5,
            node(
              1,
              cov(),
              off(coverage(s + u16(b, s + 4))),
              classes,
              off(markArray(s + u16(b, s + 8))),
              off(
                node(
                  u16(b, ligs),
                  ...list(ligs, ligs + 2, u16(b, ligs), att =>
                    node(
                      u16(b, att),
                      ...anchors(att, att + 2, u16(b, att) * classes)
                    )
                  )
                )
              )
            ),
          ];
        }
        case 7:
          return [7, context(s)];
        case 8:
          return [8, chain(s)];
      }
    throw new Error(
      `${gsub ? 'GSUB' : 'GPOS'} lookup type ${type} is not known`
    );
  };
  const ll = u16(b, 8);
  return Array.from({ length: u16(b, ll) }, (_, i) => {
    const lookup = ll + u16(b, ll + 2 + i * 2);
    const flag = u16(b, lookup + 2);
    if (flag & 0xff00)
      throw new Error('mark attachment classes are not joined');
    const count = u16(b, lookup + 4);
    const subs = Array.from({ length: count }, (_, j) =>
      subtable(u16(b, lookup), lookup + u16(b, lookup + 6 + j * 2))
    );
    const type = subs[0]?.[0] ?? u16(b, lookup);
    if (subs.some(([t]) => t !== type))
      throw new Error('a lookup holds subtables of two types');
    const items: Node['items'] = [
      type,
      flag,
      count,
      ...subs.map(([, n]) => off(n)),
    ];
    if (flag & 0x10) items.push(u16(b, lookup + 6 + count * 2) + setBy);
    return node(...items);
  });
}

/** Feature indices of one language system. */
type LangSys = number[];

function readLangSys(b: Uint8Array, at: number, by: number): LangSys {
  if (u16(b, at + 2) !== 0xffff)
    throw new Error('a required feature is not joined');
  return Array.from(
    { length: u16(b, at + 4) },
    (_, i) => u16(b, at + 6 + i * 2) + by
  );
}

/** One layout table (GSUB or GPOS) from the files' own: every file's
 *  lookups and features one after another, and each script's language
 *  systems joined (a file that lacks one gives its default there). */
function mergeLayout(
  tag: 'GSUB' | 'GPOS',
  slices: Slice[],
  setBases: number[]
): Uint8Array | undefined {
  const features: { tag: string; lookups: number[] }[] = [];
  const scripts = new Map<
    string,
    { base?: LangSys; langs: Map<string, LangSys> }[]
  >();
  const lookups: Node[] = [];
  slices.forEach((s, k) => {
    const b = s.tables.get(tag);
    if (!b) return;
    if (u16(b, 0) !== 1)
      throw new Error(`${tag} major version ${u16(b, 0)} is not known`);
    const lookupBy = lookups.length;
    lookups.push(
      ...readLookups(b, tag === 'GSUB', s.to, lookupBy, item(setBases, k))
    );
    const featureBy = features.length;
    const fl = u16(b, 6);
    for (let i = 0; i < u16(b, fl); i++) {
      const r = fl + 2 + i * 6;
      const f = fl + u16(b, r + 4);
      if (u16(b, f)) throw new Error('feature parameters are not joined');
      features.push({
        tag: String.fromCharCode(...b.subarray(r, r + 4)),
        lookups: Array.from(
          { length: u16(b, f + 2) },
          (_, j) => u16(b, f + 4 + j * 2) + lookupBy
        ),
      });
    }
    const sl = u16(b, 4);
    for (let i = 0; i < u16(b, sl); i++) {
      const r = sl + 2 + i * 6;
      const name = String.fromCharCode(...b.subarray(r, r + 4));
      const sc = sl + u16(b, r + 4);
      const entry: { base?: LangSys; langs: Map<string, LangSys> } = {
        langs: new Map(),
      };
      if (u16(b, sc)) entry.base = readLangSys(b, sc + u16(b, sc), featureBy);
      for (let j = 0; j < u16(b, sc + 2); j++) {
        const lr = sc + 4 + j * 6;
        entry.langs.set(
          String.fromCharCode(...b.subarray(lr, lr + 4)),
          readLangSys(b, sc + u16(b, lr + 4), featureBy)
        );
      }
      if (!scripts.has(name)) scripts.set(name, []);
      need(scripts, name).push(entry);
    }
  });
  if (!lookups.length && !features.length) return undefined;

  /* HarfBuzz takes the first feature of a tag a language system lists,
     so the features of one tag that a joined language system gathers
     from several files become one feature with all their lookups. */
  const joinFeatures = (list: LangSys): string[] => {
    const byTag = new Map<string, Set<number>>();
    for (const i of list) {
      const f = item(features, i);
      if (!byTag.has(f.tag)) byTag.set(f.tag, new Set());
      for (const l of f.lookups) need(byTag, f.tag).add(l);
    }
    return [...byTag].map(
      ([t, ls]) => `${t} ${[...ls].sort((a, b) => a - b).join(' ')}`
    );
  };
  const names = [...scripts.keys()].sort();
  const systems = names.map(name => {
    const parts = need(scripts, name);
    const tags = [...new Set(parts.flatMap(p => [...p.langs.keys()]))].sort();
    return {
      name,
      base: parts.some(p => p.base)
        ? joinFeatures(parts.flatMap(p => p.base ?? []))
        : undefined,
      langs: tags.map(t => ({
        tag: t,
        features: joinFeatures(
          parts.flatMap(p => p.langs.get(t) ?? p.base ?? [])
        ),
      })),
    };
  });
  const keys = [
    ...new Set(
      systems.flatMap(sys => [
        ...(sys.base ?? []),
        ...sys.langs.flatMap(l => l.features),
      ])
    ),
  ].sort();
  const index = new Map(keys.map((k, i) => [k, i]));
  const langSys = (list: string[]) => {
    const indices = list.map(k => need(index, k)).sort((a, b) => a - b);
    return node(0, 0xffff, indices.length, ...indices);
  };
  const tagValues = (t: string) => [
    (t.charCodeAt(0) << 8) | t.charCodeAt(1),
    (t.charCodeAt(2) << 8) | t.charCodeAt(3),
  ];
  const scriptList = node(
    systems.length,
    ...systems.flatMap(sys => [
      ...tagValues(sys.name),
      off(
        node(
          off(sys.base ? langSys(sys.base) : null),
          sys.langs.length,
          ...sys.langs.flatMap(l => [
            ...tagValues(l.tag),
            off(langSys(l.features)),
          ])
        )
      ),
    ])
  );
  const featureList = node(
    keys.length,
    ...keys.flatMap(key => {
      const [t, ...ls] = key.split(' ');
      const lookupIndices = ls.filter(Boolean).map(Number);
      return [
        ...tagValues(t ?? ''),
        off(node(0, lookupIndices.length, ...lookupIndices)),
      ];
    })
  );
  const lookupList = node(lookups.length, ...lookups.map(off));
  const parts = [
    serialize(scriptList),
    serialize(featureList),
    serialize(lookupList),
  ];
  const out = new Writer().u32(0x00010000);
  let at = 10;
  for (const p of parts) {
    out.u16(at);
    at += p.length;
  }
  for (const p of parts) out.raw(p);
  return out.done();
}

/** `head`, `hhea` and `maxp` of the first file with the extremes of every
 *  file, long glyph offsets and every glyph's metrics in full. */
function mergeHeaders(slices: Slice[], glyphCount: number) {
  const head = need(item(slices, 0).tables, 'head').slice();
  const hhea = need(item(slices, 0).tables, 'hhea').slice();
  const maxp = need(item(slices, 0).tables, 'maxp').slice();
  const pick = (
    t: Uint8Array,
    other: Uint8Array,
    at: number,
    signed: boolean,
    most: boolean
  ) => {
    const read = signed ? i16 : u16;
    const value = (most ? Math.max : Math.min)(read(t, at), read(other, at));
    put16(t, at, value & 0xffff);
  };
  for (const s of slices.slice(1)) {
    const h = need(s.tables, 'head');
    pick(head, h, 36, true, false);
    pick(head, h, 38, true, false);
    pick(head, h, 40, true, true);
    pick(head, h, 42, true, true);
    const hh = need(s.tables, 'hhea');
    pick(hhea, hh, 10, false, true);
    pick(hhea, hh, 12, true, false);
    pick(hhea, hh, 14, true, false);
    pick(hhea, hh, 16, true, true);
    const m = need(s.tables, 'maxp');
    for (let at = 6; at + 2 <= maxp.length; at += 2)
      pick(maxp, m, at, false, true);
  }
  put16(head, 50, 1);
  put16(hhea, 34, glyphCount);
  put16(maxp, 4, glyphCount);
  return { head, hhea, maxp };
}

/** Tables every file must hold alike: the hinting programs and their
 *  values, which the glyphs' own instructions call. */
const SHARED = ['cvt ', 'fpgm', 'prep', 'gasp'];
/** Tables taken from the first file. */
const FROM_FIRST = ['OS/2', 'name', 'STAT', ...SHARED];

/**
 * The files of one face, plain TrueType each, joined into one file whose
 * character map holds `codePoints` (each from the first file that has it;
 * one no file has is left out).
 */
export function mergeSlices(
  files: readonly Uint8Array[],
  codePoints: readonly number[]
): Uint8Array {
  const slices = files.map(readSlice);
  for (const tag of SHARED) {
    const first = item(slices, 0).tables.get(tag);
    for (const s of slices.slice(1)) {
      const other = s.tables.get(tag);
      if (
        !first !== !other ||
        (first && other && Buffer.compare(first, other) !== 0)
      )
        throw new Error(
          `the files' ${tag.trim()} tables differ, so their glyphs cannot share them`
        );
    }
  }
  const order = joinOrder(slices);
  const glyphs: Uint8Array[] = [];
  const metrics: [number, number][] = [];
  for (const s of slices)
    s.glyphs.forEach((glyph, i) => {
      const at = item(s.to, i);
      const moved = moveComponents(glyph, s.to);
      const was = glyphs[at];
      if (!was) {
        glyphs[at] = moved;
        metrics[at] = [item(s.advances, i), item(s.lsbs, i)];
      } else if (
        Buffer.compare(was, moved) !== 0 ||
        item(metrics, at)[0] !== s.advances[i] ||
        item(metrics, at)[1] !== s.lsbs[i]
      )
        throw new Error(`the files draw ${order[at]} differently`);
    });
  const glyf = new Writer();
  const loca = new Writer();
  const hmtx = new Writer();
  order.forEach((_, i) => {
    loca.u32(glyf.length);
    glyf.raw(item(glyphs, i));
    while (glyf.length % 4) glyf.bytes.push(0);
    hmtx.u16(item(metrics, i)[0]).u16(item(metrics, i)[1] & 0xffff);
  });
  loca.u32(glyf.length);
  const cmap = new Map<number, number>();
  for (const cp of codePoints)
    for (const s of slices) {
      const g = s.cmap.get(cp);
      if (g !== undefined) {
        cmap.set(cp, item(s.to, g));
        break;
      }
    }
  const { head, hhea, maxp } = mergeHeaders(slices, order.length);
  const { gdef, setBases } = mergeGdef(slices);
  const post = need(item(slices, 0).tables, 'post').slice(0, 32);
  post.set([0, 3, 0, 0], 0);
  const tables = [
    { tag: 'head', data: head },
    { tag: 'hhea', data: hhea },
    { tag: 'maxp', data: maxp },
    { tag: 'hmtx', data: hmtx.done() },
    { tag: 'loca', data: loca.done() },
    { tag: 'glyf', data: glyf.done() },
    { tag: 'cmap', data: writeCmap(cmap) },
    { tag: 'post', data: post },
    { tag: 'GDEF', data: gdef },
  ];
  for (const tag of ['GSUB', 'GPOS'] as const) {
    const data = mergeLayout(tag, slices, setBases);
    if (data) tables.push({ tag, data });
  }
  for (const tag of FROM_FIRST) {
    const data = item(slices, 0).tables.get(tag);
    if (data) tables.push({ tag, data: data.slice() });
  }
  return writeSfnt(0x00010000, tables);
}

/**
 * The font with its `name` table saying it is a face of `family`: the family
 * (1) is `family`, the style (2) Bold or Regular, the full name (4) the
 * family and `face`, and the typographic names (16, 17) are left out. A
 * static weight of a family with more than four styles calls itself by a
 * family of its own (`Cascadia Mono Medium`), and a renderer that reads
 * families from the file (resvg, the flattener) would not take it as a
 * weight of `family`. Every other record is kept as it was.
 */
export function nameFace(
  font: Uint8Array,
  family: string,
  face: string,
  bold: boolean
): Uint8Array {
  const tables = sfntTables(font);
  const name = need(tables, 'name');
  const count = u16(name, 2);
  const strings = u16(name, 4);
  const given: Record<number, string> = {
    1: family,
    2: bold ? 'Bold' : 'Regular',
    4: `${family} ${face}`,
  };
  const records: { key: number[]; bytes: Uint8Array }[] = [];
  for (let i = 0; i < count; i++) {
    const at = 6 + i * 12;
    const key = [0, 2, 4, 6].map(o => u16(name, at + o));
    const [platform, , , id] = key as [number, number, number, number];
    if (id === 16 || id === 17) continue;
    const text = given[id];
    const bytes =
      text === undefined
        ? name.slice(
            strings + u16(name, at + 10),
            strings + u16(name, at + 10) + u16(name, at + 8)
          )
        : platform === 0 || platform === 3
          ? new Uint8Array(
              [...text].flatMap(c => [
                c.charCodeAt(0) >> 8,
                c.charCodeAt(0) & 0xff,
              ])
            )
          : new Uint8Array([...text].map(c => c.charCodeAt(0)));
    records.push({ key, bytes });
  }
  records.sort((a, b) => {
    for (let k = 0; k < 4; k++)
      if (item(a.key, k) !== item(b.key, k))
        return item(a.key, k) - item(b.key, k);
    return 0;
  });
  const out = new Writer();
  out
    .u16(0)
    .u16(records.length)
    .u16(6 + records.length * 12);
  let offset = 0;
  for (const r of records) {
    for (const v of r.key) out.u16(v);
    out.u16(r.bytes.length).u16(offset);
    offset += r.bytes.length;
  }
  for (const r of records) out.raw(r.bytes);
  tables.set('name', new Uint8Array(out.bytes));
  return writeSfnt(
    u32(font, 0),
    [...tables].map(([tag, data]) => ({ tag, data }))
  );
}
