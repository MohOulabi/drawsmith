// Draws every graph-shaped corpus diagram laid out by ELK twice, with ELK's
// own routes on the left and the edge router's on the right, through the
// real chain (measure, layoutDoc, buildScene, renderSvg), and prints a
// table of what each way gives, and what `routes: 'auto'` (the default)
// keeps:
//
//   bun scripts/svg/routes.ts <out.html> [--shots <dir>] [--only <text>]
//
// Per diagram and way: bends per orthogonal edge, crossings between edges,
// edges drawn as one straight segment, labels that overlap a node or
// another label, labels that cover another edge's line, edges through a
// node that is not one of their ends, and the time layoutDoc took (best of
// three). --shots also opens the page in headless Chrome and saves one PNG
// per diagram and way into <dir>.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Geometry, Rect } from '../../src/geometry/types.ts';
import { isSequence } from '../../src/layout/graph.ts';
import { type EdgeRoutes, layoutDoc } from '../../src/layout/index.ts';
import { fromMermaid } from '../../src/mermaid/index.ts';
import type { DiagramDoc, Point } from '../../src/model/types.ts';
import { routingOf } from '../../src/routing/input.ts';
import {
  edgesThroughNodes,
  labelsOnOtherLines,
} from '../../src/routing/test-checks.ts';
import { defaultShapeRegistry } from '../../src/shapes/registry.ts';
import { measure } from '../../src/svg/measure/measure.ts';
import { renderSvg } from '../../src/svg/render/render-svg.ts';
import { buildScene } from '../../src/svg/scene/build.ts';
import { DEFAULT_FACES } from '../../src/text/faces/default.ts';
import { createTableMeasurer } from '../../src/text/measure.ts';
import { findChrome, openChrome } from '../text/lib/chrome.ts';
import { corpusInputs, mermaidSources } from './lib/corpus.ts';

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const shots = flag('--shots');
const only = flag('--only');
const out = args.find(
  (a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--')
);
if (!out) {
  console.error(
    'usage: bun scripts/svg/routes.ts <out.html> [--shots <dir>] [--only <text>]'
  );
  process.exit(1);
}

const shapes = defaultShapeRegistry;
const measurer = createTableMeasurer(DEFAULT_FACES);

/** Every diagram ELK lays out: the Mermaid graph types, and the JSON
 *  graph documents with their positions taken out. */
function diagrams(): { name: string; doc: DiagramDoc }[] {
  const list: { name: string; doc: DiagramDoc }[] = [];
  for (const m of mermaidSources()) {
    if (!/^(flowchart|architecture|class|er|state)\//.test(m.name)) continue;
    const read = fromMermaid(m.text);
    if (read.status === 'ok')
      list.push({ name: `mermaid/${m.name}`, doc: read.doc });
  }
  for (const input of corpusInputs()) {
    const d = input.doc;
    if (isSequence(d) || d.kind === 'mindmap' || d.layout === 'radial')
      continue;
    list.push({
      name: `json/${input.name}`,
      doc: {
        ...d,
        nodes: d.nodes.map(({ x: _x, y: _y, ...n }) => n),
        edges: d.edges.map(({ waypoints: _w, ...e }) => e),
        ...(d.groups
          ? {
              groups: d.groups.map(({ x: _x, y: _y, w: _w, h: _h, ...g }) => g),
            }
          : {}),
      },
    });
  }
  return only ? list.filter(d => d.name.includes(only)) : list;
}

interface Stats {
  edges: number;
  bends: number;
  crossings: number;
  straight: number;
  labelOverlaps: number;
  labelsOnLines: number;
  throughNodes: number;
  ms: number;
}

function overlaps(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.w - 0.02 &&
    b.x < a.x + a.w - 0.02 &&
    a.y < b.y + b.h - 0.02 &&
    b.y < a.y + a.h - 0.02
  );
}

/** Proper crossings between a horizontal and a vertical segment of two
 *  different edges, away from both segments' ends. */
function crossings(g: Geometry): number {
  const h: { e: string; y: number; x0: number; x1: number }[] = [];
  const v: { e: string; x: number; y0: number; y1: number }[] = [];
  for (const e of g.edges)
    for (let i = 1; i < e.points.length; i++) {
      const a = e.points[i - 1] as Point;
      const b = e.points[i] as Point;
      if (Math.abs(a.y - b.y) < 0.01)
        h.push({
          e: e.id,
          y: a.y,
          x0: Math.min(a.x, b.x),
          x1: Math.max(a.x, b.x),
        });
      else if (Math.abs(a.x - b.x) < 0.01)
        v.push({
          e: e.id,
          x: a.x,
          y0: Math.min(a.y, b.y),
          y1: Math.max(a.y, b.y),
        });
    }
  let n = 0;
  for (const s of h)
    for (const t of v)
      if (
        s.e !== t.e &&
        t.x > s.x0 + 0.5 &&
        t.x < s.x1 - 0.5 &&
        s.y > t.y0 + 0.5 &&
        s.y < t.y1 - 0.5
      )
        n++;
  return n;
}

function stats(doc: DiagramDoc, g: Geometry, ms: number): Stats {
  const byId = new Map(doc.edges.map(e => [e.id, e]));
  const orth = g.edges.filter(p => {
    const e = byId.get(p.id);
    return e && routingOf(doc, e) === 'orthogonal';
  });
  const labels: Rect[] = [];
  for (const e of g.edges)
    for (const k of ['label', 'fromLabel', 'toLabel'] as const) {
      const l = e[k];
      if (l) labels.push(l);
    }
  let labelOverlaps = 0;
  for (let i = 0; i < labels.length; i++) {
    const l = labels[i] as Rect;
    if (g.nodes.some(n => overlaps(l, n))) labelOverlaps++;
    for (let j = i + 1; j < labels.length; j++)
      if (overlaps(l, labels[j] as Rect)) labelOverlaps++;
  }
  return {
    edges: orth.length,
    bends: orth.reduce((s, p) => s + p.points.length - 2, 0),
    crossings: crossings(g),
    straight: orth.filter(p => p.points.length === 2).length,
    labelOverlaps,
    labelsOnLines: labelsOnOtherLines(g).length,
    throughNodes: edgesThroughNodes(doc, g).length,
    ms,
  };
}

async function draw(
  doc: DiagramDoc,
  routes: EdgeRoutes
): Promise<
  { svg: string; stats: Stats; chosen: 'elk' | 'router' } | undefined
> {
  const measured = measure(doc, { shapes, measurer });
  let best = Number.POSITIVE_INFINITY;
  let geometry: Geometry | undefined;
  let chosen: 'elk' | 'router' = 'elk';
  for (let i = 0; i < 3; i++) {
    const t = performance.now();
    const laid = await layoutDoc(doc, measured.sizes, {
      shapes,
      worker: false,
      routes,
    });
    best = Math.min(best, performance.now() - t);
    if (!laid.ok) return undefined;
    geometry = laid.geometry;
    chosen = laid.routes ?? 'elk';
  }
  if (!geometry) return undefined;
  const scene = buildScene(doc, measured, geometry, { shapes });
  return {
    svg: renderSvg(scene, { colors: 'light' }),
    stats: stats(doc, geometry, best),
    chosen,
  };
}

function anchor(name: string): string {
  return name.replace(/[^a-z0-9]+/gi, '-');
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
}

function line(s: Stats): string {
  const per = s.edges ? (s.bends / s.edges).toFixed(2) : '-';
  return `${per} bends/edge, ${s.crossings} crossings, ${s.straight}/${s.edges} straight, ${s.labelOverlaps} label overlaps, ${s.labelsOnLines} labels on lines, ${s.throughNodes} through nodes, ${s.ms.toFixed(1)} ms`;
}

const rows: {
  name: string;
  elk: Stats;
  router: Stats;
  auto: Stats;
  chosen: 'elk' | 'router';
}[] = [];
const sections: string[] = [];
for (const { name, doc } of diagrams()) {
  const elk = await draw(doc, 'elk');
  const router = await draw(doc, 'router');
  const auto = await draw(doc, 'auto');
  if (!elk || !router || !auto) {
    console.log(`${name}: not laid out`);
    continue;
  }
  rows.push({
    name,
    elk: elk.stats,
    router: router.stats,
    auto: auto.stats,
    chosen: auto.chosen,
  });
  const id = anchor(name);
  sections.push(
    `<section id="${id}"><h2><a href="#${id}">${escapeHtml(name)}</a></h2>` +
      `<div class="pair"><figure class="elk"><figcaption>ELK${auto.chosen === 'elk' ? ' (kept by auto)' : ''}: ${line(elk.stats)}</figcaption>${elk.svg}</figure>` +
      `<figure class="router"><figcaption>Router${auto.chosen === 'router' ? ' (kept by auto)' : ''}: ${line(router.stats)}</figcaption>${router.svg}</figure></div></section>`
  );
}

const pad = (s: string | number, n: number): string => String(s).padStart(n);
const header = `${'diagram'.padEnd(46)} ${pad('edges', 5)} | ${pad('bends/e', 7)} ${pad('cross', 5)} ${pad('strt', 4)} ${pad('lbl', 3)} ${pad('online', 6)} ${pad('thru', 4)} ${pad('ms', 7)} | ${pad('bends/e', 7)} ${pad('cross', 5)} ${pad('strt', 4)} ${pad('lbl', 3)} ${pad('online', 6)} ${pad('thru', 4)} ${pad('ms', 7)}`;
const cells = (s: Stats): string =>
  `${pad(s.edges ? (s.bends / s.edges).toFixed(2) : '-', 7)} ${pad(s.crossings, 5)} ${pad(s.straight, 4)} ${pad(s.labelOverlaps, 3)} ${pad(s.labelsOnLines, 6)} ${pad(s.throughNodes, 4)} ${pad(s.ms.toFixed(1), 7)}`;
console.log(`${' '.repeat(55)}ELK${' '.repeat(42)}router${' '.repeat(42)}auto`);
console.log(`${header} | auto    ms`);
const sum = (k: keyof Stats, w: 'elk' | 'router' | 'auto'): number =>
  rows.reduce((s, r) => s + r[w][k], 0);
for (const r of rows)
  console.log(
    `${r.name.slice(0, 46).padEnd(46)} ${pad(r.elk.edges, 5)} | ${cells(r.elk)} | ${cells(r.router)} | ${r.chosen.padEnd(6)} ${pad(r.auto.ms.toFixed(1), 6)}`
  );
const total = (w: 'elk' | 'router' | 'auto'): Stats => ({
  edges: sum('edges', w),
  bends: sum('bends', w),
  crossings: sum('crossings', w),
  straight: sum('straight', w),
  labelOverlaps: sum('labelOverlaps', w),
  labelsOnLines: sum('labelsOnLines', w),
  throughNodes: sum('throughNodes', w),
  ms: sum('ms', w),
});
console.log(
  `${'all'.padEnd(46)} ${pad(sum('edges', 'elk'), 5)} | ${cells(total('elk'))} | ${cells(total('router'))}`
);
console.log(
  `${'auto'.padEnd(46)} ${pad(sum('edges', 'elk'), 5)} | ${cells(total('auto'))}`
);
const kept = rows.filter(r => r.chosen === 'router').length;
console.log(
  `auto kept the router's routes on ${kept} diagrams and ELK's on ${rows.length - kept}`
);
const better = (k: keyof Stats, lower = true): string => {
  let elk = 0;
  let router = 0;
  for (const r of rows) {
    const a = r.elk[k];
    const b = r.router[k];
    if (a === b) continue;
    if (a < b === lower) elk++;
    else router++;
  }
  return `${k}: ELK better on ${elk}, router better on ${router}, same on ${rows.length - elk - router}`;
};
for (const k of [
  'bends',
  'crossings',
  'labelOverlaps',
  'labelsOnLines',
] as const)
  console.log(better(k));
console.log(better('straight', false));

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>ELK and router routes</title>
<style>
body{margin:0;padding:24px;font:13px system-ui,sans-serif;background:#d9dede;color:#14201f}
section{margin:0 0 32px}
h2{font-size:13px;margin:0 0 6px}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:12px;align-items:start}
figure{margin:0;background:#f4f6f6;border-radius:8px;overflow:auto}
figcaption{font-size:11px;padding:6px 8px;color:#475553}
figure svg{display:block;max-width:100%;height:auto}
</style></head><body>
<h1>ELK's routes (left) and the router's (right)</h1>
${sections.join('\n')}
</body></html>
`;
writeFileSync(out, html);
console.log(`wrote ${rows.length} diagrams to ${resolve(out)}`);

if (shots) {
  const chrome = findChrome();
  if (!chrome) throw new Error('Chrome not found (set CHROME_PATH)');
  mkdirSync(shots, { recursive: true });
  const s = await openChrome(chrome);
  try {
    await s.page.setViewport({ width: 2400, height: 1200 });
    await s.page.goto(pathToFileURL(resolve(out)).href, { waitUntil: 'load' });
    const ids = await s.page.$$eval('section', all => all.map(x => x.id));
    for (const id of ids) {
      const pair = await s.page.$(`#${id} .pair`);
      await pair?.screenshot({ path: resolve(shots, `${id}.png`) });
    }
    console.log(`saved ${ids.length} screenshots to ${resolve(shots)}`);
  } finally {
    await s.browser.close();
  }
}
