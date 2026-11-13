// Build-time self-check: shapes every corpus line with HarfBuzz from the
// font files each default face is drawn with (Fustat, then Inter Arabic for
// what Fustat lacks, split by character as a page splits them by
// `unicode-range`) and compares it with the table measurer. Fails when any
// covered line differs by more than 0.01 px at the largest label size.
//
//   bun scripts/text/self-check.ts [files or directories]    (default: corpus/)
//
// Widths are compared at 1000 px, Fustat's units per em, where one of its
// units is one px; Inter's 2048 units per em are scaled as the measurer
// scales them, and the measurer rounds to 0.01 px, far below the limit.
import { DEFAULT_FACES } from '../../src/text/faces/default.ts';
import { createTableMeasurer } from '../../src/text/index.ts';
import { DEFAULT_FACE_FILES, defaultFaceFonts } from './lib/fonts.ts';
import { createStackMeasurer } from './lib/hb.ts';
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
const SIZE = 1000;
for (const f of DEFAULT_FACE_FILES) {
  const file = f.file;
  const hb = createStackMeasurer(defaultFaceFonts(f));
  const font = { upem: SIZE };
  const style = { size: SIZE, weight: f.weight };
  let checked = 0;
  let exact = 0;
  let worst = { line: '', units: 0 };
  const over: string[] = [];
  for (const line of lines) {
    if (!m.covers?.(line, style)) continue;
    checked++;
    const units = m.measure(line, style) - hb(line, SIZE);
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
