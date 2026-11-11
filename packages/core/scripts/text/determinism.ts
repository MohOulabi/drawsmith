// Determinism check: the same bundle of the runtime and the default tables
// measures and wraps every corpus label in Node, in Bun and in headless
// Chrome, and every engine must produce the hashes stored in
// determinism.expected.json. A change in any engine (ICU, Unicode data,
// number formatting) or in the tables shows up as a failure.
//
//   bun scripts/text/determinism.ts            check
//   bun scripts/text/determinism.ts --update   store new expected hashes
//                                              (after a deliberate table or
//                                              rule change)
//
// Chrome is found at CHROME_PATH or the standard paths; without it the Chrome
// leg is skipped, and the script says so. Node must be on PATH.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { findChrome, openChrome } from './lib/chrome.ts';
import type { DeterminismResult } from './lib/det-core.ts';
import { hasher, MAX_WIDTHS, SIZES, STYLES } from './lib/det-core.ts';
import { loadLabels } from './lib/labels.ts';

const HERE = import.meta.dir;
const OUT = join(HERE, '..', '..', '.check');
const EXPECTED = join(HERE, 'determinism.expected.json');
const update = process.argv.includes('--update');

interface Run extends DeterminismResult {
  engine: string;
  icu?: string;
}

mkdirSync(OUT, { recursive: true });
const labels = loadLabels();
const labelsFile = join(OUT, 'labels.json');
writeFileSync(labelsFile, JSON.stringify(labels));
const corpus = hasher();
for (const l of labels) corpus.add(`${l}\u0000`);

const built = await Bun.build({
  entrypoints: [join(HERE, 'lib', 'det-core.ts')],
  format: 'esm',
  target: 'browser',
});
if (!built.success) throw new Error(built.logs.join('\n'));
const code = (await built.outputs[0]?.text()) ?? '';
const bundle = join(OUT, 'det-core.js');
writeFileSync(bundle, code);

function engine(cmd: string): Run {
  const r = spawnSync(
    cmd,
    [join(HERE, 'lib', 'det-run.mjs'), bundle, labelsFile],
    {
      encoding: 'utf8',
      maxBuffer: 1 << 28,
    }
  );
  if (r.status !== 0) throw new Error(`${cmd} failed: ${r.stderr || r.error}`);
  return JSON.parse(r.stdout);
}

const runs: Run[] = [engine('node'), engine('bun')];
const chromePath = findChrome();
if (chromePath) {
  const s = await openChrome(chromePath);
  try {
    const r = await s.page.evaluate(
      async (src, labels) => {
        const url = URL.createObjectURL(
          new Blob([src], { type: 'text/javascript' })
        );
        const mod = await import(url);
        return mod.runDeterminism(labels);
      },
      code,
      labels
    );
    runs.push({ engine: `Chrome ${s.version}`, icu: 'bundled', ...r });
  } finally {
    await s.browser.close();
  }
} else console.log('Chrome not found (set CHROME_PATH): Chrome leg SKIPPED');

const summary = {
  corpusHash: corpus.hex(),
  labels: labels.length,
  matrix: { sizes: SIZES, styles: STYLES, maxWidths: MAX_WIDTHS },
  widths: runs[0]?.widths,
  wraps: runs[0]?.wraps,
  widthHash: runs[0]?.widthHash,
  wrapHash: runs[0]?.wrapHash,
};
for (const r of runs)
  console.log(
    `${r.engine.padEnd(28)} ICU ${String(r.icu).padEnd(8)} ${r.labels} labels, ` +
      `${r.widths} widths, ${r.wraps} wraps: width ${r.widthHash}, wrap ${r.wrapHash} (${r.ms} ms)`
  );

let failed = false;
const first = runs[0];
for (const r of runs.slice(1))
  if (
    first &&
    (r.widthHash !== first.widthHash || r.wrapHash !== first.wrapHash)
  ) {
    failed = true;
    const differ = labels.filter((_, i) => r.perLabel[i] !== first.perLabel[i]);
    console.error(
      `${r.engine} differs from ${first.engine} on ${differ.length} labels:`
    );
    for (const l of differ.slice(0, 10))
      console.error(`  ${JSON.stringify(l)}`);
  }

if (update) {
  if (failed) throw new Error('engines disagree: not storing hashes');
  writeFileSync(EXPECTED, `${JSON.stringify(summary, null, 2)}\n`);
  console.log(`stored ${EXPECTED}`);
} else {
  const expected = JSON.parse(readFileSync(EXPECTED, 'utf8'));
  for (const key of [
    'corpusHash',
    'labels',
    'widths',
    'wraps',
    'widthHash',
    'wrapHash',
  ] as const)
    if (expected[key] !== summary[key]) {
      failed = true;
      console.error(`${key}: expected ${expected[key]}, got ${summary[key]}`);
    }
  if (expected.corpusHash !== summary.corpusHash)
    console.error(
      'the corpus changed: re-run with --update if that was deliberate'
    );
}
if (failed) {
  console.error('determinism FAILED');
  process.exit(1);
}
console.log(
  `determinism passed: ${runs.length} engines agree${update ? '' : ' with the stored hashes'}`
);
