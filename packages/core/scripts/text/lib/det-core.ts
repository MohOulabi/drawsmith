// The part of the determinism check that is bundled once and run unchanged
// in Node, Bun and Chrome. Pure: it may import only the package's runtime.
import { DEFAULT_FACES } from '../../../src/text/faces/default.ts';
import { createTableMeasurer, wrap } from '../../../src/text/index.ts';

export const SIZES: number[] = [11, 12.5, 13, 14, 15];
export const STYLES: { weight: number; italic: boolean }[] = [
  { weight: 400, italic: false },
  { weight: 500, italic: false },
  { weight: 600, italic: false },
  { weight: 700, italic: false },
  { weight: 400, italic: true },
];
export const MAX_WIDTHS: number[] = [48, 80, 120, 160, 200, 280];

/** Streaming FNV-1a over UTF-16 code units. */
export function hasher(): { add(s: string): void; hex(): string } {
  let h = 0x811c9dc5;
  return {
    add(s) {
      for (let i = 0; i < s.length; i++)
        h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
    },
    hex: () => h.toString(16).padStart(8, '0'),
  };
}

export interface DeterminismResult {
  labels: number;
  widths: number;
  wraps: number;
  /** every single-line width, as Number#toString */
  widthHash: string;
  /** every wrap: its lines and their widths */
  wrapHash: string;
  /** one hash per label, to find the label that differs */
  perLabel: string[];
  ms: number;
}

export function runDeterminism(labels: string[]): DeterminismResult {
  const t0 = performance.now();
  const m = createTableMeasurer(DEFAULT_FACES);
  const widthHash = hasher();
  const wrapHash = hasher();
  const perLabel: string[] = [];
  let widths = 0;
  let wraps = 0;
  for (const label of labels) {
    const one = hasher();
    for (const size of SIZES)
      for (const s of STYLES) {
        const style = { size, ...s };
        for (const line of label.split('\n')) {
          widthHash.add(`${m.measure(line, style)},`);
          widths++;
        }
        for (const w of MAX_WIDTHS) {
          const r = wrap(label, w, style, m);
          const s = `${r.lines.join('\u0001')}\u0002${r.widths.join(',')}\u0003`;
          one.add(s);
          wrapHash.add(s);
          wraps++;
        }
      }
    perLabel.push(one.hex());
  }
  return {
    labels: labels.length,
    widths,
    wraps,
    widthHash: widthHash.hex(),
    wrapHash: wrapHash.hex(),
    perLabel,
    ms: Math.round(performance.now() - t0),
  };
}
