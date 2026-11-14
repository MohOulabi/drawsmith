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
// - pan and zoom work after hydration, the keyboard walks the nodes in
//   reading order, and axe finds no violations, in light and dark.
//
// Chrome is found at CHROME_PATH or the standard paths; without it the check
// skips and says so. `--dev` runs against `next dev` instead of a build;
// `--shots <dir>` keeps screenshots there.
//
//   bun run check            (from examples/next-app)

import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const HERE = join(import.meta.dir, '..');
const PORT = 3143;
const ORIGIN = `http://localhost:${PORT}`;
const DEV = process.argv.includes('--dev');
const CANDIDATES = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
];

function findChrome(): string | undefined {
  const env = process.env.CHROME_PATH;
  if (env) return existsSync(env) ? env : undefined;
  return CANDIDATES.find(p => existsSync(p));
}

function argument(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

type Listener = (params: Record<string, unknown>) => void;

/** The smallest DevTools protocol client that does the job, with events. */
class Cdp {
  private id = 0;
  private pending = new Map<
    number,
    {
      resolve: (v: Record<string, unknown>) => void;
      reject: (e: Error) => void;
    }
  >();
  private listeners = new Map<string, Listener[]>();
  private constructor(private socket: WebSocket) {
    socket.addEventListener('message', event => {
      const msg = JSON.parse(String(event.data));
      if (msg.method) {
        for (const fn of this.listeners.get(msg.method) ?? []) fn(msg.params);
        return;
      }
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      if (msg.error) p.reject(new Error(JSON.stringify(msg.error)));
      else p.resolve(msg.result ?? {});
    });
  }

  static open(url: string): Promise<Cdp> {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(url);
      socket.addEventListener('open', () => resolve(new Cdp(socket)));
      socket.addEventListener('error', () => reject(new Error('no socket')));
    });
  }

  on(method: string, fn: Listener): void {
    this.listeners.set(method, [...(this.listeners.get(method) ?? []), fn]);
  }

  send(
    method: string,
    params: Record<string, unknown> = {}
  ): Promise<Record<string, unknown>> {
    const id = ++this.id;
    this.socket.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
    });
  }

  close(): void {
    this.socket.close();
  }
}

const chromePath = findChrome();
if (!chromePath) {
  console.log('Chrome not found (set CHROME_PATH): Next example check SKIPPED');
  process.exit(0);
}

const shots =
  argument('shots') ?? mkdtempSync(join(tmpdir(), 'drawsmith-next-'));
mkdirSync(shots, { recursive: true });
const AXE = readFileSync(
  createRequire(join(HERE, 'package.json')).resolve('axe-core/axe.min.js'),
  'utf8'
);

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

if (!DEV) {
  const build = Bun.spawnSync(['bunx', 'next', 'build'], {
    cwd: HERE,
    stdout: 'ignore',
    stderr: 'inherit',
  });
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
  console.log(DEV ? 'next dev' : 'next build and start');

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

  async function until(expression: string, ms = 15_000): Promise<boolean> {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      try {
        if (await evaluate<boolean>(expression)) return true;
      } catch {}
      await Bun.sleep(25);
    }
    return false;
  }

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
    await until("document.readyState === 'complete'");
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
    await evaluate(`window.axe ? 0 : (0, eval)(${JSON.stringify(AXE)})`);
    for (const mode of ['light', 'dark'] as const) {
      await evaluate(
        `document.documentElement.classList.toggle('dark', ${mode === 'dark'}), document.documentElement.classList.toggle('light', ${mode === 'light'})`
      );
      await settle();
      const found = await evaluate<
        { id: string; nodes: number; help: string }[]
      >(
        `axe.run(document, { resultTypes: ['violations'] }).then(r => r.violations.map(v => ({ id: v.id, nodes: v.nodes.length, help: v.help })))`
      );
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
  await until(live());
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
  errors.length = 0;
  workers.length = 0;
  await open('/client');
  check(
    'the diagram is drawn',
    await until(
      "document.querySelector('.drawsmith-view')?.dataset.drawsmithStatus === 'ok'"
    )
  );
  await until(live());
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
  await until(
    "document.querySelector('.drawsmith-view')?.dataset.drawsmithStatus === 'ok'"
  );
  await shot('03-client');
  await axe('/client');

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
  await shot('04-static-dark-no-script');
  errors.length = 0;
  await open('/static');
  await axe('/static');
  check(
    'no console errors',
    errors.length === 0,
    errors.slice(0, 3).join(' | ')
  );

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
