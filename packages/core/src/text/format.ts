// The metric table format, "DSM2". Every number is an integer in font units,
// so decoding and summing are exact in every JavaScript engine.
//
// A table is a stream of unsigned integers written as text, five bits per
// character with a continuation bit (like source-map VLQ). The 64 symbols are
// '(' to '[' and ']' to 'h': no quote and no backslash, so a table sits in a
// plain string literal, and repeated values stay repeated characters, which
// gzip compresses far better than base64 of a binary. Signed values are
// zigzag coded. "Sparse" arrays are (zero run, value) pairs until full.
//
//   2 (format version), upem, ascender (signed), descender (signed), line gap
//   ranges: count, then (gap from the previous range's end, length) each
//   advance per code point: signed delta from the previous one
//   kind per code point, run-length coded (length, kind): script in the low
//     three bits (SCRIPT_*), plus MARK for combining marks and format
//     characters (ZWJ, ZWNJ, LRM...), which kerning skips. Runs of text are
//     split by script the way Chrome and HarfBuzz itemise: weak characters
//     (Common, Inherited) join the run they sit in
//   kerning for Latin, Greek and Cyrillic runs: left classes (sparse), right
//     classes (sparse), class counts, the class matrix (sparse, signed)
//   1 if an Arabic block follows, else 0. The Arabic block:
//     joining type per code point, run-length coded (JT_*)
//     forms, sparse and signed, four per code point: isolated minus advance,
//       final, initial and medial minus isolated
//     pair corrections, as kerning over 2n entities: entity 2i + b is code
//       point i, b = 1 when it joins on the outside (the left unit joins its
//       previous, the right unit joins its next). The value is the shaped
//       pair minus the sum of the two forms.
//     the same for pairs that would join but have a ZWNJ between them

export interface Kerning {
  left: Uint16Array;
  right: Uint16Array;
  nRight: number;
  /** left classes x right classes, row-major */
  matrix: Int16Array;
}

export interface ArabicBlock {
  joining: Uint8Array;
  /** isolated, final, initial, medial advance per code point */
  forms: Int32Array;
  pairs: Kerning;
  /** corrections for a joining pair split by ZWNJ */
  broken: Kerning;
}

export interface MetricTable {
  upem: number;
  ascender: number;
  descender: number;
  lineGap: number;
  /** covered code points, sorted; lam-alef units at LIGATURE_BASE + k */
  cps: Uint32Array;
  adv: Int32Array;
  kind: Uint8Array;
  kern: Kerning;
  arabic?: ArabicBlock;
}

export const FORMAT_VERSION = 2;

/** Lam-alef ligatures are pseudo code points in plane 15 private use:
 *  LIGATURE_BASE + k is lam (U+0644) followed by LAM_ALEF[k]. */
export const LIGATURE_BASE = 0xf0000;
export const LAM = 0x644;
export const LAM_ALEF: readonly number[] = [0x622, 0x623, 0x625, 0x627];

export const SCRIPT_WEAK = 0;
export const SCRIPT_LATIN = 1;
export const SCRIPT_GREEK = 2;
export const SCRIPT_CYRILLIC = 3;
export const SCRIPT_ARABIC = 4;
/** any other script the font has a few characters of (Bopomofo tone marks) */
export const SCRIPT_OTHER = 5;
export const MARK = 8;

export const JT_NONE = 0;
export const JT_RIGHT = 1;
export const JT_DUAL = 2;
export const JT_TRANSPARENT = 3;
export const JT_CAUSING = 4;
/** ZWNJ: no advance, stops joining, but is skipped when pairing units */
export const JT_BREAK = 5;

export function decodeTable(s: string): MetricTable {
  let p = 0;
  const u = (): number => {
    let n = 0;
    let mul = 1;
    let c: number;
    do {
      c = s.charCodeAt(p++);
      c -= c > 92 ? 41 : 40;
      n += (c & 31) * mul;
      mul *= 32;
    } while (c & 32);
    return n;
  };
  const z = (): number => {
    const v = u();
    return v % 2 ? -(v + 1) / 2 : v / 2;
  };
  const sparse = <T extends Uint8Array | Uint16Array | Int16Array | Int32Array>(
    a: T,
    signed?: boolean
  ): T => {
    for (let i = 0; i < a.length; ) {
      i += u();
      const v = signed ? z() : u();
      if (i < a.length) a[i++] = v;
    }
    return a;
  };
  const runs = (n: number): Uint8Array => {
    const a = new Uint8Array(n);
    for (let i = 0; i < n; ) {
      const end = i + u();
      a.fill(u(), i, end);
      i = end;
    }
    return a;
  };
  const kerning = (n: number): Kerning => {
    const left = sparse(new Uint16Array(n));
    const right = sparse(new Uint16Array(n));
    const nLeft = u();
    const nRight = u();
    return {
      left,
      right,
      nRight,
      matrix: sparse(new Int16Array(nLeft * nRight), true),
    };
  };
  if (u() !== FORMAT_VERSION) throw new Error('bad table');
  const upem = u();
  const ascender = z();
  const descender = z();
  const lineGap = z();
  const cpList: number[] = [];
  let end = 0;
  for (let r = u(); r--; ) {
    const start = end + u();
    end = start + u();
    for (let k = start; k < end; k++) cpList.push(k);
  }
  const n = cpList.length;
  const adv = new Int32Array(n);
  for (let i = 0, prev = 0; i < n; i++) adv[i] = prev += z();
  const t: MetricTable = {
    upem,
    ascender,
    descender,
    lineGap,
    cps: Uint32Array.from(cpList),
    adv,
    kind: runs(n),
    kern: kerning(n),
  };
  if (u()) {
    const joining = runs(n);
    const forms = sparse(new Int32Array(n * 4), true);
    for (let i = 0; i < n; i++) {
      const iso = forms[i * 4] + adv[i];
      forms[i * 4] = iso;
      for (let k = 1; k < 4; k++) forms[i * 4 + k] += iso;
    }
    t.arabic = {
      joining,
      forms,
      pairs: kerning(2 * n),
      broken: kerning(2 * n),
    };
  }
  return t;
}
