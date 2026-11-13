// Times the viewer in a real, headless Chrome: frames while panning and
// zooming large diagrams, and each step of the chain from a document to the
// picture. Not a check; it prints numbers for a person to read.
//
//   bun scripts/bench.ts                      (from examples/react-vite)
//   bun scripts/bench.ts --runs 5 --sizes 200,2000 --skip chain
//
// The diagrams are services-2000 and deps-5000 from corpus/stress, and the
// first 200 nodes of services-2000 (with the groups and edges among them).
// Each is laid out once in Bun and kept in a cache folder, keyed by the
// document and the built packages, so later runs start at once.
//
// A synthetic wheel event is dispatched on the diagram every frame, while
// Chrome records a trace. Two numbers come out for each frame: the time
// from one frame to the next as the page sees it (16.7 ms when every frame
// is drawn at 60 a second, 33 ms when one is dropped), and how long the
// page's main thread was busy in that frame (script, React, style, layout
// and recording the paint), which says how much room is left.

import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { cpus, loadavg, tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { Cdp, findChrome } from './chrome.ts';

const HERE = join(import.meta.dir, '..');
const ROOT = join(HERE, '../..');
const CACHE = join(tmpdir(), 'drawsmith-bench');

function argument(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const RUNS = Number(argument('runs') ?? 3);
const CHAIN_RUNS = Number(argument('chain-runs') ?? 2);
const SIZES = (argument('sizes') ?? '200,2000,5000').split(',').map(Number);
const SKIP = new Set((argument('skip') ?? '').split(','));
const FRAMES = 300;

const chromePath = findChrome();
if (!chromePath) {
  console.log('Chrome not found (set CHROME_PATH): bench SKIPPED');
  process.exit(0);
}

interface Doc {
  nodes: { id: string; group?: string }[];
  edges: { from: string; to: string }[];
  groups?: { id: string; group?: string }[];
}

/** The first `count` nodes of a document, the groups that hold them and
 *  the edges between them. */
function firstNodes(doc: Doc, count: number): Doc {
  const nodes = doc.nodes.slice(0, count);
  const ids = new Set(nodes.map(n => n.id));
  const groups = new Map((doc.groups ?? []).map(g => [g.id, g]));
  const keep = new Set<string>();
  for (const n of nodes) {
    let g = n.group;
    while (g !== undefined && !keep.has(g)) {
      keep.add(g);
      g = groups.get(g)?.group;
    }
  }
  return {
    ...doc,
    nodes,
    edges: doc.edges.filter(e => ids.has(e.from) && ids.has(e.to)),
    groups: (doc.groups ?? []).filter(g => keep.has(g.id)),
  };
}

const read = (file: string): Doc =>
  JSON.parse(readFileSync(join(ROOT, 'corpus/stress', file), 'utf8'));

const DIAGRAMS: { size: number; name: string; doc: () => Doc }[] = [
  {
    size: 200,
    name: 'services-200',
    doc: () => firstNodes(read('services-2000.json'), 200),
  },
  { size: 2000, name: 'services-2000', doc: () => read('services-2000.json') },
  { size: 5000, name: 'deps-5000', doc: () => read('deps-5000.json') },
].filter(d => SIZES.includes(d.size));

/** A hash of every built file of the two packages a drawing comes from, so
 *  a rebuilt engine lays the diagrams out again. */
function buildHash(): string {
  const hash = createHash('sha256');
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir).sort()) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (name.endsWith('.js')) hash.update(readFileSync(path));
    }
  };
  walk(join(ROOT, 'packages/core/dist'));
  walk(join(ROOT, 'packages/react/dist'));
  return hash.digest('hex').slice(0, 12);
}

// Lay each diagram out once, as a server would, and keep it.
mkdirSync(CACHE, { recursive: true });
const built = buildHash();
const { prepareDiagram } = await import('@drawsmith/react/server');
const files: Record<string, { view: string; doc: string }> = {};
for (const d of DIAGRAMS) {
  const doc = d.doc();
  const text = JSON.stringify(doc);
  const key = createHash('sha256')
    .update(text)
    .update(built)
    .digest('hex')
    .slice(0, 12);
  const view = `${d.name}-${key}.view.json`;
  const docFile = `${d.name}.doc.json`;
  writeFileSync(join(CACHE, docFile), text);
  if (!existsSync(join(CACHE, view))) {
    const t = performance.now();
    const prepared = await prepareDiagram({ doc });
    if (prepared.status !== 'ok')
      throw new Error(`${d.name} did not draw: ${prepared.status}`);
    writeFileSync(join(CACHE, view), JSON.stringify({ doc, prepared }));
    console.log(
      `laid out ${d.name} in Bun in ${Math.round(performance.now() - t)} ms`
    );
  }
  files[d.name] = { view, doc: docFile };
}

