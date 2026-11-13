// Writes one HTML page of trees laid out by the tree layout, light and dark
// side by side, so a person can judge them by eye:
//
//   bun scripts/svg/trees.ts <out.html> [--shots <dir>]
//
// The page holds every tree document of the corpus (its org charts both
// ways, the layered layout beside the tree layout, and with their saved
// positions taken off when they have them), the hand-made fixtures in the
// four directions, a few generated trees, and leaves stacked. --shots also
// opens the page in headless Chrome and saves one PNG per diagram and
// colour mode into <dir>. Fonts are embedded, so the page works anywhere.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { type LayoutDocOptions, layoutDoc } from '../../src/layout/index.ts';
import {
  generatedTrees,
  makeTree,
  treeFixtures,
} from '../../src/layout/tree/test-trees.ts';
import type { DiagramDoc } from '../../src/model/types.ts';
import { defaultShapeRegistry } from '../../src/shapes/registry.ts';
import { measure } from '../../src/svg/measure/measure.ts';
import { renderSvg } from '../../src/svg/render/render-svg.ts';
import { buildScene } from '../../src/svg/scene/build.ts';
import { DEFAULT_FACES } from '../../src/text/faces/default.ts';
import { createTableMeasurer } from '../../src/text/measure.ts';
import { findChrome, openChrome } from '../text/lib/chrome.ts';
import { iconSetNamed } from './lib/icon-sets.ts';

const args = process.argv.slice(2);
const shotsAt = args.indexOf('--shots');
const shots = shotsAt >= 0 ? args[shotsAt + 1] : undefined;
const out = args.find(
  (a, i) => !a.startsWith('--') && (shotsAt < 0 || i !== shotsAt + 1)
);
if (!out) {
  console.error('usage: bun scripts/svg/trees.ts <out.html>');
  process.exit(1);
}

const measurer = createTableMeasurer(DEFAULT_FACES);
const CORPUS = join(import.meta.dir, '..', '..', '..', '..', 'corpus', 'json');

interface Case {
  name: string;
  doc: DiagramDoc;
  options?: LayoutDocOptions;
}

function corpusTrees(): Case[] {
  const cases: Case[] = [];
  for (const kind of readdirSync(CORPUS).sort())
    for (const file of readdirSync(join(CORPUS, kind)).sort()) {
      if (!file.endsWith('.json')) continue;
      const doc = JSON.parse(
        readFileSync(join(CORPUS, kind, file), 'utf8')
      ) as DiagramDoc;
      const name = `${kind}/${file}`;
      if (doc.kind !== 'org' && doc.layout !== 'tree') continue;
      const placed = doc.nodes.some(n => n.x !== undefined);
      if (placed) cases.push({ name: `${name} (as saved)`, doc });
      const free: DiagramDoc = {
        ...doc,
        nodes: doc.nodes.map(({ x: _x, y: _y, ...n }) => n),
        edges: doc.edges.map(({ fromPort: _f, toPort: _t, ...e }) => e),
      };
      const what = placed ? ', positions taken off' : '';
      if (doc.kind === 'org')
        cases.push({
          name: `${name} layered${what}`,
          doc: { ...free, layout: 'layered' },
        });
      cases.push({
        name: `${name} tree${what}`,
        doc: { ...free, layout: 'tree' },
      });
      cases.push({
        name: `${name} tree, leaves stacked over 2${what}`,
        doc: { ...free, layout: 'tree' },
        options: { stackLeaves: 2 },
      });
    }
  return cases;
}

const cases: Case[] = [...corpusTrees()];
for (const [name, doc] of treeFixtures())
  for (const direction of ['TB', 'BT', 'LR', 'RL'] as const)
    cases.push({
      name: `fixture ${name} ${direction}`,
      doc: { ...doc, direction },
      ...(name === 'stacked leaves' ? { options: { stackLeaves: 3 } } : {}),
    });
const curved = treeFixtures().find(([n]) => n === 'groups')?.[1] as DiagramDoc;
for (const routing of ['curved', 'straight'] as const)
  cases.push({
    name: `fixture groups, ${routing}`,
    doc: { ...curved, edges: curved.edges.map(e => ({ ...e, routing })) },
  });
