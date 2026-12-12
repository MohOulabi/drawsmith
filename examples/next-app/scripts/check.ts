// Builds the Next example, starts it, and drives each page in a real,
// headless Chrome over the DevTools protocol:
//
// - the app builds with `cacheComponents` on, and the server-drawn and
//   static pages are prerendered whole, with no wrapper round
//   `ServerDiagram` or `StaticDiagram`;
// - the server-drawn and static diagrams are in the HTML before any script;
// - pages load with no console errors and no hydration warnings;
// - nothing moves when the page hydrates (no layout shift);
// - the server-drawn page lays nothing out again in the browser, and the
//   browser-drawn page lays out in a worker;
// - the editing canvas, rendered on the server in a client component,
//   hydrates with no warning and no jump, and a node can be selected and
//   moved with an arrow key, in Chrome and in WebKit;
// - pan and zoom work after hydration, the keyboard walks the nodes in
//   reading order, and axe finds no violations, in light and dark;
// - a route sends a PNG and a PDF as they come back, a page writes a PDF,
//   a Server Component that cannot read the PDF's fonts says what to do,
//   and a Markdown page has its diagram drawn by the plugin named by its
//   package's name;
// - the first page of the docs, copied, follows a dark computer from the
//   first paint, with and without script, in Chrome and in WebKit.
//
// Chrome is found at CHROME_PATH or the standard paths; without it the check
// skips and says so. `--dev` runs against `next dev` instead of a build;
// `--webpack` builds with webpack in place of Turbopack; `--shots <dir>`
// keeps screenshots there; `--port <n>` serves on another port than 3143.
//
//   bun run check            (from examples/next-app)

import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { axeViolations } from '@drawsmith/checks/axe';
import { Cdp, findChrome, needOf, waitInPage } from '@drawsmith/checks/chrome';
import { argument } from '@drawsmith/checks/command-line';

const HERE = join(import.meta.dir, '..');
const PORT = Number(argument('port') ?? 3143);
const ORIGIN = `http://localhost:${PORT}`;
const DEV = process.argv.includes('--dev');
const WEBPACK = process.argv.includes('--webpack');
const chromePath = findChrome();
if (!chromePath) {
  console.log('Chrome not found (set CHROME_PATH): Next example check SKIPPED');
  process.exit(0);
}

const shots =
  argument('shots') ?? mkdtempSync(join(tmpdir(), 'drawsmith-next-'));
mkdirSync(shots, { recursive: true });

// The check must talk to the server it starts. A server already on the
// port would answer in its place, with whatever it was built from, and
// the one started here would fail to bind without anyone noticing.
const taken = await fetch(ORIGIN, { signal: AbortSignal.timeout(1000) }).then(
  () => true,
  () => false
);
if (taken) {
  console.log(
    `FAIL something is already serving ${ORIGIN}; stop it and run the check again`
  );
  process.exit(1);
}

/** The ground of each diagram on the page. */
const GROUNDS =
  "[...document.querySelectorAll('.drawsmith-view')].map(d => getComputedStyle(d).backgroundColor)";

/** Run before the page's own scripts: keeps every ground the first diagram
 *  is painted on, from its first frame until it has been live a while. */
const WATCH_GROUNDS = `window.__grounds = [];
(() => {
  const start = performance.now();
  const look = () => {
    const d = document.querySelector('.drawsmith-view');
    if (d) {
      const g = getComputedStyle(d).backgroundColor;
      if (window.__grounds.at(-1) !== g) window.__grounds.push(g);
    }
    if (performance.now() - start < 4000) requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
})();`;

/** The ground the Markdown plugin's drawing gives itself. */
const FENCE_GROUND =
  "getComputedStyle(document.querySelector('figure.drawsmith svg')).getPropertyValue('--drawsmith-background').trim()";

/** A ground a reader sees as dark: rgb() or a hex colour. */
const darkGround = (c: string | undefined) =>
  !!c &&
  (c.startsWith('#')
    ? Number.parseInt(c.slice(1, 3), 16)
    : Number(/\d+/.exec(c)?.[0] ?? 255)) < 80;

/** Whether `id` alone moved, to the right and not up or down, between two
 *  readings of the nodes' places. */
/**
 * The three editing canvases' heights as a browser without
 * `contain-intrinsic-height` (Safari before 17) draws them: each canvas's
 * own height sheet is read the other way round for a moment, then the
 * middle one, given no height, is given a larger min-height. Gives the
 * three heights as drawn, as read the other way, and that one's.
 */
