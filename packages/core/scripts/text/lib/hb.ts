// HarfBuzz reference measurer for the dev checks, over the shaper the table
// builder uses (src/text/build/hb.ts): text is split into script runs as
// Chrome itemises it, each run shaped with its script and direction, with
// 'calt' and 'liga' off, as the renderer sets them.
import { readFileSync } from 'node:fs';
import * as hb from 'harfbuzzjs';
import {
  type HarfBuzz,
  loadShapingFont,
  type Shaper,
  type ShapingFont,
  scriptRuns,
  createShaper as shaperOf,
} from '../../../src/text/build/hb.ts';

export { scriptOf, scriptRuns } from '../../../src/text/build/hb.ts';

/** The `harfbuzzjs` module, as the builder takes it. */
export const HB: HarfBuzz = hb as unknown as HarfBuzz;

export type HbFont = ShapingFont;

export function loadHbFont(
  path: string,
  variations?: Record<string, number>
): HbFont {
  return loadShapingFont(HB, readFileSync(path), variations);
}

export function createShaper(f: HbFont): Shaper {
  return shaperOf(HB, f);
}

/** px width of `text` in the merged font, rounded like the measurer. */
export function createHbMeasurer(
  f: HbFont
): (text: string, size: number) => number {
  const shaper = createShaper(f);
  return (text, size) => {
    let units = 0;
    for (const run of scriptRuns(text))
      units += shaper.units(run.cps, run.script);
    return Math.round(((units * size) / f.upem) * 100) / 100;
  };
}

/** A font of a stack, with the code points it draws (all it has when
 *  absent), as a page limits a file by `unicode-range`. */
export interface StackedFont {
  font: HbFont;
  ranges?: readonly (readonly [number, number])[];
}

/** px width of `text` in a stack of fonts, unrounded: each character goes
 *  to the first font whose ranges and map have it, as a page picks a file,
 *  and each font's runs are split into script runs. Characters no font has
 *  are left out; the caller skips lines the tables do not cover. */
export function createStackMeasurer(
  fonts: readonly StackedFont[]
): (text: string, size: number) => number {
  const shapers = fonts.map(f => createShaper(f.font));
  const pick = (cp: number): number =>
    fonts.findIndex(
      f =>
        f.font.cmap.has(cp) &&
        (!f.ranges || f.ranges.some(([a, b]) => cp >= a && cp <= b))
    );
  return (text, size) => {
    let px = 0;
    let run = '';
    let at = -1;
    const flush = () => {
      const f = fonts[at];
      const shaper = shapers[at];
      if (run && f && shaper)
        for (const r of scriptRuns(run))
          px += (shaper.units(r.cps, r.script) * size) / f.font.upem;
      run = '';
    };
    for (const ch of text.normalize('NFC')) {
      const i = pick(ch.codePointAt(0) as number);
      if (i !== at) {
        flush();
        at = i;
      }
      run += ch;
    }
    flush();
    return px;
  };
}
