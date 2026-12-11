// Builds the example, serves it, and drives it in a real, headless Chrome
// over the DevTools protocol: it loads cleanly, draws in a worker, pans,
// zooms, lets the page scroll over a fitted diagram, switches theme without
// a new layout, survives bad input, and times text to picture.
//
// Chrome is found at CHROME_PATH or the standard paths; without it the check
// skips and says so. Screenshots go to the folder given with --shots (or a
// temporary one), to be looked at by a person.
//
//   bun run check            (from examples/react-vite)
//   bun run check --shots /some/folder
//
// run-checks: alone (it holds frame times)

import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { axeViolations, describeViolation } from '@drawsmith/checks/axe';
import {
  CTRL,
  type Driver,
  ENGINE_NAME,
  engineArgument,
  type Key,
  missing,
  openBrowser,
  serveFolder,
} from '@drawsmith/checks/browser';
import { createChecks, startWatchdog } from '@drawsmith/checks/checks';
import {
  buildExample,
  needOf,
  WAIT_MS,
  waitInPage,
} from '@drawsmith/checks/chrome';
import { argument } from '@drawsmith/checks/command-line';
import { pngIntoPage } from '@drawsmith/checks/pictures';
import {
  createPace,
  FRAME_START,
  frameInterval,
  holdFrames,
  percentile,
} from '@drawsmith/checks/timing';
import {
  FAR_BLOCK_PX,
  FAR_SLACK,
  FAR_TEXT_PX,
} from '../../../packages/react/src/diagram/far.ts';
import { VIEWER_KNOWN_IN_WEBKIT } from './known-in-webkit.ts';

const HERE = join(import.meta.dir, '..');

const ENGINE = engineArgument();
const absent = await missing(ENGINE);
if (absent) {
  console.log(`${absent}: example check SKIPPED`);
  process.exit(0);
}

const shots =
  argument('shots') ?? mkdtempSync(join(tmpdir(), 'drawsmith-shots-'));
mkdirSync(shots, { recursive: true });

// With --dev, the check runs against Vite's dev server instead, to prove
// the layout worker starts there too.
const DEV = process.argv.includes('--dev');
const DEV_PORT = 3144;
const devServer = DEV
  ? Bun.spawn(['bunx', 'vite', '--port', String(DEV_PORT), '--strictPort'], {
      cwd: HERE,
      stdout: 'ignore',
      stderr: 'inherit',
    })
  : undefined;

// Build and serve the production bundle, as a user's app would ship it.
const DIST = buildExample(HERE);
const server = serveFolder(DIST);
const ORIGIN = DEV ? `http://localhost:${DEV_PORT}` : server.origin;
if (DEV)
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(ORIGIN)).ok) break;
    } catch {}
    await Bun.sleep(100);
  }

const checks = createChecks(ENGINE, VIEWER_KNOWN_IN_WEBKIT);
const { check } = checks;

/** A flowchart of `n` nodes in rows of three, each feeding the next row. */
function flowchart(n: number, run: number): string {
  const lines = ['flowchart TD'];
  // The first label names the run, so the timer waits for this drawing and
  // not the previous one of the same size.
  for (let i = 0; i < n; i++)
    lines.push(`  n${i}[${i === 0 ? `Run ${run}` : `Step ${i + 1}`}]`);
  for (let i = 3; i < n; i++) {
    lines.push(`  n${i - 3} --> n${i}`);
    if (i % 4 === 0) lines.push(`  n${i - 2} --> n${i}`);
  }
  return lines.join('\n');
}

/**
 * Run in every page before its own scripts; in a page opened with
 * `?first-paint` it reads, after each frame is drawn, where each diagram's
 * first nodes sit within its svg and the svg's size, for four seconds from
 * the start, into `window.__firstPaint`. A message posted from an animation
 * frame callback arrives after that frame is drawn, so what it reads is
 * what was painted.
 */
const FIRST_PAINT = `(() => {
  if (!location.search.includes('first-paint')) return;
  const frames = [];
  window.__firstPaint = frames;
  const t0 = performance.now();
  const ch = new MessageChannel();
  ch.port1.onmessage = () => {
    const views = [];
    for (const root of document.querySelectorAll('.drawsmith-view')) {
      const svg = root.querySelector('svg');
      const nodes = svg ? svg.querySelectorAll('[data-drawsmith-kind="node"]') : [];
      if (!svg || nodes.length === 0) { views.push(null); continue; }
      const s = svg.getBoundingClientRect();
      const places = {};
      for (const n of [...nodes].slice(0, 12)) {
        const r = n.getBoundingClientRect();
        places[n.getAttribute('data-drawsmith-id')] = [r.left - s.left, r.top - s.top, r.width, r.height];
      }
      views.push({ size: [s.width, s.height], places });
    }
    const t = performance.now() - t0;
    frames.push({ t, views });
    if (t < 4000) requestAnimationFrame(tick);
  };
  const tick = () => ch.port2.postMessage(0);
  requestAnimationFrame(tick);
})()`;

/** One drawn line's text and the width the engine measured it at, in the
 *  scene's units, for each element by kind and id. */
type Measures = Record<string, { text: string; width: number }[]>;

/** The width the engine gives every line it draws for `source`, measured
 *  here with the same font tables the page measures with. */
async function measuredLines(source: string): Promise<Measures> {
  const [{ fromMermaid }, { measure }, { createTableMeasurer }, faces, shapes] =
    await Promise.all([
      import('@drawsmith/core/mermaid'),
      import('@drawsmith/core/svg'),
      import('@drawsmith/core/text'),
      import('@drawsmith/core/text/faces/default'),
      import('@drawsmith/core'),
    ]);
  const read = fromMermaid(source);
  if (read.status !== 'ok') return {};
  const m = measure(read.doc, {
    shapes: shapes.shapeRegistry(),
    measurer: createTableMeasurer(faces.DEFAULT_FACES),
  }) as import('@drawsmith/core/svg').Measured;
  type Block = { lines: string[]; widths: number[] } | undefined;
  const out: Measures = {};
  const add = (key: string, ...blocks: Block[]) => {
    out[key] ??= [];
    const list = out[key];
    for (const b of blocks)
      b?.lines.forEach((text, i) => {
        list.push({ text, width: b.widths[i] ?? 0 });
      });
  };
  for (const n of m.nodes) {
    add(`node:${n.id}`, n.label, n.stereotype, n.guard, ...(n.branches ?? []));
    for (const c of n.compartments ?? [])
      for (const row of c.rows)
        for (const cell of row) add(`node:${n.id}`, cell);
  }
  for (const e of m.edges) add(`edge:${e.id}`, e.label, e.fromLabel, e.toLabel);
  for (const g of m.groups) {
    add(`group:${g.id}`, g.title);
    for (const cut of g.cuts ?? [])
      out[`group:${g.id}`]?.push({ text: cut.text, width: cut.w });
  }
  return out;
}

