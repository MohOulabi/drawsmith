// Frame gaps in the editor page while a view of many shadowed nodes is
// panned, zoomed and dragged. A measurement to run by hand, not a check.
// Run from examples/lineweight, with a folder holding shadows-100.json,
// shadows-300.json and shadows-650.json (documents of that many nodes):
//   bun scripts/study/shadow-speed.ts --docs <folder> --out <folder>
//     [--engine chrome|webkit] [--cpu 1|4] [--shadows none,low,high]
//     [--cases '100 all,650 all']
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  type Driver,
  ENGINE_NAME,
  engineArgument,
  openBrowser,
  serveFolder,
} from '@drawsmith/checks/browser';
import { buildExample, waitInPage } from '@drawsmith/checks/chrome';
import { percentile } from '@drawsmith/checks/timing';

const HERE = join(import.meta.dir, '..', '..');
const ENGINE = engineArgument();
const arg = (k: string): string | undefined =>
  process.argv.includes(k)
    ? process.argv[process.argv.indexOf(k) + 1]
    : undefined;
const OUT = arg('--out') as string;
const CPU = Number(arg('--cpu') ?? 1);
const SHADOWS = (arg('--shadows') ?? 'none,low,high').split(',');
const DOCS = arg('--docs') as string;
/** name, document size, how many nodes to have in view (0: as many as fit). */
const ALL_CASES: [string, number, number][] = [
  ['100 all', 100, 0],
  ['300 ~150', 300, 150],
  ['300 all', 300, 0],
  ['650 ~50', 650, 50],
  ['650 ~150', 650, 150],
  ['650 all', 650, 0],
];
const pick = arg('--cases')?.split(',');
const CASES = pick ? ALL_CASES.filter(c => pick.includes(c[0])) : ALL_CASES;
mkdirSync(OUT, { recursive: true });
const LOG = join(OUT, `speed.${ENGINE}.cpu${CPU}.md`);

const DIST = buildExample(HERE);
const server = serveFolder(DIST);
const browser: Driver = await openBrowser(ENGINE, { width: 1280, height: 800 });
const evaluate = <T>(e: string): Promise<T> => browser.evaluate<T>(e);
const until = waitInPage(evaluate);
const STORE = 'window.lineweightEditor.store';
const SESSION = 'window.lineweightEditor.session()';
const say = (line: string): void => {
  console.log(line);
  appendFileSync(LOG, `${line}\n`);
};
const stat = (xs: number[]): string =>
  xs.length
    ? `${percentile(xs, 50).toFixed(1)} / ${percentile(xs, 95).toFixed(1)}`
    : 'n/a';
const load = (): string => {
  const out = Bun.spawnSync(['uptime']).stdout.toString().trim();
  return out.slice(out.indexOf('load'));
};

const FRAMES = 90;
const run = (drive: string): Promise<number[]> =>
  evaluate<number[]>(`new Promise(done => {
    const s = ${SESSION};
    const v = s.viewport;
    const start = v.get();
    const gaps = [];
    let last = 0;
    let i = 0;
    const tick = now => {
      if (last) gaps.push(now - last);
      last = now;
      if (i >= ${FRAMES}) { v.set(start); return done(gaps.slice(5)); }
      ${drive}
      i++;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  })`);
const PAN = `v.set({ ...start, x: start.x + 120 * Math.sin(i / 12), y: start.y + 80 * Math.sin(i / 17) });`;
const ZOOM = `{ const z = start.zoom * (1 + 0.12 * Math.sin(i / 10)); const cx = innerWidth / 2, cy = innerHeight / 2; v.set({ zoom: z, x: cx - (cx - start.x) * z / start.zoom, y: cy - (cy - start.y) * z / start.zoom }); }`;

const startFrames = (): Promise<void> =>
  evaluate(
    `(() => { window.__gaps = []; let last = 0; window.__rec = true; const tick = now => { if (!window.__rec) return; if (last) window.__gaps.push(now - last); last = now; requestAnimationFrame(tick); }; requestAnimationFrame(tick); })()`
  );
const stopFrames = (): Promise<number[]> =>
  evaluate<number[]>(
    `(() => { window.__rec = false; return window.__gaps.slice(3); })()`
  );

async function info(): Promise<{
  nodes: number;
  cast: number;
  far: string | null;
  zoom: number;
  filters: number;
  copies: number;
}> {
  return evaluate(`(() => {
    const svg = document.querySelector('.drawsmith-canvas svg.drawsmith-diagram');
    const r = svg.getBoundingClientRect();
    const seen = g => { const b = g.getBoundingClientRect(); return b.right > r.left && b.left < r.right && b.bottom > r.top && b.top < r.bottom; };
    const nodes = [...svg.querySelectorAll('[data-drawsmith-kind=node]')].filter(seen);
    return {
      nodes: nodes.length,
      cast: nodes.filter(g => g.hasAttribute('data-drawsmith-shadow')).length,
      far: svg.getAttribute('data-drawsmith-far'),
      zoom: ${SESSION}.viewport.get().zoom,
      filters: svg.querySelectorAll('[filter]').length,
      copies: svg.querySelectorAll('.drawsmith-shadow-copies').length,
    };
  })()`);
}

async function settle(): Promise<void> {
  await Bun.sleep(700 * Math.max(1, CPU / 2));
  await evaluate(
    'new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))'
  );
}

