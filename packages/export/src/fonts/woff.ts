/*
 * WOFF 1.0 to TrueType or OpenType, with no dependency. resvg reads only
 * plain sfnt files, and WOFF is what many font packages ship: an sfnt with
 * each table compressed by zlib on its own (or stored as it is when that is
 * no smaller) behind a directory giving each table's offset, compressed and
 * original length and checksum. The sfnt is rebuilt by inflating each
 * table and laying the tables out four-byte aligned behind a new
 * directory; the checksums and the head table's adjustment are the
 * original font's, carried over as they are. Inflating is the caller's,
 * so this runs wherever zlib is at hand.
 */

/** Whether `bytes` start as a WOFF 1.0 file. */
export function isWoff(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 44 &&
    bytes[0] === 0x77 &&
    bytes[1] === 0x4f &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46
  );
}

/** Whether `bytes` start as a WOFF 2.0 file, which needs Brotli and table
 *  transforms that are not read here. */
export function isWoff2(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x77 &&
    bytes[1] === 0x4f &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x32
  );
}

interface Table {
  tag: number;
  checksum: number;
  data: Uint8Array;
}

/**
 * The sfnt a WOFF 1.0 file was made from. `inflate` undoes zlib's
 * compression of one table (`node:zlib`'s `inflateSync` does). Throws when
 * the file is not WOFF 1.0 or a table does not unpack to its length.
 */
export function woffToSfnt(
  woff: Uint8Array,
  inflate: (data: Uint8Array) => Uint8Array
): Uint8Array {
  if (!isWoff(woff)) throw new Error('not a WOFF 1.0 file');
  const view = new DataView(woff.buffer, woff.byteOffset, woff.byteLength);
  const flavor = view.getUint32(4);
  const count = view.getUint16(12);
  const tables: Table[] = [];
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
    tables.push({
      tag: view.getUint32(at),
      checksum: view.getUint32(at + 16),
      data,
    });
  }
  tables.sort((a, b) => a.tag - b.tag);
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
  tables.forEach((t, i) => {
    const entry = 12 + i * 16;
    o.setUint32(entry, t.tag);
    o.setUint32(entry + 4, t.checksum);
    o.setUint32(entry + 8, at);
    o.setUint32(entry + 12, t.data.length);
    out.set(t.data, at);
    at += pad(t.data.length);
  });
  return out;
}