const OLD_BROWSER_HEIGHTS = `(() => {
  const now = [...document.querySelectorAll('.drawsmith-canvas')].map(d => d.getBoundingClientRect().height);
  const sheets = [...document.querySelectorAll('style[data-drawsmith-unsized]')];
  const kept = sheets.map(s => s.textContent);
  for (const s of sheets)
    s.textContent = s.textContent
      .replace('@supports not (contain-intrinsic-height:1px)', '@supports (display:block)')
      .replace('@supports (contain-intrinsic-height:1px)', '@supports not (display:block)');
  const canvases = [...document.querySelectorAll('.drawsmith-canvas')];
  const heights = canvases.map(d => d.getBoundingClientRect().height);
  canvases[1].style.minHeight = '700px';
  const floor = canvases[1].getBoundingClientRect().height;
  canvases[1].style.minHeight = '';
  sheets.forEach((s, i) => { s.textContent = kept[i]; });
  return { now, heights, floor };
})()`;

type OldHeights = { now: number[]; heights: number[]; floor: number };

/** Whether the canvases read as an older browser reads them hold the
 *  heights a newer one gives them. */
const oldBrowserHolds = (r: OldHeights) =>
  r.heights.length === 3 &&
  r.heights.every((h, i) => h === r.now[i]) &&
  r.heights[1] === 480 &&
  r.heights[2] === 480 &&
  r.floor === 700;

const movedRight = (
  before: [string, number, number][],
  after: [string, number, number][],
  id: string
) =>
  before.length === after.length &&
  before.every(([n, x, y], i) => {
    const [m, x2, y2] = after[i] ?? [];
    if (m !== n) return false;
    return n === id ? (x2 ?? 0) > x && y2 === y : x2 === x && y2 === y;
  });

if (!DEV) {
  const build = Bun.spawnSync(
    ['bunx', 'next', 'build', ...(WEBPACK ? ['--webpack'] : [])],
    {
      cwd: HERE,
      stdout: 'ignore',
      stderr: 'inherit',
    }
  );
  if (build.exitCode !== 0) throw new Error('next build failed');
}
/* With `cacheComponents` on, a page whose drawing was still waiting when
   the prerender stopped would fail the build or be left to the request;
   these two must be in the prerendered pages, whole. */
const PRERENDERED = DEV
  ? []
  : Object.keys(
      (
        JSON.parse(
          readFileSync(join(HERE, '.next/prerender-manifest.json'), 'utf8')
        ) as { routes: Record<string, unknown> }
      ).routes
    );
const server = Bun.spawn(
  ['bunx', 'next', DEV ? 'dev' : 'start', '-p', String(PORT)],
  { cwd: HERE, stdout: 'ignore', stderr: 'inherit' }
);

const profile = mkdtempSync(join(tmpdir(), 'drawsmith-chrome-'));
const chrome = Bun.spawn(
  [
    chromePath,
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    '--window-size=1280,900',
    'about:blank',
  ],
  { stdout: 'ignore', stderr: 'ignore' }
);

// A step that never answers must not leave Chrome and the server running.
const watchdog = setTimeout(() => {
  console.log('FAIL the check did not finish in 5 minutes');
  chrome.kill();
  server.kill();
  process.exit(1);
}, 300_000);

let failures = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (!ok) failures++;
  console.log(
    `${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`
  );
}

if (!DEV) {
  const config = readFileSync(join(HERE, 'next.config.ts'), 'utf8');
  check(
    'the app builds with cacheComponents on',
    /^\s*cacheComponents: true,/m.test(config)
  );
  check(
    'the server-drawn and static pages are prerendered at build time',
    PRERENDERED.includes('/') && PRERENDERED.includes('/static'),
    PRERENDERED.join(' ')
  );
}

async function devtoolsPort(): Promise<number> {
  const file = join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 100; i++) {
    if (existsSync(file)) {
      const port = Number(readFileSync(file, 'utf8').split('\n')[0]);
      if (port > 0) return port;
    }
    await Bun.sleep(100);
  }
  throw new Error('Chrome did not open its DevTools port');
}