/** Loads `doc`. */
async function loadDoc(doc: unknown): Promise<void> {
  const n = (doc as { nodes: unknown[] }).nodes.length;
  await evaluate(`(() => {
    ${STORE}.load(${JSON.stringify(doc)});
    ${STORE}.select([]);
  })()`);
  await until(
    `(${SESSION}?.getGeometry()?.nodes.length ?? 0) === ${n}`,
    120_000
  );
  await settle();
}

/** Centres on the middle node at a zoom showing about `want` nodes. */
async function view(want: number): Promise<void> {
  const centre = (z: number): Promise<void> =>
    evaluate(
      `(() => {
      const s = ${SESSION};
      const g = s.getGeometry();
      const xs = g.nodes.map(n => n.x + n.w / 2), ys = g.nodes.map(n => n.y + n.h / 2);
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      const r = document.querySelector('.drawsmith-canvas').getBoundingClientRect();
      s.viewport.set({ zoom: ${z}, x: r.width / 2 - cx * ${z}, y: r.height / 2 - cy * ${z} });
    })()`
    );
  if (want === 0) {
    await evaluate(`${SESSION}.viewport.fit()`);
    await settle();
    let i = await info();
    // Short of the far level, where shadows switch off.
    if (i.far || i.zoom < 0.2) {
      await centre(0.2);
      await settle();
      i = await info();
    }
    return;
  }
  let z = 1;
  for (let k = 0; k < 4; k++) {
    await centre(z);
    await settle();
    const i = await info();
    if (Math.abs(i.nodes - want) / want < 0.15) return;
    z = Math.max(0.2, z * Math.sqrt(i.nodes / want));
  }
}

async function dragTimes(count: number): Promise<number[]> {
  const at = await evaluate<{ x: number; y: number }>(`(() => {
    const s = ${SESSION};
    const g = s.getGeometry();
    const r = document.querySelector('.drawsmith-canvas').getBoundingClientRect();
    const c = s.viewport.toCanvas(r.left + r.width / 2, r.top + r.height / 2);
    const near = [...g.nodes].sort((a, b) => Math.hypot(a.x + a.w / 2 - c.x, a.y + a.h / 2 - c.y) - Math.hypot(b.x + b.w / 2 - c.x, b.y + b.h / 2 - c.y)).slice(0, ${count});
    ${STORE}.select(near.map(n => n.id));
    const first = near[0];
    return s.viewport.toClient(first.x + first.w / 2, first.y + 6);
  })()`);
  await Bun.sleep(300);
  await browser.mouse('move', at);
  await browser.mouse('down', at);
  await startFrames();
  for (let i = 1; i <= 60; i++) {
    await browser.mouse(
      'move',
      { x: at.x + 60 * Math.sin(i / 14), y: at.y + 40 * Math.sin(i / 9) },
      { pressed: true }
    );
    await Bun.sleep(16);
  }
  const gaps = await stopFrames();
  await browser.mouse('up', at);
  await Bun.sleep(400);
  await evaluate(`${STORE}.undo()`);
  await evaluate(`${STORE}.select([])`);
  await settle();
  return gaps;
}

try {
  await browser.goto(`${server.origin}/editor.html`);
  if (!(await until('!!window.lineweightEditor', 120_000)))
    throw new Error('editor did not load');
  await evaluate('document.fonts.ready.then(() => true)');
  if (CPU > 1) {
    if (!browser.send) throw new Error('this engine has no CPU throttle');
    await browser.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  }
  say(
    `\n## ${browser.version} (${ENGINE_NAME[ENGINE]}), CPU ${CPU}x, viewport 1280 by 800, median / p95 frame gap in ms; started ${new Date().toISOString()}, ${load()}`
  );
  say(
    '| Shadow | Case | In view (shadowed) | Filters, copy groups | Zoom | Pan | Zoom | Drag one | Drag 100 | Load |'
  );
  say('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  const docs = new Map<
    number,
    { nodes: { style?: Record<string, unknown> }[] }
  >();
  for (const n of [100, 300, 650])
    docs.set(
      n,
      JSON.parse(readFileSync(join(DOCS, `shadows-${n}.json`), 'utf8'))
    );
  for (const [name, size, want] of CASES) {
    for (const shadow of SHADOWS) {
      const doc = structuredClone(
        docs.get(size) as { nodes: { style?: Record<string, unknown> }[] }
      );
      for (const node of doc.nodes) {
        if (shadow === 'none') delete node.style?.shadow;
        else node.style = { ...node.style, shadow };
      }
      await loadDoc(doc);
      await view(want);
      const i = await info();
      const pan = await run(PAN);
      const zoom = await run(ZOOM);
      const one = await dragTimes(1);
      const many = await dragTimes(100);
      say(
        `| ${shadow} | ${name} | ${i.nodes} (${i.cast}) | ${i.filters}, ${i.copies} | ${i.zoom.toFixed(2)}${i.far ? ` far ${i.far}` : ''} | ${stat(pan)} | ${stat(zoom)} | ${stat(one)} | ${stat(many)} | ${load()} |`
      );
    }
  }
  if (browser.errors.length)
    say(`\npage errors: ${browser.errors.slice(0, 5).join(' | ')}`);
} finally {
  await browser.close();
  server.stop();
}
