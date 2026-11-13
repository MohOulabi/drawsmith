// Sizes, minified and gzipped (level 9), and the runtime budget.
//
//   bun scripts/text/size.ts
//
// The runtime is everything `@drawsmith/core/text` exports, without tables; its
// budget is 3 kB (3,072 bytes) gzipped (PLAN.md section 4). Each face is the
// module a page imports for one weight.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { DEFAULT_FACE_FILES, FONTS_DIR } from './lib/fonts.ts';

const BUDGET = 3072;
const SRC = join(import.meta.dir, '..', '..', 'src', 'text');
const gz = (b: string | Uint8Array) => gzipSync(b, { level: 9 }).length;

async function bundle(entry: string): Promise<string> {
  const r = await Bun.build({
    entrypoints: [join(SRC, entry)],
    format: 'esm',
    target: 'browser',
    minify: true,
  });
  if (!r.success) throw new Error(r.logs.join('\n'));
  return (await r.outputs[0]?.text()) ?? '';
}

const row = (name: string, raw: number, zipped: number) =>
  console.log(
    `${name.padEnd(36)} ${String(raw).padStart(9)} B ${String(zipped).padStart(8)} B gzip`
  );

const runtime = await bundle('index.ts');
row('runtime (@drawsmith/core/text)', runtime.length, gz(runtime));
for (const face of ['400', '500', '600', '700']) {
  const code = await bundle(`faces/${face}.ts`);
  row(`face ${face}`, code.length, gz(code));
}
const all = await bundle('faces/default.ts');
row('default set (four faces)', all.length, gz(all));
for (const f of DEFAULT_FACE_FILES)
  for (const file of [f.file, f.fallback]) {
    const b = readFileSync(join(FONTS_DIR, file));
    row(`font ${file}`, b.length, gz(b));
  }
const over = gz(runtime) > BUDGET;
console.log(
  `runtime ${gz(runtime)} B gzip, budget ${BUDGET} B: ${over ? 'OVER' : 'within'}`
);
if (over) process.exit(1);