const build = Bun.spawnSync(['bunx', 'vite', 'build', '--logLevel', 'error'], {
  cwd: HERE,
  stdout: 'inherit',
  stderr: 'inherit',
});
if (build.exitCode !== 0) throw new Error('vite build failed');
const DIST = join(HERE, 'dist');
const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
};
const server = Bun.serve({
  port: 0,
  fetch(request) {
    const path = new URL(request.url).pathname;
    const file = path.startsWith('/bench-data/')
      ? join(CACHE, path.slice('/bench-data/'.length))
      : join(DIST, path === '/' ? 'index.html' : path);
    if (!(file.startsWith(DIST) || file.startsWith(CACHE)) || !existsSync(file))
      return new Response('not found', { status: 404 });
    return new Response(Bun.file(file), {
      headers: {
        'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
      },
    });
  },
});
const ORIGIN = `http://127.0.0.1:${server.port}`;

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
    '--window-size=1400,900',
    'about:blank',
  ],
  { stdout: 'ignore', stderr: 'ignore' }
);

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

function quantile(sorted: number[], q: number): number {
  if (!sorted.length) return Number.NaN;
  const i = Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1);
  return sorted[Math.max(0, i)] as number;
}

function summary(times: number[]): string {
  const s = [...times].sort((a, b) => a - b);
  const f = (n: number) => n.toFixed(1).padStart(6);
  return `median ${f(quantile(s, 0.5))}  p95 ${f(quantile(s, 0.95))}  worst ${f(s.at(-1) ?? Number.NaN)} ms  (${s.length} frames)`;
}

/** What else the machine is doing, for reading the numbers. */
function machine(): string {
  const top = Bun.spawnSync(['ps', '-Ao', 'pcpu,comm', '-r'])
    .stdout.toString()
    .split('\n')
    .slice(1, 6)
    .map(l => l.trim().replace(/\s+/, '% '))
    .map(l => l.replace(/^(\S+) .*\/([^/]+)$/, '$1 $2'))
    .join(', ');
  return `${cpus()[0]?.model ?? 'unknown CPU'}, ${cpus().length} cores; load ${loadavg()
    .map(n => n.toFixed(1))
    .join(' ')}; busiest: ${top}`;
}

