/*
 * How values are spelled in a PDF file: numbers to a fixed precision,
 * names, and strings as bytes or as UTF-16. Every number goes through
 * `num`, so the same drawing gives the same bytes in every engine.
 */

/** A number as PDF writes it, to a thousandth, with no exponent and no
 *  negative zero. */
export function num(x: number): string {
  if (!Number.isFinite(x)) return '0';
  const r = Math.round(x * 1000) / 1000;
  return r === 0 ? '0' : String(r);
}

/** A list of numbers, space separated. */
export function nums(xs: readonly number[]): string {
  return xs.map(num).join(' ');
}

/** A name, `/Name`, with anything outside the plain range written as
 *  `#xx`. */
export function name(text: string): string {
  let out = '/';
  for (const byte of new TextEncoder().encode(text)) {
    const plain =
      byte > 0x20 &&
      byte < 0x7f &&
      !'()<>[]{}/%#'.includes(String.fromCharCode(byte));
    out += plain
      ? String.fromCharCode(byte)
      : `#${byte.toString(16).padStart(2, '0')}`;
  }
  return out;
}

/** Bytes as a hex string, `<0a1b>`. */
export function hex(bytes: Uint8Array | readonly number[]): string {
  let out = '<';
  for (const b of bytes) out += b.toString(16).padStart(2, '0');
  return `${out}>`;
}

/** Text as a PDF text string: printable ASCII as a literal string, and
 *  anything else as UTF-16 with its byte order mark. */
export function text(value: string): string {
  if (/^[\x20-\x7e]*$/.test(value))
    return `(${value.replace(/[\\()]/g, c => `\\${c}`)})`;
  const units: number[] = [0xfe, 0xff];
  for (let i = 0; i < value.length; i++) {
    const u = value.charCodeAt(i);
    units.push(u >> 8, u & 0xff);
  }
  return hex(units);
}

/** A string of bytes from 0 to 255 as bytes. */
export function latin1(s: string): Uint8Array {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff;
  return out;
}
