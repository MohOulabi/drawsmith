// Whether the PNG the server entry writes looks as the original SVG does
// in a browser. For every corpus diagram and golden sample, in light and
// dark, at 1x and 2x: the SVG renderSvg writes by default (colors 'system')
// is drawn in headless Chrome with the bundled fonts loaded and the colour
// scheme emulated, and the same SVG goes through renderPng from
// @drawsmith/export/node (flattened, then drawn by resvg with only the
// bundled fonts and no system fonts). The pixels are compared with a
// tolerance for anti-aliased edges (scripts/lib/diff.ts). The wasm entry's
// PNG of each is decoded too, and must match the server's pixel for pixel.
//
//   bun scripts/compare.ts [--check] [--only <text>] [--out <dir>]
//
// Prints a table, and writes an HTML page of the worst cases side by side
// with their difference into <dir> (default .check/compare, outside git).
// With --check it exits non-zero when a diagram differs by more than its
// allowance (LIMIT and ALLOW below). Without Chrome it says so and exits cleanly.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DEFAULT_WEIGHTS } from '../src/flatten/fonts.ts';
import { svgOf } from '../src/flatten/test-corpus.ts';
import { bundledFontFiles, renderPng } from '../src/node/index.ts';
import {
  probed,
  rotatedProbes,
  shadowProbes,
} from '../src/node/test-shadows.ts';
import { renderPng as renderWasm } from '../src/wasm/index.ts';
import { findChrome, openChrome } from './lib/chrome.ts';
import { compareImages, type Difference, TOLERANCE } from './lib/diff.ts';
import { writeFonts } from './lib/fonts.ts';
import { allScenes } from './lib/inputs.ts';
import { decodePng, encodePng, type Image } from './lib/png.ts';

/**
 * Most of a diagram's pixels, in percent, that may differ, by scale. At 2x
 * nearly every diagram differs in under 0.01%; what is left is digits
 * inside Arabic text, which resvg sets a little wider than Chrome (about
 * 0.08% at worst). At 1x anti-aliasing of small text weighs more.
 */
const LIMIT: Record<number, number> = { 1: 1, 2: 0.2 };

/**
 * Diagrams whose text the bundled fonts cannot draw as the browser does,
 * with their own allowance in percent: Chinese, Japanese and Korean (the
 * system's fonts in Chrome, empty boxes in resvg, which has no face for
 * them) and emoji (in colour from the system in Chrome, as the outlines
 * of the bundled monochrome face in resvg).
 */
const ALLOW: Record<string, number> = {
  'flowchart-cjk-emoji-release': 4,
  /* A run in Georgia, which Chrome draws from the system and resvg in the
     bundled family, and underlines and strikes, which each engine places
     and thickens by its own rule (0.43% measured at 2x). */
  'golden/rich-text': 0.6,
};

function allowance(r: { name: string; scale: number }): number {
  return ALLOW[r.name] ?? (LIMIT[r.scale] as number);
}

const args = process.argv.slice(2);
const check = args.includes('--check');
const only = args.includes('--only')
  ? args[args.indexOf('--only') + 1]
  : undefined;
const OUT = resolve(
  args.includes('--out')
    ? (args[args.indexOf('--out') + 1] as string)
    : join(import.meta.dir, '..', '.check', 'compare')
);

const chromePath = findChrome();
if (!chromePath) {
  console.log('Chrome not found (set CHROME_PATH): pixel comparison SKIPPED');
  process.exit(0);
}

writeFonts();
const wasmFonts = bundledFontFiles().map(f => new Uint8Array(readFileSync(f)));
/* The page loads the fonts as a host's page does, from core's built
   fonts.css: Fustat, and Inter Arabic for what Fustat lacks. */
const CORE_DIST = join(import.meta.dir, '..', '..', 'core', 'dist');
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/fonts.css"><style>html,body{margin:0;background:#ffffff}svg{display:block}</style></head><body></body></html>`;

const server = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  fetch(req) {
    const path = new URL(req.url).pathname;
    if (path === '/fonts.css' || path.startsWith('/fonts/'))
      return new Response(Bun.file(join(CORE_DIST, path.slice(1))));
    return new Response(PAGE, { headers: { 'content-type': 'text/html' } });
  },
});

interface Row {
  name: string;
  mode: 'light' | 'dark';
  scale: number;
  percent: number;
  edges: number;
  diff: Difference;
  chrome: Image;
  resvg: Image;
}

async function pngImage(
  svg: string,
  mode: 'light' | 'dark',
  scale: number
): Promise<{ native: Image; wasm: Image }> {
  const native = decodePng((await renderPng(svg, { colors: mode, scale })).png);
  const wasm = decodePng(
    (await renderWasm(svg, { colors: mode, scale, fonts: wasmFonts })).png
  );
  return { native, wasm };
}