let driver: Driver | undefined;
const stopWatchdog = startWatchdog('check.ts', async () => {
  await driver?.close();
  server.stop();
  devServer?.kill();
  rmSync(DIST, { recursive: true, force: true });
});
try {
  driver = await openBrowser(ENGINE, { width: 1400, height: 900 });
  const browser = driver;
  console.log(browser.version);
  const errors = browser.errors;
  await browser.addInitScript(FRAME_START);
  await browser.addInitScript(FIRST_PAINT);

  const evaluate = <T>(expression: string): Promise<T> =>
    browser.evaluate<T>(expression);

  const settle = () =>
    evaluate(
      'new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))'
    );

  const until = waitInPage(evaluate);

  const need = needOf(until);

  async function shot(
    name: string,
    clip?: { x: number; y: number; width: number; height: number }
  ) {
    await settle();
    await Bun.write(join(shots, `${name}.png`), await browser.screenshot(clip));
  }

  const PLAY = '.canvas .drawsmith-view';
  const nodeCount = (sel: string) =>
    evaluate<number>(
      `document.querySelectorAll('${sel} [data-drawsmith-kind="node"]').length`
    );

  /** The view of a diagram, read back from its transform. */
  interface View {
    x: number;
    y: number;
    zoom: number;
    scrollY: number;
  }
  async function view(sel: string): Promise<View> {
    await settle();
    return evaluate(`(() => {
      const g = document.querySelector('${sel} svg > g');
      const m = /translate\\(([-\\d.e]+) ([-\\d.e]+)\\) scale\\(([-\\d.e]+)\\)/.exec(g.getAttribute('transform'));
      return { x: +m[1], y: +m[2], zoom: +m[3], scrollY: window.scrollY };
    })()`);
  }

  async function rect(sel: string) {
    return evaluate<{ x: number; y: number; width: number; height: number }>(
      `(() => { const r = document.querySelector('${sel}').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`
    );
  }

  const wheel = (
    x: number,
    y: number,
    deltaX: number,
    deltaY: number,
    modifiers?: number
  ) => browser.wheel({ x, y }, deltaX, deltaY, modifiers);
  const newGesture = () => Bun.sleep(350);

  /** Labels drawn outside their node's box, by node id. */
  const overflowing = (sel: string) =>
    evaluate<string[]>(`(() => {
      const out = [];
      for (const g of document.querySelectorAll('${sel} [data-drawsmith-kind="node"]')) {
        // The shape's outline; an icon node has none, its label being
        // under the glyph rather than in a box.
        const path = g.querySelector('.drawsmith-shape path');
        if (!path) continue;
        // Screen boxes, so transforms on either element do not matter; a
        // pixel of slack for antialiasing.
        const box = path.getBoundingClientRect();
        for (const t of g.querySelectorAll('text')) {
          // Text too small to read is not drawn, so cannot overflow.
          if (getComputedStyle(t).display === 'none') continue;
          const b = t.getBoundingClientRect();
          if (b.left < box.left - 1 || b.right > box.right + 1)
            out.push(g.dataset.drawsmithId + ': ' + t.textContent + ' (' + b.width.toFixed(1) + ' in ' + box.width.toFixed(1) + ')');
        }
      }
      return out;
    })()`);

  /** Replaces the editor's text as typing would. */
  async function type(text: string): Promise<void> {
    await evaluate(
      `(() => { const t = document.querySelector('textarea'); t.focus(); t.select(); })()`
    );
    await browser.insertText(text);
  }

  /** The picture in a view as text, each element's attributes in name
   *  order: an element kept from the drawing before lists an attribute it
   *  gained last, which changes nothing a reader sees. */
  const pictureOf = (sel: string) =>
    `(() => { const g = document.querySelector('${sel} svg > g'); const write = el => '<' + el.tagName + [...el.attributes].map(a => ' ' + a.name + '="' + a.value + '"').sort().join('') + '>' + [...el.childNodes].map(n => n.nodeType === 1 ? write(n) : n.textContent).join('') + '</' + el.tagName + '>'; return g.getAttribute('transform') + '\\n' + [...g.children].map(write).join(''); })()`;

  /** Where two texts first differ, with a little of each. */
  const difference = (a: string, b: string): string => {
    let i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    return `at ${i}: ${JSON.stringify(a.slice(Math.max(0, i - 40), i + 60))} vs ${JSON.stringify(b.slice(Math.max(0, i - 40), i + 60))}`;
  };

  /**
   * Shows another sample (or, with no label, the text typed by `change`)
   * and waits until it is drawn: until the picture is not the one before
   * and nothing is busy. Waiting for the busy mark alone could read the
   * page before it was set.
   */
  async function showSample(
    label: string | null,
    change?: () => Promise<void>
  ) {
    await evaluate(`(() => { window.__shown = ${pictureOf(PLAY)}; })()`);
    if (label)
      await evaluate(
        `[...document.querySelectorAll('.chip')].find(c => c.textContent === ${JSON.stringify(label)}).click()`
      );
    await change?.();
    await need(
      `!document.querySelector('${PLAY}').hasAttribute('aria-busy') && ${pictureOf(PLAY)} !== window.__shown`
    );
    await need(`!document.querySelector('${PLAY}').hasAttribute('aria-busy')`);
  }

  // Load.
  console.log('\nloading');
  if (DEV) {
    // On its first visit Vite's dev server may find dependencies to
    // optimise and reload the page halfway; let that happen before
    // anything is checked.
    await browser.goto(ORIGIN);
    await need(
      `document.querySelectorAll('${PLAY} [data-drawsmith-kind="node"]').length > 0`
    );
    await Bun.sleep(1500);
    errors.length = 0;
  }
  await browser.goto(ORIGIN);
  const loaded = await until(
    `document.querySelectorAll('${PLAY} [data-drawsmith-kind="node"]').length > 0`
  );
  await evaluate('document.fonts.ready.then(() => true)');
  check('the first sample is drawn', loaded);
  const expected = await (async () => {
    const { fromMermaid } = await import('@drawsmith/core/mermaid');
    const text = readFileSync(
      join(HERE, '../../corpus/mermaid/flowchart/architecture.mmd'),
      'utf8'
    );
    const read = fromMermaid(text);
    return read.status === 'ok'
      ? read.doc.nodes.filter(n => !n.hidden).length
      : -1;
  })();
  const drawnNodes = await nodeCount(PLAY);
  check(
    'it has every node of the sample',
    drawnNodes === expected,
    `${drawnNodes} of ${expected}`
  );
  const workerLoaded = await evaluate<boolean>(
    "performance.getEntriesByType('resource').some(e => e.name.includes('elk-worker'))"
  );
  const mainThread = await evaluate<boolean>(
    "document.body.textContent.includes('ran on the main thread')"
  );
  check(
    'layout ran in a worker',
    workerLoaded && !mainThread,
    `worker file loaded: ${workerLoaded}, main-thread note: ${mainThread}`
  );
  // Every weight the drawing uses is loaded (a browser loads only those).
  const weights = await evaluate<
    { weight: string; loaded: boolean }[]
  >(`(() => {
    const used = new Set([...document.querySelectorAll('${PLAY} text')].map(t => getComputedStyle(t).fontWeight));
    return [...used].map(w => ({ weight: w, loaded: document.fonts.check(w + ' 15px Fustat') && [...document.fonts].some(f => f.family.replace(/"/g, '') === 'Fustat' && f.weight === w && f.status === 'loaded') }));
  })()`);
  check(
    'the diagram fonts are loaded',
    weights.length > 0 && weights.every(w => w.loaded),
    weights.map(w => `${w.weight}: ${w.loaded}`).join(', ')
  );
  const familyUsed = await evaluate<string>(
    `getComputedStyle(document.querySelector('${PLAY} text')).fontFamily`
  );
  check(
    'labels are drawn in Fustat',
    /^"?Fustat"?,/.test(familyUsed),
    familyUsed
  );
  const over = await overflowing(PLAY);
  check('no label overflows its node', over.length === 0, over.join('; '));
  const loadedPicture = await evaluate<string>(pictureOf(PLAY));

  // The first paint: the diagrams appear where they stay. Their first
  // render is a still picture fitted by its viewBox, and the viewport takes
  // over from it; every frame from the first with nodes is read after it
  // was drawn, and nothing may move within its svg, nor the svg change size.
  console.log('\nfirst paint');
  await browser.goto(`${ORIGIN}/?first-paint`);
  await need(
    'window.__firstPaint?.length > 0 && window.__firstPaint.at(-1).t >= 4000',
    WAIT_MS
  );
  const painted = await evaluate<
    {
      t: number;
      views: ({
        size: [number, number];
        places: Record<string, number[]>;
      } | null)[];
    }[]
  >('window.__firstPaint');
  const viewCount = Math.max(0, ...painted.map(f => f.views.length));
  const firstPaint: string[] = [];
  // The playground and the eight in the article.
  let paintedOk = viewCount === 9;
  for (let v = 0; v < viewCount; v++) {
    const seen = painted
      .map(f => ({ t: f.t, view: f.views[v] }))
      .filter(f => f.view);
    const start = seen[0];
    if (!start?.view) {
      paintedOk = false;
      firstPaint.push(`view ${v}: never drawn`);
      continue;
    }
    let moved = 0;
    let resized = 0;
    for (const f of seen) {
      const view = f.view as NonNullable<typeof f.view>;
      resized = Math.max(
        resized,
        Math.abs(view.size[0] - start.view.size[0]),
        Math.abs(view.size[1] - start.view.size[1])
      );
      for (const [id, p] of Object.entries(start.view.places)) {
        const q = view.places[id];
        if (!q) continue;
        moved = Math.max(moved, ...p.map((x, i) => Math.abs(x - (q[i] ?? x))));
      }
    }
    if (moved > 0.5 || resized > 0.5) paintedOk = false;
    firstPaint.push(
      `view ${v}: first drawn at ${start.t.toFixed(0)} ms, ${seen.length} frames after, nodes moved ${moved.toFixed(2)} px, svg resized ${resized.toFixed(2)} px`
    );
  }
  check(
    'the first paint of each diagram is where it stays: the viewport takes over without a jump',
    paintedOk,
    `${painted.length} frames read; ${firstPaint.join('; ')}`
  );

  // The page's fonts: the engine measures labels with its own font tables,
  // so nothing about the drawing may wait for or change with the page's
  // fonts. With every font file held back, the diagram is drawn before the
  // fonts arrive, and it is the same picture as with fonts, before and
  // after they load.
  if (!DEV) {
    console.log('\nfonts');
    server.delayFonts(4000);
    await browser.goto(`${ORIGIN}/?fonts-late`);
    await need(
      `document.querySelector('${PLAY}')?.dataset.drawsmithStatus === 'ok' && !document.querySelector('${PLAY}').hasAttribute('aria-busy')`
    );
    await settle();
    const early = await evaluate<{ picture: string; loaded: boolean }>(
      `({ picture: ${pictureOf(PLAY)}, loaded: [...document.fonts].some(f => f.family.replace(/"/g, '') === 'Fustat' && f.status === 'loaded') })`
    );
    await evaluate('document.fonts.ready.then(() => true)');
    await settle();
    const late = await evaluate<string>(pictureOf(PLAY));
    server.delayFonts(0);
    check(
      'the diagram is drawn before the page fonts arrive, and they change nothing',
      !early.loaded &&
        early.picture === loadedPicture &&
        late === loadedPicture,
      early.loaded
        ? 'the fonts had arrived before the drawing'
        : early.picture !== loadedPicture
          ? `before the fonts: ${difference(early.picture, loadedPicture)}`
          : late !== loadedPicture
            ? `after the fonts: ${difference(late, loadedPicture)}`
            : ''
    );
    await browser.goto(ORIGIN);
    await need(
      `document.querySelectorAll('${PLAY} [data-drawsmith-kind="node"]').length > 0`
    );
    await evaluate('document.fonts.ready.then(() => true)');
  }

  // Pan and zoom in the playground, which the host gives a height.
  console.log('\npan and zoom');
  const box = await rect(`${PLAY} svg`);
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  let a = await view(PLAY);
  const first = a;
  // Chrome reports a trackpad pinch as a wheel with Ctrl held, which its
  // protocol can make; Safari reports one as gesture events, which no
  // driver of WebKit can make from a trackpad. Without a pinch, the swipe
  // below is tried on a diagram zoomed by Ctrl and the wheel instead.
  if (browser.pinch) {
    await browser.pinch({ x: cx, y: cy }, 4);
    const pinched = await view(PLAY);
    check(
      'a pinch zooms the diagram',
      pinched.zoom > a.zoom * 1.8 && pinched.scrollY === a.scrollY,
      `zoom ${a.zoom.toFixed(3)} -> ${pinched.zoom.toFixed(3)}`
    );
  } else {
    checks.notDriven(
      'a pinch zooms the diagram',
      'Playwright makes no trackpad pinch; the Ctrl wheel and the gesture events below stand in'
    );
    for (let i = 0; i < 6; i++) await wheel(cx, cy, 0, -25, CTRL);
  }
  let b = await view(PLAY);
  await newGesture();
  a = b;
  await wheel(cx, cy, 40, 60);
  b = await view(PLAY);
  check(
    'a two-finger swipe pans the zoomed diagram',
    Math.abs(b.x - (a.x - 40)) < 0.5 &&
      Math.abs(b.y - (a.y - 60)) < 0.5 &&
      b.scrollY === a.scrollY,
    `dx ${(b.x - a.x).toFixed(1)}, dy ${(b.y - a.y).toFixed(1)}, page ${a.scrollY} -> ${b.scrollY}`
  );
  await shot('02-playground-zoomed');
  await evaluate(`document.querySelector('.zoom .fit').click()`);
  await Bun.sleep(300);
  const fitted = await view(PLAY);
  check(
    'the Fit button fits it again',
    Math.abs(fitted.zoom - first.zoom) < 0.01,
    `zoom ${fitted.zoom.toFixed(3)}`
  );

  // Ctrl with the wheel zooms about the pointer: a mouse wheel with Ctrl
  // held, and a trackpad pinch in Chrome and Firefox. Safari reports a
  // trackpad pinch as gesturestart, gesturechange and gestureend instead,
  // with the scale since the start, and the viewport reads those too. No
  // driver makes those from a trackpad, so the page makes them here: that
  // holds the viewport's handling of them, not Safari's delivery.
  console.log('\nwheel and pinch');
  const at = { x: box.x + box.width * 0.3, y: box.y + box.height * 0.4 };
  /** How far the content point under `at` moved on screen from one view
   *  to the next, in pixels. */
  const drift = (p: View, q: View): number => {
    const lx = at.x - box.x;
    const ly = at.y - box.y;
    const ux = (lx - p.x) / p.zoom;
    const uy = (ly - p.y) / p.zoom;
    return Math.hypot(ux * q.zoom + q.x - lx, uy * q.zoom + q.y - ly);
  };
  await newGesture();
  let v0 = await view(PLAY);
  for (let i = 0; i < 4; i++) await wheel(at.x, at.y, 0, -25, CTRL);
  let v1 = await view(PLAY);
  check(
    'Ctrl with the wheel zooms in about the pointer',
    v1.zoom > v0.zoom * 2 && drift(v0, v1) < 1 && v1.scrollY === v0.scrollY,
    `zoom ${v0.zoom.toFixed(3)} -> ${v1.zoom.toFixed(3)}, the point under the pointer moved ${drift(v0, v1).toFixed(2)} px`
  );
  await evaluate(`document.querySelector('.zoom .fit').click()`);
  await Bun.sleep(300);
  await newGesture();
  v0 = await view(PLAY);
  await evaluate(`(() => {
    const svg = document.querySelector('${PLAY} svg');
    const make = (type, scale) => {
      const e = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperties(e, {
        scale: { value: scale },
        clientX: { value: ${at.x} },
        clientY: { value: ${at.y} },
      });
      return e;
    };
    svg.dispatchEvent(make('gesturestart', 1));
    svg.dispatchEvent(make('gesturechange', 1.5));
    // Safari may send a wheel with Ctrl alongside; it must not count twice.
    svg.dispatchEvent(new WheelEvent('wheel', { deltaY: -25, ctrlKey: true, clientX: ${at.x}, clientY: ${at.y}, bubbles: true, cancelable: true }));
    svg.dispatchEvent(make('gesturechange', 2.5));
    svg.dispatchEvent(make('gestureend', 2.5));
  })()`);
  v1 = await view(PLAY);
  check(
    "Safari's pinch, as gesture events, zooms about the pointer and ignores a wheel mixed in",
    Math.abs(v1.zoom / v0.zoom - 2.5) < 0.01 && drift(v0, v1) < 1,
    `zoom ${v0.zoom.toFixed(3)} -> ${v1.zoom.toFixed(3)} (${(v1.zoom / v0.zoom).toFixed(3)} times), the point under the pointer moved ${drift(v0, v1).toFixed(2)} px`
  );
  await evaluate(`document.querySelector('.zoom .fit').click()`);
  await Bun.sleep(300);

  // Theme.
  console.log('\ntheme');
  const fillOf = `getComputedStyle(document.querySelector('${PLAY} [data-drawsmith-kind="background"] path')).fill + ' / ' + getComputedStyle(document.querySelector('${PLAY} [data-drawsmith-kind="node"] text')).fill`;
  await evaluate(
    `[...document.querySelectorAll('.segmented label')].find(l => l.textContent === 'Light').click()`
  );
  await settle();
  await shot('01-playground-light');
  const lightFill = await evaluate<string>(fillOf);
  await evaluate(`(() => {
    const g = document.querySelector('${PLAY} svg > g');
    g.dataset.probe = 'before';
    window.__items = g.innerHTML;
    window.__statusBefore = document.querySelector('[data-testid=status]').textContent;
  })()`);
  await evaluate(
    `[...document.querySelectorAll('.segmented label')].find(l => l.textContent === 'Dark').click()`
  );
  await settle();
  const darkFill = await evaluate<string>(fillOf);
  const same = await evaluate<boolean>(`(() => {
    const g = document.querySelector('${PLAY} svg > g');
    return g.dataset.probe === 'before' && g.innerHTML === window.__items &&
      document.querySelector('[data-testid=status]').textContent === window.__statusBefore;
  })()`);
  check(
    'dark changes the colours',
    lightFill !== darkFill,
    `${lightFill} -> ${darkFill}`
  );
  check('without a new layout', same);
  await shot('03-playground-dark');

  // Arabic and nested samples, in dark.
  for (const [name, id] of [
    ['04-arabic', 'Arabic and English'],
    ['05-nested', 'Nested subgraphs'],
    ['12-icons', 'Architecture with icons'],
  ] as const) {
    await showSample(id);
    await evaluate('document.fonts.ready.then(() => true)');
    const o = await overflowing(PLAY);
    check(`${id}: no label overflows its node`, o.length === 0, o.join('; '));
    if (name === '12-icons') {
      const glyphs = await evaluate<number>(
        `document.querySelectorAll('${PLAY} [data-drawsmith-kind="node"] .drawsmith-icon').length`
      );
      check(
        'every architecture service draws its icon',
        glyphs === 5,
        `${glyphs} of 5`
      );
    }
    await shot(name);
  }
  // A close look at Arabic labels, at the natural size.
  await showSample('Arabic and English');
  await evaluate(`document.querySelector('.zoom .percent').click()`);
  await Bun.sleep(300);
  await shot('06-arabic-actual-size', await rect(`${PLAY}`));
  await evaluate(
    `[...document.querySelectorAll('.segmented label')].find(l => l.textContent === 'Light').click()`
  );

  // Streaming: "Stream it" feeds the sample to the diagram a few characters
  // at a time, at 60 tokens a second, as a model's reply arrives. Every
  // node's place on screen is read every frame: nothing may jump between
  // two frames, and the picture at the end must be the one drawn from the
  // whole text at once.
  // The sequence and radial layouts are loaded on demand, each from a file
  // of its own, so every type is drawn once in the built page.
  console.log('\nevery diagram type');
  for (const label of ['Sequence: OAuth', 'Class', 'ER', 'State', 'Mind map']) {
    await showSample(label);
    const drawn = await evaluate<{ status: string; nodes: number }>(
      `({ status: document.querySelector('${PLAY}').dataset.drawsmithStatus, nodes: document.querySelectorAll('${PLAY} [data-drawsmith-kind="node"]').length })`
    );
    check(
      `${label}: drawn`,
      drawn.status === 'ok' && drawn.nodes > 0,
      `${drawn.status}, ${drawn.nodes} nodes`
    );
  }

  // Text fits: the engine measures every line with its own font tables,
  // and the browser sets the same line with the page's fonts. Each drawn
  // line may be no wider than the engine measured it, by more than a pixel
  // and a half at 100%, and a node's lines sit inside its shape. Long and
  // right-to-left labels, mixed scripts, digits and ligatures are where a
  // browser's text layout would show.
  console.log('\ntext fits');
  const LONG_AND_RTL = [
    'flowchart LR',
    '  a[A deliberately long label that wraps onto several lines inside its box, with WWW and mmm and iii]',
    '  b[تسجيل الدخول إلى الحساب ثم التحقق من الهوية برسالة نصية قصيرة]',
    '  c[Mixed: العربية and English in one label, with digits 2026 and ١٢٣]',
    '  d{هل البيانات صحيحة؟}',
    '  e([Office ligatures and kerning: affine, efficient, AVATAR, Wolf, Type])',
    '  a --> b --> c --> d',
    '  d -->|نعم، تابع إلى الخطوة التالية| e',
    '  d -->|No, go back and fix the long input| a',
  ].join('\n');
  for (const [name, chip] of [
    ['Arabic and English', 'Arabic and English'],
    ['Checkout flow', 'Checkout flow'],
    ['Sequence: OAuth', 'Sequence: OAuth'],
    ['long and right-to-left labels', null],
  ] as const) {
    await showSample(chip, chip ? undefined : () => type(LONG_AND_RTL));
    await evaluate(`document.querySelector('.zoom .percent').click()`);
    await Bun.sleep(400);
    await settle();
    const source = await evaluate<string>(
      "document.querySelector('textarea').value"
    );
    const measured = await measuredLines(source);
    const drawn = await evaluate<
      {
        key: string;
        text: string;
        width: number;
        zoom: number;
        outside: number;
      }[]
    >(`(() => {
      const g = document.querySelector('${PLAY} svg > g');
      const zoom = +/scale\\(([-\\d.e]+)\\)/.exec(g.getAttribute('transform'))[1];
      const out = [];
      const span = document.createElement('span');
      span.style.cssText = 'position: absolute; left: 0; top: 0; white-space: pre; visibility: hidden; unicode-bidi: plaintext';
      document.body.append(span);
      for (const t of g.querySelectorAll('text')) {
        const item = t.closest('[data-drawsmith-kind]');
        if (!item || !t.textContent) continue;
        const kind = item.getAttribute('data-drawsmith-kind');
        // How far the line's box reaches outside its node's shape, on
        // screen; zero inside.
        let outside = 0;
        const shape = kind === 'node' ? item.querySelector('.drawsmith-shape path') : null;
        if (shape) {
          const s = shape.getBoundingClientRect();
          const b = t.getBoundingClientRect();
          outside = Math.max(0, s.left - b.left, b.right - s.right, s.top - b.top, b.bottom - s.bottom);
        }
        // The width the browser sets the line at: the same text in the
        // same font, laid out as HTML. WebKit's SVG text metrics are no
        // use here, though it draws SVG text as it sets HTML: its
        // getComputedTextLength and getBBox give the advances before
        // kerning, and its glyph extents overlap where Arabic letters join.
        const style = getComputedStyle(t);
        span.style.fontFamily = style.fontFamily;
        span.style.fontSize = style.fontSize;
        span.style.fontWeight = style.fontWeight;
        span.style.fontStyle = style.fontStyle;
        span.style.letterSpacing = style.letterSpacing;
        span.textContent = t.textContent;
        const width = span.getBoundingClientRect().width;
        out.push({ key: kind + ':' + item.getAttribute('data-drawsmith-id'), text: t.textContent, width, zoom, outside });
      }
      span.remove();
      return out;
    })()`);
    let wider = 0;
    let narrower = 0;
    let outside = 0;
    const problems: string[] = [];
    for (const line of drawn) {
      const known = measured[line.key]?.find(m => m.text === line.text);
      if (!known) {
        problems.push(`${line.key} "${line.text}" was not measured`);
        continue;
      }
      // On screen, in pixels.
      const over = (line.width - known.width) * line.zoom;
      wider = Math.max(wider, over);
      narrower = Math.max(narrower, -over);
      outside = Math.max(outside, line.outside);
      if (over > 1.5)
        problems.push(
          `${line.key} "${line.text}" drawn ${over.toFixed(2)} px wider than measured`
        );
      if (line.outside > 1)
        problems.push(
          `${line.key} "${line.text}" reaches ${line.outside.toFixed(2)} px outside its node`
        );
    }
    check(
      `${name}: every line is drawn no wider than measured, inside its node`,
      drawn.length > 0 && problems.length === 0,
      `${drawn.length} lines; widest over ${wider.toFixed(2)} px, narrowest under ${narrower.toFixed(2)} px, furthest outside ${outside.toFixed(2)} px${problems.length ? `; ${problems.slice(0, 4).join('; ')}` : ''}`
    );
    if (!chip) await shot('16-long-and-rtl');
  }

  console.log('\nstreaming');
  interface Streamed {
    frames: number[];
    /** The largest move of a node between two frames, in pixels, and
     *  whose: the smaller of its move on screen and its move in the
     *  diagram at the view's zoom. */
    jump: number;
    at: string;
    /** The same on screen, the view following the bounds included. */
    screen: number;
    screenAt: string;
    drawn: number;
    animations: number;
  }
  /** Presses "Stream it" and reads every node's place every frame until
   *  the drawing has rested for two and a half seconds. */
  const STREAM = `new Promise(resolve => {
    const root = document.querySelector('${PLAY}');
    const button = document.querySelector('[data-testid=stream]');
    // A node's place is its top left corner. A box that grows round where
    // it was as text arrives (a fragment taking another message, maybe
    // further left) is drawn at once where it is and has not jumped.
    // Each place is read twice: on screen, and in the diagram (its
    // drawing's box carried by any glide on it) at the view's zoom, which
    // leaves out the view following the growing bounds.
    const places = () => {
      const out = new Map();
      const view = root.querySelector('svg > g');
      const zoom = view ? +(/scale(([-d.e]+))/.exec(view.getAttribute('transform') ?? '')?.[1] ?? 1) : 1;
      for (const g of root.querySelectorAll('[data-drawsmith-kind="node"]')) {
        const r = g.getBoundingClientRect();
        const bb = g.getBBox();
        const t = getComputedStyle(g).transform;
        const m = t && t !== 'none' ? new DOMMatrix(t) : new DOMMatrix();
        out.set(g.dataset.drawsmithId + ' ' + g.getAttribute('class'), [r.left, r.top, r.right, r.bottom, (bb.x * m.a + m.e) * zoom, (bb.y * m.d + m.f) * zoom]);
      }
      return out;
    };
    const frames = [];
    let last = 0;
    let before = places();
    let jump = 0;
    let at = '';
    let screen = 0;
    let screenAt = '';
    let quietSince = 0;
    let drawn = 0;
    // Animations running at once, at most: a glide is one per item.
    let animations = 0;
    const tick = now => {
      if (last) frames.push(now - last);
      last = now;
      const here = places();
      // A frame the browser dropped carries two frames' movement; count
      // the movement per sixtieth of a second.
      const per = Math.max(1, (frames.at(-1) ?? 16.7) / 16.7);
      const when = ' at frame ' + frames.length + ', ' + (frames.at(-1) ?? 0).toFixed(0) + ' ms after the one before';
      for (const [id, [x, y, x1, y1, cx, cy]] of here) {
        const p = before.get(id);
        if (!p) continue;
        if (x <= p[0] + 0.5 && y <= p[1] + 0.5 && x1 >= p[2] - 0.5 && y1 >= p[3] - 0.5 && (x1 - x > p[2] - p[0] + 0.5 || y1 - y > p[3] - p[1] + 0.5)) continue;
        const s = Math.hypot(x - p[0], y - p[1]) / per;
        if (s > screen) { screen = s; screenAt = id + when; }
        // A jump is a move both on screen and in the drawing: a node the
        // view keeps still has not jumped, nor has one carried only by
        // the view.
        const d = Math.min(s, Math.hypot(cx - p[4], cy - p[5]) / per);
        if (d > jump) { jump = d; at = id + when; }
      }
      drawn = Math.max(drawn, here.size);
      animations = Math.max(animations, document.getAnimations().length);
      before = here;
      const done = button.textContent === 'Stream it' && !root.hasAttribute('aria-busy');
      if (!done) quietSince = 0;
      else if (!quietSince) quietSince = now;
      // The last drawing's movement, and the view's, last under two
      // seconds.
      if (quietSince && now - quietSince > 2500) return resolve({ frames, jump, at, screen, screenAt, drawn, animations });
      requestAnimationFrame(tick);
    };
    button.click();
    requestAnimationFrame(tick);
  })`;
  const streamFrames: number[] = [];
  let streamAnimations = 0;
  for (const [id, label] of [
    ['architecture', 'Architecture'],
    ['checkout', 'Checkout flow'],
    ['payment', 'Sequence: payment'],
    ['json', 'A document as JSON'],
  ] as const) {
    await showSample(label);
    await evaluate(`document.querySelector('.zoom .fit').click()`);
    await Bun.sleep(500);
    await settle();
    const picture = pictureOf(PLAY);
    const whole = await evaluate<string>(picture);
    const run = await evaluate<Streamed>(STREAM);
    streamFrames.push(...run.frames);
    streamAnimations = Math.max(streamAnimations, run.animations);
    // A node that glides moves at most about 14 pixels a frame (see
    // transition.ts); twenty-four is a jump. The view following the
    // growing bounds on its spring moves everything on screen as well,
    // furthest at the far edge, and may hold still on screen what moved
    // in the drawing; the move on screen alone is reported.
    check(
      `${id}: no node jumps while it streams`,
      run.jump <= 24,
      `largest move between two frames ${run.jump.toFixed(1)} px (${run.at}); on screen, with the view following, ${run.screen.toFixed(1)} px (${run.screenAt}); ${run.frames.length} frames`
    );
    const after = await evaluate<string>(picture);
    check(
      `${id}: the streamed picture ends as the whole text drawn at once`,
      after === whole,
      after === whole ? '' : difference(after, whole)
    );
  }
  streamFrames.sort((x, y) => x - y);
  console.log(
    `     frames while streaming: median ${(streamFrames[Math.floor(streamFrames.length / 2)] ?? 0).toFixed(1)} ms, p95 ${(streamFrames[Math.ceil(streamFrames.length * 0.95) - 1] ?? 0).toFixed(1)} ms, worst ${(streamFrames.at(-1) ?? 0).toFixed(1)} ms over ${streamFrames.length} frames`
  );
  await shot('14-streamed');
  // The reading below for reduced motion counts animations; here, with
  // motion allowed, the same reading must see the glides.
  check(
    'with motion allowed, streamed nodes glide',
    streamAnimations > 0,
    `at most ${streamAnimations} animations running at once`
  );

  console.log('\nstreaming in place');
  interface InPlace {
    /** Moves of each node that moved while the text arrived. */
    moves: Record<string, number>;
    /** Each move's box before and after, by node. */
    trail: Record<string, string[]>;
    /** The longest of those moves, in canvas units, and whose. */
    farthest: number;
    farthestAt: string;
    /** Pairs of nodes that passed each other while the text arrived. */
    swaps: string[];
    /** The furthest a node went from where the text ended to where it
     *  rested, in canvas units: the fresh layout at the end. */
    settled: number;
    nodes: number;
    /** What it was still waiting for when it gave up, if it did. */
    stuck?: string;
  }
  /** Presses "Stream it" and reads every node's box every frame in the
   *  diagram's own units, until the drawing has rested for two
   *  and a half seconds. A move is a run of frames in which a node's box
   *  goes somewhere that does not hold where it was; a box that only grows
   *  (a fragment taking another message) has not moved. Gives up after
   *  a minute and a half, or when reading the page throws, and says what
   *  it was waiting for, so a stream that never rests fails its checks
   *  rather than holding the run. */
  const IN_PLACE = `new Promise(resolve => {
    const root = document.querySelector('${PLAY}');
    const button = document.querySelector('[data-testid=stream]');
    // A node's box in the diagram's own units: its drawing's box, carried
    // by the transform a glide animates on it. The view's own transform is
    // not in it, so following the growing bounds moves nothing.
    const boxes = () => {
      const out = new Map();
      for (const g of root.querySelectorAll('g.drawsmith-node[data-drawsmith-kind="node"]')) {
        const bb = g.getBBox();
        const t = getComputedStyle(g).transform;
        const m = t && t !== 'none' ? new DOMMatrix(t) : new DOMMatrix();
        out.set(g.dataset.drawsmithId, { x: bb.x * m.a + m.e, y: bb.y * m.d + m.f, w: bb.width * m.a, h: bb.height * m.d });
      }
      return out;
    };
    const E = 0.5;
    const holds = (o, p) => o.x <= p.x + E && o.y <= p.y + E && o.x + o.w >= p.x + p.w - E && o.y + o.h >= p.y + p.h - E;
    const side = (a, aw, b, bw) => a + aw <= b - E ? -1 : b + bw <= a - E ? 1 : 0;
    const moves = {};
    // Where each move began, as the box before and the box after it.
    const trail = {};
    const moving = new Set();
    const from = new Map();
    const order = new Map();
    const swaps = new Set();
    let farthest = 0;
    let farthestAt = '';
    let before = boxes();
    let atEnd = null;
    let ended = false;
    let quietSince = 0;
    let nodes = 0;
    let over = false;
    const finish = (here, stuck) => {
      if (over) return;
      over = true;
      let settled = 0;
      for (const [id, b] of here) {
        const p = atEnd?.get(id);
        if (p) settled = Math.max(settled, Math.abs(p.x - b.x) + Math.abs(p.y - b.y));
      }
      resolve({ moves, trail, farthest, farthestAt, swaps: [...swaps], settled, nodes, ...(stuck ? { stuck } : {}) });
    };
    setTimeout(() => finish(before, cleared ? 'the streamed drawing to rest for 2.5 s, which it had not done 90 s after Stream it was pressed (button says ' + JSON.stringify(button.textContent) + ', busy ' + root.hasAttribute('aria-busy') + ')' : 'the sample drawn before to be cleared when the stream began, which it had not been 90 s after Stream it was pressed'), 90000);
    const tick = now => {
      if (over) return;
      try { step(now); } catch (error) { finish(before, 'reading node places every frame, which threw: ' + error); }
    };
    // The sample drawn before is on screen until the emptied text clears
    // it; places are read from the first drawing of the stream on.
    let cleared = false;
    const step = now => {
      const here = boxes();
      if (!cleared) {
        cleared = here.size === 0;
        before = here;
        if (!cleared) return requestAnimationFrame(tick);
      }
      nodes = Math.max(nodes, here.size);
      const done = button.textContent === 'Stream it';
      if (done && !ended) { ended = true; atEnd = here; }
      if (!ended) {
        for (const [id, b] of here) {
          const p = before.get(id);
          if (!p) continue;
          const still = holds(b, p);
          if (!still && !moving.has(id)) {
            moving.add(id);
            from.set(id, p);
            moves[id] = (moves[id] ?? 0) + 1;
            const r = q => [q.x, q.y, q.w, q.h].map(v => Math.round(v)).join(' ');
            (trail[id] ??= []).push(r(p) + ' to ' + r(b));
          } else if (still && moving.has(id)) {
            moving.delete(id);
            const f = from.get(id);
            const d = Math.abs(p.x - f.x) + Math.abs(p.y - f.y);
            if (d > farthest) { farthest = d; farthestAt = id; }
          }
        }
        const ids = [...here.keys()];
        for (let i = 0; i < ids.length; i++)
          for (let j = i + 1; j < ids.length; j++) {
            const p = here.get(ids[i]);
            const q = here.get(ids[j]);
            for (const [axis, s] of [['x', side(p.x, p.w, q.x, q.w)], ['y', side(p.y, p.h, q.y, q.h)]]) {
              if (s === 0) continue;
              const key = ids[i] + ' ' + ids[j] + ' ' + axis;
              const was = order.get(key);
              if (was !== undefined && was !== s) swaps.add(key);
              order.set(key, s);
            }
          }
      }
      before = here;
      const resting = done && !root.hasAttribute('aria-busy');
      if (!resting) quietSince = 0;
      else if (!quietSince) quietSince = now;
      if (quietSince && now - quietSince > 2500) return finish(here);
      requestAnimationFrame(tick);
    };
    button.click();
    requestAnimationFrame(tick);
  })`;
  // How far a node may go in one move while the text arrives, in canvas
  // units. A lifeline moves aside only by what a message label needs
  // beyond the room it was given and the gaps after it could give back,
  // a little in these samples; a mind map node moves only to clear a
  // taller first child, part of a row.
  // The block before ends on the payment sample, so the mind map goes
  // first: showing a sample waits for the picture to change.
  for (const [id, label, reach] of [
    ['launch', 'Mind map', 24],
    ['payment', 'Sequence: payment', 48],
  ] as const) {
    await showSample(label);
    await evaluate(`document.querySelector('.zoom .fit').click()`);
    await Bun.sleep(500);
    await settle();
    const picture = pictureOf(PLAY);
    const whole = await evaluate<string>(picture);
    const run = await evaluate<InPlace>(IN_PLACE);
    check(
      `${id}: streams and comes to rest`,
      run.stuck === undefined && run.nodes > 0,
      run.stuck ? `gave up waiting for ${run.stuck}` : `${run.nodes} nodes`
    );
    if (run.stuck !== undefined) continue;
    const twice = Object.entries(run.moves).filter(([, n]) => n > 1);
    const moved = Object.keys(run.moves).length;
    check(
      `${id}: no drawn node moves more than once while it streams`,
      twice.length === 0,
      `${moved} of ${run.nodes} nodes moved${twice.length ? `; more than once: ${twice.map(([n, k]) => `${n} x${k} (${run.trail[n]?.slice(0, 8).join('; ')})`).join(', ')}` : ''}`
    );
    check(
      `${id}: no drawn node moves further than ${reach} while it streams`,
      run.farthest <= reach,
      `farthest ${run.farthest.toFixed(1)}${run.farthestAt ? ` (${run.farthestAt})` : ''}; to the fresh layout at the end ${run.settled.toFixed(1)}`
    );
    check(
      `${id}: no two drawn nodes pass each other while it streams`,
      run.swaps.length === 0,
      run.swaps.slice(0, 6).join(', ')
    );
    const after = await evaluate<string>(picture);
    check(
      `${id}: the streamed picture ends as the whole text drawn at once`,
      after === whole,
      after === whole ? '' : difference(after, whole)
    );
  }

  // A reader who prefers reduced motion sees nothing glide: no animation
  // runs while a sample streams, and a zoom key lands in one frame.
  console.log('\nreduced motion');
  await browser.emulateMedia({ reducedMotion: 'reduce' });
  await showSample('Architecture');
  await evaluate(`document.querySelector('.zoom .fit').click()`);
  await Bun.sleep(500);
  await settle();
  const still = await evaluate<Streamed>(STREAM);
  check(
    'with reduced motion, nothing glides while a sample streams',
    still.animations === 0 && still.drawn > 0,
    `at most ${still.animations} animations running at once over ${still.frames.length} frames`
  );
  await evaluate(
    `document.querySelector('${PLAY} [data-drawsmith-focus][tabindex="0"]').focus()`
  );
  const zoomKey: Key = { key: '+', code: 'Equal', keyCode: 187 };
  const transformNow = `document.querySelector('${PLAY} svg > g').getAttribute('transform')`;
  const before0 = await evaluate<string>(transformNow);
  await browser.key('down', zoomKey);
  await browser.key('up', zoomKey);
  await settle();
  const next = await evaluate<string>(transformNow);
  await Bun.sleep(400);
  const rested = await evaluate<string>(transformNow);
  check(
    'with reduced motion, a zoom key lands in one frame',
    next !== before0 && next === rested,
    `${before0} -> ${next} -> ${rested}`
  );
  await browser.emulateMedia({ reducedMotion: null });

  // Bad input.
  console.log('\nbad input');
  await type('this is not a diagram {{{ ]]] -->');
  const notMermaid = await until(
    `document.querySelector('${PLAY}').textContent.includes('No Mermaid diagram found')`
  );
  check('text with no diagram shows a state', notMermaid);
  await type('gantt\n  title Plan');
  const unsupported = await until(
    `document.querySelector('${PLAY}').textContent.includes("Gantt charts can't be drawn here yet")`
  );
  check('an unsupported type shows its state', unsupported);
  await shot('07-unsupported');
  await type('flowchart TD\n  a[Start --> b{{');
  // Wait for the drawing the text starts, then for it to end: read at
  // once, the page may not have taken the text in yet.
  await need(
    `document.querySelector('${PLAY}').hasAttribute('aria-busy') || document.querySelector('${PLAY}').dataset.drawsmithStatus !== 'unsupported'`
  );
  await need(`!document.querySelector('${PLAY}').hasAttribute('aria-busy')`);
  const status = await evaluate<string>(
    `document.querySelector('${PLAY}').dataset.drawsmithStatus`
  );
  check(
    'a broken flowchart does not crash',
    ['ok', 'empty', 'error'].includes(status),
    status
  );
  await type('');
  check(
    'empty text shows a state',
    await until(
      `document.querySelector('${PLAY}').textContent.includes('Nothing to draw yet')`
    )
  );

  // Time from text to picture. The page is reloaded first, so each size is
  // timed with the layout worker already warm, as a reader typing would see.
  console.log('\ntiming');
  for (const n of [20, 200]) {
    const times: number[] = [];
    for (let run = 0; run < 5; run++) {
      const text = flowchart(n, run);
      const ms = await evaluate<number>(`new Promise(resolve => {
        const t = document.querySelector('textarea');
        const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
        const start = performance.now();
        set.call(t, ${JSON.stringify(text)});
        t.dispatchEvent(new Event('input', { bubbles: true }));
        const tick = () => {
          const root = document.querySelector('${PLAY}');
          const first = root.querySelector('[data-drawsmith-kind="node"][data-drawsmith-id="n0"]');
          if (first && first.textContent === 'Run ${run}' && root.querySelectorAll('[data-drawsmith-kind="node"]').length === ${n})
            requestAnimationFrame(() => resolve(performance.now() - start));
          else requestAnimationFrame(tick);
        };
        tick();
      })`);
      times.push(ms);
    }
    times.sort((x, y) => x - y);
    console.log(
      `     ${n} nodes: ${times.map(t => `${Math.round(t)} ms`).join(', ')} (median ${Math.round(times[2] ?? 0)} ms)`
    );
    if (n === 200) {
      // Fitted, 200 nodes are too small for their labels to be drawn;
      // drawn anyway, at this size, they still fit.
      const far = await evaluate<string | null>(
        `document.querySelector('${PLAY} svg').getAttribute('data-drawsmith-far')`
      );
      await evaluate(
        `document.querySelector('${PLAY} svg').removeAttribute('data-drawsmith-far')`
      );
      const o = await overflowing(PLAY);
      if (far)
        await evaluate(
          `document.querySelector('${PLAY} svg').setAttribute('data-drawsmith-far', '${far}')`
        );
      check(
        '200 nodes: no label overflows',
        o.length === 0,
        o.slice(0, 3).join('; ')
      );
      await shot('08-200-nodes');
    }
  }

  // Typing into a diagram: a key every 40 ms renames the first node. Each
  // key cancels the layout before it, so what matters is how soon the last
  // one is drawn once typing stops, and that nothing older is ever shown
  // after something newer. The label is read every frame.
  for (const n of [20, 200]) {
    const typed = await evaluate<{
      settle: number;
      shown: string[];
    }>(`new Promise(async resolve => {
      const t = document.querySelector('textarea');
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      const base = ${JSON.stringify(flowchart(n, 0))};
      // A long name wraps onto two lines; join them back with a space.
      const label = () => {
        const first = document.querySelector('${PLAY} [data-drawsmith-id="n0"]');
        return first ? [...first.querySelectorAll('text')].map(x => x.textContent).join(' ') : '';
      };
      const shown = [];
      let done = false;
      let stoppedAt = 0;
      // Named per size, so the previous size's last name does not count.
      let name = 'Typed ${n} ';
      const watch = () => {
        const now = label();
        if (shown.at(-1) !== now) shown.push(now);
        if (stoppedAt && now === name) {
          resolve({ settle: performance.now() - stoppedAt, shown });
          return;
        }
        if (stoppedAt && performance.now() - stoppedAt > 10000) {
          resolve({ settle: -1, shown });
          return;
        }
        requestAnimationFrame(watch);
      };
      requestAnimationFrame(watch);
      for (let i = 0; i < 12; i++) {
        name += 'abcdefghijkl'[i];
        set.call(t, base.replace('n0[Run 0]', 'n0[' + name + ']'));
        t.dispatchEvent(new Event('input', { bubbles: true }));
        await new Promise(r => setTimeout(r, 40));
      }
      stoppedAt = performance.now();
    })`);
    const typedOnly = typed.shown.filter(s => s.startsWith(`Typed ${n} `));
    const order = typedOnly.every(
      (s, i) => i === 0 || s.length >= (typedOnly[i - 1]?.length ?? 0)
    );
    check(
      `typing into ${n} nodes: the last key is drawn`,
      typed.settle >= 0,
      `${Math.round(typed.settle)} ms after typing stopped; ${typedOnly.length} of 12 keys drawn on the way`
    );
    // The picture keeps up: a layout in flight is finished and shown rather
    // than restarted on every key. Half the keys is a loose bound; on the
    // machine this was written on every key is drawn.
    check(
      `typing into ${n} nodes draws at least 6 of the 12 keys on the way`,
      typedOnly.length >= 6,
      `${typedOnly.length} drawn`
    );
    check(
      `typing into ${n} nodes never shows an older drawing after a newer one`,
      order,
      typedOnly.join(' | ')
    );
  }

  // A large diagram: 2,000 services, laid out in the worker. At 100% only
  // what is near the view is kept in the page, and a pan holds 60 frames a
  // second: each frame's work within the frame bar, and no more than one
  // frame in twenty dropped at the display's rate. scripts/bench.ts
  // measures it more closely.
  console.log('\nlarge diagram');
  await evaluate(
    `[...document.querySelectorAll('.chip')].find(c => c.textContent === 'Large: 2,000 services').click()`
  );
  const largeDrawn = await until(
    `document.querySelector('${PLAY}').dataset.drawsmithStatus === 'ok' && !document.querySelector('${PLAY}').hasAttribute('aria-busy') && !!document.querySelector('${PLAY} [data-drawsmith-id="web_bff"]')`,
    120_000
  );
  check('the large sample is drawn', largeDrawn);
  if (largeDrawn) {
    await settle();
    // The 1 key on a focused node shows it at 100%, with its neighbours
    // round it (the middle of a diagram this size may be empty).
    await evaluate(
      `document.querySelector('${PLAY} [data-drawsmith-focus][tabindex="0"]').focus()`
    );
    for (const type of ['down', 'up'] as const)
      await browser.key(type, { key: '1', code: 'Digit1', keyCode: 49 });
    await Bun.sleep(600);
    await settle();
    const nearNodes = await nodeCount(PLAY);
    check(
      'at 100%, only the nodes near the view are drawn',
      nearNodes > 0 && nearNodes < 500,
      `${nearNodes} of 2000`
    );
    // The work of each frame (from its start until the page is ready for
    // the next task) is held to the frame bar, and the gaps between frames
    // to the display's own rate, measured first: a browser driven at 30
    // frames a second has 33 ms between frames however quick each is.
    const pace = createPace(evaluate);
    await pace.sample(30);
    const interval = await frameInterval(evaluate);
    let gaps: number[] = [];
    const pan = await holdFrames(pace, async () => {
      const run = await evaluate<{
        gaps: number[];
        busy: number[];
      }>(`new Promise(resolve => {
        const svg = document.querySelector('${PLAY} svg');
        const r = svg.getBoundingClientRect();
        const gaps = [];
        const busy = [];
        let last = 0;
        let i = 0;
        const tick = now => {
          if (last) gaps.push(now - last);
          last = now;
          if (i >= 240) return resolve({ gaps, busy });
          // From the start of the frame's first callback (see timing.ts).
          const start = window.__frameStart || performance.now();
          const ch = new MessageChannel();
          ch.port1.onmessage = () => busy.push(performance.now() - start);
          ch.port2.postMessage(0);
          // Asked for before the wheel, so the next frame runs this first
          // and the view's own work in that frame is timed with it.
          requestAnimationFrame(tick);
          // Round a circle, back to where it started.
          const t = (i++ / 240) * 2 * Math.PI;
          svg.dispatchEvent(new WheelEvent('wheel', {
            deltaX: Math.cos(t) * 30, deltaY: Math.sin(t) * 30,
            clientX: r.left + r.width / 2, clientY: r.top + r.height / 2,
            bubbles: true, cancelable: true,
          }));
        };
        requestAnimationFrame(tick);
      })`);
      gaps = run.gaps;
      // At most one frame in twenty dropped, at the display's rate.
      return {
        busy: run.busy,
        timely:
          percentile(gaps, 50) <= interval * 1.05 &&
          percentile(gaps, 95) <= interval * 2.05,
        intervals: gaps,
      };
    });
    check(
      'panning 2,000 nodes at 100% holds 60 frames a second',
      pan.ok,
      `work ${pan.detail}; gaps between frames median ${percentile(gaps, 50).toFixed(1)} ms, p95 ${percentile(gaps, 95).toFixed(1)} ms at a display interval of ${interval.toFixed(1)} ms`,
      { timing: true, starved: pan.starved }
    );
    await shot('13-large-at-100');

    // Marks: a hundred of the nodes in view marked, changed ten times a
    // second from outside React. No element is added or removed, only the
    // mark is written on the items whose mark changed, every frame stays
    // under the bar, and from far away a marked node is drawn alone over
    // the merged drawing.
    console.log('\nmarks');
    type MarkRun = {
      busy: number[];
      writes: number;
      changes: number;
      childList: number;
      other: number;
      marked: number;
      drawn: number;
    };
    let markRun: MarkRun | null = null;
    const markFrames = await holdFrames(pace, async () => {
      markRun = await evaluate<MarkRun>(`new Promise(done => {
        const svg = document.querySelector('${PLAY} svg');
        // The nodes drawn now, then others of the diagram, a hundred in all:
        // those culled out of the page are marked too, and draw nothing.
        const drawn = [...new Set(Array.from(svg.querySelectorAll('[data-drawsmith-kind="node"]'), g => g.dataset.drawsmithId))];
        const ids = [...new Set([...drawn, ...window.viewPage.doc.nodes.map(n => n.id)])].slice(0, 100);
        const marks = window.viewPage.marks;
        const words = ['waiting', 'running', 'done', 'failed'];
        const out = { busy: [], writes: 0, changes: 0, childList: 0, other: 0, marked: 0, drawn: 0 };
        out.drawn = drawn.length;
        const watch = new MutationObserver(records => {
          for (const m of records)
            if (m.type === 'childList') out.childList++;
            else if (m.attributeName === 'data-drawsmith-mark') out.writes++;
            else out.other++;
        });
        watch.observe(svg, { subtree: true, childList: true, attributes: true });
        let frame = 0;
        const tick = () => {
          frame++;
          if (frame % 6 === 0) {
            const start = window.__frameStart || performance.now();
            const next = {};
            ids.forEach((id, i) => { next[id] = words[(i + out.changes) % words.length]; });
            marks.set(next);
            out.changes++;
            const ch = new MessageChannel();
            ch.port1.onmessage = () => out.busy.push(performance.now() - start);
            ch.port2.postMessage(0);
          }
          if (out.changes < 20) requestAnimationFrame(tick);
          else {
            watch.takeRecords();
            watch.disconnect();
            out.marked = svg.querySelectorAll('[data-drawsmith-mark]').length;
            marks.set({});
            done(out);
          }
        };
        requestAnimationFrame(tick);
      })`);
      return { busy: (markRun as MarkRun).busy, ok: true };
    });
    const mr = markRun as MarkRun | null;
    console.log(
      `     ${mr?.changes} changes of 100 marks: ${mr?.writes} attribute writes, ${mr?.childList} elements added or removed, ${mr?.other} other attributes`
    );
    check(
      'changing a hundred marks ten times a second writes only the marks that changed',
      mr !== null &&
        mr.drawn > 0 &&
        mr.marked === Math.min(mr.drawn, 100) &&
        mr.childList === 0 &&
        mr.other === 0 &&
        mr.writes > 0 &&
        mr.writes <= mr.changes * Math.min(mr.drawn, 100),
      JSON.stringify({ ...mr, busy: undefined })
    );
    check(
      'and holds 60 frames a second at 2,000 nodes',
      markFrames.ok,
      markFrames.detail,
      { timing: markFrames.rest, starved: markFrames.starved }
    );
    // From far away: zoom out with the wheel until the nodes are merged.
    const lone = await evaluate<string>(
      `document.querySelector('${PLAY} svg [data-drawsmith-kind="node"]:not([tabindex="0"])').dataset.drawsmithId`
    );
    await evaluate(`window.viewPage.marks.set({ '${lone}': 'running' })`);
    await evaluate(`new Promise(done => {
      const svg = document.querySelector('${PLAY} svg');
      const r = svg.getBoundingClientRect();
      let i = 0;
      const step = () => {
        if (svg.getAttribute('data-drawsmith-far') === '2' || i++ > 200) return done();
        svg.dispatchEvent(new WheelEvent('wheel', {
          deltaY: 20, ctrlKey: true,
          clientX: r.left + r.width / 2, clientY: r.top + r.height / 2,
          bubbles: true, cancelable: true,
        }));
        requestAnimationFrame(step);
      };
      step();
    })`);
    await settle();
    const far = await evaluate<{
      level: string;
      marked: string;
      plain: string;
    }>(`(() => {
      const svg = document.querySelector('${PLAY} svg');
      const shown = g => g ? getComputedStyle(g).display : 'absent';
      return {
        level: svg.getAttribute('data-drawsmith-far') ?? '0',
        marked: shown(svg.querySelector('[data-drawsmith-id="${lone}"][data-drawsmith-kind="node"]')),
        plain: shown(svg.querySelector('[data-drawsmith-kind="node"]:not([data-drawsmith-mark]):not([tabindex="0"])')),
      };
    })()`);
    check(
      'merged from far away, a marked node is still drawn alone with its mark',
      far.level === '2' &&
        far.marked !== 'none' &&
        far.marked !== 'absent' &&
        far.plain === 'none',
      JSON.stringify(far)
    );
    await shot('13b-marked-far');
    await evaluate('window.viewPage.marks.set({})');
    // Seen from far away the diagram draws less (see far.ts in the React
    // package): labels go below 2.5 px on screen, and below 5 px nodes are
    // merged with the edge lines into a few paths, only the node in the
    // tab order kept as an element. The services' labels are 14.5 units
    // and their nodes 56 tall, so labels go at a zoom of about 0.17 and
    // nodes merge at about 0.09, each with 8% of slack either way.
    console.log('\nlarge diagram from far away');
    const TEXT_AT = FAR_TEXT_PX / 14.5;
    const BLOCK_AT = FAR_BLOCK_PX / 56;
    const level = () =>
      evaluate<string>(
        `document.querySelector('${PLAY} svg').getAttribute('data-drawsmith-far') ?? '0'`
      );
    /** Zooms about the middle of the view with the wheel, a step a frame,
     *  until the zoom is `z`, passing through every zoom between. */
    const zoomAbout = (z: number) =>
      evaluate(`new Promise(done => {
        const svg = document.querySelector('${PLAY} svg');
        const g = svg.querySelector(':scope > g');
        const r = svg.getBoundingClientRect();
        const step = () => {
          const now = +/scale\\(([-\\d.e]+)\\)/.exec(g.getAttribute('transform'))[1];
          const k = ${z} / now;
          if (Math.abs(k - 1) < 1e-9) return done();
          svg.dispatchEvent(new WheelEvent('wheel', {
            deltaY: Math.max(-20, Math.min(20, -Math.log(k) * 100)), ctrlKey: true,
            clientX: r.left + r.width / 2, clientY: r.top + r.height / 2,
            bubbles: true, cancelable: true,
          }));
          requestAnimationFrame(step);
        };
        step();
      })`);
    await zoomAbout(0.5);
    await settle();
    /** What is shown in the view: each item on screen and drawn, with
     *  whether its text is, and the level. */
    const shown = () =>
      evaluate<string>(`(() => {
        const svg = document.querySelector('${PLAY} svg');
        const v = svg.getBoundingClientRect();
        const out = [];
        for (const g of svg.querySelectorAll('[data-drawsmith-kind]')) {
          if (getComputedStyle(g).display === 'none') continue;
          const r = g.getBoundingClientRect();
          if (r.right < v.left || r.left > v.right || r.bottom < v.top || r.top > v.bottom) continue;
          const text = [...g.querySelectorAll('text')].some(t => getComputedStyle(t).display !== 'none');
          out.push(g.getAttribute('class') + ':' + g.dataset.drawsmithId + (text ? ':text' : ''));
        }
        const far = svg.querySelector('.drawsmith-far');
        const merged = far && getComputedStyle(far).display !== 'none';
        return (svg.getAttribute('data-drawsmith-far') ?? '0') + (merged ? ' merged' : '') + '\\n' + out.sort().join('\\n');
      })()`);
    // Zooming out past every threshold and back gives the same picture,
    // and no frame on the way is long: the merged drawing is made ahead,
    // between frames, and a change of level only flips the stylesheet.
    await zoomAbout(0.5);
    await settle();
    const before = await shown();
    const sweep = await holdFrames(
      pace,
      async () => {
        const run = await evaluate<{
          busy: number[];
          levels: string[];
        }>(`new Promise(resolve => {
          const svg = document.querySelector('${PLAY} svg');
          const r = svg.getBoundingClientRect();
          const busy = [];
          const levels = [];
          let i = 0;
          const tick = () => {
            if (i >= 180) return resolve({ busy, levels });
            const start = window.__frameStart || performance.now();
            const ch = new MessageChannel();
            ch.port1.onmessage = () => {
              busy.push(performance.now() - start);
              levels.push(svg.getAttribute('data-drawsmith-far') ?? '0');
            };
            ch.port2.postMessage(0);
            requestAnimationFrame(tick);
            // 50% to 1% in 90 frames, and back.
            svg.dispatchEvent(new WheelEvent('wheel', {
              deltaY: (i++ < 90 ? 1 : -1) * ${(Math.log(50) / 90) * 100}, ctrlKey: true,
              clientX: r.left + r.width / 2, clientY: r.top + r.height / 2,
              bubbles: true, cancelable: true,
            }));
          };
          requestAnimationFrame(tick);
        })`);
        await zoomAbout(0.5);
        await settle();
        return {
          busy: run.busy,
          ok: ['0', '1', '2'].every(l => run.levels.includes(l)),
        };
      },
      { at: 100 }
    );
    const after = await shown();
    check(
      'a zoom out past every threshold and back gives the same picture',
      after === before,
      after === before
        ? `${before.split('\n').length - 1} items in view`
        : difference(before, after)
    );
    check(
      'zooming from 50% to 1% and back crosses every level with no long frame (longest at or under 16.7 ms)',
      sweep.ok,
      sweep.detail.replace('p100', 'longest'),
      { timing: true, starved: sweep.starved }
    );

    const stops: [number, string][] = [
      [TEXT_AT * (1 - FAR_SLACK) * 1.03, '0'],
      [TEXT_AT * (1 - FAR_SLACK) * 0.97, '1'],
      [BLOCK_AT * (1 - FAR_SLACK) * 1.03, '1'],
      [BLOCK_AT * (1 - FAR_SLACK) * 0.97, '2'],
      [BLOCK_AT * (1 + FAR_SLACK) * 0.97, '2'],
      [BLOCK_AT * (1 + FAR_SLACK) * 1.03, '1'],
      [TEXT_AT * (1 + FAR_SLACK) * 0.97, '1'],
      [TEXT_AT * (1 + FAR_SLACK) * 1.03, '0'],
    ];
    const levels: string[] = [];
    for (const [z] of stops) {
      await zoomAbout(z);
      await settle();
      levels.push(await level());
    }
    check(
      'zooming out and back in, the level changes where the thresholds and their slack say',
      levels.join(' ') === stops.map(([, l]) => l).join(' '),
      stops.map(([z], i) => `${z.toFixed(4)}: ${levels[i]}`).join(', ')
    );

    // Fit shows all of it, at a zoom far below the usual lowest: merged.
    await evaluate(`document.querySelector('.zoom .fit').click()`);
    await Bun.sleep(600);
    await settle();
    const fit = await view(PLAY);
    const merged = await evaluate<{
      level: string | null;
      nodes: number;
      elements: number;
      alone: number;
      where: string;
    }>(`(() => {
      const svg = document.querySelector('${PLAY} svg');
      let nodes = 0;
      for (const p of svg.querySelectorAll('.drawsmith-far [data-drawsmith-part="node"] path'))
        if (p.getAttribute('fill') !== 'none') nodes += (p.getAttribute('d').match(/M/g) || []).length;
      const alone = [...svg.querySelectorAll('[data-drawsmith-kind]')].filter(g => getComputedStyle(g).display !== 'none').length;
      // Items kept in the page but not shown cost nothing to draw.
      const shown = [...svg.querySelectorAll('*')].filter(e => {
        const item = e.closest('[data-drawsmith-kind]');
        return !item || getComputedStyle(item).display !== 'none';
      });
      const where = {};
      for (const c of svg.querySelector('.drawsmith-far')?.children ?? []) {
        const k = (c.getAttribute('class') || '') + (c.dataset.drawsmithPart ? ':' + c.dataset.drawsmithPart : '') + (c.getAttribute('transform') ? ':moved' : '');
        where[k] = (where[k] || 0) + 1;
      }
      return { level: svg.getAttribute('data-drawsmith-far'), nodes, elements: shown.length, alone, where: JSON.stringify(where) };
    })()`);
    check(
      'Fit shows all 2,000 services, merged into under 1,500 elements',
      merged.level === '2' &&
        merged.nodes >= 2000 &&
        merged.elements < 1500 &&
        fit.zoom < 0.1,
      `level ${merged.level}, ${merged.nodes} node outlines in ${merged.elements} elements shown at zoom ${fit.zoom.toFixed(4)}, ${merged.alone} items drawn alone; ${merged.where}`
    );
    await shot('15-large-fitted');

    // The keyboard still walks the nodes: the one with focus is drawn as
    // itself over the merged drawing, with its ring.
    await evaluate(
      `document.querySelector('${PLAY} [data-drawsmith-focus][tabindex="0"]').focus()`
    );
    const farWalk: string[] = [];
    let farShown = true;
    for (let i = 0; i < 4; i++) {
      await browser.key('down', {
        key: 'ArrowDown',
        code: 'ArrowDown',
        keyCode: 40,
      });
      await browser.key('up', {
        key: 'ArrowDown',
        code: 'ArrowDown',
        keyCode: 40,
      });
      await settle();
      const at = await evaluate<{ id: string | null; shown: boolean }>(`(() => {
        const el = document.activeElement;
        const item = el?.closest('[data-drawsmith-kind="node"]');
        return { id: el?.getAttribute('data-drawsmith-focus') ?? null, shown: !!item && getComputedStyle(item).display !== 'none' && item.getBoundingClientRect().width > 0 && !!document.querySelector('${PLAY} .drawsmith-focus-ring') };
      })()`);
      farWalk.push(at.id ?? '-');
      farShown &&= at.shown;
    }
    check(
      'at the far level the keyboard walks the nodes, each shown as itself with its ring',
      farShown &&
        (await level()) === '2' &&
        new Set(farWalk).size === 4 &&
        !farWalk.includes('-'),
      farWalk.join(' ')
    );
    await evaluate('document.activeElement?.blur()');

    // Panning and zooming the whole diagram, fitted, at 60 frames a second.
    for (const kind of ['pan', 'zoom'] as const) {
      const held = await holdFrames(pace, async () => {
        const busy = await evaluate<number[]>(`new Promise(resolve => {
          const svg = document.querySelector('${PLAY} svg');
          const r = svg.getBoundingClientRect();
          const busy = [];
          let i = 0;
          const tick = () => {
            if (i >= 180) return resolve(busy.slice(2));
            const start = window.__frameStart || performance.now();
            const ch = new MessageChannel();
            ch.port1.onmessage = () => busy.push(performance.now() - start);
            ch.port2.postMessage(0);
            requestAnimationFrame(tick);
            const t = (i / 180) * 2 * Math.PI;
            const k = i++;
            // Round a circle, or in and back out (fitted is the lowest zoom).
            svg.dispatchEvent(new WheelEvent('wheel', ${
              kind === 'pan'
                ? '{ deltaX: Math.cos(t) * 30, deltaY: Math.sin(t) * 30'
                : '{ deltaY: k < 90 ? -6 : 6, ctrlKey: true'
            },
              clientX: r.left + r.width / 2, clientY: r.top + r.height / 2,
              bubbles: true, cancelable: true,
            }));
          };
          requestAnimationFrame(tick);
        })`);
        return { busy };
      });
      check(
        `${kind === 'pan' ? 'panning' : 'zooming'} all 2,000 services, fitted, holds 60 frames a second`,
        held.ok,
        held.detail,
        { timing: true, starved: held.starved }
      );
    }
  }

  // The article: the page scrolls over fitted diagrams.
  console.log('\narticle');
  const ART = '.article .drawsmith-view';
  const count = await evaluate<number>(
    `document.querySelectorAll('${ART}').length`
  );
  await need(
    `[...document.querySelectorAll('${ART}')].every(d => d.dataset.drawsmithStatus === 'ok')`
  );
  check('eight diagrams sit in the article', count === 8, String(count));
  await evaluate(
    `document.querySelectorAll('${ART}')[1].scrollIntoView({ block: 'center' })`
  );
  await newGesture();
  const sel = `document.querySelectorAll('${ART}')[1]`;
  const r2 = await evaluate<{
    x: number;
    y: number;
    width: number;
    height: number;
  }>(
    `(() => { const r = ${sel}.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`
  );
  const before = await evaluate<{ t: string | null; y: number }>(
    `({ t: ${sel}.querySelector('svg > g').getAttribute('transform'), y: window.scrollY })`
  );
  await wheel(
    r2.x + r2.width / 2,
    Math.max(10, Math.min(880, r2.y + r2.height / 2)),
    0,
    120
  );
  await settle();
  await Bun.sleep(100);
  const after = await evaluate<{ t: string | null; y: number }>(
    `({ t: ${sel}.querySelector('svg > g').getAttribute('transform'), y: window.scrollY })`
  );
  check(
    'a swipe over a fitted diagram scrolls the page',
    after.y > before.y + 50 && after.t === before.t,
    `page ${before.y} -> ${after.y}, box ${Math.round(r2.height)} px high`
  );
  await evaluate(
    `document.querySelectorAll('${ART}')[0].scrollIntoView({ block: 'start' })`
  );
  await evaluate('window.scrollBy(0, -80)');
  await shot('09-article');

  // A diagram hidden while its box has no size (a closed tab) and shown
  // again fits itself to the box it gets.
  const hidden = await evaluate<{
    before: number;
    after: number;
    height: number;
  }>(`(async () => {
    const d = document.querySelectorAll('${ART}')[0];
    const zoom = () => +/scale\\(([-\\d.e]+)\\)/.exec(d.querySelector('svg > g').getAttribute('transform'))[1];
    const frames = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const before = zoom();
    d.style.display = 'none';
    await frames();
    d.style.width = '300px';
    d.style.display = '';
    await frames();
    await frames();
    const after = zoom();
    const height = d.getBoundingClientRect().height;
    d.style.width = '';
    return { before, after, height };
  })()`);
  check(
    'a hidden diagram fits again when shown in a smaller box',
    hidden.after > 0 && hidden.after < hidden.before && hidden.height > 0,
    `zoom ${hidden.before.toFixed(3)} -> ${hidden.after.toFixed(3)}, height ${Math.round(hidden.height)}`
  );
  // A diagram whose box shrinks to what it holds still has the width of
  // its drawing, as an image would, and gives way to a narrower box.
  const shrunk = await evaluate<Record<string, number[]>>(`(async () => {
    const d = document.querySelectorAll('${ART}')[0];
    const home = d.parentElement;
    const next = d.nextSibling;
    const frames = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const out = {};
    const boxes = {
      'inline-flex': 'display:inline-flex',
      'fit-content': 'width:fit-content',
      'flex item': 'display:flex',
      narrow: 'display:inline-flex;max-width:200px',
    };
    for (const [name, css] of Object.entries(boxes)) {
      const box = document.createElement('div');
      box.style.cssText = css;
      home.insertBefore(box, next);
      box.appendChild(d);
      await frames();
      await frames();
      const r = d.getBoundingClientRect();
      const g = d.querySelector('.drawsmith-diagram > g').getBoundingClientRect();
      out[name] = [Math.round(r.width), Math.round(r.height), Math.round(g.width)];
      home.insertBefore(d, box);
      box.remove();
    }
    return out;
  })()`);
  check(
    'a diagram in a box that shrinks to its content is drawn at its width',
    Object.entries(shrunk).every(
      ([name, [w, h, g]]) =>
        h > 20 && g > w * 0.9 && (name === 'narrow' ? w === 200 : w > 400)
    ),
    Object.entries(shrunk)
      .map(([name, [w, h]]) => `${name} ${w} by ${h}`)
      .join(', ')
  );
  // The same, for diagrams drawn in such boxes from the start.
  const fresh = await evaluate<[string, number, number, number][]>(
    `[...document.querySelectorAll('.shrinks .drawsmith-view')].map(d => {
      const r = d.getBoundingClientRect();
      const g = d.querySelector('.drawsmith-diagram > g').getBoundingClientRect();
      return [d.closest('.shrinks').dataset.box, Math.round(r.width), Math.round(r.height), Math.round(g.width)];
    })`
  );
  check(
    'a diagram drawn in a box that shrinks to its content from the start is drawn at its width',
    fresh.length === 4 &&
      fresh.every(([, w, h, g]) => w > 400 && h > 20 && g > w * 0.9),
    fresh.map(([name, w, h]) => `${name} ${w} by ${h}`).join(', ')
  );
  await evaluate(
    `document.querySelectorAll('${ART}')[2].scrollIntoView({ block: 'center' })`
  );
  await shot('10-article-nested');

  // Nodes that are buttons: each one's name holds the text it shows, as
  // it reads, for a label run over two lines and one with an icon before
  // it.
  const STEPS = `document.querySelector('.article .steps')`;
  await evaluate(`${STEPS}.scrollIntoView({ block: 'center' })`);
  const stepNames = await evaluate<string[]>(
    `[...${STEPS}.querySelectorAll('[role="button"]')].map(b => b.getAttribute('aria-label'))`
  );
  const stepLines = await evaluate<number>(
    `${STEPS}.querySelector('[data-drawsmith-id="forgot"]').querySelectorAll('text').length`
  );
  const stepAxe = await axeViolations({ evaluate }, STEPS);
  check(
    'a node that is a button is named by its text as it reads, over two lines or after an icon',
    stepLines >= 2 && stepNames.length === 2 && stepAxe.length === 0,
    `${stepLines} lines; ${stepNames.join(' / ')}; ${stepAxe.map(describeViolation).join('; ')}`
  );

  // Accessibility: the keyboard walk over the architecture sample, and axe
  // over the whole page (the playground and the article) in both themes.
  console.log('\naccessibility');
  await browser.reload();
  await need(
    `document.querySelectorAll('${PLAY} [data-drawsmith-kind="node"]').length > 0`
  );
  const press = async (k: string, keyCode: number) => {
    const base: Key = { key: k, code: k, keyCode };
    await browser.key('down', base);
    await browser.key('up', base);
    await settle();
  };
  const focusedNode = () =>
    evaluate<string | null>(
      "document.activeElement?.getAttribute('data-drawsmith-focus') ?? null"
    );
  // Tab from the editor into the playground's diagram.
  await evaluate("document.querySelector('textarea').focus()");
  for (let i = 0; i < 12 && (await focusedNode()) === null; i++)
    await press('Tab', 9);
  const walk: (string | null)[] = [await focusedNode()];
  for (let i = 0; i < 10; i++) {
    await press('ArrowDown', 40);
    walk.push(await focusedNode());
  }
  check(
    'the keyboard walks the architecture in reading order',
    walk.join(' ') === 'W M CDN GW AUTH ORD PAY NOTIF PG RD Q',
    walk.join(' ')
  );
  check(
    'the focused node has a ring',
    await evaluate<boolean>("!!document.querySelector('.drawsmith-focus-ring')")
  );
  const unzoomed = await evaluate<string>(
    `document.querySelector('${PLAY} svg > g').getAttribute('transform')`
  );
  await press('+', 187);
  await Bun.sleep(400);
  const zoomed = await evaluate<string>(
    `document.querySelector('${PLAY} svg > g').getAttribute('transform')`
  );
  check(
    'zoom keys zoom about the focused node, which stays in view',
    zoomed !== unzoomed &&
      (await focusedNode()) === 'Q' &&
      (await evaluate<boolean>(`(() => {
        const n = document.activeElement.getBoundingClientRect();
        const v = document.querySelector('${PLAY} svg').getBoundingClientRect();
        return n.left >= v.left && n.right <= v.right && n.top >= v.top && n.bottom <= v.bottom;
      })()`)),
    `${unzoomed} -> ${zoomed}`
  );
  await shot('12-keyboard-focus');
  for (const mode of ['Light', 'Dark']) {
    await evaluate(
      `[...document.querySelectorAll('.segmented label')].find(l => l.textContent === '${mode}').click()`
    );
    await settle();
    const found = await axeViolations({ evaluate });
    check(
      `axe: no violations on the playground and article, ${mode.toLowerCase()}`,
      found.length === 0,
      found.map(v => `${v.id} x${v.nodes}: ${v.help} [${v.targets}]`).join('; ')
    );
  }

  // A narrow screen.
  await browser.setScreen({ width: 390, height: 844, scale: 2, mobile: true });
  await browser.reload();
  await need(
    `document.querySelectorAll('${PLAY} [data-drawsmith-kind="node"]').length > 0`
  );
  await evaluate('window.scrollTo(0, 0)');
  await shot('11-phone');
  await browser.setScreen(null);

  // Mermaid readers and the words a slow first drawing says. The page
  // loads the Mermaid front end and, for each type it is given, that
  // type's reader once; which file holds which reader is read from the
  // built front end, which names each one beside its type. A first drawing
  // that takes a while says what it is doing after half a second; a small
  // one is drawn before that and says nothing.
  console.log('\nmermaid readers and progress');
  {
    // The delay the viewer waits before it says anything.
    const SAY_AFTER = 500;
    const TYPES = [
      'flowchart',
      'sequence',
      'class',
      'er',
      'state',
      'mindmap',
      'architecture',
    ];
    // Another reader names its own files by type too, so the Mermaid
    // loader is the one file that names a reader for every Mermaid type.
    let readers: Record<string, string> = {};
    for (const file of new Bun.Glob('*.js').scanSync(join(DIST, 'assets'))) {
      const named: Record<string, string> = {};
      for (const m of readFileSync(join(DIST, 'assets', file), 'utf8').matchAll(
        /(\w+):\(\)=>\w+\(\(\)=>import\([`"']\.\/([^`"']+)[`"']\)/g
      ))
        if (TYPES.includes(m[1] as string))
          named[m[1] as string] = m[2] as string;
      if (TYPES.every(t => named[t]))
        readers = Object.fromEntries(TYPES.map(t => [t, named[t] as string]));
    }
    check(
      'the built front end names a reader for each type',
      TYPES.every(t => readers[t]),
      JSON.stringify(readers)
    );
    const requested = () =>
      evaluate<string[]>(
        "performance.getEntriesByType('resource').map(e => e.name.split('/').pop())"
      );
    const readersIn = (files: string[]) =>
      Object.entries(readers)
        .map(
          ([type, file]) =>
            [type, files.filter(f => f === file).length] as const
        )
        .filter(([, n]) => n > 0);
    await browser.goto(ORIGIN);
    await need(
      `document.querySelectorAll('${PLAY} [data-drawsmith-kind="node"]').length > 0 && !document.querySelector('${PLAY}').hasAttribute('aria-busy')`
    );
    const atFirst = readersIn(await requested());
    check(
      'a page of flowcharts loads the flowchart reader and no other',
      atFirst.length === 1 &&
        atFirst[0]?.[0] === 'flowchart' &&
        atFirst[0]?.[1] === 1,
      atFirst.map(([t, n]) => `${t} x${n}`).join(', ') || 'none'
    );
    await showSample('Sequence: OAuth');
    await showSample('Sequence: payment');
    await showSample('Checkout flow');
    await showSample('Sequence: OAuth');
    const afterSequence = readersIn(await requested());
    check(
      'switching to sequence diagrams loads their reader once',
      afterSequence.map(([t, n]) => `${t} x${n}`).join(', ') ===
        'flowchart x1, sequence x1',
      afterSequence.map(([t, n]) => `${t} x${n}`).join(', ')
    );

    // What the diagram shows and says, every time either changes, with the
    // time since the page started, in a page opened with `?sample=`.
    await browser.addInitScript(`(() => {
      if (!location.search.includes('sample=')) return;
      const seen = [];
      window.__progress = seen;
      let shown = null;
      let said = null;
      let status = null;
      new MutationObserver(() => {
        const root = document.querySelector('${PLAY}');
        if (!root) return;
        const words = root.querySelector('[data-drawsmith-progress]')?.textContent ?? null;
        const region = root.lastElementChild?.getAttribute('role') === 'status' ? root.lastElementChild.textContent : null;
        const now = root.dataset.drawsmithStatus;
        if (words !== shown) seen.push({ t: performance.now(), shown: words });
        if (region !== said) seen.push({ t: performance.now(), said: region });
        if (now !== status) seen.push({ t: performance.now(), status: now });
        shown = words;
        said = region;
        status = now;
      }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
    })()`);
    type Seen = {
      t: number;
      shown?: string | null;
      said?: string | null;
      status?: string;
    };
    const progressOf = () => evaluate<Seen[]>('window.__progress ?? []');

    await browser.goto(`${ORIGIN}/?sample=checkout`);
    await need(
      `document.querySelector('${PLAY}')?.dataset.drawsmithStatus === 'ok' && !document.querySelector('${PLAY}').hasAttribute('aria-busy')`
    );
    await Bun.sleep(SAY_AFTER + 200);
    const small = await progressOf();
    check(
      'a small diagram is drawn without a word about it',
      small.every(s => !s.shown && !s.said),
      JSON.stringify(small.filter(s => s.shown || s.said))
    );

    const loadShots = argument('load-shots') ?? shots;
    mkdirSync(loadShots, { recursive: true });
    for (const theme of ['Light', 'Dark']) {
      await browser.goto(`${ORIGIN}/?sample=large`);
      await need("document.querySelectorAll('.segmented label').length > 0");
      await evaluate(
        `[...document.querySelectorAll('.segmented label')].find(l => l.textContent === ${JSON.stringify(theme)}).click()`
      );
      const shown = await until(
        `!!document.querySelector('${PLAY} [data-drawsmith-progress]')`,
        60_000
      );
      if (shown)
        await Bun.write(
          join(loadShots, `progress-${theme.toLowerCase()}.png`),
          await browser.screenshot(await rect('.playground'))
        );
      const drawn = await until(
        `document.querySelector('${PLAY}').dataset.drawsmithStatus === 'ok' && !document.querySelector('${PLAY}').hasAttribute('aria-busy')`,
        120_000
      );
      const seen = await progressOf();
      const words = seen.flatMap(s => (s.shown ? [s.shown] : []));
      const said = seen.flatMap(s => (s.said ? [s.said] : []));
      const start = seen.find(s => s.shown)?.t ?? 0;
      const ready = seen.find(s => s.status === 'ok')?.t ?? 0;
      console.log(
        `     ${theme.toLowerCase()}: ${seen
          .filter(s => s.shown || s.status)
          .map(s => `${Math.round(s.t)} ms ${s.shown ?? s.status}`)
          .join(', ')}`
      );
      if (theme === 'Light') {
        check(
          'the large sample says what it is doing, step by step',
          shown &&
            drawn &&
            words.length > 0 &&
            words.every(w =>
              /^(Reading the diagram|(Measuring|Laying out|Drawing) 2,000 nodes)…$/.test(
                w
              )
            ) &&
            words.includes('Laying out 2,000 nodes…'),
          words.join(' | ')
        );
        check(
          'a screen reader is told once',
          said.length === 1 && said[0] === words[0],
          said.join(' | ')
        );
        check(
          'the words go once the diagram is drawn',
          ready > start &&
            (await evaluate<boolean>(
              `!document.querySelector('${PLAY} [data-drawsmith-progress]') && document.querySelector('${PLAY}').lastElementChild.textContent === ''`
            )),
          `words at ${Math.round(start)} ms, drawn at ${Math.round(ready)} ms`
        );
      }
    }
    await evaluate(
      `[...document.querySelectorAll('.segmented label')].find(l => l.textContent === 'Light').click()`
    );
  }

  // An item drawn below full opacity fades in to that opacity and never
  // past it: its opacity is read every frame while its sample streams. A
  // fade that ended at 1 would show it in full and drop it back.
  console.log('\na faded item while it streams');
  await browser.goto(`${ORIGIN}/?sample=checkout&dim=tax`);
  await need(
    `document.querySelector('${PLAY}')?.dataset.drawsmithStatus === 'ok' && !document.querySelector('${PLAY}').hasAttribute('aria-busy')`
  );
  const fade = await evaluate<{
    most: number;
    least: number;
    end: number;
    frames: number;
  }>(`new Promise(resolve => {
    const root = document.querySelector('${PLAY}');
    const button = document.querySelector('[data-testid=stream]');
    let most = 0;
    let least = 1;
    let end = NaN;
    let frames = 0;
    let quietSince = 0;
    let started = false;
    const tick = now => {
      const g = root.querySelector('[data-drawsmith-kind="node"][data-drawsmith-id="tax"]');
      const streaming = button.textContent !== 'Stream it';
      started ||= streaming;
      // Read only once the stream has begun, so the drawing that was on
      // the page before it is not counted.
      if (g && started) {
        const o = +getComputedStyle(g).opacity;
        most = Math.max(most, o);
        least = Math.min(least, o);
        end = o;
        frames++;
      }
      const done = started && !streaming && !root.hasAttribute('aria-busy');
      if (!done) quietSince = 0;
      else if (!quietSince) quietSince = now;
      if (quietSince && now - quietSince > 1500) return resolve({ most, least, end, frames });
      requestAnimationFrame(tick);
    };
    button.click();
    requestAnimationFrame(tick);
  })`);
  check(
    'a node drawn at 40% fades in to 40% and is never shown above it',
    fade.frames > 0 &&
      fade.most <= 0.401 &&
      fade.least < 0.4 &&
      Math.abs(fade.end - 0.4) < 0.001,
    `opacity from ${fade.least.toFixed(3)} to ${fade.most.toFixed(3)}, ending at ${fade.end.toFixed(3)}, over ${fade.frames} frames`
  );

  // A shadow, on the page as each engine draws it: a group of copies of
  // the node's outline, first in its group. The ground under the node is
  // read with the copies and without them, and the node's own body too,
  // which the copies lie under.
  console.log('\na shadow on a node');
  await browser.emulateMedia({ colorScheme: 'light' });
  await browser.goto(`${ORIGIN}/?sample=checkout&cast=tax`);
  await need(
    `document.querySelector('${PLAY}')?.dataset.drawsmithStatus === 'ok' && !document.querySelector('${PLAY}').hasAttribute('aria-busy') && !!document.querySelector('${PLAY} [data-drawsmith-id="tax"][data-drawsmith-kind="node"]')`
  );
  await evaluate('document.fonts.ready.then(() => true)');
  await settle();
  const CAST = `document.querySelector('${PLAY} [data-drawsmith-id="tax"][data-drawsmith-kind="node"]')`;
  const COPIES = `${CAST}.querySelector('.drawsmith-shadow-copies')`;
  const castNode = await evaluate<{
    shadow: string | null;
    first: boolean;
    copies: number;
    passes: boolean;
    filters: number;
    color: string;
    box: { x: number; y: number; width: number; height: number };
    zoom: number;
  }>(`(() => {
    const g = ${CAST};
    const copies = ${COPIES};
    const inner = g.firstElementChild?.localName === 'a' ? g.firstElementChild : g;
    const r = g.querySelector('.drawsmith-shape path').getBoundingClientRect();
    const path = copies?.querySelector('path');
    if (copies) copies.__drawn = true;
    return {
      shadow: g.getAttribute('data-drawsmith-shadow'),
      first: !!copies && inner.firstElementChild === copies,
      copies: copies ? copies.querySelectorAll('path').length : 0,
      passes: !!copies && getComputedStyle(copies).pointerEvents === 'none',
      filters: g.closest('svg').querySelectorAll('filter, [filter]').length,
      color: path ? getComputedStyle(path).fill : '',
      box: { x: r.left, y: r.top, width: r.width, height: r.height },
      zoom: g.closest('svg').getScreenCTM().a,
    };
  })()`);
  check(
    "a shadowed node names its shadow and draws it first as copies of its outline, in the theme's variable, with no filter",
    castNode.shadow === 'high' &&
      castNode.first &&
      castNode.copies >= 3 &&
      castNode.passes &&
      castNode.filters === 0 &&
      /25, 21, 20/.test(castNode.color),
    `${castNode.shadow}, first ${castNode.first}, ${castNode.copies} copies, passes ${castNode.passes}, ${castNode.filters} filters, ${castNode.color}`
  );
  // The node and the ground round it, with the copies and without them:
  // under the node the first is darker, and the node's own body is the
  // same in both.
  const reach = Math.ceil(36 * castNode.zoom);
  const castClip = {
    x: Math.floor(castNode.box.x) - reach,
    y: Math.floor(castNode.box.y) - reach,
    width: Math.ceil(castNode.box.width) + 2 * reach,
    height: Math.ceil(castNode.box.height) + 2 * reach,
  };
  const castShot = await browser.screenshot(castClip, 1);
  await Bun.write(join(shots, '20-shadow.png'), castShot);
  await pngIntoPage(evaluate, 'castPixels', castShot);
  await evaluate(`${COPIES}.style.display = 'none'`);
  await settle();
  await pngIntoPage(
    evaluate,
    'barePixels',
    await browser.screenshot(castClip, 1)
  );
  await evaluate(`${COPIES}.style.display = ''`);
  const castRead = await evaluate<{
    under: [number, number];
    body: [number, number];
    ground: [number, number];
  }>(`(() => {
    const k = window.castPixels.width / ${castClip.width};
    const at = (image, x, y) => image.data[(Math.round(y * k) * image.width + Math.round(x * k)) * 4];
    const both = (x, y) => [at(window.castPixels, x, y), at(window.barePixels, x, y)];
    const left = ${reach + castNode.box.x - Math.floor(castNode.box.x)};
    const top = ${reach + castNode.box.y - Math.floor(castNode.box.y)};
    return {
      // Off the middle, where a line leaves the node.
      under: both(left + ${castNode.box.width * 0.15}, top + ${castNode.box.height} + ${Math.max(2, 3 * castNode.zoom)}),
      body: both(left + ${Math.max(6, 9 * castNode.zoom)}, top + ${castNode.box.height / 2}),
      ground: both(2, 2),
    };
  })()`);
  check(
    'the ground under a shadowed node is darker for its shadow',
    castRead.under[1] - castRead.under[0] >= 8,
    `${castRead.under[0]} with the shadow, ${castRead.under[1]} without`
  );
  check(
    'the shadowed node itself is drawn: its body is as without the copies, and is not the ground',
    Math.abs(castRead.body[0] - castRead.body[1]) <= 2 &&
      Math.abs(castRead.body[0] - castRead.ground[0]) >= 4,
    `body ${castRead.body[0]} with the shadow and ${castRead.body[1]} without, ground ${castRead.ground[0]}`
  );
  // The colour is the mode's: a change of mode changes the variable and
  // nothing in the drawing, and the same copies cast in the new colour.
  await browser.emulateMedia({ colorScheme: 'dark' });
  await settle();
  const inDark = await evaluate<{ same: boolean; color: string }>(`(() => {
    const copies = ${COPIES};
    const path = copies?.querySelector('path');
    return { same: copies?.__drawn === true, color: path ? getComputedStyle(path).fill : '' };
  })()`);
  await browser.emulateMedia({ colorScheme: 'light' });
  await settle();
  check(
    "in the dark mode the same copies cast in that mode's colour",
    inDark.same && /^rgba?\(0, 0, 0/.test(inDark.color),
    `${inDark.color}; the same element ${inDark.same}`
  );
  // From far away the copies are hidden by the view's stylesheet.
  const farCast = await evaluate<{
    near: string;
    far: string;
  }>(`(() => {
    const svg = document.querySelector('${PLAY} svg');
    const copies = ${COPIES};
    const near = getComputedStyle(copies).display;
    const had = svg.getAttribute('data-drawsmith-far');
    svg.setAttribute('data-drawsmith-far', '1');
    const far = getComputedStyle(copies).display;
    if (had === null) svg.removeAttribute('data-drawsmith-far');
    else svg.setAttribute('data-drawsmith-far', had);
    return { near, far };
  })()`);
  check(
    'near, the shadow is drawn; at the first far level it is hidden',
    farCast.near !== 'none' && farCast.far === 'none',
    `near ${farCast.near}, far ${farCast.far}`
  );
  await browser.emulateMedia({ colorScheme: null });

  check(
    'no console errors',
    errors.length === 0,
    errors.slice(0, 5).join(' | ')
  );
} catch (error) {
  checks.fail();
  console.error(error);
} finally {
  stopWatchdog();
  await driver?.close();
  server.stop();
  devServer?.kill();
  rmSync(DIST, { recursive: true, force: true });
}

console.log(`\nscreenshots: ${shots}`);
console.log(`${ENGINE_NAME[ENGINE]}: ${checks.summary()}`);
console.log(checks.failures() ? `${checks.failures()} failed` : 'all passed');
process.exit(checks.failures() ? 1 : 0);
