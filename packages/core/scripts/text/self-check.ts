// Build-time self-check: shapes every corpus line with HarfBuzz from the
// merged font files and compares it with the table measurer. Fails when any
// covered line differs by more than 0.01 px at the largest label size.
//
//   bun scripts/text/self-check.ts [files or directories]    (default: corpus/)
//
// Widths are compared in exact font units (measured at size = upem, where one
// unit is one px and nothing rounds), so the check sees every unit of error.
import { join } from 'node:path';
import { DEFAULT_FACES } from '../../src/text/faces/default.ts';
import { createTableMeasurer } from '../../src/text/index.ts';
import { FACE_FILES, FONTS_DIR } from './lib/fonts.ts';
import { createHbMeasurer, loadHbFont } from './lib/hb.ts';
import { loadLabels } from './lib/labels.ts';

const MAX_SIZE = 15; // the largest label size in engine.css
const LIMIT_PX = 0.01;

const args = process.argv.slice(2);
const labels = loadLabels(args.length ? args : undefined);
const lines = [...new Set(labels.flatMap(l => l.split(/\r?\n/)))].filter(
  Boolean
);
const m = createTableMeasurer(DEFAULT_FACES);

let failed = false;
for (const [file, weight, italic] of FACE_FILES) {
  const font = loadHbFont(join(FONTS_DIR, file));
  const hb = createHbMeasurer(font);
  const style = { size: font.upem, weight, italic };
  let checked = 0;
  let exact = 0;
  let worst = { line: '', units: 0 };
  const over: string[] = [];
  for (const line of lines) {
    if (!m.covers?.(line, style)) continue;
    checked++;
    const units = m.measure(line, style) - hb(line, font.upem);
    if (units === 0) exact++;
    if (Math.abs(units) > Math.abs(worst.units)) worst = { line, units };
    if ((Math.abs(units) * MAX_SIZE) / font.upem > LIMIT_PX) over.push(line);
  }
  const px = (s: number) =>
    ((Math.abs(worst.units) * s) / font.upem).toFixed(4);
  console.log(
    `${file}: ${checked} covered lines, ${exact} exact, worst ${worst.units} units` +
      ` (${px(MAX_SIZE)} px at ${MAX_SIZE} px, ${px(100)} px at 100 px)` +
      (worst.units ? ` on ${JSON.stringify(worst.line)}` : '') +
      `; ${over.length} over ${LIMIT_PX} px`
  );
  for (const l of over.slice(0, 10))
    console.log(`  over: ${JSON.stringify(l)}`);
  if (over.length) failed = true;
}
console.log(`${lines.length} distinct lines from ${labels.length} labels`);
if (failed) {
  console.error('self-check FAILED');
  process.exit(1);
}
console.log('self-check passed');