function samePixels(a: Image, b: Image): boolean {
  return (
    a.width === b.width &&
    a.height === b.height &&
    Buffer.from(a.data).equals(Buffer.from(b.data))
  );
}

/**
 * The most a shadow may differ between Chrome and resvg at one point, in
 * levels of 255. The share of pixels that differ cannot see a soft
 * shadow going missing in one of the two: at its deepest it is darker
 * than the ground by less than the tolerance for anti-aliased edges. So
 * the document that holds the shadows is also read at the points where a
 * shadow must be, in light at 2x, where each is deep enough to tell.
 */
const SHADOW_LEVELS = 6;

/** Where a shadow differs between the two, or is missing in Chrome. */
const shadowProblems: string[] = [];
let shadowsRead = 0;

/** Diagrams whose wasm PNG differs from the server's. */
const wasmDiffers: string[] = [];
const rows: Row[] = [];
const chrome = await openChrome(chromePath);
try {
  const { cdp } = chrome;
  console.log(
    `${chrome.version}, resvg-js and resvg-wasm 2.6.2, tolerance ${TOLERANCE}/255`
  );
  await cdp.send('Page.enable');
  await cdp.send('Page.navigate', {
    url: `http://127.0.0.1:${server.port}/`,
  });
  await Bun.sleep(300);
  await cdp.evaluate(
    `Promise.all(${JSON.stringify(DEFAULT_WEIGHTS.map(w => `${w} 16px Fustat, 'Inter Arabic'`))}.map(f => document.fonts.load(f, 'aبαж∞')))`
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
      for (const scale of [1, 2]) {
        await cdp.send('Emulation.setDeviceMetricsOverride', {
          width: w,
          height: h,
          deviceScaleFactor: scale,
          mobile: false,
        });
        await cdp.evaluate(
          `(async () => { document.body.innerHTML = ${JSON.stringify(svg)}; await document.fonts.ready; await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); })()`
        );
        const shot = (await cdp.send('Page.captureScreenshot', {
          format: 'png',
        })) as { data: string };
        const chromeImage = decodePng(Buffer.from(shot.data, 'base64'));
        const { native: resvg, wasm } = await pngImage(svg, mode, scale);
        if (!samePixels(resvg, wasm))
          wasmDiffers.push(`${name} (${mode}, ${scale}x)`);
        const probing =
          mode === 'light' && scale === 2
            ? name === 'golden/scene-words'
              ? shadowProbes
              : name === 'golden/rotated'
                ? rotatedProbes
                : undefined
            : undefined;
        if (probing) {
          const probes = probing(scene);
          const ground = probes[0] as (typeof probes)[number];
          const depth = (at: (typeof probes)[number]): number =>
            probed(chromeImage, ground, scene.viewBox, scale)[0] -
            probed(chromeImage, at, scene.viewBox, scale)[0];
          for (const p of probes) {
            const inChrome = probed(chromeImage, p, scene.viewBox, scale);
            const inResvg = probed(resvg, p, scene.viewBox, scale);
            shadowsRead++;
            const apart = Math.max(
              ...inChrome.map((v, i) => Math.abs(v - (inResvg[i] as number)))
            );
            if (apart > SHADOW_LEVELS)
              shadowProblems.push(
                `${name} ${p.name}: Chrome ${inChrome} and resvg ${inResvg} are ${apart} levels apart`
              );
            const darker =
              probed(chromeImage, ground, scene.viewBox, scale)[0] -
              inChrome[0];
            if (p.expect.kind === 'shadow' && darker < p.expect.least)
              shadowProblems.push(
                `${name} ${p.name}: Chrome draws it ${darker} levels darker than the ground, under ${p.expect.least}`
              );
            const expect = p.expect;
            if (expect.kind === 'deeper') {
              const than = probes.find(q => q.name === expect.than);
              const apartBy = than ? darker - depth(than) : 0;
              if (apartBy < expect.by)
                shadowProblems.push(
                  `${name} ${p.name}: Chrome draws it ${apartBy} levels deeper than ${expect.than}, under ${expect.by}`
                );
            }
          }
        }
        const diff = compareImages(chromeImage, resvg);
        rows.push({
          name,
          mode,
          scale,
          percent: (100 * diff.differ) / diff.pixels,
          edges: (100 * diff.edges) / diff.pixels,
          diff,
          chrome: chromeImage,
          resvg,
        });
      }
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
  `\n${rows.length / 4} diagrams. Pixels that differ beyond anti-aliasing, as a share of each picture:\n`
);
console.log(
  '| Mode | Scale | Median | 90th percentile | Worst | Edge pixels (median) |'
);
console.log('| --- | ---: | ---: | ---: | ---: | ---: |');
for (const mode of ['light', 'dark'] as const)
  for (const scale of [1, 2]) {
    const set = rows.filter(r => r.mode === mode && r.scale === scale);
    const ps = set.map(r => r.percent).sort((a, b) => a - b);
    const worst = set.reduce((a, b) => (b.percent > a.percent ? b : a));
    console.log(
      `| ${mode} | ${scale}x | ${fmt(median(ps))} | ${fmt(ps[Math.floor(ps.length * 0.9)] as number)} | ${fmt(worst.percent)} (${worst.name}) | ${fmt(median(set.map(r => r.edges)))} |`
    );
  }

const worst = [...rows].sort((a, b) => b.percent - a.percent);
for (const scale of [1, 2]) {
  console.log(`\nThe worst ten at ${scale}x:\n`);
  console.log(
    '| Diagram | Mode | Differ | Edges |\n| --- | --- | ---: | ---: |'
  );
  for (const r of worst.filter(r => r.scale === scale).slice(0, 10))
    console.log(
      `| ${r.name} | ${r.mode} | ${fmt(r.percent)} | ${fmt(r.edges)} |`
    );
}

/* The page: the worst cases at 2x, one per diagram and mode. */
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const shown = worst.filter(r => r.scale === 2).slice(0, 16);
let html =
  '<!doctype html><html><head><meta charset="utf-8"><title>PNG from resvg against the original in Chrome</title>' +
  '<style>body{font:14px system-ui,sans-serif;margin:24px;background:#f6f6f6}h2{margin:32px 0 8px}' +
  '.row{display:flex;gap:12px;align-items:flex-start;overflow-x:auto}figure{margin:0}figcaption{color:#555;margin:4px 0}' +
  'img{max-width:640px;border:1px solid #ccc;background:#fff}</style></head><body>' +
  `<h1>PNG from resvg against the original in Chrome</h1><p>Worst ${shown.length} at 2x. In the difference, red pixels differ beyond anti-aliasing and amber ones are edges drawn a fraction of a pixel apart; tolerance ${TOLERANCE}/255 a channel.</p>`;
shown.forEach((r, i) => {
  const base = `${String(i + 1).padStart(2, '0')}-${r.name.replace(/[^\w-]+/g, '_')}-${r.mode}`;
  writeFileSync(join(OUT, `${base}-chrome.png`), encodePng(r.chrome));
  writeFileSync(join(OUT, `${base}-resvg.png`), encodePng(r.resvg));
  writeFileSync(join(OUT, `${base}-diff.png`), encodePng(r.diff.picture));
  html +=
    `<h2>${r.name}, ${r.mode}: ${fmt(r.percent)} differ, ${fmt(r.edges)} edges</h2><div class="row">` +
    `<figure><figcaption>Chrome, original</figcaption><img src="${base}-chrome.png"></figure>` +
    `<figure><figcaption>PNG from the server entry</figcaption><img src="${base}-resvg.png"></figure>` +
    `<figure><figcaption>Difference</figcaption><img src="${base}-diff.png"></figure></div>`;
});
writeFileSync(join(OUT, 'index.html'), `${html}</body></html>`);
console.log(`\ncomparison page: ${join(OUT, 'index.html')}`);
if (shadowsRead > 0)
  console.log(
    shadowProblems.length === 0
      ? `the shadows of the scene words and turned nodes documents agree within ${SHADOW_LEVELS} levels at all ${shadowsRead} points read`
      : `the shadows of the scene words and turned nodes documents differ at ${shadowProblems.length} of ${shadowsRead} points:\n  ${shadowProblems.join('\n  ')}`
  );
console.log(
  wasmDiffers.length === 0
    ? `the wasm entry's PNG matches the server's pixel for pixel in all ${rows.length}`
    : `the wasm entry's PNG differs from the server's in ${wasmDiffers.length}: ${wasmDiffers.slice(0, 5).join(', ')}`
);

if (check) {
  const over = rows.filter(r => r.percent > allowance(r));
  if (wasmDiffers.length > 0) {
    console.error('wasm and server PNGs differ: pixel comparison FAILED');
    process.exit(1);
  }
  if (shadowProblems.length > 0 || (!only && shadowsRead === 0)) {
    console.error(
      shadowsRead === 0
        ? 'the shadows of the scene words document were not read: pixel comparison FAILED'
        : 'shadows differ between Chrome and resvg: pixel comparison FAILED'
    );
    process.exit(1);
  }
  for (const r of over)
    console.error(
      `${r.name} (${r.mode}, ${r.scale}x) differs in ${fmt(r.percent)} of its pixels, over ${allowance(r)}%`
    );
  if (over.length > 0) {
    console.error('pixel comparison FAILED');
    process.exit(1);
  }
  console.log(
    `pixel comparison passed: every diagram within ${LIMIT[1]}% at 1x and ${LIMIT[2]}% at 2x, or its own allowance`
  );
}
