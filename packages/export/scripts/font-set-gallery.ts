// Draws a small gallery of a font set at work, to look at: the same
// diagram all in the bundled font, with one block in Fustat, and all in
// Fustat (its `sans` key) with Arabic labels; each as SVG in headless
// Chrome with the set's @font-face rules, and as PNG from the server
// entry with the set's static instances. In Chrome it also measures how
// far each line of text sits from the sides of its node's box.
//
//   bun scripts/font-set-gallery.ts <folder>      (from packages/export)
//
// Fustat comes from @fontsource-variable/fustat, a dev dependency.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fontFaceCss } from '@drawsmith/core/font-set';
import { renderDiagram } from '@drawsmith/core/render';
import { renderDiagramPng } from '../src/node';
import { fustatSet } from '../src/node/test-fustat';
import { decodePng } from '../src/node/test-png';
import { findChrome, openChrome } from './lib/chrome';

const out = resolve(process.argv[2] ?? '');
if (!process.argv[2]) {
  console.error('usage: bun scripts/font-set-gallery.ts <folder>');
  process.exit(2);
}
mkdirSync(out, { recursive: true });

const require = createRequire(import.meta.url);
const FUSTAT_DIR = dirname(
  require.resolve(
    '@fontsource-variable/fustat/files/fustat-latin-wght-normal.woff2'
  )
);
const CORE_DIST = join(import.meta.dir, '..', '..', 'core', 'dist');

const DOC = (font?: string) => ({
  version: 1 as const,
  direction: 'LR' as const,
  nodes: [
    {
      id: 'pay',
      label: 'Payment service',
      ...(font ? { style: { font } } : {}),
    },
    { id: 'ledger', label: 'Ledger of record\nwith audit trail' },
    { id: 'ar', label: 'خدمة الدفع' },
    { id: 'ok', label: 'Settled?', shape: 'diamond' },
    { id: 'bold', label: 'Bold total 1,250', style: { fontWeight: 700 } },
  ],
  edges: [
    { id: 'e1', from: 'pay', to: 'ledger', label: 'writes' },
    { id: 'e2', from: 'ledger', to: 'ar' },
    { id: 'e3', from: 'ar', to: 'ok', label: 'تم' },
    { id: 'e4', from: 'ok', to: 'bold', label: 'yes' },
  ],
});

const all = await fustatSet('all', { sans: 'Fustat Variable' });
const one = await fustatSet('all');
// the page loads the package's variable files, by script
const urls = (set: typeof all) => ({
  ...set,
  families: set.families.map(f => ({
    ...f,
    faces: f.faces.map(x => ({
      ...x,
      urls: ['latin', 'arabic'].map(
        s => `/fustat/fustat-${s}-wght-normal.woff2`
      ),
    })),
  })),
});

const cases = [
  { name: 'default', doc: DOC(), fontSet: undefined },
  { name: 'one-block-fustat', doc: DOC('Fustat Variable'), fontSet: one },
  { name: 'all-fustat', doc: DOC(), fontSet: all },
];

const pages: Record<string, string> = {};
for (const c of cases) {
  const opts = c.fontSet ? { fontSet: c.fontSet } : {};
  const svg = await renderDiagram(c.doc, { colors: 'light', ...opts });
  if (svg.status !== 'ok') throw new Error(`${c.name}: ${svg.status}`);
  writeFileSync(join(out, `${c.name}.svg`), svg.svg);
  const png = await renderDiagramPng(c.doc, { scale: 2, ...opts });
  if (png.status !== 'ok') throw new Error(`${c.name}: ${png.status}`);
  writeFileSync(join(out, `${c.name}.png`), png.png);
  const warnings = svg.warnings.map(w => `${w.code} ${w.id ?? ''}`).join('; ');
  console.log(
    `${c.name}: ${svg.width} x ${svg.height}${warnings ? `; ${warnings}` : ''}`
  );
  const faces = c.fontSet ? fontFaceCss(urls(c.fontSet)) : '';
  pages[`/${c.name}.html`] =
    `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/core/fonts.css">` +
    `<style>${faces}body{margin:0}</style>${svg.svg}`;
}

const server = Bun.serve({
  port: 0,
  fetch(request) {
    const path = new URL(request.url).pathname;
    const page = pages[path];
    if (page)
      return new Response(page, { headers: { 'content-type': 'text/html' } });
    if (path.startsWith('/fustat/'))
      return new Response(readFileSync(join(FUSTAT_DIR, path.slice(8))), {
        headers: { 'content-type': 'font/woff2' },
      });
    if (path.startsWith('/core/'))
      return new Response(readFileSync(join(CORE_DIST, path.slice(6))), {
        headers: {
          'content-type': path.endsWith('.css') ? 'text/css' : 'font/woff2',
        },
      });
    return new Response('not found', { status: 404 });
  },
});

const chromePath = findChrome();
if (!chromePath) {
  console.log('Chrome not found (set CHROME_PATH): SVG pictures skipped');
  server.stop(true);
  process.exit(0);
}
const chrome = await openChrome(chromePath);
try {
  const { cdp } = chrome;
  await cdp.send('Page.enable');
  for (const c of cases) {
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1400,
      height: 400,
      deviceScaleFactor: 2,
      mobile: false,
    });
    await cdp.send('Page.navigate', {
      url: `http://127.0.0.1:${server.port}/${c.name}.html`,
    });
    await Bun.sleep(400);
    // every line of text against the box of the node it sits in
    const report = await cdp.evaluate<
      { id: string; left: number; right: number; family: string }[]
    >(`(async () => {
      await document.fonts.ready;
      await Promise.all([...document.fonts].map(f => f.load().catch(() => {})));
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const rows = [];
      for (const g of document.querySelectorAll('g[data-drawsmith-kind="node"]')) {
        // the outline: the widest drawn shape of the node
        const shapes = [...g.querySelectorAll('path, rect, ellipse, polygon')]
          .map(e => e.getBoundingClientRect())
          .sort((a, b) => b.width - a.width);
        const box = shapes[0];
        for (const t of g.querySelectorAll('text')) {
          const b = t.getBoundingClientRect();
          rows.push({
            id: g.getAttribute('data-drawsmith-id'),
            left: Math.round((b.left - box.left) * 10) / 10,
            right: Math.round((box.right - b.right) * 10) / 10,
            family: getComputedStyle(t).fontFamily.split(',')[0],
          });
        }
      }
      return rows;
    })()`);
    const vb = await cdp.evaluate<{ w: number; h: number }>(
      `(() => { const s = document.querySelector('svg'); return { w: s.width.baseVal.value, h: s.height.baseVal.value }; })()`
    );
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: Math.ceil(vb.w),
      height: Math.ceil(vb.h),
      deviceScaleFactor: 2,
      mobile: false,
    });
    await Bun.sleep(100);
    const shot = (await cdp.send('Page.captureScreenshot', {
      format: 'png',
    })) as {
      data: string;
    };
    const bytes = Buffer.from(shot.data, 'base64');
    decodePng(bytes);
    writeFileSync(join(out, `${c.name}.chrome.png`), bytes);
    console.log(
      `  ${c.name} in Chrome, the room each line leaves either side of its node's box:`
    );
    for (const r of report)
      console.log(
        `    ${r.id.padEnd(7)} ${r.family.padEnd(16)} left ${r.left}, right ${r.right}`
      );
  }
} finally {
  await chrome.close();
  server.stop(true);
}
console.log(`wrote ${out}`);
