// The writing side of the DSM2 format (src/format.ts has the layout and the
// decoder). Dev only: the runtime never encodes.
import {
  FORMAT_VERSION,
  type Kerning,
  type MetricTable,
} from '../../../src/text/format.ts';

/** Build class-compressed kerning from sparse (left * entities + right) -> value:
 *  entities with identical rows share a left class, identical columns a right
 *  class. Class 0 means "no kerning". */
export function compressKerning(
  entities: number,
  pairs: Map<number, number>
): Kerning {
  const rows = new Map<number, string[]>();
  const cols = new Map<number, string[]>();
  for (const k of [...pairs.keys()].sort((a, b) => a - b)) {
    const i = Math.floor(k / entities);
    const j = k % entities;
    const v = pairs.get(k);
    if (!rows.has(i)) rows.set(i, []);
    if (!cols.has(j)) cols.set(j, []);
    rows.get(i)?.push(`${j}:${v}`);
    cols.get(j)?.push(`${i}:${v}`);
  }
  const assign = (m: Map<number, string[]>) => {
    const ids = new Map<string, number>();
    const out = new Uint16Array(entities);
    for (const [e, parts] of [...m].sort((a, b) => a[0] - b[0])) {
      const key = parts.join(',');
      let id = ids.get(key);
      if (id === undefined) {
        id = ids.size + 1;
        ids.set(key, id);
      }
      out[e] = id;
    }
    return { out, count: ids.size + 1 };
  };
  const L = assign(rows);
  const R = assign(cols);
  const matrix = new Int16Array(L.count * R.count);
  for (const [k, v] of pairs) {
    if (v < -32768 || v > 32767) throw new Error(`kerning ${v} out of range`);
    matrix[
      (L.out[Math.floor(k / entities)] ?? 0) * R.count +
        (R.out[k % entities] ?? 0)
    ] = v;
  }
  return { left: L.out, right: R.out, nRight: R.count, matrix };
}

/** The table as a stream of unsigned integers, in the order the decoder reads. */
export function tableValues(t: MetricTable): number[] {
  const out: number[] = [];
  const u = (n: number) => {
    if (n < 0 || !Number.isInteger(n)) throw new Error(`bad uint ${n}`);
    out.push(n);
  };
  const z = (n: number) => u(n >= 0 ? n * 2 : -n * 2 - 1);
  const sparse = (a: ArrayLike<number>, signed = false) => {
    let zeros = 0;
    for (let i = 0; i < a.length; i++) {
      const v = a[i] ?? 0;
      if (v === 0) zeros++;
      else {
        u(zeros);
        signed ? z(v) : u(v);
        zeros = 0;
      }
    }
    if (zeros) {
      u(zeros);
      u(0);
    }
  };
  const runs = (a: ArrayLike<number>) => {
    for (let i = 0; i < a.length; ) {
      let j = i;
      while (j < a.length && a[j] === a[i]) j++;
      u(j - i);
      u(a[i] ?? 0);
      i = j;
    }
  };
  const kerning = (k: Kerning) => {
    sparse(k.left);
    sparse(k.right);
    u(k.matrix.length / k.nRight);
    u(k.nRight);
    sparse(k.matrix, true);
  };
  u(FORMAT_VERSION);
  u(t.upem);
  z(t.ascender);
  z(t.descender);
  z(t.lineGap);
  const ranges: [number, number][] = [];
  for (const cp of t.cps) {
    const last = ranges[ranges.length - 1];
    if (last && last[0] + last[1] === cp) last[1]++;
    else ranges.push([cp, 1]);
  }
  u(ranges.length);
  let end = 0;
  for (const [start, len] of ranges) {
    u(start - end);
    u(len);
    end = start + len;
  }
  let prev = 0;
  for (const a of t.adv) {
    z(a - prev);
    prev = a;
  }
  runs(t.kind);
  kerning(t.kern);
  u(t.arabic ? 1 : 0);
  if (t.arabic) {
    const a = t.arabic;
    runs(a.joining);
    const deltas = new Int32Array(a.forms.length);
    for (let i = 0; i < t.cps.length; i++) {
      const iso = a.forms[i * 4] ?? 0;
      deltas[i * 4] = iso - (t.adv[i] ?? 0);
      for (let k = 1; k < 4; k++)
        deltas[i * 4 + k] = (a.forms[i * 4 + k] ?? 0) - iso;
    }
    sparse(deltas, true);
    kerning(a.pairs);
    kerning(a.broken);
  }
  return out;
}

/** VLQ text: five bits per character, low bits first, bit 5 = more follows. */
export function toVlq(values: number[]): string {
  let s = '';
  for (let v of values) {
    do {
      let c = v % 32;
      v = Math.floor(v / 32);
      if (v) c += 32;
      s += String.fromCharCode(c + (c >= 52 ? 41 : 40));
    } while (v);
  }
  return s;
}

/** For the size comparison only: the spike's LEB128 bytes. */
export function toLeb128(values: number[]): Uint8Array {
  const bytes: number[] = [];
  for (let v of values) {
    do {
      let b = v % 128;
      v = Math.floor(v / 128);
      if (v) b += 128;
      bytes.push(b);
    } while (v);
  }
  return Uint8Array.from(bytes);
}
