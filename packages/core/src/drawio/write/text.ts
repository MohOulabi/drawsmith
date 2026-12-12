/**
 * The text of a draw.io file as it is written: numbers, attribute values,
 * labels as draw.io's HTML labels, and style strings.
 */

/** A number rounded to 0.01 and written without trailing zeros, never
 *  `-0`, so the same document gives the same bytes. */
export function num(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const r = Math.round(n * 100) / 100;
  return r === 0 ? '0' : String(r);
}

/** A fraction of a box rounded to four places, as the reader reads it. */
export function fraction(n: number): string {
  const r = Math.round(Math.max(0, Math.min(1, n)) * 10_000) / 10_000;
  return r === 0 ? '0' : String(r);
}

/** Whether a UTF-16 code unit at `i` starts a character XML 1.0 can hold:
 *  not a control character other than tab and line breaks, not U+FFFE or
 *  U+FFFF, and not half of a surrogate pair standing alone. */
function xmlChar(text: string, i: number): 0 | 1 | 2 {
  const c = text.charCodeAt(i);
  if (c < 0x20) return c === 9 || c === 10 || c === 13 ? 1 : 0;
  if (c === 0xfffe || c === 0xffff) return 0;
  if (c >= 0xd800 && c <= 0xdbff) {
    const d = text.charCodeAt(i + 1);
    return d >= 0xdc00 && d <= 0xdfff ? 2 : 0;
  }
  return c >= 0xdc00 && c <= 0xdfff ? 0 : 1;
}

/** Whether text holds characters an XML file cannot. */
export function hasNonXml(text: string): boolean {
  for (let i = 0; i < text.length; ) {
    const n = xmlChar(text, i);
    if (n === 0) return true;
    i += n;
  }
  return false;
}

/** Text with the characters an XML file cannot hold taken out. */
function xmlOnly(text: string): string {
  if (!hasNonXml(text)) return text;
  let out = '';
  for (let i = 0; i < text.length; ) {
    const n = xmlChar(text, i);
    if (n > 0) out += text.slice(i, i + n);
    i += n || 1;
  }
  return out;
}

/** An attribute value written between double quotes. Line breaks and
 *  tabs are written as references, so reading keeps them; characters XML
 *  cannot hold are left out (the caller reports it). */
export function attr(value: string): string {
  return xmlOnly(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/\n/g, '&#xa;')
    .replace(/\r/g, '&#xd;')
    .replace(/\t/g, '&#x9;');
}

/** A label as draw.io's HTML label (`html=1`): the text with `&`, `<`
 *  and `>` written as entities and each line break as `<br>`, so wrapping
 *  works as in draw.io's own labels and reading gives the text back. */
export function htmlLabel(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br>');
}

/** A value of an attribute inside a draw.io HTML label. */
export function htmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;');
}

/** A draw.io style: the names written without a value first, in order,
 *  then `key=value` pairs in the order first set, a later value for a key
 *  taking the place of the earlier one. */
export class StyleText {
  private readonly names: string[] = [];
  private readonly values = new Map<string, string>();

  /** A style started from text such as `ellipse;shape=cloud`. */
  constructor(start = '') {
    for (const part of start.split(';')) {
      const token = part.trim();
      if (!token) continue;
      const eq = token.indexOf('=');
      if (eq < 0) this.names.push(token);
      else this.values.set(token.slice(0, eq), token.slice(eq + 1));
    }
  }

  set(key: string, value: string | number): this {
    this.values.set(key, typeof value === 'number' ? num(value) : value);
    return this;
  }

  /** Whether `key` is set, and to `value` when one is given. */
  has(key: string, value?: string): boolean {
    return value === undefined
      ? this.values.has(key)
      : this.values.get(key) === value;
  }

  toString(): string {
    const parts = [...this.names];
    for (const [k, v] of this.values) parts.push(`${k}=${v}`);
    return parts.length ? `${parts.join(';')};` : '';
  }
}
