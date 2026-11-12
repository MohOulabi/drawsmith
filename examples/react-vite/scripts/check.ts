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

import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { Cdp, findChrome } from './chrome.ts';

const HERE = join(import.meta.dir, '..');

function argument(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const chromePath = findChrome();
if (!chromePath) {
  console.log('Chrome not found (set CHROME_PATH): example check SKIPPED');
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
  '.svg': 'image/svg+xml',
};
const server = Bun.serve({
  port: 0,
  fetch(request) {
    const path = new URL(request.url).pathname;
    const file = join(DIST, path === '/' ? 'index.html' : path);
    if (!file.startsWith(DIST) || !existsSync(file))
      return new Response('not found', { status: 404 });
    return new Response(Bun.file(file), {
      headers: {
        'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
      },
    });
  },
});
const ORIGIN = DEV
  ? `http://localhost:${DEV_PORT}`
  : `http://127.0.0.1:${server.port}`;
if (DEV)
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(ORIGIN)).ok) break;
    } catch {}
    await Bun.sleep(100);
  }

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

let failures = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (!ok) failures++;
  console.log(
    `${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`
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

try {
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

  const errors: string[] = [];
  cdp.on('Runtime.exceptionThrown', p => {
    const d = p.exceptionDetails as {
      text: string;
      exception?: { description?: string };
    };
    errors.push(d.exception?.description ?? d.text);
  });
  cdp.on('Runtime.consoleAPICalled', p => {
    if (p.type === 'error' || p.type === 'warning')
      errors.push(
        `console.${p.type}: ${(
          p.args as { value?: unknown; description?: string }[]
        )
          .map(a => String(a.value ?? a.description))
          .join(' ')}`
      );
  });
  cdp.on('Log.entryAdded', p => {
    const e = p.entry as { level: string; text: string; url?: string };
    if (e.level === 'error') errors.push(`${e.text} ${e.url ?? ''}`);
  });
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');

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

  async function until(expression: string, ms = 10_000): Promise<boolean> {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (await evaluate<boolean>(expression)) return true;
      await Bun.sleep(25);
    }
    return false;
  }

  async function shot(
    name: string,
    clip?: { x: number; y: number; width: number; height: number }
  ) {
    await settle();
    const r = (await cdp.send('Page.captureScreenshot', {
      format: 'png',
      ...(clip ? { clip: { ...clip, scale: 2 } } : {}),
    })) as { data: string };
    await Bun.write(join(shots, `${name}.png`), Buffer.from(r.data, 'base64'));
  }

  const PLAY = '.canvas .ds-view';
  const nodeCount = (sel: string) =>
    evaluate<number>(
      `document.querySelectorAll('${sel} [data-kind="node"]').length`
    );

  /** The view of a diagram, read back from its transform. */
  async function view(
    sel: string
  ): Promise<{ x: number; y: number; zoom: number; scrollY: number }> {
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

  const wheel = (x: number, y: number, deltaX: number, deltaY: number) =>
    cdp.send('Input.dispatchMouseEvent', {
      type: 'mouseWheel',
      x,
      y,
      deltaX,
      deltaY,
    });
  const newGesture = () => Bun.sleep(350);

  /** Labels drawn outside their node's box, by node id. */
  const overflowing = (sel: string) =>
    evaluate<string[]>(`(() => {
      const out = [];
      for (const g of document.querySelectorAll('${sel} [data-kind="node"]')) {
        // The shape's outline; an icon node has none, its label being
        // under the glyph rather than in a box.
        const path = g.querySelector('.ds-shape path');
        if (!path) continue;
        // Screen boxes, so transforms on either element do not matter; a
        // pixel of slack for antialiasing.
        const box = path.getBoundingClientRect();
        for (const t of g.querySelectorAll('text')) {
          const b = t.getBoundingClientRect();
          if (b.left < box.left - 1 || b.right > box.right + 1)
            out.push(g.dataset.id + ': ' + t.textContent + ' (' + b.width.toFixed(1) + ' in ' + box.width.toFixed(1) + ')');
        }
      }
      return out;
    })()`);

  /** Replaces the editor's text as typing would. */
  async function type(text: string): Promise<void> {
    await evaluate(
      `(() => { const t = document.querySelector('textarea'); t.focus(); t.select(); })()`
    );
    await cdp.send('Input.insertText', { text });
  }

  // Load.
  console.log('\nloading');
  if (DEV) {
    // On its first visit Vite's dev server may find dependencies to
    // optimise and reload the page halfway; let that happen before
    // anything is checked.
    await cdp.send('Page.navigate', { url: ORIGIN });
    await until(
      `document.querySelectorAll('${PLAY} [data-kind="node"]').length > 0`
    );
    await Bun.sleep(1500);
    errors.length = 0;
  }
  await cdp.send('Page.navigate', { url: ORIGIN });
  const loaded = await until(
    `document.querySelectorAll('${PLAY} [data-kind="node"]').length > 0`
  );
  await evaluate('document.fonts.ready.then(() => true)');
  check('the first sample is drawn', loaded);
  const expected = await (async () => {
    const { fromMermaid } = await import(
      '../../../packages/core/src/mermaid/index.ts'
    );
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
    return [...used].map(w => ({ weight: w, loaded: document.fonts.check(w + ' 15px "Inter Arabic"') && [...document.fonts].some(f => f.family.replace(/"/g, '') === 'Inter Arabic' && f.weight === w && f.status === 'loaded') }));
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
    'labels are drawn in Inter Arabic',
    familyUsed.startsWith('"Inter Arabic"'),
    familyUsed
  );
  const over = await overflowing(PLAY);
  check('no label overflows its node', over.length === 0, over.join('; '));

  // Pan and zoom in the playground, which the host gives a height.
  console.log('\npan and zoom');
  const box = await rect(`${PLAY} svg`);
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  let a = await view(PLAY);
  const first = a;
  await cdp.send('Input.synthesizePinchGesture', {
    x: cx,
    y: cy,
    scaleFactor: 4,
    gestureSourceType: 'mouse',
  });
  let b = await view(PLAY);
  check(
    'a pinch zooms the diagram',
    b.zoom > a.zoom * 1.8 && b.scrollY === a.scrollY,
    `zoom ${a.zoom.toFixed(3)} -> ${b.zoom.toFixed(3)}`
  );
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

  // Theme.
  console.log('\ntheme');
  const fillOf = `getComputedStyle(document.querySelector('${PLAY} [data-kind="background"] path')).fill + ' / ' + getComputedStyle(document.querySelector('${PLAY} [data-kind="node"] text')).fill`;
  await evaluate(
    `[...document.querySelectorAll('.segmented label')].find(l => l.textContent === 'Light').click()`
  );
  await settle();
  await shot('01-playground-light');
  const lightFill = await evaluate<string>(fillOf);
  await evaluate(`(() => {
    const g = document.querySelector('${PLAY} svg > g');
    g.dataset.mark = 'before';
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
    return g.dataset.mark === 'before' && g.innerHTML === window.__items &&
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
    await evaluate(
      `[...document.querySelectorAll('.chip')].find(c => c.textContent === ${JSON.stringify(id)}).click()`
    );
    await until(`!document.querySelector('${PLAY}').hasAttribute('aria-busy')`);
    await evaluate('document.fonts.ready.then(() => true)');
    const o = await overflowing(PLAY);
    check(`${id}: no label overflows its node`, o.length === 0, o.join('; '));
    if (name === '12-icons') {
      const glyphs = await evaluate<number>(
        `document.querySelectorAll('${PLAY} [data-kind="node"] .ds-icon').length`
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
  await evaluate(
    `[...document.querySelectorAll('.chip')].find(c => c.textContent === 'Arabic and English').click()`
  );
  await until(`!document.querySelector('${PLAY}').hasAttribute('aria-busy')`);
  await evaluate(`document.querySelector('.zoom .percent').click()`);
  await Bun.sleep(300);
  await shot('06-arabic-actual-size', await rect(`${PLAY}`));
  await evaluate(
    `[...document.querySelectorAll('.segmented label')].find(l => l.textContent === 'Light').click()`
  );

  /** Where two texts first differ, with a little of each. */
  const difference = (a: string, b: string): string => {
    let i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    return `at ${i}: ${JSON.stringify(a.slice(Math.max(0, i - 40), i + 60))} vs ${JSON.stringify(b.slice(Math.max(0, i - 40), i + 60))}`;
  };

  // Streaming: "Stream it" feeds the sample to the diagram a few characters
  // at a time, at 60 tokens a second, as a model's reply arrives. Every
  // node's place on screen is read every frame: nothing may jump between
  // two frames, and the picture at the end must be the one drawn from the
  // whole text at once.
  // The sequence and radial layouts are loaded on demand, each from a file
  // of its own, so every type is drawn once in the built page.
  console.log('\nevery diagram type');
  for (const label of ['Sequence: OAuth', 'Class', 'ER', 'State', 'Mind map']) {
    await evaluate(
      `[...document.querySelectorAll('.chip')].find(c => c.textContent === ${JSON.stringify(label)}).click()`
    );
    await until(`!document.querySelector('${PLAY}').hasAttribute('aria-busy')`);
    const drawn = await evaluate<{ status: string; nodes: number }>(
      `({ status: document.querySelector('${PLAY}').dataset.status, nodes: document.querySelectorAll('${PLAY} [data-kind="node"]').length })`
    );
    check(
      `${label}: drawn`,
      drawn.status === 'ready' && drawn.nodes > 0,
      `${drawn.status}, ${drawn.nodes} nodes`
    );
  }

  console.log('\nstreaming');
  const streamFrames: number[] = [];
  for (const [id, label] of [
    ['architecture', 'Architecture'],
    ['checkout', 'Checkout flow'],
    ['payment', 'Sequence: payment'],
  ] as const) {
    await evaluate(
      `[...document.querySelectorAll('.chip')].find(c => c.textContent === ${JSON.stringify(label)}).click()`
    );
    await until(
      `document.querySelector('${PLAY}').dataset.status === 'ready' && !document.querySelector('${PLAY}').hasAttribute('aria-busy')`
    );
    await evaluate(`document.querySelector('.zoom .fit').click()`);
    await Bun.sleep(500);
    await settle();
    // The picture as text, each element's attributes in name order: an
    // element kept from the drawing before lists an attribute it gained
    // last, which changes nothing a reader sees.
    const picture = `(() => { const g = document.querySelector('${PLAY} svg > g'); const write = el => '<' + el.tagName + [...el.attributes].map(a => ' ' + a.name + '="' + a.value + '"').sort().join('') + '>' + [...el.childNodes].map(n => n.nodeType === 1 ? write(n) : n.textContent).join('') + '</' + el.tagName + '>'; return g.getAttribute('transform') + '\\n' + [...g.children].map(write).join(''); })()`;
    const whole = await evaluate<string>(picture);
    const run = await evaluate<{
      frames: number[];
      jump: number;
      at: string;
      drawn: number;
    }>(`new Promise(resolve => {
      const root = document.querySelector('${PLAY}');
      const button = document.querySelector('[data-testid=stream]');
      // A node's place is its top left corner: a box that grows as text
      // arrives (a fragment taking another message) grows from there.
      const places = () => {
        const out = new Map();
        for (const g of root.querySelectorAll('[data-kind="node"]')) {
          const r = g.getBoundingClientRect();
          out.set(g.dataset.id, [r.left, r.top]);
        }
        return out;
      };
      const frames = [];
      let last = 0;
      let before = places();
      let jump = 0;
      let at = '';
      let quietSince = 0;
      let drawn = 0;
      const tick = now => {
        if (last) frames.push(now - last);
        last = now;
        const here = places();
        // A frame the browser dropped carries two frames' movement; count
        // the movement per sixtieth of a second.
        const per = Math.max(1, (frames.at(-1) ?? 16.7) / 16.7);
        for (const [id, [x, y]] of here) {
          const p = before.get(id);
          if (!p) continue;
          const d = Math.hypot(x - p[0], y - p[1]) / per;
          if (d > jump) { jump = d; at = id + ' at frame ' + frames.length + ', ' + (frames.at(-1) ?? 0).toFixed(0) + ' ms after the one before'; }
        }
        drawn = Math.max(drawn, here.size);
        before = here;
        const done = button.textContent === 'Stream it' && !root.hasAttribute('aria-busy');
        if (!done) quietSince = 0;
        else if (!quietSince) quietSince = now;
        // The last drawing's movement, and the view's, last under two
        // seconds.
        if (quietSince && now - quietSince > 2500) return resolve({ frames, jump, at, drawn });
        requestAnimationFrame(tick);
      };
      button.click();
      requestAnimationFrame(tick);
    })`);
    streamFrames.push(...run.frames);
    // A node that glides moves at most about 14 pixels a frame (see
    // transition.ts), and the view following the diagram adds a little;
    // twenty-four is a jump.
    check(
      `${id}: no node jumps while it streams`,
      run.jump <= 24,
      `largest move between two frames ${run.jump.toFixed(1)} px (${run.at}), ${run.frames.length} frames`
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
  await until(`!document.querySelector('${PLAY}').hasAttribute('aria-busy')`);
  const status = await evaluate<string>(
    `document.querySelector('${PLAY}').dataset.status`
  );
  check(
    'a broken flowchart does not crash',
    ['ready', 'empty', 'error'].includes(status),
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
          const first = root.querySelector('[data-kind="node"][data-id="n0"]');
          if (first && first.textContent === 'Run ${run}' && root.querySelectorAll('[data-kind="node"]').length === ${n})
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
      const o = await overflowing(PLAY);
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
        const first = document.querySelector('${PLAY} [data-id="n0"]');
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
  // second. The bar is loose (a median frame
  // of 17.5 ms and one frame in twenty dropped), since headless Chrome on a
  // busy machine is noisy; scripts/bench.ts measures it properly.
  console.log('\nlarge diagram');
  await evaluate(
    `[...document.querySelectorAll('.chip')].find(c => c.textContent === 'Large: 2,000 services').click()`
  );
  const largeDrawn = await until(
    `document.querySelector('${PLAY}').dataset.status === 'ready' && !document.querySelector('${PLAY}').hasAttribute('aria-busy') && !!document.querySelector('${PLAY} [data-id="web_bff"]')`,
    120_000
  );
  check('the large sample is drawn', largeDrawn);
  if (largeDrawn) {
    await settle();
    // The 1 key on a focused node shows it at 100%, with its neighbours
    // round it (the middle of a diagram this size may be empty).
    await evaluate(
      `document.querySelector('${PLAY} [data-focus][tabindex="0"]').focus()`
    );
    for (const type of ['rawKeyDown', 'keyUp'])
      await cdp.send('Input.dispatchKeyEvent', {
        type,
        key: '1',
        code: 'Digit1',
        windowsVirtualKeyCode: 49,
      });
    await Bun.sleep(600);
    await settle();
    const nearNodes = await nodeCount(PLAY);
    check(
      'at 100%, only the nodes near the view are drawn',
      nearNodes > 0 && nearNodes < 500,
      `${nearNodes} of 2000`
    );
    const frames = await evaluate<number[]>(`new Promise(resolve => {
      const svg = document.querySelector('${PLAY} svg');
      const r = svg.getBoundingClientRect();
      const times = [];
      let last = 0;
      let i = 0;
      const tick = now => {
        if (last) times.push(now - last);
        last = now;
        if (i >= 240) return resolve(times);
        const t = (i++ / 240) * 2 * Math.PI;
        svg.dispatchEvent(new WheelEvent('wheel', {
          deltaX: Math.cos(t) * 30, deltaY: Math.sin(t) * 30,
          clientX: r.left + r.width / 2, clientY: r.top + r.height / 2,
          bubbles: true, cancelable: true,
        }));
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    })`);
    frames.sort((x, y) => x - y);
    const median = frames[Math.floor(frames.length / 2)] ?? 0;
    const p95 = frames[Math.ceil(frames.length * 0.95) - 1] ?? 0;
    check(
      'panning 2,000 nodes at 100% holds 60 frames a second',
      median <= 17.5 && p95 <= 34,
      `median ${median.toFixed(1)} ms, p95 ${p95.toFixed(1)} ms, worst ${(frames.at(-1) ?? 0).toFixed(1)} ms over ${frames.length} frames`
    );
    await shot('13-large-at-100');
    // Fit shows all of it, at a zoom far below the usual lowest: every
    // item is in view, so nothing is culled. Time a slow pan there.
    await evaluate(`document.querySelector('.zoom .fit').click()`);
    await Bun.sleep(600);
    await settle();
    const all = await nodeCount(PLAY);
    const fit = await view(PLAY);
    check(
      'Fit shows all 2,000 services',
      all === 2000 && fit.zoom < 0.1,
      `${all} nodes drawn at zoom ${fit.zoom.toFixed(4)}`
    );
    await shot('15-large-fitted');
    const whole = await evaluate<number[]>(`new Promise(resolve => {
      const svg = document.querySelector('${PLAY} svg');
      const r = svg.getBoundingClientRect();
      const times = [];
      let last = 0;
      let i = 0;
      const tick = now => {
        if (last) times.push(now - last);
        last = now;
        if (i >= 120) return resolve(times);
        const t = (i++ / 120) * 2 * Math.PI;
        svg.dispatchEvent(new WheelEvent('wheel', {
          deltaX: Math.cos(t) * 4, deltaY: Math.sin(t) * 4,
          clientX: r.left + r.width / 2, clientY: r.top + r.height / 2,
          bubbles: true, cancelable: true,
        }));
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    })`);
    whole.sort((x, y) => x - y);
    console.log(
      `     panning all 2,000 services, fitted: median ${(whole[Math.floor(whole.length / 2)] ?? 0).toFixed(1)} ms, p95 ${(whole[Math.ceil(whole.length * 0.95) - 1] ?? 0).toFixed(1)} ms, worst ${(whole.at(-1) ?? 0).toFixed(1)} ms over ${whole.length} frames`
    );
  }

  // The article: the page scrolls over fitted diagrams.
  console.log('\narticle');
  const ART = '.article .ds-view';
  const count = await evaluate<number>(
    `document.querySelectorAll('${ART}').length`
  );
  await until(
    `[...document.querySelectorAll('${ART}')].every(d => d.dataset.status === 'ready')`
  );
  check('three diagrams sit in the article', count === 3, String(count));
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
  await evaluate(
    `document.querySelectorAll('${ART}')[2].scrollIntoView({ block: 'center' })`
  );
  await shot('10-article-nested');

  // Accessibility: the keyboard walk over the architecture sample, and axe
  // over the whole page (the playground and the article) in both themes.
  console.log('\naccessibility');
  await cdp.send('Page.reload');
  await until(
    `document.querySelectorAll('${PLAY} [data-kind="node"]').length > 0`
  );
  const press = async (k: string, keyCode: number) => {
    const base = { key: k, code: k, windowsVirtualKeyCode: keyCode };
    await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
    await settle();
  };
  const focusedNode = () =>
    evaluate<string | null>(
      "document.activeElement?.getAttribute('data-focus') ?? null"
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
    await evaluate<boolean>("!!document.querySelector('.ds-focus-ring')")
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
  const AXE = readFileSync(
    createRequire(join(HERE, 'package.json')).resolve('axe-core/axe.min.js'),
    'utf8'
  );
  await evaluate(`(0, eval)(${JSON.stringify(AXE)})`);
  for (const mode of ['Light', 'Dark']) {
    await evaluate(
      `[...document.querySelectorAll('.segmented label')].find(l => l.textContent === '${mode}').click()`
    );
    await settle();
    const found = await evaluate<
      { id: string; nodes: number; help: string; targets: string }[]
    >(
      "axe.run(document, { resultTypes: ['violations'] }).then(r => r.violations.map(v => ({ id: v.id, nodes: v.nodes.length, help: v.help, targets: v.nodes.slice(0, 3).map(n => n.target.join(' ') + ': ' + ((n.any[0] || n.all[0] || {}).message || '')).join(' | ') })))"
    );
    check(
      `axe: no violations on the playground and article, ${mode.toLowerCase()}`,
      found.length === 0,
      found.map(v => `${v.id} x${v.nodes}: ${v.help} [${v.targets}]`).join('; ')
    );
  }

  // A narrow screen.
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true,
  });
  await cdp.send('Page.reload');
  await until(
    `document.querySelectorAll('${PLAY} [data-kind="node"]').length > 0`
  );
  await evaluate('window.scrollTo(0, 0)');
  await shot('11-phone');
  await cdp.send('Emulation.clearDeviceMetricsOverride');

  check(
    'no console errors',
    errors.length === 0,
    errors.slice(0, 5).join(' | ')
  );
  cdp.close();
} catch (error) {
  failures++;
  console.error(error);
} finally {
  chrome.kill();
  await chrome.exited;
  server.stop(true);
  devServer?.kill();
  rmSync(profile, { recursive: true, force: true });
}

console.log(`\nscreenshots: ${shots}`);
console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);
