// Whether the PDF looks as the original SVG does in a browser. For every
// corpus diagram and golden sample, in light and dark: the SVG renderSvg
// writes by default (colors 'system') is drawn in headless Chrome with the
// bundled fonts loaded and the colour scheme emulated, at twice its size,
// and the same SVG goes through renderPdf (from source, with the bundled
// fonts and harfbuzzjs). The PDF is drawn in the same Chrome by pdf.js (a
// dev dependency) at the same size, and the pixels are compared with the
// tolerance for anti-aliased edges the PNG check uses (scripts/lib/diff.ts).
//
//   bun scripts/compare-pdf.ts [--check] [--only <text>] [--out <dir>]
//
// Prints a table, and writes an HTML page of the worst cases side by side
// with their difference into <dir> (default .check/compare-pdf, outside
// git). With --check it exits non-zero when a diagram differs by more than
// its allowance (LIMIT and ALLOW below). Without Chrome it says so and
// exits cleanly.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DEFAULT_WEIGHTS } from '../src/flatten/fonts.ts';
import { svgOf } from '../src/flatten/test-corpus.ts';
import { renderPdf } from '../src/pdf/index.ts';
import { findChrome, openChrome } from './lib/chrome.ts';
import { compareImages, type Difference, TOLERANCE } from './lib/diff.ts';
import { writeFonts } from './lib/fonts.ts';
import { allScenes } from './lib/inputs.ts';
import { decodePng, encodePng, type Image } from './lib/png.ts';

/**
 * Most of a diagram's pixels, in percent, that may differ at twice the
 * size. pdf.js draws the PDF's embedded faces through the browser's own
 * text drawing, so glyph edges land within anti-aliasing of Chrome's;
 * what is left is where a curve meets its stroke a hair apart.
 */
const LIMIT = 0.2;

/**
 * Diagrams whose text the bundled fonts cannot draw as the browser does,
 * with their own allowance in percent: Chinese, Japanese and Korean (the
 * system's fonts in Chrome, empty boxes in the PDF, which has no face for
 * them) and emoji (in colour from the system in Chrome, as the outlines
 * of the bundled monochrome face in the PDF).
 */
const ALLOW: Record<string, number> = {
  'flowchart-cjk-emoji-release': 4,
  /* A run in Georgia, which Chrome draws from the system and the PDF in
     the bundled family, so the whole line is set wider in Chrome, and
     underlines and strikes, which the PDF draws where and as thick as the
     face's own measures say (as resvg does) and Chrome by a rule of its
     own: a tenth of the size thick, an underline a unit or more below
     the baseline and a strike a third of the ascent above it. 0.43%
     measured at 2x, and 0.31% with the lines drawn by Chrome's rule, so
     the Georgia run alone is past the limit. */
  'golden/rich-text': 0.6,
};

const args = process.argv.slice(2);
const check = args.includes('--check');
const only = args.includes('--only')
  ? args[args.indexOf('--only') + 1]
  : undefined;
const OUT = resolve(
  args.includes('--out')
    ? (args[args.indexOf('--out') + 1] as string)
    : join(import.meta.dir, '..', '.check', 'compare-pdf')
);

const chromePath = findChrome();
if (!chromePath) {
  console.log(
    'Chrome not found (set CHROME_PATH): PDF pixel comparison SKIPPED'
  );
  process.exit(0);
}

writeFonts();
const CORE_DIST = join(import.meta.dir, '..', '..', 'core', 'dist');
const PDFJS = join(
  import.meta.dir,
  '..',
  'node_modules',
  'pdfjs-dist',
  'build'
);
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/fonts.css"><style>html,body{margin:0;background:#ffffff}svg{display:block}</style></head><body></body></html>`;

const server = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  fetch(req) {
    const path = new URL(req.url).pathname;
    if (path === '/fonts.css' || path.startsWith('/fonts/'))
      return new Response(Bun.file(join(CORE_DIST, path.slice(1))));
    if (path.startsWith('/pdfjs/'))
      return new Response(Bun.file(join(PDFJS, path.slice(7))), {
        headers: { 'content-type': 'text/javascript' },
      });
    return new Response(PAGE, { headers: { 'content-type': 'text/html' } });
  },
});

interface Row {
  name: string;
  mode: 'light' | 'dark';
  percent: number;
  edges: number;
  diff: Difference;
  chrome: Image;
  pdf: Image;
}