async function waitForServer(): Promise<void> {
  for (let i = 0; i < 300; i++) {
    try {
      if ((await fetch(ORIGIN)).ok) return;
    } catch {}
    await Bun.sleep(100);
  }
  throw new Error('the Next server did not start');
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

try {
  await waitForServer();
  const port = await devtoolsPort();
  const targets = (await (
    await fetch(`http://127.0.0.1:${port}/json/list`)
  ).json()) as { type: string; webSocketDebuggerUrl: string }[];
  const target = targets.find(t => t.type === 'page');
  if (!target) throw new Error('no page target');
  const cdp = await Cdp.open(target.webSocketDebuggerUrl);
  console.log(
    ((await cdp.send('Browser.getVersion')) as { product: string }).product
  );
  console.log(
    DEV ? 'next dev' : `next build${WEBPACK ? ' --webpack' : ''} and start`
  );

  const errors: string[] = [];
  cdp.on('Runtime.exceptionThrown', p => {
    const d = p.exceptionDetails as {
      text: string;
      exception?: { description?: string };
    };
    errors.push(d.exception?.description ?? d.text);
  });
  cdp.on('Runtime.consoleAPICalled', p => {
    if (p.type !== 'error' && p.type !== 'warning') return;
    const text = (p.args as { value?: unknown; description?: string }[])
      .map(a => String(a.value ?? a.description))
      .join(' ');
    // Next's dev server announces itself on the console; that is not ours.
    if (/Download the React DevTools|\[HMR\]|\[Fast Refresh\]/.test(text))
      return;
    errors.push(`console.${p.type}: ${text}`);
  });
  cdp.on('Log.entryAdded', p => {
    const e = p.entry as { level: string; text: string; url?: string };
    if (e.level === 'error') errors.push(`${e.text} ${e.url ?? ''}`);
  });
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');
  await cdp.send('Network.enable');
  // Dedicated workers the page starts, by script URL.
  const workers: string[] = [];
  cdp.on('Target.attachedToTarget', p => {
    const info = p.targetInfo as { type: string; url: string };
    if (info.type === 'worker') workers.push(info.url);
  });
  await cdp.send('Target.setAutoAttach', {
    autoAttach: true,
    waitForDebuggerOnStart: false,
    flatten: true,
  });

  async function evaluate<T>(expression: string): Promise<T> {
    const r = (await cdp.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    })) as { result: { value: T }; exceptionDetails?: unknown };
    if (r.exceptionDetails)
      throw new Error(`page error: ${JSON.stringify(r.exceptionDetails)}`);
    return r.result.value;
  }

  const settle = () =>
    evaluate(
      'new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))'
    );

  const wait = waitInPage(e => evaluate(e));
  const until = (expression: string, ms = 15_000) => wait(expression, ms);
  const need = needOf(until);

  async function shot(name: string): Promise<void> {
    await settle();
    const r = (await cdp.send('Page.captureScreenshot', { format: 'png' })) as {
      data: string;
    };
    await Bun.write(join(shots, `${name}.png`), Buffer.from(r.data, 'base64'));
  }

  /** Opens a page; without `script`, the page's own scripts are blocked,
   *  so it shows exactly the HTML the server sent, while the check can
   *  still read it. */
  async function open(path: string, script = true): Promise<void> {
    await cdp.send('Network.setBlockedURLs', {
      urls: script ? [] : ['*.js'],
    });
    await cdp.send('Page.navigate', { url: `${ORIGIN}${path}` });
    await need("document.readyState === 'complete'");
    await settle();
  }

  /** Where each diagram and its first node are on the page. */
  const boxes = () =>
    evaluate<
      Box[]
    >(`[...document.querySelectorAll('.drawsmith-view, .drawsmith-static')].flatMap(d => {
      const n = d.querySelector('[data-drawsmith-kind="node"]');
      return [d, n].filter(Boolean).map(e => {
        const r = e.getBoundingClientRect();
        return { x: r.x, y: r.y + scrollY, w: r.width, h: r.height };
      });
    })`);

  const sameBoxes = (a: Box[], b: Box[]) =>
    a.length === b.length &&
    a.every((p, i) => {
      const q = b[i];
      return (
        !!q &&
        Math.abs(p.x - q.x) < 0.5 &&
        Math.abs(p.y - q.y) < 0.5 &&
        Math.abs(p.w - q.w) < 0.5 &&
        Math.abs(p.h - q.h) < 0.5
      );
    });

  const live = (sel = '.drawsmith-view') =>
    `[...document.querySelectorAll('${sel}')].every(d => d.dataset.drawsmithStatus !== 'ok' || !!d.querySelector('svg > g')?.getAttribute('transform'))`;

  async function axe(label: string): Promise<void> {
    for (const mode of ['light', 'dark'] as const) {
      await evaluate(
        `document.documentElement.classList.toggle('dark', ${mode === 'dark'}), document.documentElement.classList.toggle('light', ${mode === 'light'})`
      );
      await settle();
      const found = await axeViolations({ evaluate });
      check(
        `axe: no violations on ${label}, ${mode}`,
        found.length === 0,
        found.map(v => `${v.id} x${v.nodes}: ${v.help}`).join('; ')
      );
    }
    await evaluate(
      "document.documentElement.classList.remove('dark'), document.documentElement.classList.add('light')"
    );
  }

  // The server-drawn page.
  console.log('\n/ (drawn on the server)');
  const html = await (await fetch(`${ORIGIN}/`)).text();
  const htmlNodes = (html.match(/data-drawsmith-kind="node"/g) ?? []).length;
  check(
    'the HTML has both diagrams, drawn',
    htmlNodes >= 17 &&
      (html.match(/data-drawsmith-status="ok"/g) ?? []).length === 2,
    `${htmlNodes} nodes in the HTML`
  );
  check(
    'the HTML has the text description',
    html.includes('Flowchart, left to right, with 11 steps')
  );

  await open('/', false);
  const before = await boxes();
  check(
    'without script the diagrams are drawn',
    before.length === 4,
    `${before.length} boxes`
  );
  await shot('01-server-no-script');
  errors.length = 0;
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
    source:
      "window.__shift = 0; new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__shift += e.value; }).observe({ type: 'layout-shift', buffered: true });",
  });
  workers.length = 0;
  await open('/');
  check('it hydrates', await until(live()));
  await Bun.sleep(300);
  const after = await boxes();
  check(
    'nothing moves when it hydrates',
    sameBoxes(before, after),
    JSON.stringify({ before: before.slice(0, 2), after: after.slice(0, 2) })
  );
  const shift = await evaluate<number>('window.__shift');
  check('no layout shift', shift === 0, `CLS ${shift}`);
  const laidOut = await evaluate<string[]>(
    "performance.getEntriesByType('resource').map(e => e.name).filter(n => /elk|mermaid|faces/.test(n))"
  );
  /* A file named for ELK (the worker, elkjs's bundle): `elk` starting a
     word of the path, so a chunk whose hashed name merely holds the three
     letters is not taken for one. */
  const engine = laidOut.filter(n => /(^|[^a-z0-9])elk/i.test(n));
  check(
    'the browser lays nothing out again',
    engine.length === 0 && workers.length === 0,
    `${laidOut.join(', ') || 'no engine chunk fetched'}; workers started: ${workers.length}`
  );
  check(
    'no console errors or hydration warnings',
    errors.length === 0,
    errors.slice(0, 3).join(' | ')
  );

  // Pan and zoom after hydration.
  const first = '.drawsmith-view';
  const view = () =>
    evaluate<{ x: number; y: number; zoom: number }>(`(() => {
      const t = document.querySelector('${first} svg > g').getAttribute('transform');
      const m = /translate\\(([-\\d.e]+) ([-\\d.e]+)\\) scale\\(([-\\d.e]+)\\)/.exec(t);
      return { x: +m[1], y: +m[2], zoom: +m[3] };
    })()`);
  await evaluate(
    `document.querySelector('${first}').scrollIntoView({ block: 'center' })`
  );
  await settle();
  const r = await evaluate<Box>(
    `(() => { const r = document.querySelector('${first}').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`
  );
  const v0 = await view();
  await cdp.send('Input.synthesizePinchGesture', {
    x: r.x + r.w / 2,
    y: r.y + r.h / 2,
    scaleFactor: 3,
    gestureSourceType: 'mouse',
  });
  await settle();
  const v1 = await view();
  check(
    'a pinch zooms the hydrated diagram',
    v1.zoom > v0.zoom * 2,
    `${v0.zoom.toFixed(3)} -> ${v1.zoom.toFixed(3)}`
  );
  await Bun.sleep(350);
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mouseWheel',
    x: r.x + r.w / 2,
    y: r.y + r.h / 2,
    deltaX: 40,
    deltaY: 30,
  });
  await settle();
  const v2 = await view();
  check(
    'a two-finger swipe pans it',
    Math.abs(v2.x - (v1.x - 40)) < 0.5,
    `dx ${(v2.x - v1.x).toFixed(1)}`
  );

  // The keyboard walk: Tab reaches the first node, Down walks the rest in
  // reading order, Right follows an edge.
  await open('/');
  await need(live());
  const key = async (k: string, code = k, keyCode = 0, shift = false) => {
    const base = {
      key: k,
      code,
      windowsVirtualKeyCode: keyCode,
      modifiers: shift ? 8 : 0,
    };
    await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
    await settle();
  };
  const focused = () =>
    evaluate<string | null>(
      "document.activeElement?.getAttribute('data-drawsmith-focus') ?? null"
    );
  for (let i = 0; i < 12 && (await focused()) === null; i++)
    await key('Tab', 'Tab', 9);
  const walk: (string | null)[] = [await focused()];
  for (let i = 0; i < 10; i++) {
    await key('ArrowDown', 'ArrowDown', 40);
    walk.push(await focused());
  }
  const expected = [
    'W',
    'M',
    'CDN',
    'GW',
    'AUTH',
    'ORD',
    'PAY',
    'NOTIF',
    'PG',
    'RD',
    'Q',
  ];
  check(
    'the keyboard walks the architecture in reading order',
    JSON.stringify(walk) === JSON.stringify(expected),
    walk.join(' ')
  );
  const ring = await evaluate<boolean>(
    "!!document.querySelector('.drawsmith-focus-ring')"
  );
  check('the focused node has a visible ring', ring);
  await key('Home', 'Home', 36);
  await key('ArrowRight', 'ArrowRight', 39);
  await key('ArrowRight', 'ArrowRight', 39);
  const along = await focused();
  await key('ArrowRight', 'ArrowRight', 39);
  const further = await focused();
  check(
    'Right follows edges',
    along === 'GW' && further === 'AUTH',
    `${along} then ${further}`
  );
  const label = await evaluate<string>(
    "document.activeElement.getAttribute('aria-label')"
  );
  check(
    'a node announces where it leads',
    label.startsWith('Auth service. Leads to Redis cache. From API gateway.'),
    label
  );
  await key('Tab', 'Tab', 9);
  const left = await evaluate<string>(
    "document.activeElement?.closest('.drawsmith-view') ? 'inside' : 'outside'"
  );
  check(
    'Tab leaves the diagram',
    left === 'outside' || (await focused()) === 'C',
    left
  );
  await shot('02-server-keyboard');
  await axe('/');

  // The browser-drawn page.
  console.log('\n/client (drawn in the browser)');
  // Its server markup waits for the script; for a page whose script never
  // runs, it carries words that a stylesheet shows after a while.
  const clientHtml = await (await fetch(`${ORIGIN}/client`)).text();
  check(
    'the markup still loading says, after a while, when the script never ran',
    clientHtml.includes('data-drawsmith-stalled') &&
      clientHtml.includes('drawsmith-stalled 0s 20s forwards'),
    clientHtml.includes('data-drawsmith-stalled') ? '' : 'no such words'
  );
  errors.length = 0;
  workers.length = 0;
  await open('/client');
  check(
    'the diagram is drawn',
    await until(
      "document.querySelector('.drawsmith-view')?.dataset.drawsmithStatus === 'ok'"
    )
  );
  check(
    'and the script took the words out',
    await evaluate<boolean>(
      "document.querySelector('[data-drawsmith-stalled]') === null"
    )
  );
  await need(live());
  const notes = await evaluate<string>(
    "document.querySelector('[data-layout-notes]').dataset.layoutNotes"
  );
  const workerLoaded = workers.length > 0;
  check(
    'layout ran in a worker',
    workerLoaded && !notes.includes('main-thread'),
    `workers: ${workers.join(', ') || 'none'}; notes: ${notes || 'none'}`
  );
  await evaluate(
    "(() => { const t = document.querySelector('textarea'); t.focus(); t.select(); })()"
  );
  await cdp.send('Input.insertText', {
    text: 'flowchart LR\n  x[Typed] --> y[Here]',
  });
  check(
    'typing redraws it',
    await until(
      "[...document.querySelectorAll('.drawsmith-view [data-drawsmith-kind=node]')].length === 2"
    )
  );
  await cdp.send('Input.insertText', { text: '' });
  await evaluate(
    "(() => { const t = document.querySelector('textarea'); t.select(); })()"
  );
  await cdp.send('Input.insertText', { text: 'gantt\n  title Plan' });
  check(
    'an unsupported type shows its state',
    await until(
      "document.querySelector('.drawsmith-view')?.dataset.drawsmithStatus === 'unsupported'"
    )
  );
  check(
    'no console errors',
    errors.length === 0,
    errors.slice(0, 3).join(' | ')
  );
  await evaluate(
    "(() => { const t = document.querySelector('textarea'); t.select(); })()"
  );
  await cdp.send('Input.insertText', {
    text: 'flowchart LR\n  x[Typed] --> y[Here]',
  });
  await need(
    "document.querySelector('.drawsmith-view')?.dataset.drawsmithStatus === 'ok'"
  );
  await shot('03-client');
  await axe('/client');

  // The editing canvas, rendered on the server in a client component: an
  // empty box of the size it will have, which draws once it is live.
  console.log('\n/edit (the editing canvas, hydrated)');
  const editHtml = await (await fetch(`${ORIGIN}/edit`)).text();
  check(
    'the HTML has the three canvases, empty and still loading',
    (editHtml.match(/class="drawsmith-canvas/g) ?? []).length === 3 &&
      (editHtml.match(/data-drawsmith-status="loading"/g) ?? []).length === 3
  );
  const canvasBoxes = () =>
    evaluate<Box[]>(
      `[...document.querySelectorAll('.drawsmith-canvas')].map(d => { const r = d.getBoundingClientRect(); return { x: r.x, y: r.y + scrollY, w: r.width, h: r.height }; })`
    );
  await open('/edit', false);
  const emptyCanvases = await canvasBoxes();
  check(
    'without script each canvas has the size it will have',
    emptyCanvases.length === 3 && emptyCanvases.every(b => b.h >= 400),
    emptyCanvases.map(b => `${b.w} by ${b.h}`).join(', ')
  );
  check(
    'one given no height, or only a smaller min-height, is 480 pixels tall',
    emptyCanvases[1]?.h === 480 && emptyCanvases[2]?.h === 480,
    emptyCanvases.map(b => String(b.h)).join(', ')
  );
  const oldEmpty = await evaluate<OldHeights>(OLD_BROWSER_HEIGHTS);
  check(
    'without contain-intrinsic-height (Safari before 17) they keep those heights, and a larger min-height wins',
    oldBrowserHolds(oldEmpty),
    JSON.stringify(oldEmpty)
  );
  errors.length = 0;
  await open('/edit');
  check(
    'every canvas hydrates and draws',
    await until(
      "[...document.querySelectorAll('.drawsmith-canvas')].every(d => d.dataset.drawsmithStatus === 'ok' && d.querySelectorAll('[data-drawsmith-kind=node]').length === 3)"
    )
  );
  await Bun.sleep(300);
  const liveCanvases = await canvasBoxes();
  check(
    'nothing moves when they hydrate',
    sameBoxes(emptyCanvases, liveCanvases),
    JSON.stringify({ before: emptyCanvases, after: liveCanvases })
  );
  const editShift = await evaluate<number>('window.__shift');
  check('no layout shift', editShift === 0, `CLS ${editShift}`);
  check(
    'no console errors or hydration warnings',
    errors.length === 0,
    errors.slice(0, 3).join(' | ')
  );
  /** Where the first canvas's document has each node. */
  const places = () =>
    evaluate<[string, number, number][]>(
      "JSON.parse(document.querySelector('[data-places=sized]').dataset.value)"
    );
  const placedBefore = await places();
  await evaluate(
    "document.querySelector('.drawsmith-canvas').scrollIntoView({ block: 'center' })"
  );
  await settle();
  const pay = await evaluate<Box>(
    `(() => { const r = document.querySelector('.drawsmith-canvas [data-drawsmith-kind=node][data-drawsmith-id=pay]').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`
  );
  for (const type of ['mousePressed', 'mouseReleased'])
    await cdp.send('Input.dispatchMouseEvent', {
      type,
      x: pay.x + pay.w / 2,
      y: pay.y + pay.h / 2,
      button: 'left',
      buttons: type === 'mousePressed' ? 1 : 0,
      clickCount: 1,
    });
  await settle();
  await key('ArrowRight', 'ArrowRight', 39);
  const placedAfter = await places();
  check(
    'a node pressed and moved with an arrow key moves in the document',
    movedRight(placedBefore, placedAfter, 'pay'),
    `${JSON.stringify(placedBefore)} -> ${JSON.stringify(placedAfter)}`
  );
  await shot('03b-edit');

  // The static page.
  console.log('\n/static (no script)');
  const staticHtml = await (await fetch(`${ORIGIN}/static`)).text();
  check(
    'the HTML has both diagrams as SVG',
    (staticHtml.match(/class="drawsmith-diagram"/g) ?? []).length === 2 &&
      !/data-drawsmith-focus/.test(staticHtml)
  );
  await open('/static', false);
  const fills = async () =>
    evaluate<string>(
      "getComputedStyle(document.querySelector('.drawsmith-static [data-drawsmith-kind=node] path')).fill"
    );
  await evaluate("document.documentElement.classList.add('light')");
  const light = await fills();
  await evaluate("document.documentElement.classList.replace('light', 'dark')");
  const dark = await fills();
  check(
    'it follows the page between light and dark',
    light !== dark,
    `${light} -> ${dark}`
  );
  // In a box that shrinks to what it holds it keeps its natural width, as
  // an image does, and gives way to a narrower box.
  const shrunk = await evaluate<number[]>(`(() => {
    const d = document.querySelector('.drawsmith-static');
    const box = document.createElement('div');
    d.before(box);
    const out = [];
    for (const css of ['display:inline-block', 'display:inline-block;max-width:200px']) {
      box.style.cssText = css;
      box.appendChild(d);
      const r = d.querySelector('svg').getBoundingClientRect();
      out.push(Math.round(r.width), Math.round(r.height));
    }
    box.before(d);
    box.remove();
    return out;
  })()`);
  check(
    'a static diagram in a box that shrinks to its content is drawn at its width',
    shrunk[0] > 300 && shrunk[1] > 20 && shrunk[2] === 200 && shrunk[3] > 5,
    `${shrunk[0]} by ${shrunk[1]}, and ${shrunk[2]} by ${shrunk[3]}`
  );
  await shot('04-static-dark-no-script');
  errors.length = 0;
  await open('/static');
  await axe('/static');
  check(
    'no console errors',
    errors.length === 0,
    errors.slice(0, 3).join(' | ')
  );

  // Pictures from routes, and PDF in a page and a Server Component.
  console.log('\n/api/png, /api/pdf and /pdf (export)');
  const png = await fetch(`${ORIGIN}/api/png`);
  const pngBytes = new Uint8Array(await png.arrayBuffer());
  check(
    'a route sends the PNG as it comes back',
    png.ok &&
      png.headers.get('content-type') === 'image/png' &&
      pngBytes.length > 1000 &&
      [0x89, 0x50, 0x4e, 0x47].every((b, i) => pngBytes[i] === b),
    `${png.status}, ${pngBytes.length} bytes`
  );
  const pdf = await fetch(`${ORIGIN}/api/pdf`);
  const pdfHead = new TextDecoder().decode(
    new Uint8Array(await pdf.arrayBuffer()).slice(0, 5)
  );
  const pdfSaid = (await (
    await fetch(`${ORIGIN}/api/pdf?warnings`)
  ).json()) as string[];
  const toldWhatToDo = (said: readonly string[]) =>
    said.length > 0 && said.every(w => w.includes('serverExternalPackages'));
  /* A route under Turbopack reads the PDF's fonts and starts its shaper
     where the bundle put them. Under webpack it cannot, and says so. This
     example cannot list the package in serverExternalPackages: a package
     linked from the workspace is bundled whatever that list says. */
  if (WEBPACK)
    check(
      'a webpack route that cannot write the PDF says what to do',
      !pdf.ok && toldWhatToDo(pdfSaid),
      pdfSaid.slice(0, 1).join(' ')
    );
  else
    check(
      'a Turbopack route sends the PDF, with every font it needs',
      pdf.ok && pdfHead === '%PDF-' && pdfSaid.length === 0,
      `${pdfHead} ${pdfSaid.slice(0, 1).join(' ')}`
    );
  const serverPdf = await (await fetch(`${ORIGIN}/pdf`)).text();
  const serverSaid =
    serverPdf.match(/data-server-pdf[^>]*>([^<]*)/)?.[1] ?? 'no result';
  check(
    'a Server Component that cannot write the PDF says what to do, and the build does not wait for its fonts',
    (DEV || PRERENDERED.includes('/pdf')) &&
      toldWhatToDo(
        serverSaid.split('\n').filter(line => !/^\d+ bytes$/.test(line))
      ),
    serverSaid.slice(0, 160)
  );
  errors.length = 0;
  await open('/pdf/browser');
  await evaluate(
    "document.querySelector('button.switch:not([aria-pressed])').click()"
  );
  check(
    'a client component writes the PDF in the page',
    await until(
      "/^\\d+ bytes, 0 warnings$/.test(document.querySelector('[data-browser-pdf]').dataset.browserPdf)",
      30_000
    ),
    await evaluate<string>(
      "document.querySelector('[data-browser-pdf]').dataset.browserPdf"
    )
  );
  check(
    'no console errors',
    errors.length === 0,
    errors.slice(0, 3).join(' | ')
  );

  // Markdown.
  console.log('\n/guide (Markdown)');
  const guide = await (await fetch(`${ORIGIN}/guide`)).text();
  check(
    'the plugin named by its package name draws the fence',
    /<figure class="drawsmith"[^>]*>\s*<svg/.test(guide) &&
      !guide.includes('language-mermaid'),
    guide.includes('language-mermaid') ? 'the fence is still code' : ''
  );

  // The first page of the docs, copied, on a computer set to dark.
  console.log('\n/plain (copied from the first page)');
  await cdp.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: 'dark' }],
  });
  await open('/plain', false);
  const unscripted = await evaluate<string[]>(GROUNDS);
  check(
    "with no script, colors='system' is dark with the computer from the first paint",
    darkGround(unscripted[0]),
    unscripted.join(', ')
  );
  // A host's own rule on the diagram, put before theme.css, still wins.
  const hosted = await evaluate<string[]>(
    `document.head.prepend(Object.assign(document.createElement('style'), { textContent: '.diagram { --drawsmith-background: rgb(1, 2, 3) }' })); ${GROUNDS}`
  );
  check(
    "a host's stylesheet setting the variables wins over colors='system'",
    hosted[0] === 'rgb(1, 2, 3)',
    hosted[0] ?? ''
  );
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
    source: WATCH_GROUNDS,
  });
  await open('/plain');
  await need(
    "document.querySelectorAll('.drawsmith-view[data-drawsmith-status=ok]').length === 2"
  );
  await settle();
  const painted = await evaluate<string[]>('window.__grounds');
  check(
    'with the script, it is dark from the first paint and never changes',
    painted.length === 1 && darkGround(painted[0]),
    painted.join(' then ')
  );
  // as a new Next.js page is: dark by the computer's setting alone, with no
  // class on the page
  await evaluate("document.documentElement.classList.remove('dark', 'light')");
  await settle();
  const grounded = await evaluate<string[]>(GROUNDS);
  check(
    "colors='system' turns the diagram dark with the computer",
    darkGround(grounded[0]) &&
      (await evaluate<string | null>(
        "document.querySelector('.drawsmith-view').dataset.drawsmithMode ?? null"
      )) === 'dark',
    grounded.join(', ')
  );
  check(
    'without it the diagram takes the page, which says light',
    !darkGround(grounded[1]),
    grounded[1] ?? ''
  );
  await open('/guide', false);
  const fence = await evaluate<string>(FENCE_GROUND);
  check(
    "the Markdown plugin's colors: 'system' is dark with the computer, with no script",
    darkGround(fence),
    fence
  );
  await open('/plain');
  await cdp.send('Emulation.setEmulatedMedia', { features: [] });
  await shot('05-plain-dark');

  // The same first paint in WebKit, Safari's engine, as Playwright builds it.
  console.log('\n/plain in WebKit');
  const { webkit } = await import('playwright-core');
  if (!existsSync(webkit.executablePath()))
    console.log(
      "skip Playwright's WebKit build not found (from tools/checks, `bunx playwright-core install webkit` fetches it)"
    );
  else {
    const browser = await webkit.launch();
    try {
      for (const script of [false, true]) {
        const context = await browser.newContext({
          colorScheme: 'dark',
          javaScriptEnabled: script,
        });
        const page = await context.newPage();
        if (script) await page.addInitScript(WATCH_GROUNDS);
        await page.goto(`${ORIGIN}/plain`, { waitUntil: 'load' });
        if (script)
          await page.waitForFunction(
            "document.querySelectorAll('.drawsmith-view[data-drawsmith-status=ok]').length === 2"
          );
        const seen = script
          ? await page.evaluate<string[]>('window.__grounds')
          : await page.evaluate<string[]>(GROUNDS);
        check(
          script
            ? "with the script, colors='system' is dark from the first paint and never changes"
            : "with no script, colors='system' is dark from the first paint",
          (script ? seen.length === 1 : true) && darkGround(seen[0]),
          seen.join(script ? ' then ' : ', ')
        );
        if (!script) {
          await page.goto(`${ORIGIN}/guide`, { waitUntil: 'load' });
          const fence = await page.evaluate<string>(FENCE_GROUND);
          check(
            "with no script, the Markdown plugin's colors: 'system' is dark",
            darkGround(fence),
            fence
          );
        }
        await context.close();
      }
      // The editing canvas hydrates with no warning and edits.
      console.log('\n/edit in WebKit');
      const context = await browser.newContext();
      const page = await context.newPage();
      const said: string[] = [];
      page.on('console', m => {
        if (m.type() === 'error' || m.type() === 'warning')
          said.push(`console.${m.type()}: ${m.text()}`);
      });
      page.on('pageerror', e => said.push(String(e)));
      await page.goto(`${ORIGIN}/edit`, { waitUntil: 'load' });
      await page.waitForFunction(
        "[...document.querySelectorAll('.drawsmith-canvas')].every(d => d.dataset.drawsmithStatus === 'ok' && d.querySelectorAll('[data-drawsmith-kind=node]').length === 3)"
      );
      await page.waitForTimeout(300);
      check(
        'the editing canvas hydrates with no console errors or hydration warnings',
        said.length === 0,
        said.slice(0, 3).join(' | ')
      );
      const heights = await page.evaluate<number[]>(
        "[...document.querySelectorAll('.drawsmith-canvas')].map(d => d.getBoundingClientRect().height)"
      );
      check(
        'one given no height, or only a smaller min-height, is 480 pixels tall',
        heights.length === 3 && heights[1] === 480 && heights[2] === 480,
        heights.join(', ')
      );
      const old = await page.evaluate<OldHeights>(OLD_BROWSER_HEIGHTS);
      check(
        'without contain-intrinsic-height (Safari before 17) they keep those heights, and a larger min-height wins',
        oldBrowserHolds(old),
        JSON.stringify(old)
      );
      const read = () =>
        page.evaluate<[string, number, number][]>(
          "JSON.parse(document.querySelector('[data-places=sized]').dataset.value)"
        );
      const before = await read();
      const node = page
        .locator(
          '.drawsmith-canvas [data-drawsmith-kind=node][data-drawsmith-id=pay]'
        )
        .first();
      await node.scrollIntoViewIfNeeded();
      const box = await node.boundingBox();
      if (box)
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(100);
      const after = await read();
      check(
        'a node pressed and moved with an arrow key moves in the document',
        movedRight(before, after, 'pay'),
        `${JSON.stringify(before)} -> ${JSON.stringify(after)}`
      );
      await context.close();
    } finally {
      await browser.close();
    }
  }

  cdp.close();
} catch (error) {
  failures++;
  console.error(error);
} finally {
  chrome.kill();
  server.kill();
  await chrome.exited;
  await server.exited;
  rmSync(profile, { recursive: true, force: true });
}

clearTimeout(watchdog);
console.log(`\nscreenshots: ${shots}`);
console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);
