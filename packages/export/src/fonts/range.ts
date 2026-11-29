/*
 * CSS's `unicode-range`, read into code point ranges. Pure.
 */

/** The code point ranges a CSS `unicode-range` names, each `[first,
 *  last]`; `U+4??` is `U+400-4FF`. Anything it cannot read is passed
 *  over. */
export function readUnicodeRange(range: string): [number, number][] {
  const out: [number, number][] = [];
  for (const part of range.split(',')) {
    const m = /^\s*u\+([\da-f?]{1,6})(?:-([\da-f]{1,6}))?\s*$/i.exec(part);
    if (!m) continue;
    const a = m[1] as string;
    if (a.includes('?')) {
      out.push([
        Number.parseInt(a.replace(/\?/g, '0'), 16),
        Number.parseInt(a.replace(/\?/g, 'f'), 16),
      ]);
      continue;
    }
    const first = Number.parseInt(a, 16);
    out.push([first, m[2] ? Number.parseInt(m[2], 16) : first]);
  }
  return out;
}
