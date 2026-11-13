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