for (const [name, doc] of generatedTrees())
  if (doc.nodes.length <= 160) cases.push({ name: `generated ${name}`, doc });
cases.push({
  name: 'generated wide, leaves stacked over 3',
  doc: makeTree({ n: 120, window: 40, seed: 23 }),
  options: { stackLeaves: 3 },
});

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
}

const sections: string[] = [];
const started = performance.now();
let index = 0;
for (const c of cases) {
  const shapes = defaultShapeRegistry;
  const measured = measure(c.doc, {
    shapes,
    measurer,
    icons: iconSetNamed('builtin'),
  });
  const laid = await layoutDoc(c.doc, measured.sizes, {
    shapes,
    worker: false,
    ...c.options,
  });
  const id = `t${index++}`;
  const note = laid.notes.map(n => n.code).join(', ');
  let light = '';
  let dark = '';
  if (laid.ok) {
    const scene = buildScene(c.doc, measured, laid.geometry, { shapes });
    light = renderSvg(scene, { colors: 'light' });
    dark = renderSvg(scene, { colors: 'dark' });
  }
  sections.push(
    `<section id="${id}"><h2>${escapeHtml(c.name)} <small>${laid.ok ? laid.method : 'not laid out'}${note ? ` · ${escapeHtml(note)}` : ''}</small></h2>` +
      `<div class="pair"><div class="cell light">${light}</div>` +
      `<div class="cell dark">${dark}</div></div></section>`
  );
}
const ms = Math.round(performance.now() - started);

const fonts = resolve(import.meta.dir, '..', '..', 'fonts');
const face = (file: string, weight: number) =>
  `@font-face{font-family:'Inter Arabic';font-weight:${weight};` +
  `src:url('data:font/ttf;base64,${readFileSync(resolve(fonts, file)).toString('base64')}') format('truetype')}`;

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Tree layouts</title>
<style>
${face('InterArabic-Regular.ttf', 400)}
${face('InterArabic-Medium.ttf', 500)}
${face('InterArabic-SemiBold.ttf', 600)}
body{margin:0;padding:24px;font:14px system-ui,sans-serif;background:#d9dede;color:#14201f}
section{margin:0 0 36px}
h2{font-size:13px;font-weight:600;margin:0 0 8px;color:#334}
small{font-weight:400;color:#667}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:12px;align-items:start}
.cell{overflow:auto;border-radius:10px;box-shadow:0 1px 3px rgba(0,0,0,.15)}
.cell.light{background:#f4f6f6}.cell.dark{background:#0e1514}
.cell svg{display:block}
</style></head><body>
<h1>Tree layouts</h1>
<p>${cases.length} diagrams, laid out and drawn in ${ms} ms.</p>
${sections.join('\n')}
</body></html>
`;
writeFileSync(out, html);
console.log(`wrote ${cases.length} diagrams to ${resolve(out)}`);

if (shots) {
  const chrome = findChrome();
  if (!chrome) throw new Error('Chrome not found (set CHROME_PATH)');
  mkdirSync(shots, { recursive: true });
  const s = await openChrome(chrome);
  try {
    await s.page.setViewport({ width: 2400, height: 1200 });
    await s.page.goto(pathToFileURL(resolve(out)).href, { waitUntil: 'load' });
    await s.page.evaluate(() => document.fonts.ready);
    await s.page.addStyleTag({
      content: '.pair{display:block}.cell{overflow:visible;width:max-content}',
    });
    const names: string[] = [];
    for (let i = 0; i < cases.length; i++) {
      const file = `${String(i).padStart(3, '0')}-${(cases[i] as Case).name.replace(/[^a-z0-9]+/gi, '-').replace(/-+$/, '')}`;
      for (const mode of ['light', 'dark']) {
        const svg = await s.page.$(`#t${i} .cell.${mode} svg`);
        await svg?.screenshot({ path: resolve(shots, `${file}-${mode}.png`) });
      }
      names.push(file);
    }
    console.log(`saved ${names.length * 2} pictures to ${resolve(shots)}`);
  } finally {
    await s.browser.close();
  }
}
