// Builds the example, serves it, and drives the pipeline page (marks.html),
// where a timer marks lines as flowing and one step as failing: the theme's
// stylesheet draws each mark on the stable pieces the renderer names; the
// timer moves the flowing lines and the pause control holds them; a flowing
// line moves, and under reduced motion holds still in the theme's own
// style; "Export as seen" saves a PNG; and, in light and in dark, that PNG
// matches the view it was made from, a node mark and an edge mark among
// what it draws, within the tolerance the editor's export check states,
// while an export without the marks does not. Axe finds nothing and nothing
// is logged as an error. Pictures go to the folder given with --pictures
// (or a temporary one).
//
//   bun scripts/check-marks.ts            (from examples/react-vite)
//   bun scripts/check-marks.ts --engine webkit

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_THEME } from '@drawsmith/core/svg';
import {
  type Driver,
  ENGINE_NAME,
  engineArgument,
  missing,
  openBrowser,
  serveFolder,
} from './browser.ts';
import { createChecks, startWatchdog } from './checks.ts';
import { buildExample, WAIT_MS, waitInPage } from './chrome.ts';
import {
  comparePictures,
  describeCompared,
  PICTURE_CHANNEL,
  PICTURE_MEAN,
  PICTURE_SHARE,
  pngIntoPage,
} from './pictures.ts';

const HERE = join(import.meta.dir, '..');
const WIDTH = 1200;
const HEIGHT = 800;

