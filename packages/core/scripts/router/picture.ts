// Draws the router's fixtures as plain SVG, today's routes on the left and
// the router's on the right, into one HTML page, so a person can judge them:
//
//   bun scripts/router/picture.ts <out.html> [--shots <dir>] [--only <text>]
//
// Boxes are obstacles, dashed boxes are frames, and each edge is a
// polyline with a dot at its `to` end. An edge drawn thick and red passes
// through an obstacle that is not one of its ends. --shots also opens the
// page in headless Chrome and saves one PNG per fixture into <dir>.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { routeEdges } from '../../src/router/index.ts';
import {
  crossings,
  nodeHits,
  overlapPairs,
} from '../../src/router/test-checks.ts';
import {
  type Fixture,
  fixtureNames,
  readFixture,
} from '../../src/router/test-fixtures.ts';
import type { Point, RoutedEdge } from '../../src/router/types.ts';
import { findChrome, openChrome } from '../text/lib/chrome.ts';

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
    'usage: bun scripts/router/picture.ts <out.html> [--shots <dir>] [--only <text>]'
  );
  process.exit(1);
}

const COLOURS = [
  '#2563eb',
  '#059669',
  '#d97706',
  '#7c3aed',
  '#db2777',
  '#0891b2',
  '#65a30d',
  '#9333ea',
];

function poly(points: Point[]): string {
  return points.map(p => `${p.x},${p.y}`).join(' ');
}

function svg(f: Fixture, routes: RoutedEdge[], title: string): string {
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  const take = (x: number, y: number) => {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  };
  for (const b of [...f.obstacles, ...f.frames]) {
    take(b.x, b.y);
    take(b.x + b.w, b.y + b.h);
  }
  for (const r of routes) for (const p of r.points) take(p.x, p.y);
  const pad = 20;
  const hit = new Set(nodeHits(f, routes).map(h => h.edge));
  const parts: string[] = [];
  for (const fr of f.frames)
    parts.push(
      `<rect x="${fr.x}" y="${fr.y}" width="${fr.w}" height="${fr.h}" fill="#f8fafc" stroke="#94a3b8" stroke-dasharray="6 4"/>`
    );
  for (const o of f.obstacles) {
    parts.push(
      o.outline
        ? o.outline
            .map(
              p =>
                `<polygon points="${poly(p)}" fill="#e2e8f0" stroke="#475569"/>`
            )
            .join('')
        : `<rect x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" fill="#e2e8f0" stroke="#475569"/>`
    );
    if (f.obstacles.length <= 60)
      parts.push(
        `<text x="${o.x + o.w / 2}" y="${o.y + o.h / 2 + 4}" font-size="11" text-anchor="middle" fill="#334155">${o.id.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text>`
      );
  }
  routes.forEach((r, i) => {
    const bad = hit.has(r.id);
    const c = bad ? '#dc2626' : (COLOURS[i % COLOURS.length] as string);
    parts.push(
      `<polyline points="${poly(r.points)}" fill="none" stroke="${c}" stroke-width="${bad ? 3 : 1.5}" stroke-linejoin="round"/>`
    );
    const end = r.points[r.points.length - 1];
    if (end)
      parts.push(`<circle cx="${end.x}" cy="${end.y}" r="2.5" fill="${c}"/>`);
  });
  const w = x1 - x0 + 2 * pad;
  const h = y1 - y0 + 2 * pad;
  return (
    `<figure><figcaption>${title}</figcaption>` +
    `<svg viewBox="${x0 - pad} ${y0 - pad} ${w} ${h}">${parts.join('')}</svg></figure>`
  );
}

function stats(f: Fixture, routes: RoutedEdge[]): string {
  const bends = routes.reduce(
    (s, r) => s + Math.max(0, r.points.length - 2),
    0
  );
  return (
    `${nodeHits(f, routes).length} node hits, ${overlapPairs(routes).length} overlapping pairs, ` +
    `${crossings(routes)} crossings, ${(bends / Math.max(1, routes.length)).toFixed(2)} bends per edge`
  );
}

const sections: string[] = [];
for (const name of fixtureNames()) {
  if (only && !name.includes(only)) continue;
  const f = readFixture(name);
  const today = f.edges.map(e => ({
    id: e.id,
    points: f.current.get(e.id) ?? [],
  }));
  const t = performance.now();
  const ours = routeEdges(f, f.options);
  const ms = performance.now() - t;
  sections.push(
    `<section id="${name}"><h2>${name}</h2><p>${f.obstacles.length} obstacles, ${f.frames.length} frames, ${f.edges.length} edges. Routed in ${ms.toFixed(1)} ms.</p>` +
      `<div class="pair">${svg(f, today, `Today: ${stats(f, today)}`)}${svg(f, ours, `Router: ${stats(f, ours)}`)}</div></section>`
  );
}

const html =
  '<!doctype html><html><head><meta charset="utf-8"><title>Router fixtures</title><style>' +
  'body{font:14px system-ui,sans-serif;margin:16px;color:#0f172a;background:#fff}' +
  '.pair{display:grid;grid-template-columns:repeat(auto-fit,minmax(900px,1fr));gap:16px}' +
  'figure{margin:0;border:1px solid #e2e8f0;padding:8px}svg{width:100%;height:auto;max-height:1400px}' +
  'figcaption{font-size:12px;color:#475569;margin-bottom:4px}' +
  '</style></head><body><h1>Router fixtures: today and the router</h1>' +
  sections.join('') +
  '</body></html>';
const file = resolve(out);
writeFileSync(file, html);
console.log(`wrote ${file}`);

if (shots) {
  const chrome = findChrome();
  if (!chrome) {
    console.log('no Chrome found; skipping screenshots');
  } else {
    mkdirSync(shots, { recursive: true });
    const session = await openChrome(chrome);
    await session.page.setViewport({ width: 1400, height: 1000 });
    await session.page.goto(pathToFileURL(file).href);
    const names = await session.page.$$eval('section', s => s.map(x => x.id));
    for (const id of names) {
      const el = await session.page.$(`section[id="${id}"]`);
      if (!el) continue;
      const path = resolve(shots, `${id}.png`);
      await el.screenshot({ path: path as `${string}.png` });
      console.log(`  ${path}`);
    }
    await session.browser.close();
  }
}
