// Fonts for the tests, never part of an entry: a font's tables rewritten
// with another family name, so a test can register a family the bundled
// fonts do not have.

function checksum(data: Uint8Array): number {
  const padded = new Uint8Array((data.length + 3) & ~3);
  padded.set(data);
  const view = new DataView(padded.buffer);
  let sum = 0;
  for (let i = 0; i < padded.length; i += 4)
    sum = (sum + view.getUint32(i)) >>> 0;
  return sum;
}

/** A name table naming only `family`, in Windows Unicode English. */
function nameTable(family: string): Uint8Array {
  const names: [number, string][] = [
    [1, family],
    [2, 'Regular'],
    [3, family],
    [4, family],
    [6, family.replace(/[^A-Za-z0-9-]/g, '')],
  ];
  const strings = names.map(([, s]) => {
    const out = new Uint8Array(s.length * 2);
    for (let i = 0; i < s.length; i++) {
      out[2 * i] = s.charCodeAt(i) >> 8;
      out[2 * i + 1] = s.charCodeAt(i) & 0xff;
    }
    return out;
  });
  const head = 6 + 12 * names.length;
  const size = strings.reduce((n, s) => n + s.length, head);
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  view.setUint16(0, 0);
  view.setUint16(2, names.length);
  view.setUint16(4, head);
  let at = 0;
  names.forEach(([id], i) => {
    const r = 6 + 12 * i;
    const s = strings[i] as Uint8Array;
    view.setUint16(r, 3);
    view.setUint16(r + 2, 1);
    view.setUint16(r + 4, 0x409);
    view.setUint16(r + 6, id);
    view.setUint16(r + 8, s.length);
    view.setUint16(r + 10, at);
    out.set(s, head + at);
    at += s.length;
  });
  return out;
}

/** `sfnt` (a TrueType or OpenType file) with its name table replaced by
 *  one that names `family`. */
export function renameFont(sfnt: Uint8Array, family: string): Uint8Array {
  const view = new DataView(sfnt.buffer, sfnt.byteOffset, sfnt.byteLength);
  const count = view.getUint16(4);
  const tables: { tag: number; data: Uint8Array }[] = [];
  for (let i = 0; i < count; i++) {
    const at = 12 + 16 * i;
    const tag = view.getUint32(at);
    const offset = view.getUint32(at + 8);
    const length = view.getUint32(at + 12);
    const isName = tag === 0x6e616d65;
    tables.push({
      tag,
      data: isName ? nameTable(family) : sfnt.subarray(offset, offset + length),
    });
  }
  const head = 12 + 16 * count;
  const pad = (n: number): number => (n + 3) & ~3;
  const out = new Uint8Array(
    tables.reduce((n, t) => n + pad(t.data.length), head)
  );
  out.set(sfnt.subarray(0, 12));
  const o = new DataView(out.buffer);
  let at = head;
  tables.forEach((t, i) => {
    const entry = 12 + 16 * i;
    o.setUint32(entry, t.tag);
    o.setUint32(entry + 4, checksum(t.data));
    o.setUint32(entry + 8, at);
    o.setUint32(entry + 12, t.data.length);
    out.set(t.data, at);
    at += pad(t.data.length);
  });
  return out;
}