function argument(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const ENGINE = engineArgument();
const absent = await missing(ENGINE);
if (absent) {
  console.log(`${absent}: marks check SKIPPED`);
  process.exit(0);
}
const pictures =
  argument('pictures') ?? mkdtempSync(join(tmpdir(), 'drawsmith-marks-'));
mkdirSync(pictures, { recursive: true });

const DIST = buildExample(HERE);
const server = serveFolder(DIST);
const browser: Driver = await openBrowser(ENGINE, {
  width: WIDTH,
  height: HEIGHT,
});
const stopWatchdog = startWatchdog('check-marks.ts', async () => {
  await browser.close();
  server.stop();
  rmSync(DIST, { recursive: true, force: true });
});
const checks = createChecks(ENGINE);
const { check } = checks;
const evaluate = <T>(source: string): Promise<T> => browser.evaluate<T>(source);
const until = waitInPage(e => browser.evaluate(e));
console.log(`${ENGINE_NAME[ENGINE]}: ${browser.version}`);

const AXE = await Bun.file(
  createRequire(join(HERE, 'package.json')).resolve('axe-core/axe.min.js')
).text();
const PAGE = 'window.marksPage';
const LINE =
  ".drawsmith-edge[data-drawsmith-mark~=flowing] [data-drawsmith-piece~='line']";

async function load(query: string): Promise<boolean> {
  browser.errors.length = 0;
  await browser.goto(`${server.origin}/marks.html${query}`);
  const ready = await until(
    `!!${PAGE} && !!document.querySelector('.pipeline-diagram .drawsmith-node[data-drawsmith-id=validate][data-drawsmith-mark~=failing]')`,
    WAIT_MS
  );
  await evaluate('document.fonts.ready.then(() => true)');
  await Bun.sleep(300);
  return ready;
}

/** The ids marked flowing in the view now. */
const flowingNow = (): Promise<string> =>
  evaluate<string>(
    "[...document.querySelectorAll('.drawsmith-edge[data-drawsmith-mark~=flowing]')].map(e => e.dataset.drawsmithId).sort().join(',')"
  );

try {
  console.log('\n-- the page');
  check('the pipeline page draws with a failing step', await load(''));
  const look = await evaluate<{
    outline: string;
    width: string;
    dash: string;
    line: string;
    animated: number;
  }>(`(() => {
    const o = getComputedStyle(document.querySelector('.drawsmith-node[data-drawsmith-id=validate] [data-drawsmith-piece~=outline]'));
    const l = document.querySelector(${JSON.stringify(LINE)});
    return { outline: o.stroke, width: o.strokeWidth, dash: o.strokeDasharray, line: getComputedStyle(l).stroke, animated: l.getAnimations().length };
  })()`);
  check(
    "the theme's stylesheet draws the failing step and a flowing line on their named pieces",
    look.outline !== look.line &&
      look.width === '2px' &&
      look.dash.replace(/px|,/g, '') === DEFAULT_THEME.edge.dash &&
      look.animated === 1,
    JSON.stringify(look)
  );
  const first = await flowingNow();
  await until(
    `${JSON.stringify(first)} !== [...document.querySelectorAll('.drawsmith-edge[data-drawsmith-mark~=flowing]')].map(e => e.dataset.drawsmithId).sort().join(',')`,
    4000
  );
  const second = await flowingNow();
  check(
    'the timer moves which lines are flowing, two or three at a time',
    first !== second &&
      [first, second].every(f => [2, 3].includes(f.split(',').length)),
    `${first} then ${second}`
  );
  await evaluate("document.querySelector('[data-action=pause]').click()");
  await Bun.sleep(100);
  const held = await flowingNow();
  await Bun.sleep(2600);
  check(
    'Pause holds the lines where they are, and says so',
    held === (await flowingNow()) &&
      (await evaluate<string>(
        "document.querySelector('[data-action=pause]').getAttribute('aria-pressed')"
      )) === 'true'
  );
  await evaluate(`(() => {
    window.saved = null;
    const make = URL.createObjectURL;
    URL.createObjectURL = function (b) {
      if (b instanceof Blob && b.type === 'image/png') window.saved = b;
      return make.call(URL, b);
    };
  })()`);
  await evaluate("document.querySelector('[data-action=export]').click()");
  const saved = await until('window.saved !== null', 30_000);
  check(
    '"Export as seen" saves a PNG and says so',
    saved &&
      (await until(
        "/Saved/.test(document.querySelector('[data-said]').textContent)",
        3000
      ))
  );
  await browser.evaluate(AXE);
  const violations = await evaluate<string[]>(
    "axe.run(document, { resultTypes: ['violations'] }).then(r => r.violations.map(v => v.id + ' x' + v.nodes.length))"
  );
  check(
    'axe finds no violations',
    violations.length === 0,
    violations.join('; ')
  );

  console.log('\n-- reduced motion');
  await browser.emulateMedia({ reducedMotion: 'reduce' });
  await load('');
  const still = await evaluate<{
    animated: number;
    dash: string;
    width: string;
  }>(`(() => {
    const l = document.querySelector(${JSON.stringify(LINE)});
    const s = getComputedStyle(l);
    return { animated: l.getAnimations().length, dash: s.strokeDasharray, width: s.strokeWidth };
  })()`);
  check(
    "under reduced motion a flowing line holds still in the theme's style",
    still.animated === 0 &&
      still.dash.replace(/px|,/g, '') === DEFAULT_THEME.edge.dash &&
      still.width === '2px',
    JSON.stringify(still)
  );

  // The view against its export, held still: Chrome draws the page at two
  // device pixels a unit at a zoom of 1, as the export is made; a WebKit
  // page keeps the scale it opened with, so both are taken at one.
  const scale = ENGINE === 'chrome' ? 2 : 1;
  for (const theme of ['light', 'dark'] as const) {
    console.log(`\n-- live against export, ${theme}`);
    await browser.setScreen({
      width: WIDTH,
      height: HEIGHT,
      scale,
      mobile: false,
    });
    await load(theme === 'dark' ? '?theme=dark' : '');
    await evaluate(`${PAGE}.setPaused(true)`);
    await evaluate(`${PAGE}.view().zoomTo(1)`);
    await evaluate(
      'new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))'
    );
    await Bun.sleep(300);
    const marks = await evaluate<Record<string, string>>(`${PAGE}.marks.all()`);
    // How many CSS pixels a unit the view draws at, from a node placed at
    // a known size (Ingest is 120 units wide).
    const k = await evaluate<number>(
      "document.querySelector('.drawsmith-node[data-drawsmith-id=ingest] [data-drawsmith-piece~=outline]').getBoundingClientRect().width / 120"
    );
    const exported = await evaluate<{ w: number; h: number }>(`(async () => {
      const b = await ${PAGE}.exportPng(${scale});
      window.exportedBlob = b;
      const bitmap = await createImageBitmap(b);
      const c = new OffscreenCanvas(bitmap.width, bitmap.height);
      const g = c.getContext('2d');
      g.drawImage(bitmap, 0, 0);
      window.exportedPixels = g.getImageData(0, 0, bitmap.width, bitmap.height);
      return { w: bitmap.width, h: bitmap.height };
    })()`);
    // The view box's corner on screen, where the background starts: the
    // export is the view box at `scale`.
    const corner = await evaluate<{ x: number; y: number }>(`(() => {
      const svg = document.querySelector('.pipeline-diagram svg.drawsmith-diagram');
      const g = svg.querySelector('[data-drawsmith-kind=background] path');
      const r = g.getBoundingClientRect();
      return { x: r.left, y: r.top };
    })()`);
    const SLACK = 2;
    const clip = {
      x: corner.x - SLACK,
      y: corner.y - SLACK,
      width: exported.w / scale + 2 * SLACK,
      height: exported.h / scale + 2 * SLACK,
    };
    const shot = await browser.screenshot(clip, 1);
    writeFileSync(join(pictures, `pipeline-live-${theme}.${ENGINE}.png`), shot);
    const png = await evaluate<string>(`(async () => {
      const b = new Uint8Array(await window.exportedBlob.arrayBuffer());
      let s = '';
      for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
      return btoa(s);
    })()`);
    writeFileSync(
      join(pictures, `pipeline-exported-${theme}.${ENGINE}.png`),
      Buffer.from(png, 'base64')
    );
    await pngIntoPage(evaluate, 'shotPixels', shot);
    const compared = await comparePictures(
      evaluate,
      'exportedPixels',
      'shotPixels',
      [],
      2 * SLACK
    );
    check(
      `${theme}: the export of a failing step and flowing lines matches the view: drawn pixels within ${PICTURE_MEAN}/255 on average, ${PICTURE_SHARE}% or fewer off by more than ${PICTURE_CHANNEL}/255`,
      compared.ok &&
        Math.abs(k - 1) < 0.01 &&
        marks.validate === 'failing' &&
        Object.values(marks).includes('flowing'),
      `${describeCompared(compared)}; marks ${JSON.stringify(marks)}; view at ${k.toFixed(2)} px a unit`
    );
    // The same picture without the marks is told apart.
    await evaluate(`(async () => {
      const keep = ${PAGE}.marks.all();
      ${PAGE}.marks.set({});
      const b = await ${PAGE}.exportPng(${scale});
      ${PAGE}.marks.set(keep);
      const bitmap = await createImageBitmap(b);
      const c = new OffscreenCanvas(bitmap.width, bitmap.height);
      const g = c.getContext('2d');
      g.drawImage(bitmap, 0, 0);
      window.plainPixels = g.getImageData(0, 0, bitmap.width, bitmap.height);
    })()`);
    const plain = await comparePictures(
      evaluate,
      'plainPixels',
      'shotPixels',
      [],
      2 * SLACK
    );
    check(
      `${theme}: an export without the marks does not match the view so well`,
      plain.mean > compared.mean * 2 && plain.mean - compared.mean > 1,
      describeCompared(plain)
    );
    check(
      `${theme}: no console errors or warnings`,
      browser.errors.length === 0,
      browser.errors.slice(0, 3).join(' | ')
    );
  }
  await browser.emulateMedia({ reducedMotion: null });
  await browser.setScreen({
    width: WIDTH,
    height: HEIGHT,
    scale: 1,
    mobile: false,
  });
} catch (error) {
  checks.fail();
  console.log(`FAIL the check stopped: ${String(error)}`);
} finally {
  stopWatchdog();
  await browser.close();
  server.stop();
  rmSync(DIST, { recursive: true, force: true });
}

console.log(`\npictures: ${pictures}`);
console.log(`${ENGINE_NAME[ENGINE]}: ${checks.summary()}`);
process.exit(checks.failures() > 0 ? 1 : 0);
