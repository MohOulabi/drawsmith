// Determinism check for drawing: the same bundle of the pipeline (sizing with
// the table measurer, the grid stand-in for layout or sequence layout, the
// scene and the SVG string) draws every sample, every corpus JSON document
// (those with icons twice, the second time with every built-in icon of
// @drawsmith/icons), every Mermaid sequence diagram and every mind map,
// JSON and Mermaid, laid out round its root, and every tree document laid
// out as a tree in three directions, a few documents whose groups
// stack their members, seated from their places, and the corpus documents
// with regions laid out by layout itself, in light, dark and
// auto, in Node, in Bun and in headless Chrome. Every engine must produce
// the same bytes, and the hash stored in determinism.expected.json.
//
//   bun scripts/svg/determinism.ts            check
//   bun scripts/svg/determinism.ts --update   store the new hash (after a
//                                             deliberate change to drawing)
//
// Node must be on PATH. Chrome is found at CHROME_PATH or the standard
// paths; without it the Chrome leg is skipped, and the script says so.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { stackedBoard, stacksAround } from '../../src/layout/test-stacks.ts';
import { fromMermaid } from '../../src/mermaid/from-mermaid.ts';
import { samples } from '../../src/svg/test-docs.ts';
import { findChrome, openChrome } from '../text/lib/chrome.ts';
import { corpusInputs, mermaidSources } from './lib/corpus.ts';
import type { DeterminismResult } from './lib/pipeline.ts';

const HERE = import.meta.dir;
const OUT = join(HERE, '..', '..', '.check');
const EXPECTED = join(HERE, 'determinism.expected.json');
const update = process.argv.includes('--update');

interface Run extends DeterminismResult {
  engine: string;
}

mkdirSync(OUT, { recursive: true });
/* The Mermaid sequence diagrams too, read here so the bundle draws plain
   documents; sequence layout is pure, so it runs in the bundle. */
const sequences = mermaidSources()
  .filter(m => m.name.includes('sequence'))
  .map(m => {
    const read = fromMermaid(m.text);
    if (read.status !== 'ok') throw new Error(`${m.name}: ${read.status}`);
    return { name: m.name, doc: read.doc, sequence: true };
  });
/* The corpus documents that use icons once more, drawn with every
   built-in icon. */
const withIcons = corpusInputs()
  .filter(i => i.doc.nodes.some(n => n.icon))
  .map(i => ({ ...i, name: `icons/${i.name}`, icons: 'builtin' }));
/* The mind maps, laid out round their roots: radial layout is pure too, so
   the bundle checks its numbers in every engine as well. */
const mindmaps = [
  ...mermaidSources()
    .filter(m => m.name.includes('mindmap'))
    .map(m => {
      const read = fromMermaid(m.text);
      if (read.status !== 'ok') throw new Error(`${m.name}: ${read.status}`);
      return { name: m.name, doc: read.doc };
    }),
  ...corpusInputs().filter(i => i.doc.kind === 'mindmap'),
].map(i => ({ ...i, name: `radial/${i.name}`, radial: true }));
/* The tree documents, laid out as trees, in each direction. */
const trees = corpusInputs()
  .filter(i => i.doc.layout === 'tree' || i.doc.kind === 'org')
  .flatMap(i =>
    (['TB', 'LR', 'RL'] as const).map(direction => ({
      ...i,
      doc: {
        ...i.doc,
        direction,
        nodes: i.doc.nodes.map(({ x: _x, y: _y, ...n }) => n),
      },
      name: `tree/${direction}/${i.name}`,
      tree: true,
    }))
  );
/* Documents whose groups stack their members, seated from their places:
   the seat is pure, so it runs in the bundle. */
const stacked = [
  { name: 'stacks/board', doc: stackedBoard() },
  { name: 'stacks/board-rl', doc: stackedBoard('RL') },
  { name: 'stacks/around', doc: stacksAround() },
].map(i => ({ ...i, stacked: true }));
/* Documents with regions, laid out by layout itself: a mind map and a
   sequence diagram beside free nodes, a stack inside a tree, two regions
   joined by a line and a region inside a frame. */
const regions = corpusInputs()
  .filter(i => i.name.includes('regions/'))
  .map(i => ({ ...i, name: `laid/${i.name}`, regions: true }));
const inputs = [
  ...samples(),
  ...corpusInputs(),
  ...sequences,
  ...withIcons,
  ...mindmaps,
  ...trees,
  ...stacked,
  ...regions,
];
const inputsFile = join(OUT, 'svg-inputs.json');
writeFileSync(inputsFile, JSON.stringify(inputs));

const built = await Bun.build({
  entrypoints: [join(HERE, 'lib', 'pipeline.ts')],
  format: 'esm',
  target: 'browser',
});
if (!built.success) throw new Error(built.logs.join('\n'));
const code = (await built.outputs[0]?.text()) ?? '';
const bundle = join(OUT, 'svg-pipeline.js');
writeFileSync(bundle, code);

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
  const s = await openChrome(chromePath);
  try {
    const r = await s.page.evaluate(
      async (src, inputs) => {
        const url = URL.createObjectURL(
          new Blob([src], { type: 'text/javascript' })
        );
        const mod = await import(url);
        return mod.runDeterminism(inputs);
      },
      code,
      inputs
    );
    runs.push({ engine: `Chrome ${s.version}`, ...r });
  } finally {
    await s.browser.close();
  }
} else console.log('Chrome not found (set CHROME_PATH): Chrome leg SKIPPED');
for (const r of runs)
  console.log(
    `${r.engine.padEnd(16)} ${r.documents} documents, ${r.bytes} characters: ${r.hash}`
  );

let failed = false;
const first = runs[0];
for (const r of runs.slice(1))
  if (first && r.hash !== first.hash) {
    failed = true;
    const differ = inputs.filter((_, i) => r.perDoc[i] !== first.perDoc[i]);
    console.error(`${r.engine} differs from ${first.engine} on:`);
    for (const d of differ) console.error(`  ${d.name}`);
  }

const summary = {
  documents: first?.documents,
  bytes: first?.bytes,
  hash: first?.hash,
};
if (update) {
  if (failed) throw new Error('engines disagree: not storing the hash');
  writeFileSync(EXPECTED, `${JSON.stringify(summary, null, 2)}\n`);
  console.log(`stored ${EXPECTED}`);
} else {
  const expected = JSON.parse(readFileSync(EXPECTED, 'utf8'));
  for (const key of ['documents', 'bytes', 'hash'] as const)
    if (expected[key] !== summary[key]) {
      failed = true;
      console.error(`${key}: expected ${expected[key]}, got ${summary[key]}`);
    }
}
if (failed) {
  console.error('drawing determinism FAILED');
  process.exit(1);
}
console.log(
  `drawing determinism passed: ${runs.length} engines agree${update ? '' : ' with the stored hash'}`
);