try {
  const port = await devtoolsPort();
  const targets = (await (
    await fetch(`http://127.0.0.1:${port}/json/list`)
  ).json()) as { type: string; webSocketDebuggerUrl: string }[];
  const target = targets.find(t => t.type === 'page');
  if (!target) throw new Error('no page target');
  const cdp = await Cdp.open(target.webSocketDebuggerUrl);
  const version = (await cdp.send('Browser.getVersion')) as {
    product: string;
  };
  console.log(`${version.product}, headless`);
  console.log(machine());
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');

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

  async function open(query: string, ms: number): Promise<void> {
    await cdp.send('Page.navigate', { url: `${ORIGIN}/bench.html?${query}` });
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const state = await evaluate<{ ready: boolean; error?: string } | null>(
        'window.bench ? { ready: window.bench.ready, error: window.bench.error } : null'
      ).catch(() => null);
      if (state?.error) throw new Error(state.error);
      if (state?.ready) return;
      await Bun.sleep(50);
    }
    throw new Error(`${query} was not ready in ${ms} ms`);
  }

  /** Runs `expression` while Chrome records a trace, and gives back the
   *  trace's events. */
  async function traced(
    expression: string
  ): Promise<Record<string, unknown>[]> {
    const events: Record<string, unknown>[] = [];
    const done = new Promise<void>(resolve => {
      cdp.on('Tracing.dataCollected', p => {
        events.push(...(p.value as Record<string, unknown>[]));
      });
      cdp.on('Tracing.tracingComplete', () => resolve());
    });
    await cdp.send('Tracing.start', {
      transferMode: 'ReportEvents',
      traceConfig: {
        includedCategories: [
          'cc',
          'benchmark',
          'devtools.timeline',
          'disabled-by-default-devtools.timeline.frame',
          'toplevel',
          '__metadata',
        ],
      },
    });
    await evaluate(expression);
    await cdp.send('Tracing.end');
    await done;
    return events;
  }

  /** Pans or zooms for `count` frames, and gives back the time between
   *  frames and the main thread's busy time in each. */
  async function frames(
    kind: 'pan' | 'zoom',
    count: number
  ): Promise<{ interval: number[]; busy: number[] }> {
    let interval: number[] = [];
    const events = await traced(
      `window.bench.frames('${kind}', ${count}).then(t => { window.__intervals = t; })`
    );
    interval = await evaluate<number[]>('window.__intervals');
    // The page's main thread: the one that ran the animation frames.
    const main = new Map<string, number>();
    for (const e of events)
      if (e.name === 'FireAnimationFrame') {
        const k = `${e.pid}:${e.tid}`;
        main.set(k, (main.get(k) ?? 0) + 1);
      }
    const [thread] = [...main.entries()].sort((a, b) => b[1] - a[1])[0] ?? [];
    const on = (e: Record<string, unknown>) => `${e.pid}:${e.tid}` === thread;
    const starts = events
      .filter(
        e => on(e) && e.name === 'ProxyMain::BeginMainFrame' && e.ph === 'X'
      )
      .map(e => e.ts as number)
      .sort((a, b) => a - b);
    const tasks = events
      .filter(
        e =>
          on(e) &&
          e.ph === 'X' &&
          e.cat === 'toplevel' &&
          String(e.name).endsWith('RunTask')
      )
      .map(e => [e.ts as number, (e.ts as number) + ((e.dur as number) ?? 0)]);
    const busy: number[] = [];
    for (let i = 1; i < starts.length; i++) {
      const from = starts[i - 1] as number;
      const to = starts[i] as number;
      let sum = 0;
      for (const [a, b] of tasks)
        sum += Math.max(
          0,
          Math.min(b as number, to) - Math.max(a as number, from)
        );
      busy.push(sum / 1000);
    }
    return { interval, busy };
  }

  /** 100%, with the first node in reading order in view: the middle of a
   *  large layout can be empty. */
  const at100 = async (): Promise<void> => {
    await evaluate('window.bench.handle.zoomTo(1)');
    await settle();
    await evaluate('window.bench.handle.focusNode()');
    await settle();
  };

  const settle = async (): Promise<void> => {
    await Bun.sleep(400);
    await evaluate(
      'new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))'
    );
  };

  if (!SKIP.has('frames')) {
    console.log(
      `\nframes: ${RUNS} runs of ${FRAMES} frames each; time between frames, then main thread busy per frame`
    );
    for (const d of DIAGRAMS) {
      const all: Record<string, { interval: number[]; busy: number[] }> = {};
      const add = async (name: string, kind: 'pan' | 'zoom') => {
        const r = await frames(kind, FRAMES);
        const into = all[name] ?? { interval: [], busy: [] };
        into.interval.push(...r.interval);
        into.busy.push(...r.busy);
        all[name] = into;
      };
      let drawn = '';
      let drawnOut = '';
      for (let run = 0; run < RUNS; run++) {
        await open(`view=${files[d.name]?.view}`, 60_000);
        await at100();
        await add('pan at 100%', 'pan');
        drawn = await evaluate<string>(
          "String(document.querySelectorAll('.drawsmith-view svg g[data-drawsmith-kind]').length)"
        );
        // Fitted, the whole diagram is in view and a pan cannot move it;
        // twice the fitted zoom shows a quarter of it, most of it drawn.
        await evaluate('window.bench.handle.fit()');
        await settle();
        await evaluate(
          'window.bench.handle.zoomTo(window.bench.handle.getViewport().zoom * 2)'
        );
        await settle();
        drawnOut = await evaluate<string>(
          "document.querySelectorAll('.drawsmith-view svg g[data-drawsmith-kind]').length + ' at zoom ' + window.bench.handle.getViewport().zoom.toFixed(3)"
        );
        await add('pan, 2x fitted', 'pan');
        await at100();
        await add('zoom out and in', 'zoom');
      }
      console.log(
        `  ${d.name} (${d.size} nodes; ${drawn} items drawn at 100%, ${drawnOut} at 2x fitted)`
      );
      for (const [name, r] of Object.entries(all)) {
        console.log(`    ${name.padEnd(16)} frame ${summary(r.interval)}`);
        console.log(`    ${''.padEnd(16)} busy  ${summary(r.busy)}`);
      }
    }
  }

  if (!SKIP.has('chain')) {
    console.log(
      `\nchain: document to picture in the browser, ms, ${CHAIN_RUNS} runs each`
    );
    for (const d of DIAGRAMS) {
      for (let run = 0; run < CHAIN_RUNS; run++) {
        await open(`chain=${files[d.name]?.doc}`, 300_000);
        const t = await evaluate<Record<string, number>>('window.bench.chain');
        const f = (k: string) => Math.round(t[k] ?? Number.NaN);
        console.log(
          `  ${d.name.padEnd(14)} import ${f('import')}  sizing ${f('sizing')}  layout ${f('layout')}  scene ${f('scene')}  drawing ${f('drawing')}  (${t.nodes} nodes, ${t.items} items)`
        );
      }
    }
  }
  console.log(`\n${machine()}`);
  cdp.close();
} finally {
  chrome.kill();
  await chrome.exited;
  server.stop(true);
  rmSync(profile, { recursive: true, force: true });
}
