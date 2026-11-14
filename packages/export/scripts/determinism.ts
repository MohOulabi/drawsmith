// Determinism check for the flattener: one bundle of flattenSvg flattens
// every corpus diagram and golden sample, drawn with colors 'system' and
// 'page', in light and dark, with the background drawn and left out, in
// Node, in Bun and in headless Chrome. Every engine must give the same
// bytes. What the bytes are is held by the golden flat SVGs, so no hash is
// stored here and a change to layout does not fail this check. Then the
// built server entry (dist/node, so build first) draws a dozen of them to
// PNG in Node and in Bun, twice each, and the PNG bytes must be the same
// every time.
//
//   bun scripts/determinism.ts
//
// Node must be on PATH. Chrome is found at CHROME_PATH or the standard
// paths; without it the Chrome leg is skipped, and the script says so.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { svgOf } from '../src/flatten/test-corpus.ts';
import { findChrome, openChrome } from './lib/chrome.ts';
import type { FlattenInput, FlattenRun } from './lib/flatten-run.ts';
import { allScenes } from './lib/inputs.ts';

const HERE = import.meta.dir;
const OUT = join(HERE, '..', '.check');
mkdirSync(OUT, { recursive: true });

const inputs: FlattenInput[] = [];
for (const { name, scene } of await allScenes())
  for (const colors of ['system', 'page'] as const) {
    const svg = svgOf(scene, { colors });
    for (const colorMode of ['light', 'dark'] as const)
      for (const background of [true, false])
        inputs.push({
          name: `${name} (${colors}, ${colorMode}, ${background})`,
          svg,
          options: { colors: colorMode, background },
        });
  }
const inputsFile = join(OUT, 'flatten-inputs.json');
writeFileSync(inputsFile, JSON.stringify(inputs));

const built = await Bun.build({
  entrypoints: [join(HERE, 'lib', 'flatten-run.ts')],
  format: 'esm',
  target: 'browser',
});
if (!built.success) throw new Error(built.logs.join('\n'));
const code = (await built.outputs[0]?.text()) ?? '';
const bundle = join(OUT, 'flatten-run.js');
writeFileSync(bundle, code);

interface Run extends FlattenRun {
  engine: string;
}

function engine(cmd: string): Run {
  const r = spawnSync(cmd, [join(HERE, 'lib', 'run.mjs'), bundle, inputsFile], {
    encoding: 'utf8',
    maxBuffer: 1 << 28,
  });
  if (r.status !== 0) throw new Error(`${cmd} failed: ${r.stderr || r.error}`);
  return JSON.parse(r.stdout);
}

const runs = [engine('node'), engine('bun')];
const chromePath = findChrome();
if (chromePath) {
  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch(req) {
      const path = new URL(req.url).pathname;
      if (path === '/run.js')
        return new Response(code, {
          headers: { 'content-type': 'text/javascript' },
        });
      if (path === '/inputs.json') return new Response(Bun.file(inputsFile));
      return new Response('<!doctype html><title>flatten</title>', {
        headers: { 'content-type': 'text/html' },
      });
    },
  });
  const chrome = await openChrome(chromePath);
  try {
    const origin = `http://127.0.0.1:${server.port}`;
    await chrome.cdp.send('Page.enable');
    await chrome.cdp.send('Page.navigate', { url: `${origin}/` });
    await Bun.sleep(300);
    const r = await chrome.cdp.evaluate<FlattenRun>(
      `(async () => { const m = await import('${origin}/run.js'); const i = await (await fetch('${origin}/inputs.json')).json(); return m.runFlatten(i); })()`
    );
    runs.push({ engine: chrome.version, ...r });
  } finally {
    await chrome.close();
    server.stop(true);
  }
} else console.log('Chrome not found (set CHROME_PATH): Chrome leg SKIPPED');

for (const r of runs)
  console.log(
    `${r.engine.padEnd(24)} ${r.inputs} SVGs, ${r.bytes} characters: ${r.hash}`
  );
let failed = false;
const first = runs[0] as Run;
for (const r of runs.slice(1))
  if (r.hash !== first.hash) {
    failed = true;
    console.error(`${r.engine} differs from ${first.engine} on:`);
    inputs.forEach((input, i) => {
      if (r.perInput[i] !== first.perInput[i]) console.error(`  ${input.name}`);
    });
  }
if (failed) {
  console.error('flattening determinism FAILED');
  process.exit(1);
}
console.log(`flattening determinism passed: ${runs.length} engines agree`);

const entry = join(HERE, '..', 'dist', 'node', 'index.js');
if (!existsSync(entry)) {
  console.error('dist/node/index.js is missing: run `bun run build` first');
  process.exit(1);
}
const pngInputs = (await allScenes())
  .filter((_, i) => i % 8 === 0)
  .flatMap(({ name, scene }) =>
    [
      { colors: 'light', scale: 1 },
      { colors: 'dark', scale: 2, background: false },
    ].map(options => ({ name, svg: svgOf(scene), options }))
  );
const pngFile = join(OUT, 'png-inputs.json');
writeFileSync(pngFile, JSON.stringify(pngInputs));
function pngEngine(cmd: string): { engine: string; perInput: string[] } {
  const r = spawnSync(cmd, [join(HERE, 'lib', 'png-run.mjs'), entry, pngFile], {
    encoding: 'utf8',
    maxBuffer: 1 << 26,
  });
  if (r.status !== 0) throw new Error(`${cmd} failed: ${r.stderr || r.error}`);
  return JSON.parse(r.stdout);
}
const pngRuns = [
  pngEngine('node'),
  pngEngine('node'),
  pngEngine('bun'),
  pngEngine('bun'),
];
const firstPng = pngRuns[0] as { engine: string; perInput: string[] };
let pngFailed = false;
for (const r of pngRuns.slice(1))
  r.perInput.forEach((h, i) => {
    if (h !== firstPng.perInput[i]) {
      pngFailed = true;
      console.error(
        `${r.engine} wrote other PNG bytes for ${pngInputs[i]?.name} (${JSON.stringify(pngInputs[i]?.options)})`
      );
    }
  });
if (pngFailed) {
  console.error('PNG determinism FAILED');
  process.exit(1);
}
console.log(
  `PNG determinism passed: ${pngInputs.length} PNGs, the same bytes twice each in ${firstPng.engine} and ${pngRuns[2]?.engine}`
);