const SCALE = 2;
const rows: Row[] = [];
const chrome = await openChrome(chromePath);
let pdfjsVersion = '';
try {
  const { cdp } = chrome;
  await cdp.send('Page.enable');
  await cdp.send('Page.navigate', { url: `http://127.0.0.1:${server.port}/` });
  await Bun.sleep(300);
  await cdp.evaluate(
    `Promise.all(${JSON.stringify(DEFAULT_WEIGHTS.map(w => `${w} 16px Fustat, 'Inter Arabic'`))}.map(f => document.fonts.load(f, 'aبαж∞')))`
  );
  pdfjsVersion = await cdp.evaluate<string>(
    `(async () => { const p = await import('/pdfjs/pdf.min.mjs'); p.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs'; window.pdfjsLib = p; return p.version; })()`
  );
  console.log(
    `${chrome.version}, pdf.js ${pdfjsVersion}, tolerance ${TOLERANCE}/255`
  );

  for (const { name, scene } of await allScenes()) {
    if (only && !name.includes(only)) continue;
    const svg = svgOf(scene);
    const w = Math.ceil(scene.viewBox.w);
    const h = Math.ceil(scene.viewBox.h);
    for (const mode of ['light', 'dark'] as const) {
      await cdp.send('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-color-scheme', value: mode }],
      });
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: w,
        height: h,
        deviceScaleFactor: SCALE,
        mobile: false,
      });
      await cdp.evaluate(
        `(async () => { document.body.innerHTML = ${JSON.stringify(svg)}; await document.fonts.ready; await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); })()`
      );
      const shot = (await cdp.send('Page.captureScreenshot', {
        format: 'png',
      })) as { data: string };
      const chromeImage = decodePng(Buffer.from(shot.data, 'base64'));
      const { pdf } = await renderPdf(svg, { colors: mode });
      const data = await cdp.evaluate<string>(
        `(async () => {
          const bytes = Uint8Array.from(atob(${JSON.stringify(Buffer.from(pdf).toString('base64'))}), c => c.charCodeAt(0));
          const task = window.pdfjsLib.getDocument({ data: bytes });
          const doc = await task.promise;
          const page = await doc.getPage(1);
          const viewport = page.getViewport({ scale: ${SCALE} / 0.75 });
          const canvas = document.createElement('canvas');
          canvas.width = ${w * SCALE};
          canvas.height = ${h * SCALE};
          const context = canvas.getContext('2d');
          context.fillStyle = '#ffffff';
          context.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: context, canvas, viewport, background: 'rgba(0,0,0,0)' }).promise;
          await task.destroy();
          return canvas.toDataURL('image/png').slice(22);
        })()`
      );
      const pdfImage = decodePng(Buffer.from(data, 'base64'));
      const diff = compareImages(chromeImage, pdfImage);
      rows.push({
        name,
        mode,
        percent: (100 * diff.differ) / diff.pixels,
        edges: (100 * diff.edges) / diff.pixels,
        diff,
        chrome: chromeImage,
        pdf: pdfImage,
      });
    }
  }
} finally {
  await chrome.close();
  server.stop(true);
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2
    ? (s[m] as number)
    : ((s[m - 1] as number) + (s[m] as number)) / 2;
}

const fmt = (n: number): string => `${n.toFixed(3)}%`;
console.log(
  `\n${rows.length / 2} diagrams at ${SCALE}x. Pixels that differ beyond anti-aliasing, as a share of each picture:\n`
);
console.log(
  '| Mode | Median | 90th percentile | Worst | Edge pixels (median) |'
);
console.log('| --- | ---: | ---: | ---: | ---: |');
for (const mode of ['light', 'dark'] as const) {
  const set = rows.filter(r => r.mode === mode);
  if (!set.length) continue;
  const ps = set.map(r => r.percent).sort((a, b) => a - b);
  const worst = set.reduce((a, b) => (b.percent > a.percent ? b : a));
  console.log(
    `| ${mode} | ${fmt(median(ps))} | ${fmt(ps[Math.floor(ps.length * 0.9)] as number)} | ${fmt(worst.percent)} (${worst.name}) | ${fmt(median(set.map(r => r.edges)))} |`
  );
}
const worst = [...rows].sort((a, b) => b.percent - a.percent);
console.log('\nThe worst ten:\n');
console.log('| Diagram | Mode | Differ | Edges |\n| --- | --- | ---: | ---: |');
for (const r of worst.slice(0, 10))
  console.log(
    `| ${r.name} | ${r.mode} | ${fmt(r.percent)} | ${fmt(r.edges)} |`
  );

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const shown = worst.slice(0, 16);
let html =
  '<!doctype html><html><head><meta charset="utf-8"><title>PDF drawn by pdf.js against the original in Chrome</title>' +
  '<style>body{font:14px system-ui,sans-serif;margin:24px;background:#f6f6f6}h2{margin:32px 0 8px}' +
  '.row{display:flex;gap:12px;align-items:flex-start;overflow-x:auto}figure{margin:0}figcaption{color:#555;margin:4px 0}' +
  'img{max-width:640px;border:1px solid #ccc;background:#fff}</style></head><body>' +
  `<h1>PDF drawn by pdf.js against the original in Chrome</h1><p>Worst ${shown.length} at ${SCALE}x. In the difference, red pixels differ beyond anti-aliasing and amber ones are edges drawn a fraction of a pixel apart; tolerance ${TOLERANCE}/255 a channel.</p>`;
shown.forEach((r, i) => {
  const base = `${String(i + 1).padStart(2, '0')}-${r.name.replace(/[^\w-]+/g, '_')}-${r.mode}`;
  writeFileSync(join(OUT, `${base}-chrome.png`), encodePng(r.chrome));
  writeFileSync(join(OUT, `${base}-pdf.png`), encodePng(r.pdf));
  writeFileSync(join(OUT, `${base}-diff.png`), encodePng(r.diff.picture));
  html +=
    `<h2>${r.name}, ${r.mode}: ${fmt(r.percent)} differ, ${fmt(r.edges)} edges</h2><div class="row">` +
    `<figure><figcaption>Chrome, original</figcaption><img src="${base}-chrome.png"></figure>` +
    `<figure><figcaption>PDF, drawn by pdf.js</figcaption><img src="${base}-pdf.png"></figure>` +
    `<figure><figcaption>Difference</figcaption><img src="${base}-diff.png"></figure></div>`;
});
writeFileSync(join(OUT, 'index.html'), `${html}</body></html>`);
console.log(`\ncomparison page: ${join(OUT, 'index.html')}`);

if (check) {
  const over = rows.filter(r => r.percent > (ALLOW[r.name] ?? LIMIT));
  for (const r of over)
    console.error(
      `${r.name} (${r.mode}) differs in ${fmt(r.percent)} of its pixels, over ${ALLOW[r.name] ?? LIMIT}%`
    );
  if (over.length > 0) {
    console.error('PDF pixel comparison FAILED');
    process.exit(1);
  }
  console.log(
    `PDF pixel comparison passed: every diagram within ${LIMIT}% at ${SCALE}x, or its own allowance`
  );
}
