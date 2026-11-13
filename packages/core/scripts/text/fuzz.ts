// Random strings against HarfBuzz, to find what the pair model misses beyond
// the corpus. Not a gate: a report.
//
//   bun scripts/text/fuzz.ts [count] [--clean]
//
// --clean drops strings with a combining mark after anything but a letter
// (a mark on punctuation, a digit or a space), which real labels do not have.
import { DEFAULT_FACES } from '../../src/text/faces/default.ts';
import { createTableMeasurer } from '../../src/text/index.ts';
import { DEFAULT_FACE_FILES, defaultFaceFonts } from './lib/fonts.ts';
import { createStackMeasurer } from './lib/hb.ts';

const count = Number(process.argv.find(a => /^\d+$/.test(a)) ?? 200000);
const clean = process.argv.includes('--clean');
// the Medium face, compared at 1000 px, Fustat's units per em, so a unit
// of difference is a unit of Fustat's
const medium = DEFAULT_FACE_FILES.find(f => f.weight === 500);
if (!medium) throw new Error('no Medium face');
const hb = createStackMeasurer(defaultFaceFonts(medium));
const m = createTableMeasurer(DEFAULT_FACES);
const SIZE = 1000;
const style = { size: SIZE, weight: 500 };

let x = 1;
const rnd = (n: number) => {
  x = (Math.imul(x, 1103515245) + 12345) >>> 0;
  return x % n;
};
const POOLS = [
  [...'ابتثجحخدذرزسشصضطظعغفقكلمنهوي ءآأؤإئةىـًٌٍَُِّْٰ٠١٢٣٤٥٦٧٨٩،؛؟٪'],
  [...'AVToWaLTyfijk.,;:!? -_/()[]{}"\'0123456789@#%&*+=<>'],
  [...'αβγδεζηθΑΒΓΔ ,.'],
  [...'абвгдежзАБВГ ,.'],
  [...' 0123456789-.,()%:/'],
  ['́', '̀', '̈', '‍', '‌', '‏', '‎'],
];
const all = POOLS.flat();
const pick = (p: string[]) => p[rnd(p.length)] ?? '';
let checked = 0;
const bad: [string, number][] = [];
for (let k = 0; k < count; k++) {
  const a = POOLS[rnd(POOLS.length)] ?? all;
  const b = POOLS[rnd(POOLS.length)] ?? all;
  let s = '';
  for (let i = 2 + rnd(7); i--; )
    s += pick(rnd(5) === 0 ? all : rnd(2) ? a : b);
  if (!m.covers?.(s, style)) continue;
  if (
    clean &&
    /(^|[^\p{L}\p{Mn}])\p{Mn}/u.test(s.replace(/[\u200c-\u200f]/g, ''))
  )
    continue;
  checked++;
  const d = Math.round((m.measure(s, style) - hb(s, SIZE)) * 100) / 100;
  if (d) bad.push([s, d]);
}
bad.sort((p, q) => Math.abs(q[1]) - Math.abs(p[1]));
console.log(`${checked} strings checked, ${bad.length} differ from HarfBuzz`);
for (const [s, d] of bad.slice(0, 20))
  console.log(
    `  ${d} units  ${JSON.stringify(s)}  ${[...s].map(c => c.codePointAt(0)?.toString(16)).join(' ')}`
  );
