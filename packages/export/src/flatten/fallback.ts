/*
 * Characters the bundled family has no glyph for. Fustat has Latin and
 * Arabic; Greek, Cyrillic and the symbols it lacks are measured and drawn
 * in Inter Arabic, the family after it. A browser picks the face glyph by
 * glyph from the stack. resvg finds a glyph its font lacks in the first
 * file registered that has it, whatever its weight, so the flattener gives
 * such characters a tspan naming Inter Arabic, which resvg then matches by
 * weight as it matches any family.
 */
import type { XmlNode } from './xml';

/** The code points Fustat draws, as the bundled faces' `unicode-range`
 *  for their first table gives them (a test holds the two equal), written
 *  short: each range as the gap from the end of the one before and, after
 *  a dot, its length less one, in base 36. */
const FUSTAT =
  'w.2m y.3 2 2.4 3.3 3 2.2 2.25 3.9 3.5 3.5 3.1 3.1 3.3 5.1 2.f 2.3 3.b 3.3 3.1 5.k 4a.3 s 3z.1 h.5 z.4 2.2 2.2 6 k.2 d 2.1 k1 3 f 4.1j 4.1 5.h 8.23 2.a 2.3 p.h 4n5.5 p 2c.1 80.1 4.2 2.2 2.2 4 a 9.1 a b 2d 8 2y c c 11.1 7.3 1e.3 3.3 3d 1i o 4.1 e3.8 3m l 5p 66.1 5n.8 pp.1';

/** Fustat's code points as ranges, both ends included. */
export const FUSTAT_RANGES: readonly (readonly [number, number])[] = (() => {
  let end = 0;
  return FUSTAT.split(' ').map(part => {
    const [gap, length] = part.split('.');
    const start = end + Number.parseInt(gap as string, 36);
    end = start + Number.parseInt(length ?? '0', 36);
    return [start, end] as const;
  });
})();

/** What the tables measure: Latin, Greek, Cyrillic, symbols and Arabic. */
const MEASURED: readonly [number, number][] = [
  [0x20, 0x52f],
  [0x600, 0x6ff],
  [0x1e00, 0x2bff],
];

const LETTER = /[\p{L}\p{M}]/u;
/* Format characters (the isolates the flattener wraps right-to-left lines
   in, joiners) draw nothing and stay where they are. */
const FORMAT = /\p{Cf}/u;

/** Whether the bundled faces measure a character from Inter Arabic: one
 *  Fustat lacks, of Greek, Cyrillic or anything that is not a letter. */
export function fromFallback(ch: string): boolean {
  const cp = ch.codePointAt(0) as number;
  const inside = (r: readonly (readonly [number, number])[]) =>
    r.some(([a, b]) => cp >= a && cp <= b);
  return (
    !FORMAT.test(ch) &&
    !inside(FUSTAT_RANGES) &&
    inside(MEASURED) &&
    ((cp >= 0x370 && cp <= 0x52f) ||
      (cp >= 0x1f00 && cp <= 0x1fff) ||
      !LETTER.test(ch))
  );
}

/** Text with each run of characters drawn from the fallback in a tspan
 *  naming `family`. */
export function splitFallback(text: string, family: string): XmlNode[] {
  const out: XmlNode[] = [];
  let run = '';
  let inRun = false;
  const flush = () => {
    if (!run) return;
    out.push(
      inRun
        ? {
            kind: 'element',
            name: 'tspan',
            attrs: [{ name: 'font-family', value: family }],
            children: [{ kind: 'text', text: run }],
          }
        : { kind: 'text', text: run }
    );
    run = '';
  };
  for (const ch of text) {
    const f = fromFallback(ch);
    if (f !== inRun) {
      flush();
      inRun = f;
    }
    run += ch;
  }
  flush();
  return out;
}
