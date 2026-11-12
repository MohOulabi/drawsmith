// Builds the example, serves it, and drives the editing page in a real,
// headless Chrome over the DevTools protocol, with real pointer and key
// events: selecting (a node in a frame, the frame by its title), the
// selection rectangle, dragging with the edges following, snapping with
// its guide and without it while Alt is held, resizing with a handle,
// undo and redo, Escape, the first layout of a Mermaid import, frame
// times at 200 and 2,000 nodes with snapping on, two canvases on one
// page, and axe in light and dark.
//
// Chrome is found at CHROME_PATH or the standard paths; without it the check
// skips and says so. Screenshots go to the folder given with --shots (or a
// temporary one), to be looked at by a person.
//
//   bun scripts/check-edit.ts            (from examples/react-vite)
//   bun scripts/check-edit.ts --shots /some/folder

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
import type { DiagramDoc, Geometry, Point, Rect } from '@drawsmith/core';
import {
  edgesThroughNodes,
  routingProblems,
} from '../../../packages/core/src/routing/test-checks.ts';
import { Cdp, findChrome } from './chrome.ts';

const HERE = join(import.meta.dir, '..');

function argument(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const chromePath = findChrome();
if (!chromePath) {
  console.log('Chrome not found (set CHROME_PATH): editor check SKIPPED');
  process.exit(0);
}

const shots =
  argument('shots') ?? mkdtempSync(join(tmpdir(), 'drawsmith-edit-shots-'));
mkdirSync(shots, { recursive: true });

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

function percentile(xs: number[], p: number): number {
  const s = xs.slice().sort((a, b) => a - b);
  if (s.length === 0) return Number.NaN;
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] as number;
}

const SHIFT = 8;
const CTRL = 2;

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
  // The page follows the reader's setting; start in light.
  await cdp.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: 'light' }],
  });
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1400,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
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
      if (await evaluate<boolean>(expression)) return true;
      await Bun.sleep(25);
    }
    return false;
  }

  async function shot(name: string): Promise<void> {
    await settle();
    const r = (await cdp.send('Page.captureScreenshot', {
      format: 'png',
    })) as { data: string };
    await Bun.write(join(shots, `${name}.png`), Buffer.from(r.data, 'base64'));
  }

  // The page under test, reached through what edit.tsx leaves on window.
  const ED = (i = 0) => `window.editPage.canvases[${i}].getEditor()`;
  const STORE = (i = 0) => `window.editPage.stores[${i}]`;
  const doc = (i = 0) =>
    evaluate<string>(`JSON.stringify(${STORE(i)}.getState().doc)`);
  const state = (i = 0) =>
    evaluate<{
      selection: string[];
      canUndo: boolean;
      canRedo: boolean;
      gesture: boolean;
    }>(
      `(() => { const s = ${STORE(i)}.getState(); return { selection: [...s.selection], canUndo: s.canUndo, canRedo: s.canRedo, gesture: s.gesture }; })()`
    );
  const geometry = (i = 0) =>
    evaluate<Geometry>(`JSON.parse(JSON.stringify(${ED(i)}.getGeometry()))`);
  const ready = (i = 0) =>
    until(
      `!!window.editPage?.canvases[${i}]?.getEditor() && ${ED(i)}.getStatus() === 'ready' && !!${ED(i)}.getGeometry()`
    );
  /** A canvas point on screen. */
  const toScreen = (p: Point, i = 0) =>
    evaluate<Point>(
      `(() => { const p = ${ED(i)}.viewport.toClient(${p.x}, ${p.y}); return { x: p.x, y: p.y }; })()`
    );
  async function centreOf(id: string, i = 0): Promise<Point> {
    const g = await geometry(i);
    const b = g.nodes.find(n => n.id === id);
    if (!b) throw new Error(`no node ${id}`);
    return toScreen({ x: b.x + b.w / 2, y: b.y + b.h / 2 }, i);
  }

  const mouse = (
    type: 'mousePressed' | 'mouseMoved' | 'mouseReleased',
    at: Point,
    modifiers = 0,
    pressed = false
  ) =>
    cdp.send('Input.dispatchMouseEvent', {
      type,
      x: at.x,
      y: at.y,
      modifiers,
      button: type === 'mouseMoved' && !pressed ? 'none' : 'left',
      buttons: pressed || type === 'mousePressed' ? 1 : 0,
      clickCount: type === 'mouseMoved' ? 0 : 1,
      pointerType: 'mouse',
    });

  async function click(at: Point, modifiers = 0): Promise<void> {
    await mouse('mouseMoved', at, modifiers);
    await mouse('mousePressed', at, modifiers);
    await mouse('mouseReleased', at, modifiers);
    await settle();
  }

  /** Presses at `from` and moves in `steps` steps of one frame each to
   *  `to`; `each` runs after every step. Lets go unless `hold`. */
  async function drag(
    from: Point,
    to: Point,
    steps: number,
    options: {
      modifiers?: number;
      hold?: boolean;
      each?: (step: number) => Promise<void>;
      path?: (t: number) => Point;
    } = {}
  ): Promise<void> {
    const mods = options.modifiers ?? 0;
    await mouse('mouseMoved', from, mods);
    await mouse('mousePressed', from, mods);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const p = options.path?.(t) ?? {
        x: from.x + (to.x - from.x) * t,
        y: from.y + (to.y - from.y) * t,
      };
      await mouse('mouseMoved', p, mods, true);
      await Bun.sleep(16);
      await options.each?.(i);
    }
    if (!options.hold) {
      await mouse('mouseReleased', to, mods);
      await settle();
    }
  }

  /** A screenshot in light and another in dark. */
  async function shotBoth(name: string): Promise<void> {
    await shot(`${name}-light`);
    await evaluate(
      "document.documentElement.classList.add('dark'); document.documentElement.classList.remove('light')"
    );
    await shot(`${name}-dark`);
    await evaluate(
      "document.documentElement.classList.remove('dark'); document.documentElement.classList.add('light')"
    );
    await settle();
  }

  async function key(
    k: string,
    code: string,
    vk: number,
    modifiers = 0
  ): Promise<void> {
    for (const type of ['rawKeyDown', 'keyUp'] as const)
      await cdp.send('Input.dispatchKeyEvent', {
        type,
        key: k,
        code,
        windowsVirtualKeyCode: vk,
        modifiers,
      });
    await settle();
  }

  async function chooseSample(id: string): Promise<void> {
    await evaluate(`(() => {
      const s = document.querySelector('.edit-sample select');
      const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
      set.call(s, '${id}');
      s.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
  }

  /** Does the end of an edge at a node's box lie on that box's outline:
   *  inside the box grown by a pixel and a half, and no deeper in than a
   *  shape's outline can be from its box. */
  function endsOnOutline(
    g: Geometry,
    d: DiagramDoc,
    id: string
  ): { checked: number; off: string[] } {
    const box = g.nodes.find(n => n.id === id);
    const off: string[] = [];
    let checked = 0;
    if (!box) return { checked, off: [`no box for ${id}`] };
    for (const e of d.edges) {
      if (e.from !== id && e.to !== id) continue;
      const p = g.edges.find(x => x.id === e.id);
      if (!p) continue;
      const ends = [
        ...(e.from === id ? [p.points[0]] : []),
        ...(e.to === id ? [p.points.at(-1)] : []),
      ];
      for (const q of ends) {
        if (!q) continue;
        checked++;
        const inside =
          q.x >= box.x - 1.5 &&
          q.x <= box.x + box.w + 1.5 &&
          q.y >= box.y - 1.5 &&
          q.y <= box.y + box.h + 1.5;
        const depth = Math.min(
          q.x - box.x,
          box.x + box.w - q.x,
          q.y - box.y,
          box.y + box.h - q.y
        );
        if (!inside || depth > Math.min(box.w, box.h) / 4)
          off.push(`${e.id} at (${q.x}, ${q.y})`);
      }
    }
    return { checked, off };
  }

  /** The frame of the group a node sits in directly. */
  function frameOf(g: Geometry, d: DiagramDoc, id: string): Rect | undefined {
    const group = d.nodes.find(n => n.id === id)?.group;
    return g.groups.find(f => f.id === group);
  }

  function holds(outer: Rect | undefined, inner: Rect | undefined): boolean {
    if (!outer || !inner) return false;
    return (
      inner.x >= outer.x &&
      inner.y >= outer.y &&
      inner.x + inner.w <= outer.x + outer.w &&
      inner.y + inner.h <= outer.y + outer.h
    );
  }

  /** Starts timing frames in the page: the interval between frames and the
   *  time from the start of each frame until the page is ready for the
   *  next task (after the frame's work, React and painting). */
  const startTiming = () =>
    evaluate(`(() => {
      const t = window.__timing = { intervals: [], busy: [], run: true, last: 0, drew: false, snapped: 0 };
      // Only frames in which the editor drew something are timed.
      const ed = ${ED()};
      t.off = ed.subscribe(() => { t.drew = true; if (ed.getOverlay().guides.length) t.snapped++; });
      const loop = now => {
        if (!t.run) return;
        const start = performance.now();
        if (t.last) t.intervals.push(now - t.last);
        t.last = now;
        const ch = new MessageChannel();
        ch.port1.onmessage = () => {
          if (t.drew) t.busy.push(performance.now() - start);
          t.drew = false;
        };
        ch.port2.postMessage(0);
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    })()`);
  const stopTiming = () =>
    evaluate<{ intervals: number[]; busy: number[]; snapped: number }>(
      `(() => { const t = window.__timing; t.run = false; t.off(); return { intervals: t.intervals, busy: t.busy, snapped: t.snapped }; })()`
    );

  /** Drags one node about for a couple of seconds and reports frame times. */
  async function timeDrag(
    label: string,
    id: string
  ): Promise<{ busy: number[]; intervals: number[]; snapped: number }> {
    const c = await centreOf(id);
    await startTiming();
    await drag(c, c, 120, {
      path: t => ({
        x: c.x + 120 * Math.sin(t * Math.PI * 2),
        y: c.y + 80 * Math.sin(t * Math.PI * 4),
      }),
    });
    const t = await stopTiming();
    // The first frames include the press itself.
    const busy = t.busy.slice(1);
    const intervals = t.intervals.slice(3);
    console.log(
      `     ${label}: ${busy.length} frames drawn; frame time median ${percentile(busy, 50).toFixed(1)} ms, p95 ${percentile(busy, 95).toFixed(1)} ms, max ${Math.max(...busy).toFixed(1)} ms; frame interval median ${percentile(intervals, 50).toFixed(1)} ms, p95 ${percentile(intervals, 95).toFixed(1)} ms, ${intervals.filter(x => x > 25).length} of ${intervals.length} frames late; snapped in ${t.snapped} updates`
    );
    return { busy, intervals, snapped: t.snapped };
  }

  // Load.
  console.log('\nloading');
  await cdp.send('Page.navigate', { url: `${ORIGIN}/edit.html` });
  check('the editor draws the architecture sample', await ready());
  await evaluate('document.fonts.ready.then(() => true)');
  await settle();
  const loadedDoc = JSON.parse(await doc()) as DiagramDoc;
  const firstGeometry = await geometry();
  check(
    'every node of the Mermaid import has a position after the first layout',
    loadedDoc.nodes.every(
      n => n.hidden || (n.x !== undefined && n.y !== undefined)
    ),
    `${loadedDoc.nodes.filter(n => n.x !== undefined).length} of ${loadedDoc.nodes.length}`
  );
  check(
    'the positions are where the nodes are drawn',
    firstGeometry.nodes.every(b => {
      const n = loadedDoc.nodes.find(m => m.id === b.id);
      return n?.x === b.x && n?.y === b.y;
    })
  );
  check(
    'that first layout is not an undo step',
    !(await state()).canUndo &&
      (await evaluate<boolean>(
        "document.querySelector('.edit-tools button').disabled"
      ))
  );
  await shot('01-loaded');

  // Selecting.
  console.log('\nselecting');
  // Every node of this sample sits in a subgraph, drawn as a frame: a
  // frame is a container, so a click on a node selects the node, and a
  // click on the frame's title selects the frame.
  await click(await centreOf('W'));
  const one = (await state()).selection;
  check(
    'a click on a node inside a frame selects the node',
    one.join() === 'W',
    JSON.stringify(one)
  );
  await click(await centreOf('CDN'), SHIFT);
  const two = (await state()).selection;
  check('Shift-click adds', two.join() === 'W,CDN', JSON.stringify(two));
  const readout = await evaluate<string>(
    "document.querySelector('.edit-selection').textContent"
  );
  const told = await evaluate<string>(
    "document.querySelector('.ds-canvas [role=status]').textContent"
  );
  check(
    'the readout and the status region say what is selected',
    readout === '2 nodes selected' && told === readout,
    `${readout} / ${told}`
  );
  await shot('02-selection');
  await click(await centreOf('CDN'), SHIFT);
  check(
    'Shift-click on a selected element takes it out',
    (await state()).selection.join() === 'W'
  );
  const client = (await geometry()).groups.find(g => g.id === 'Client');
  if (!client) throw new Error('no Client frame');
  await click(await toScreen({ x: client.x + 20, y: client.y + 14 }));
  const titled = (await state()).selection;
  check(
    "a click on a frame's title selects the frame",
    titled.join() === 'Client',
    JSON.stringify(titled)
  );
  await click(await centreOf('PAY'));
  check(
    'a click on a node in another frame selects that node',
    (await state()).selection.join() === 'PAY'
  );
  await click({ x: 1300, y: 860 });
  check(
    'a click on empty canvas clears',
    (await state()).selection.length === 0
  );

  // The selection rectangle, round the whole Data group.
  const g0 = await geometry();
  const dataFrame = g0.groups.find(g => g.id === 'Data');
  if (!dataFrame) throw new Error('no Data frame');
  const m0 = await toScreen({ x: dataFrame.x - 14, y: dataFrame.y - 14 });
  const m1 = await toScreen({
    x: dataFrame.x + dataFrame.w + 14,
    y: dataFrame.y + dataFrame.h + 14,
  });
  await drag(m0, m1, 10, { hold: true });
  check(
    'the selection rectangle is drawn while the pointer moves',
    await evaluate<boolean>("!!document.querySelector('.ds-marquee')")
  );
  await shot('03-marquee');
  await mouse('mouseReleased', m1);
  await settle();
  const boxed = (await state()).selection;
  const dataDoc = JSON.parse(await doc()) as DiagramDoc;
  check(
    'it selects the frame that lies inside, and not its members as well',
    boxed.includes('Data') &&
      !boxed.includes('Services') &&
      !boxed.some(id => dataDoc.nodes.find(n => n.id === id)?.group === 'Data'),
    JSON.stringify(boxed)
  );
  await click({ x: 1300, y: 860 });

  // Dragging a node in a frame, with its edges and its frame following.
  console.log('\ndragging');
  const before = await doc();
  const beforeGeometry = JSON.stringify(await geometry());
  const from = await centreOf('ORD');
  // Down past the bottom of its group, into open canvas.
  const to = { x: from.x + 20, y: from.y + 290 };
  const mid: string[] = [];
  let midChecked = 0;
  let framesHeld = true;
  let letGo = false;
  let movedMid = false;
  await drag(from, to, 24, {
    hold: true,
    each: async step => {
      if (step % 6 !== 0) return;
      const g = await geometry();
      const d = JSON.parse(await doc()) as DiagramDoc;
      const ends = endsOnOutline(g, d, 'ORD');
      midChecked += ends.checked;
      mid.push(...ends.off.map(o => `step ${step}: ${o}`));
      const box = g.nodes.find(n => n.id === 'ORD');
      // Its frame follows it while its centre is within 24 units of where
      // the frame was, and lets it go after that.
      const was = frameOf(
        JSON.parse(beforeGeometry),
        JSON.parse(before),
        'ORD'
      );
      const inside =
        !!box &&
        !!was &&
        box.x + box.w / 2 <= was.x + was.w + 24 &&
        box.y + box.h / 2 <= was.y + was.h + 24;
      const held = holds(frameOf(g, d, 'ORD'), box);
      if (inside !== held) framesHeld = false;
      if (!inside) letGo = true;
      if (
        box &&
        JSON.stringify(box) !==
          JSON.stringify(
            JSON.parse(beforeGeometry).nodes.find(
              (n: Rect & { id: string }) => n.id === 'ORD'
            )
          )
      )
        movedMid = true;
    },
  });
  await shot('04-mid-drag');
  check('the node moves while it is dragged', movedMid);
  check(
    'its edges end on its outline in frames sampled mid-drag',
    midChecked > 0 && mid.length === 0,
    `${midChecked} ends checked${mid.length ? `; off: ${mid.slice(0, 4).join(', ')}` : ''}`
  );
  check(
    'its frame grows to hold it until it has left, then lets it go',
    framesHeld && letGo
  );
  await mouse('mouseReleased', to);
  await settle();
  await shot('05-after-drop');
  const after = await doc();
  const dropped = await geometry();
  const droppedDoc = JSON.parse(after) as DiagramDoc;
  check('the drop changed the document', after !== before);
  const through = edgesThroughNodes(droppedDoc, dropped);
  const touched = new Set(
    droppedDoc.edges
      .filter(e => e.from === 'ORD' || e.to === 'ORD')
      .map(e => e.id)
  );
  const problems = routingProblems(droppedDoc, dropped).filter(p =>
    [...touched].some(id => p.includes(`edge ${id} `))
  );
  check(
    'on drop no edge runs through a node',
    through.length === 0,
    through.slice(0, 3).join('; ')
  );
  check(
    "on drop the dragged node's edges pass the routing checks",
    problems.length === 0,
    problems.slice(0, 3).join('; ')
  );
  check(
    'dropped on open canvas it belongs to no frame',
    droppedDoc.nodes.find(n => n.id === 'ORD')?.group === undefined
  );
  const afterDrop = await state();
  check('one drag is one undo step', afterDrop.canUndo && !afterDrop.gesture);
  await evaluate("document.querySelector('.edit-tools button').click()");
  await until(
    `${ED()}.getGeometry().nodes.find(n => n.id === 'ORD').y === ${JSON.stringify(JSON.parse(before).nodes.find((n: { id: string }) => n.id === 'ORD').y)}`
  );
  check('Undo puts the document back byte for byte', (await doc()) === before);
  check('and that was the only step', !(await state()).canUndo);
  check(
    'and the picture with it',
    JSON.stringify((await geometry()).nodes) ===
      JSON.stringify(JSON.parse(beforeGeometry).nodes)
  );
  await evaluate("document.querySelectorAll('.edit-tools button')[1].click()");
  await settle();
  check('Redo brings the drag back', (await doc()) === after);
  await evaluate("document.querySelector('.edit-tools button').click()");
  await settle();

  // Escape mid-drag.
  const beforeEscape = await doc();
  await ready();
  const escapeGeometry = JSON.stringify(await geometry());
  const pay = await centreOf('PAY');
  await drag(pay, { x: pay.x + 90, y: pay.y - 60 }, 12, { hold: true });
  const moving = await doc();
  await key('Escape', 'Escape', 27);
  await mouse('mouseReleased', { x: pay.x + 90, y: pay.y - 60 });
  await settle();
  const escaped = await doc();
  const escapedGeometry = JSON.stringify(await geometry());
  check(
    'Escape mid-drag is as if the drag never happened',
    moving !== beforeEscape &&
      escaped === beforeEscape &&
      escapedGeometry === escapeGeometry &&
      !(await state()).canUndo,
    `moved mid-drag: ${moving !== beforeEscape}, document back: ${escaped === beforeEscape}, picture back: ${escapedGeometry === escapeGeometry}`
  );

  // Snapping while moving.
  console.log('\nsnapping');
  {
    const g = await geometry();
    const a = g.nodes.find(n => n.id === 'ORD');
    if (!a) throw new Error('no ORD');
    // A neighbour well above or below, so the drag is a real one.
    const b = g.nodes
      .filter(n => n.id !== a.id && Math.abs(n.y - a.y) > 40)
      .sort((p, q) => Math.abs(p.y - a.y) - Math.abs(q.y - a.y))[0];
    if (!b) throw new Error('no neighbour');
    const zoom = await evaluate<number>(`${ED()}.viewport.get().zoom`);
    // Three screen pixels short of lining up with its top.
    const dy = b.y - a.y + 3 / zoom;
    const from = await centreOf('ORD');
    const to = { x: from.x + 24, y: from.y + dy * zoom };
    const beforeSnap = await doc();
    const yOf = async () =>
      (JSON.parse(await doc()) as DiagramDoc).nodes.find(n => n.id === 'ORD')
        ?.y;
    await drag(from, to, 8, { hold: true });
    await settle();
    const snapped = await yOf();
    const guide = await evaluate<number>(
      "document.querySelectorAll('.ds-guides path').length"
    );
    // The line it snapped to: the top of that neighbour, or another line
    // even nearer.
    const lines = await evaluate<{ at: number; boxes: string[] }[]>(
      `${ED()}.getOverlay().guides.filter(g => g.kind === 'align' && g.axis === 'y').map(g => ({ at: g.at, boxes: g.boxes.map(r => r.id) }))`
    );
    const ord = (await geometry()).nodes.find(n => n.id === 'ORD');
    const onLine =
      !!ord &&
      lines.some(l =>
        [ord.y, ord.y + ord.h / 2, ord.y + ord.h].some(
          v => Math.abs(v - l.at) <= 0.5
        )
      );
    check(
      'a dragged node snaps into line with a neighbour, and a guide is drawn',
      snapped !== a.y + Math.round(dy) && onLine && guide > 0,
      `y ${snapped} (asked ${a.y + Math.round(dy)}), on ${JSON.stringify(lines)}, ${guide} guides drawn`
    );
    await shotBoth('11-snap-guide');
    await key('Escape', 'Escape', 27);
    await mouse('mouseReleased', to);
    await settle();
    const ALT = 1;
    await drag(from, to, 8, { hold: true, modifiers: ALT });
    await settle();
    const free = await yOf();
    const noGuide = await evaluate<number>(
      "document.querySelectorAll('.ds-guides path').length"
    );
    check(
      'with Alt held it does not snap, and no guide is drawn',
      free === a.y + Math.round(dy) && noGuide === 0,
      `y ${free}, raw ${a.y + Math.round(dy)}, ${noGuide} guides`
    );
    await key('Escape', 'Escape', 27);
    await mouse('mouseReleased', to, ALT);
    await settle();
    check(
      'and Escape leaves the document as it was',
      (await doc()) === beforeSnap
    );
  }

  // Resizing with a handle.
  console.log('\nresizing');
  {
    await evaluate(`${STORE()}.select(['W'])`);
    await settle();
    const handles = await evaluate<{ handle: string; x: number; y: number }[]>(
      `${ED()}.getOverlay().handles.map(h => ({ handle: h.handle, x: h.x, y: h.y }))`
    );
    const drawn = await evaluate<number>(
      "document.querySelectorAll('.ds-handles rect').length"
    );
    check(
      'a selected node shows eight handles',
      handles.length === 8 && drawn === 8,
      `${handles.length} in the overlay, ${drawn} drawn`
    );
    await shotBoth('12-handles');
    const se = handles.find(h => h.handle === 'se');
    if (!se) throw new Error('no se handle');
    const cursor = async (at: Point) => {
      await mouse('mouseMoved', at);
      await settle();
      return evaluate<string>(
        "getComputedStyle(document.querySelector('.edit-canvas svg')).cursor"
      );
    };
    const seAt = await toScreen(se);
    check(
      'the handle shows the resize cursor',
      (await cursor(seAt)) === 'nwse-resize'
    );
    const beforeResize = await doc();
    const box0 = (await geometry()).nodes.find(n => n.id === 'W');
    if (!box0) throw new Error('no W');
    const zoom = await evaluate<number>(`${ED()}.viewport.get().zoom`);
    const to = { x: seAt.x + 80 * zoom, y: seAt.y + 40 * zoom };
    const ALT = 1;
    const off: string[] = [];
    let checked = 0;
    await drag(seAt, to, 10, {
      hold: true,
      modifiers: ALT,
      each: async step => {
        if (step % 5 !== 0) return;
        const g = await geometry();
        const d = JSON.parse(await doc()) as DiagramDoc;
        const ends = endsOnOutline(g, d, 'W');
        checked += ends.checked;
        off.push(...ends.off.map(o => `step ${step}: ${o}`));
      },
    });
    await shotBoth('13-mid-resize');
    await mouse('mouseReleased', to, ALT);
    await settle();
    const resized = (JSON.parse(await doc()) as DiagramDoc).nodes.find(
      n => n.id === 'W'
    );
    const g1 = await geometry();
    const box1 = g1.nodes.find(n => n.id === 'W');
    check(
      'a handle drag resizes the node',
      resized?.w === Math.round(box0.w + 80) &&
        resized?.h === Math.round(box0.h + 40) &&
        resized?.x === box0.x &&
        resized?.y === box0.y &&
        box1?.w === resized?.w,
      JSON.stringify(
        resized && { x: resized.x, y: resized.y, w: resized.w, h: resized.h }
      )
    );
    const ends = endsOnOutline(g1, JSON.parse(await doc()) as DiagramDoc, 'W');
    check(
      'its edges stay on its outline while it is resized and after',
      checked > 0 &&
        off.length === 0 &&
        ends.checked > 0 &&
        ends.off.length === 0,
      `${checked + ends.checked} ends checked${off.length + ends.off.length ? `; off: ${[...off, ...ends.off].slice(0, 4).join(', ')}` : ''}`
    );
    check(
      'its frame still holds it',
      holds(frameOf(g1, JSON.parse(await doc()) as DiagramDoc, 'W'), box1)
    );
    check('the resize is one undo step', (await state()).canUndo);
    await evaluate("document.querySelector('.edit-tools button').click()");
    await until(
      `${ED()}.getGeometry().nodes.find(n => n.id === 'W').w === ${box0.w}`
    );
    check(
      'Undo puts the document back byte for byte',
      (await doc()) === beforeResize && !(await state()).canUndo
    );
    await click({ x: 1300, y: 860 });
  }

  // Keys reach only the canvas.
  await evaluate("document.querySelector('.edit-canvas svg').focus()");
  await evaluate(`${STORE()}.select(['W'])`);
  const wx = JSON.parse(await doc()).nodes.find(
    (n: { id: string }) => n.id === 'W'
  ).x;
  await key('ArrowRight', 'ArrowRight', 39);
  await key('ArrowRight', 'ArrowRight', 39, SHIFT);
  const nudged = JSON.parse(await doc()).nodes.find(
    (n: { id: string }) => n.id === 'W'
  ).x;
  check(
    'arrows nudge the selection, ten with Shift',
    nudged === wx + 11,
    `${wx} -> ${nudged}`
  );
  await key('z', 'KeyZ', 90, CTRL);
  await until(
    `${ED()}.getGeometry().nodes.find(n => n.id === 'W').x === ${wx}`
  );
  check(
    'a run of nudges undoes as one step',
    JSON.parse(await doc()).nodes.find((n: { id: string }) => n.id === 'W')
      .x === wx
  );

  // Light and dark, and axe.
  await click({ x: 1300, y: 860 });
  await evaluate(`${STORE()}.select(['GW', 'link:0'])`);
  await settle();
  const AXE = readFileSync(
    createRequire(join(HERE, 'package.json')).resolve('axe-core/axe.min.js'),
    'utf8'
  );
  await evaluate(`(0, eval)(${JSON.stringify(AXE)})`);
  for (const mode of ['light', 'dark']) {
    await evaluate(
      `document.documentElement.classList.toggle('dark', ${mode === 'dark'}); document.documentElement.classList.toggle('light', ${mode === 'light'})`
    );
    await settle();
    await shot(mode === 'dark' ? '07-dark' : '06-light');
    const found = await evaluate<
      { id: string; nodes: number; help: string; targets: string }[]
    >(
      "axe.run(document, { resultTypes: ['violations'] }).then(r => r.violations.map(v => ({ id: v.id, nodes: v.nodes.length, help: v.help, targets: v.nodes.slice(0, 3).map(n => n.target.join(' ') + ': ' + ((n.any[0] || n.all[0] || {}).message || '')).join(' | ') })))"
    );
    check(
      `axe: no violations on the edit page, ${mode}`,
      found.length === 0,
      found.map(v => `${v.id} x${v.nodes}: ${v.help} [${v.targets}]`).join('; ')
    );
  }
  await evaluate(
    "document.documentElement.classList.remove('dark'); document.documentElement.classList.add('light')"
  );

  // Frame times.
  console.log('\nframe times');
  await chooseSample('services-200');
  check(
    'the 200-node sample is drawn',
    await until(
      `${ED()}.getStatus() === 'ready' && ${ED()}.getGeometry().nodes.length === 200`,
      60_000
    )
  );
  await Bun.sleep(300);
  await evaluate(`${ED()}.viewport.zoomTo(1)`);
  await settle();
  const g200 = await geometry();
  const visible = g200.nodes.filter(
    n => n.id.startsWith('s4_') || n.id.startsWith('s5_')
  );
  const target200 = visible[Math.floor(visible.length / 2)]?.id ?? 's4_10';
  // Bring the node to the middle of the view.
  const g200c = g200.nodes.find(n => n.id === target200);
  if (g200c)
    await evaluate(
      `(() => { const v = ${ED()}.viewport; const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); v.set({ x: r.width / 2 - ${g200c.x + g200c.w / 2}, y: r.height / 2 - ${g200c.y + g200c.h / 2}, zoom: 1 }); })()`
    );
  await settle();
  const t200 = await timeDrag(
    `200 nodes, ${g200.edges.length} edges routed, dragging ${target200}`,
    target200
  );
  const p95 = percentile(t200.busy, 95);
  check(
    '60 frames a second dragging one node at 200 nodes with routing and snapping (p95 at or under 16.7 ms)',
    p95 <= 16.7 && t200.snapped > 0,
    `p95 ${p95.toFixed(1)} ms, snapped in ${t200.snapped} updates`
  );
  const d200 = JSON.parse(await doc()) as DiagramDoc;
  const g200after = await geometry();
  const through200 = edgesThroughNodes(d200, g200after);
  check(
    'at 200 nodes no edge runs through a node after the drop',
    through200.length === 0,
    through200.slice(0, 3).join('; ')
  );
  await shot('08-200-nodes');

  await chooseSample('large');
  const largeReady = await until(
    `${ED()}.getStatus() === 'ready' && ${ED()}.getGeometry().nodes.length === 2000`,
    120_000
  );
  check('the 2,000-node sample is drawn', largeReady);
  if (largeReady) {
    await Bun.sleep(500);
    const gl = await geometry();
    const pick = gl.nodes[1000]?.id ?? '';
    const b = gl.nodes[1000];
    if (b)
      await evaluate(
        `(() => { const v = ${ED()}.viewport; const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); v.set({ x: r.width / 2 - ${b.x + b.w / 2}, y: r.height / 2 - ${b.y + b.h / 2}, zoom: 1 }); })()`
      );
    await settle();
    const tl = await timeDrag(
      `2,000 nodes, ${gl.edges.length} edges carried, not routed, dragging ${pick}`,
      pick
    );
    console.log(
      `     (reported, not held: the bar of 60 frames a second without routing at 2,000 nodes belongs to a later change; p95 here ${percentile(tl.busy, 95).toFixed(1)} ms)`
    );
    await shot('09-2000-nodes');
  }

  // Connecting nodes with the pointer, and moving an edge's end.
  console.log('\nconnecting');
  {
    await cdp.send('Page.navigate', { url: `${ORIGIN}/edit.html` });
    check('the architecture sample is drawn again', await ready());
    await evaluate('document.fonts.ready.then(() => true)');
    await settle();
    /** How far out of a node its connection points are, in pixels. */
    const PORT_OFFSET = 20;
    const EMPTY = { x: 1300, y: 860 };
    type Marks = {
      ports: { id: string; port: string; active: boolean }[];
      ends: { end: string; x: number; y: number }[];
      preview: Point[] | null;
      target: Rect | null;
    } | null;
    const marks = () =>
      evaluate<Marks>(
        `JSON.parse(JSON.stringify(${ED()}.getOverlay().connect))`
      );
    const boxOf = (g: Geometry, id: string) => {
      const b = g.nodes.find(n => n.id === id);
      if (!b) throw new Error(`no node ${id}`);
      return b;
    };
    /** The side of `id` facing node `other`, and where its connection
     *  point is on screen. */
    async function facing(
      id: string,
      other: string
    ): Promise<{ side: string; at: Point }> {
      const g = await geometry();
      const a = boxOf(g, id);
      const b = boxOf(g, other);
      const zoom = await evaluate<number>(`${ED()}.viewport.get().zoom`);
      const o = PORT_OFFSET / zoom;
      const dx = (b.x + b.w / 2 - (a.x + a.w / 2)) / a.w;
      const dy = (b.y + b.h / 2 - (a.y + a.h / 2)) / a.h;
      const cx = a.x + a.w / 2;
      const cy = a.y + a.h / 2;
      const [side, p] =
        Math.abs(dx) >= Math.abs(dy)
          ? dx >= 0
            ? ['right', { x: a.x + a.w + o, y: cy }]
            : ['left', { x: a.x - o, y: cy }]
          : dy >= 0
            ? ['bottom', { x: cx, y: a.y + a.h + o }]
            : ['top', { x: cx, y: a.y - o }];
      return { side, at: await toScreen(p) };
    }
    const undoButton = () =>
      evaluate("document.querySelector('.edit-tools button').click()");

    const g = await geometry();
    const d0 = JSON.parse(await doc()) as DiagramDoc;
    // A source, a target and a third node, all apart from each other.
    const source = 'W';
    const others = g.nodes
      .filter(n => n.id !== source)
      .map(n => ({
        id: n.id,
        d: Math.hypot(n.x - boxOf(g, source).x, n.y - boxOf(g, source).y),
      }))
      .sort((p, q) => p.d - q.d);
    const target = others[Math.floor(others.length / 2)]?.id ?? '';
    const third = others.at(-1)?.id ?? '';

    await click(EMPTY);
    await mouse('mouseMoved', await centreOf(source));
    await settle();
    const hovered = await marks();
    const drawnPoints = await evaluate<number>(
      `document.querySelectorAll('.ds-connect circle[data-node="${source}"]').length`
    );
    check(
      'hovering a node shows its connection points',
      (hovered?.ports.filter(p => p.id === source).length ?? 0) >= 4 &&
        drawnPoints >= 4,
      `${hovered?.ports.length ?? 0} in the overlay, ${drawnPoints} drawn`
    );
    await shotBoth('15-connect-points');

    const before = await doc();
    const from = await facing(source, target);
    const to = await facing(target, source);
    await drag(from.at, to.at, 20, { hold: true });
    await settle();
    const mid = await marks();
    check(
      'while dragging, a preview follows and the end snaps to the point in reach',
      (mid?.preview?.length ?? 0) >= 2 &&
        mid?.ports.some(
          p => p.id === target && p.port === to.side && p.active
        ) === true &&
        (await evaluate<number>(
          "document.querySelectorAll('.ds-connect-preview path').length"
        )) === 2,
      JSON.stringify(mid?.ports.filter(p => p.active))
    );
    check(
      'and the document has not changed yet',
      (await doc()) === before && !(await state()).gesture
    );
    await shotBoth('16-connect-mid-drag');
    const released = Date.now();
    await mouse('mouseReleased', to.at);
    const d1 = JSON.parse(await doc()) as DiagramDoc;
    const added = d1.edges.filter(e => !d0.edges.some(f => f.id === e.id));
    const edge = added[0];
    const appeared = await until(
      `${ED()}.getGeometry().edges.some(e => e.id === ${JSON.stringify(edge?.id ?? '')})`
    );
    const latency = Date.now() - released;
    await settle();
    check(
      'dropping on a point of another node adds exactly one edge between them, with both sides recorded',
      added.length === 1 &&
        edge?.from === source &&
        edge.to === target &&
        edge.fromPort === from.side &&
        edge.toPort === to.side,
      JSON.stringify(added)
    );
    check(
      'the new edge is selected and drawn',
      (await state()).selection.join() === edge?.id && appeared,
      `drawn ${latency} ms after the drop`
    );
    console.log(`     drawn ${latency} ms after the drop`);
    {
      const g1 = await geometry();
      const own = (id: string) => {
        const r = endsOnOutline(
          g1,
          { ...d1, edges: d1.edges.filter(e => e.id === edge?.id) },
          id
        );
        return r;
      };
      const a = own(source);
      const b = own(target);
      const problems = routingProblems(d1, g1).filter(p =>
        p.includes(`edge ${edge?.id} `)
      );
      check(
        'its ends are on both outlines and it passes the routing checks',
        a.checked === 1 &&
          b.checked === 1 &&
          a.off.length + b.off.length === 0 &&
          problems.length === 0 &&
          edgesThroughNodes(
            { ...d1, edges: d1.edges.filter(e => e.id === edge?.id) },
            g1
          ).length === 0,
        [...a.off, ...b.off, ...problems].slice(0, 3).join('; ')
      );
    }
    check(
      'the preview is gone once the edge is drawn',
      (await marks())?.preview == null
    );
    await shotBoth('17-connected');
    await undoButton();
    await until(
      `!${ED()}.getGeometry().edges.some(e => e.id === ${JSON.stringify(edge?.id ?? '')})`
    );
    check(
      'one undo removes the edge, byte for byte',
      (await doc()) === before && !(await state()).canUndo
    );

    await mouse('mouseMoved', await centreOf(source));
    await settle();
    await drag(from.at, EMPTY, 12);
    check(
      'a drop on empty canvas changes nothing',
      (await doc()) === before && !(await state()).canUndo
    );
    await mouse('mouseMoved', await centreOf(source));
    await settle();
    await drag(from.at, to.at, 12, { hold: true });
    await key('Escape', 'Escape', 27);
    const escaped = await marks();
    await mouse('mouseReleased', to.at);
    await settle();
    check(
      'Escape mid-drag changes nothing and leaves nothing behind',
      (await doc()) === before &&
        !(await state()).canUndo &&
        escaped?.preview == null
    );

    // The connect tool, from a toolbar button.
    const button = await evaluate<Point>(
      "(() => { const b = [...document.querySelectorAll('button')].find(b => b.textContent === 'Connect'); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()"
    );
    await click(button);
    const pressed = () =>
      evaluate<string | null>(
        "[...document.querySelectorAll('button')].find(b => b.textContent === 'Connect').getAttribute('aria-pressed')"
      );
    check(
      'the Connect button turns the connect tool on',
      (await evaluate<string>(`${ED()}.getTool()`)) === 'connect' &&
        (await pressed()) === 'true'
    );
    await drag(await centreOf(source), await centreOf(target), 16);
    const d2 = JSON.parse(await doc()) as DiagramDoc;
    const byTool = d2.edges.filter(e => !d0.edges.some(f => f.id === e.id));
    await settle();
    check(
      'with the connect tool a drag from a body connects, records no port, and the tool returns to select',
      byTool.length === 1 &&
        byTool[0]?.from === source &&
        byTool[0]?.to === target &&
        byTool[0]?.fromPort === undefined &&
        byTool[0]?.toPort === undefined &&
        (await evaluate<string>(`${ED()}.getTool()`)) === 'select' &&
        (await pressed()) === 'false',
      JSON.stringify(byTool)
    );
    await until(
      `${ED()}.getGeometry().edges.some(e => e.id === ${JSON.stringify(byTool[0]?.id ?? '')})`
    );
    await undoButton();
    await until(
      `!${ED()}.getGeometry().edges.some(e => e.id === ${JSON.stringify(byTool[0]?.id ?? '')})`
    );
    check('and undo takes it away', (await doc()) === before);

    // Moving an edge's end.
    const moved = d0.edges.find(
      e =>
        !e.locked &&
        e.from !== e.to &&
        e.from !== third &&
        e.to !== third &&
        g.edges.some(p => p.id === e.id)
    );
    if (!moved) throw new Error('no edge to move');
    await evaluate(`${STORE()}.select([${JSON.stringify(moved.id)}])`);
    await settle();
    const ends = (await marks())?.ends ?? [];
    const drawnEnds = await evaluate<number>(
      "document.querySelectorAll('.ds-connect rect[data-end]').length"
    );
    const path = (await geometry()).edges.find(p => p.id === moved.id);
    check(
      'a selected edge shows a handle at each end, where it is drawn',
      ends.length === 2 &&
        drawnEnds === 2 &&
        ends[0]?.x === path?.points[0]?.x &&
        ends[1]?.y === path?.points.at(-1)?.y,
      JSON.stringify(ends)
    );
    await shotBoth('18-edge-ends');
    const toEnd = ends.find(e => e.end === 'to');
    if (!toEnd) throw new Error('no to end');
    const endAt = await toScreen(toEnd);
    await drag(endAt, EMPTY, 12);
    check(
      'dropping an end on nothing leaves the edge as it was',
      (await doc()) === before && !(await state()).canUndo
    );
    await evaluate(`${STORE()}.select([${JSON.stringify(moved.id)}])`);
    await settle();
    await drag(endAt, await centreOf(third), 16, { hold: true });
    await settle();
    await shotBoth('19-reconnect-mid-drag');
    await mouse('mouseReleased', await centreOf(third));
    await settle();
    const d3 = JSON.parse(await doc()) as DiagramDoc;
    const re = d3.edges.find(e => e.id === moved.id);
    check(
      'dragging an end to a third node moves it there',
      re?.to === third &&
        re.from === moved.from &&
        d3.edges.length === d0.edges.length,
      JSON.stringify(re)
    );
    await until(
      `${ED()}.getGeometry().edges.find(e => e.id === ${JSON.stringify(moved.id)}) !== undefined`
    );
    await undoButton();
    await settle();
    check(
      'as one undo step',
      (await doc()) === before && !(await state()).canUndo
    );

    // A resize handle and a connection point on the same node.
    await evaluate(`${STORE()}.select([${JSON.stringify(source)}])`);
    await settle();
    const handle = (
      await evaluate<{ handle: string; x: number; y: number }[]>(
        `${ED()}.getOverlay().handles.map(h => ({ handle: h.handle, x: h.x, y: h.y }))`
      )
    ).find(h => h.handle === 'e');
    if (!handle) throw new Error('no e handle');
    const hAt = await toScreen(handle);
    await drag(hAt, { x: hAt.x + 40, y: hAt.y }, 6, { hold: true });
    const resizing =
      (await state()).gesture && (await marks())?.preview == null;
    await key('Escape', 'Escape', 27);
    await mouse('mouseReleased', { x: hAt.x + 40, y: hAt.y });
    await settle();
    const pAt = await evaluate<Point>(
      `(() => { const b = ${ED()}.getGeometry().nodes.find(n => n.id === ${JSON.stringify(source)}); const z = ${ED()}.viewport.get().zoom; const p = ${ED()}.viewport.toClient(b.x + b.w + ${PORT_OFFSET} / z, b.y + b.h / 2); return { x: p.x, y: p.y }; })()`
    );
    await drag(pAt, { x: pAt.x + 40, y: pAt.y + 30 }, 6, { hold: true });
    const connecting =
      !(await state()).gesture && ((await marks())?.preview?.length ?? 0) >= 2;
    await key('Escape', 'Escape', 27);
    await mouse('mouseReleased', { x: pAt.x + 40, y: pAt.y + 30 });
    await settle();
    check(
      'on one node, a press on the resize handle resizes and a press on the connection point beside it connects',
      resizing && connecting && (await doc()) === before,
      `resize started: ${resizing}, connect started: ${connecting}`
    );
    await click(EMPTY);

    // Frame times while drawing an edge at 200 nodes.
    await chooseSample('services-200');
    const ready200 = await until(
      `${ED()}.getStatus() === 'ready' && ${ED()}.getGeometry().nodes.length === 200`,
      60_000
    );
    check('the 200-node sample is drawn for connecting', ready200);
    if (ready200) {
      await Bun.sleep(300);
      const gs = await geometry();
      const pick = gs.nodes[100];
      if (!pick) throw new Error('no node');
      await evaluate(
        `(() => { const v = ${ED()}.viewport; const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); v.set({ x: r.width / 2 - ${pick.x + pick.w / 2}, y: r.height / 2 - ${pick.y + pick.h / 2}, zoom: 1 }); })()`
      );
      await settle();
      await mouse('mouseMoved', await centreOf(pick.id));
      await settle();
      const start = await toScreen({
        x: pick.x + pick.w + PORT_OFFSET,
        y: pick.y + pick.h / 2,
      });
      await startTiming();
      await drag(start, start, 120, {
        hold: true,
        path: t => ({
          x: start.x + 60 + 260 * Math.sin(t * Math.PI * 2),
          y: start.y + 180 * Math.sin(t * Math.PI * 4),
        }),
      });
      const t = await stopTiming();
      await key('Escape', 'Escape', 27);
      await mouse('mouseReleased', start);
      await settle();
      const busy = t.busy.slice(1);
      const p95c = percentile(busy, 95);
      console.log(
        `     200 nodes, ${gs.edges.length} edges, drawing an edge from ${pick.id}: ${busy.length} frames drawn; frame time median ${percentile(busy, 50).toFixed(1)} ms, p95 ${p95c.toFixed(1)} ms, max ${Math.max(...busy).toFixed(1)} ms`
      );
      check(
        '60 frames a second drawing an edge at 200 nodes (p95 at or under 16.7 ms)',
        busy.length > 20 && p95c <= 16.7,
        `p95 ${p95c.toFixed(1)} ms over ${busy.length} frames`
      );
      // A drop at 200 nodes: how long until the new edge is drawn.
      const a200 = gs.nodes[100];
      const b200 = gs.nodes[101];
      if (a200 && b200) {
        await evaluate(`${ED()}.setTool('connect')`);
        const before200 = JSON.parse(await doc()) as DiagramDoc;
        await drag(await centreOf(a200.id), await centreOf(b200.id), 10, {
          hold: true,
        });
        const t0 = Date.now();
        await mouse('mouseReleased', await centreOf(b200.id));
        const after200 = JSON.parse(await doc()) as DiagramDoc;
        const e200 = after200.edges.find(
          e => !before200.edges.some(f => f.id === e.id)
        );
        const shown = await until(
          `${ED()}.getGeometry().edges.some(e => e.id === ${JSON.stringify(e200?.id ?? '')})`
        );
        console.log(
          `     200 nodes: the new edge is drawn ${Date.now() - t0} ms after the drop`
        );
        check('at 200 nodes the dropped edge is drawn', !!e200 && shown);
      }
    }
  }

  // Editing text where it is drawn.
  console.log('\nediting text');
  {
    await cdp.send('Page.navigate', { url: `${ORIGIN}/edit.html` });
    check('the editor draws the sample again', await ready());
    await evaluate('document.fonts.ready.then(() => true)');
    await settle();
    const apple = await evaluate<boolean>(
      '/Mac|iPhone|iPad/.test(navigator.platform)'
    );
    const MODKEY = apple ? 4 : CTRL;
    const FIELD = "document.querySelector('.ds-text-field')";
    const field = () =>
      evaluate<{
        value: string;
        start: number;
        end: number;
        focused: boolean;
        name: string;
        align: string;
        rtl: boolean;
        size: number;
      } | null>(
        `(() => { const t = ${FIELD}; if (!t) return null; return { value: t.value, start: t.selectionStart, end: t.selectionEnd, focused: document.activeElement === t, name: t.getAttribute('aria-label'), align: getComputedStyle(t).textAlign, rtl: t.matches(':dir(rtl)'), size: parseFloat(getComputedStyle(t).fontSize) * ${ED()}.viewport.get().zoom }; })()`
      );
    const labelOf = async (id: string) => {
      const d = JSON.parse(await doc()) as DiagramDoc;
      return (
        d.nodes.find(n => n.id === id) ??
        d.edges.find(e => e.id === id) ??
        d.groups?.find(g => g.id === id)
      )?.label;
    };
    const svgFocused = () =>
      evaluate<boolean>(
        "document.activeElement === document.querySelector('.edit-canvas svg')"
      );
    async function doubleClick(at: Point): Promise<void> {
      await mouse('mouseMoved', at);
      for (const clickCount of [1, 2])
        for (const type of ['mousePressed', 'mouseReleased'] as const)
          await cdp.send('Input.dispatchMouseEvent', {
            type,
            x: at.x,
            y: at.y,
            button: 'left',
            buttons: type === 'mousePressed' ? 1 : 0,
            clickCount,
            pointerType: 'mouse',
          });
      await settle();
    }
    const type = async (text: string) => {
      await cdp.send('Input.insertText', { text });
      await settle();
    };
    /** Where the first character of the drawn text of `selector` starts
     *  on screen: its glyph cell's left and top. */
    const drawnStart = (selector: string) =>
      evaluate<{ x: number; y: number } | null>(`(() => {
        const t = document.querySelector('${selector}');
        if (!t || !t.getNumberOfChars()) return null;
        const r = t.getExtentOfChar(0);
        const m = t.getScreenCTM();
        const p = new DOMPoint(r.x, r.y).matrixTransform(m);
        return { x: p.x, y: p.y };
      })()`);
    /** The same for the field: its text laid out by a copy of it in a
     *  plain element, whose first character the page can measure. */
    const fieldStart = () =>
      evaluate<{ x: number; y: number } | null>(`(() => {
        const t = ${FIELD};
        if (!t) return null;
        const cs = getComputedStyle(t);
        const d = document.createElement('div');
        for (const p of cs) d.style.setProperty(p, cs.getPropertyValue(p));
        d.style.overflow = 'visible';
        d.dir = 'auto';
        d.textContent = t.value;
        t.parentElement.append(d);
        const range = document.createRange();
        let n = 0;
        while (/\\s/.test(t.value[n] ?? '')) n++;
        range.setStart(d.firstChild, n);
        range.setEnd(d.firstChild, n + 1);
        const r = range.getClientRects()[0];
        d.remove();
        return r ? { x: r.left, y: r.top } : null;
      })()`);
    const off = (a: Point | null, b: Point | null) =>
      a && b ? Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) : Infinity;
    const nodeText = (id: string) => `.ds-node[data-id="${id}"] text`;
    const focusOn = async (id: string) => {
      const g = await geometry();
      const b =
        g.nodes.find(n => n.id === id) ?? g.groups.find(n => n.id === id);
      if (b)
        await evaluate(
          `(() => { const v = ${ED()}.viewport; const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); v.set({ x: r.width / 2 - ${b.x + b.w / 2}, y: r.height / 2 - ${b.y + b.h / 2}, zoom: 1 }); })()`
        );
      await settle();
    };

    // A node, by a double click.
    await focusOn('ORD');
    const original = await doc();
    const drawnBefore = await drawnStart(nodeText('ORD'));
    await doubleClick(await centreOf('ORD'));
    const opened = await field();
    check(
      'a double click on a node opens a field with its text selected',
      opened?.value === 'Orders service' &&
        opened.start === 0 &&
        opened.end === opened.value.length &&
        opened.focused &&
        opened.name === 'Edit label of Orders service',
      JSON.stringify(opened)
    );
    check(
      'the drawn label is hidden while the field is open',
      (await evaluate<number>(
        `document.querySelectorAll('${nodeText('ORD')}').length`
      )) === 0
    );
    const fieldBefore = await fieldStart();
    check(
      "the field's first line starts within a pixel of the drawn label's",
      off(drawnBefore, fieldBefore) <= 1,
      `drawn ${JSON.stringify(drawnBefore)}, field ${JSON.stringify(fieldBefore)}, ${off(drawnBefore, fieldBefore).toFixed(2)} px`
    );
    await shotBoth('15-text-node');
    await type('Order handling');
    check(
      'typing replaces the text, and the document follows as it is typed',
      (await field())?.value === 'Order handling' &&
        (await labelOf('ORD')) === 'Order handling' &&
        (await state()).gesture
    );
    const typedStart = await fieldStart();
    await key('Enter', 'Enter', 13);
    const drawnAfter = await drawnStart(nodeText('ORD'));
    check(
      'Enter commits: the field closes, the label is drawn where it was typed, and the node stays selected with the canvas focused',
      !(await field()) &&
        (await labelOf('ORD')) === 'Order handling' &&
        (await state()).selection.join() === 'ORD' &&
        (await svgFocused()) &&
        off(typedStart, drawnAfter) <= 1,
      `field ${JSON.stringify(typedStart)}, drawn ${JSON.stringify(drawnAfter)}`
    );
    check('the edit is one undo step', (await state()).canUndo);
    await key('z', 'KeyZ', 90, MODKEY);
    await until(`${ED()}.getGeometry() !== null`);
    check(
      'one undo puts the document back byte for byte',
      (await doc()) === original && !(await state()).canUndo
    );

    // A long label grows the node as layout would.
    {
      const d0 = JSON.parse(await doc()) as DiagramDoc;
      const box0 = (await geometry()).nodes.find(n => n.id === 'ORD');
      await doubleClick(await centreOf('ORD'));
      const words =
        'Orders service that also takes refunds, returns and partial shipments'.split(
          ' '
        );
      const mid: string[] = [];
      let checked = 0;
      let grew = false;
      for (const [i, w] of words.entries()) {
        await type(i === 0 ? w : ` ${w}`);
        await settle();
        const g = await geometry();
        const b = g.nodes.find(n => n.id === 'ORD');
        if (b && box0 && (b.w > box0.w || b.h > box0.h)) grew = true;
        const ends = endsOnOutline(g, JSON.parse(await doc()), 'ORD');
        checked += ends.checked;
        mid.push(...ends.off);
      }
      await shotBoth('16-text-grown');
      check(
        'a long label makes the node larger as it is typed, with its edges on its outline',
        grew && checked > 0 && mid.length === 0,
        `${checked} ends checked${mid.length ? `; off: ${mid.slice(0, 3).join(', ')}` : ''}`
      );
      await key('Enter', 'Enter', 13);
      await settle();
      const g1 = await geometry();
      const box1 = g1.nodes.find(n => n.id === 'ORD');
      const spill = await evaluate<string[]>(`(() => {
        const out = [];
        for (const g of document.querySelectorAll('.ds-node[data-id]')) {
          const shape = g.querySelector('path, rect, ellipse, polygon');
          const texts = g.querySelectorAll('text');
          if (!shape || !texts.length) continue;
          const s = shape.getBoundingClientRect();
          for (const t of texts) {
            const r = t.getBoundingClientRect();
            if (r.left < s.left - 0.5 || r.right > s.right + 0.5 || r.top < s.top - 0.5 || r.bottom > s.bottom + 0.5)
              out.push(g.dataset.id + ': ' + t.textContent);
          }
        }
        return out;
      })()`);
      check(
        'after commit no label overflows its node',
        spill.length === 0,
        spill.slice(0, 3).join('; ')
      );
      // Undo and redo draw the node again from the document alone, as
      // layout sizes it: the size it grew to is that size.
      await key('z', 'KeyZ', 90, MODKEY);
      await until(
        `${ED()}.getGeometry().nodes.find(n => n.id === 'ORD').w === ${box0?.w}`
      );
      await key('z', 'KeyZ', 90, MODKEY | SHIFT);
      await until(
        `${ED()}.getGeometry().nodes.find(n => n.id === 'ORD').w === ${box1?.w}`
      );
      const redrawn = (await geometry()).nodes.find(n => n.id === 'ORD');
      check(
        'the size it grew to is the size layout gives the new label',
        !!box1 &&
          redrawn?.w === box1.w &&
          redrawn.h === box1.h &&
          (box1.w > (box0?.w ?? 0) || box1.h > (box0?.h ?? 0)),
        `${JSON.stringify(box0 && { w: box0.w, h: box0.h })} -> ${JSON.stringify(box1 && { w: box1.w, h: box1.h })}, drawn again ${JSON.stringify(redrawn && { w: redrawn.w, h: redrawn.h })}`
      );
      await key('z', 'KeyZ', 90, MODKEY);
      await until(`${STORE()}.getState().canUndo === false`);
      check(
        'and undo takes it all back',
        JSON.stringify(JSON.parse(await doc())) === JSON.stringify(d0)
      );
    }

    // Shift+Enter adds a line; Escape puts everything back.
    {
      await focusOn('PAY');
      const before = await doc();
      const g0 = JSON.stringify(await geometry());
      const box0 = JSON.parse(g0).nodes.find(
        (n: { id: string }) => n.id === 'PAY'
      );
      await doubleClick(await centreOf('PAY'));
      // A real key with its text, so the field's own default adds the line.
      const shiftEnter = async () => {
        for (const t of ['keyDown', 'keyUp'] as const)
          await cdp.send('Input.dispatchKeyEvent', {
            type: t,
            key: 'Enter',
            code: 'Enter',
            windowsVirtualKeyCode: 13,
            modifiers: SHIFT,
            ...(t === 'keyDown' && { text: '\r' }),
          });
        await settle();
      };
      await type('Payments');
      await shiftEnter();
      await type('and');
      await shiftEnter();
      await type('refunds');
      const two = await field();
      const box1 = (await geometry()).nodes.find(n => n.id === 'PAY');
      check(
        'Shift+Enter adds lines and the node grows to hold them',
        two?.value === 'Payments\nand\nrefunds' && !!box1 && box1.h > box0.h,
        `${JSON.stringify(two?.value)}, height ${box0.h} -> ${box1?.h}`
      );
      await key('Escape', 'Escape', 27);
      await settle();
      check(
        'Escape closes the field and restores the text and the size exactly',
        !(await field()) &&
          (await doc()) === before &&
          JSON.stringify(await geometry()) === g0 &&
          !(await state()).canUndo &&
          (await svgFocused())
      );
    }

    // Typing with a node selected starts editing with that character.
    {
      await evaluate(`${STORE()}.select(['CDN'])`);
      await evaluate("document.querySelector('.edit-canvas svg').focus()");
      await cdp.send('Input.dispatchKeyEvent', {
        type: 'keyDown',
        key: 'E',
        code: 'KeyE',
        text: 'E',
        windowsVirtualKeyCode: 69,
        modifiers: SHIFT,
      });
      await cdp.send('Input.dispatchKeyEvent', {
        type: 'keyUp',
        key: 'E',
        code: 'KeyE',
        windowsVirtualKeyCode: 69,
        modifiers: SHIFT,
      });
      await settle();
      const started = await field();
      check(
        'a printable key with a node selected starts editing with that character',
        started?.value === 'E' &&
          started.start === 1 &&
          started.focused &&
          (await labelOf('CDN')) === 'E',
        JSON.stringify(started)
      );
      await type('dge cache');
      await key('Enter', 'Enter', 13);
      check(
        'and what follows is typed after it',
        (await labelOf('CDN')) === 'Edge cache'
      );
      await key('z', 'KeyZ', 90, MODKEY);
      await settle();
    }

    // An edge label, by a double click on it.
    {
      const g = await geometry();
      const d = JSON.parse(await doc()) as DiagramDoc;
      const E = d.edges.find(e => e.label === 'order.created')?.id ?? '';
      const BARE =
        d.edges.find(e => e.from === 'GW' && e.to === 'ORD')?.id ?? '';
      const r = g.edges.find(e => e.id === E)?.label;
      if (!r) throw new Error('no edge labelled order.created');
      const before = await doc();
      await doubleClick(await toScreen({ x: r.x + r.w / 2, y: r.y + r.h / 2 }));
      const opened = await field();
      check(
        'a double click on an edge label opens a field with its text selected',
        opened?.value === 'order.created' &&
          opened.start === 0 &&
          opened.end === opened.value.length &&
          opened.name === 'Edit label of order.created',
        JSON.stringify(opened)
      );
      await type('order.placed');
      await shotBoth('17-text-edge-label');
      await key('Enter', 'Enter', 13);
      await until(
        `${ED()}.getScene().items.some(i => i.id === '${E}' && i.part === 'edge-label' && JSON.stringify(i).includes('order.placed'))`
      );
      check(
        'Enter writes the edge label and it is drawn',
        (await labelOf(E)) === 'order.placed' &&
          (await state()).selection.join() === E &&
          (await svgFocused())
      );
      await key('z', 'KeyZ', 90, MODKEY);
      await settle();
      check('one undo takes it back', (await doc()) === before);
      // An edge with no label: Enter with it selected starts one.
      await evaluate(`${STORE()}.select(['${BARE}'])`);
      await evaluate("document.querySelector('.edit-canvas svg').focus()");
      await key('Enter', 'Enter', 13);
      const empty = await field();
      check(
        'Enter on an edge with no label opens an empty field at its label place',
        empty?.value === '' && empty.focused,
        JSON.stringify(empty)
      );
      await type('reads');
      await key('Tab', 'Tab', 9);
      await until(
        `${ED()}.getScene().items.some(i => i.id === '${BARE}' && i.part === 'edge-label')`
      );
      check(
        'Tab commits, and the new label is drawn',
        (await labelOf(BARE)) === 'reads' && !(await field())
      );
      await key('z', 'KeyZ', 90, MODKEY);
      await settle();
    }

    // A frame title, by a double click on it.
    {
      await focusOn('Services');
      const g = await geometry();
      const f = g.groups.find(x => x.id === 'Services');
      if (!f) throw new Error('no Services frame');
      const before = await doc();
      const drawn = await drawnStart(
        '.ds-frame-title[data-id="Services"] text'
      );
      await doubleClick(await toScreen({ x: f.x + 22, y: f.y + 14 }));
      const opened = await field();
      const at = await fieldStart();
      check(
        "a double click on a frame's title opens a field with it selected, where the title is drawn",
        opened?.value === 'Services' &&
          opened.end === 8 &&
          opened.name === 'Edit title of Services' &&
          off(drawn, at) <= 1,
        `${JSON.stringify(opened)}; drawn ${JSON.stringify(drawn)}, field ${JSON.stringify(at)}`
      );
      await type('Backend services');
      await shotBoth('18-text-frame-title');
      await key('Enter', 'Enter', 13);
      await until(
        `${ED()}.getScene().items.some(i => i.id === 'Services' && i.part === 'frame-title' && JSON.stringify(i).includes('Backend services'))`
      );
      check(
        'Enter writes the title and it is drawn',
        (await labelOf('Services')) === 'Backend services'
      );
      await key('z', 'KeyZ', 90, MODKEY);
      await settle();
      check('one undo takes it back', (await doc()) === before);
    }

    // Keys in the field are the field's.
    {
      await focusOn('W');
      const before = JSON.parse(await doc()) as DiagramDoc;
      const history = await state();
      await doubleClick(await centreOf('W'));
      await key('End', 'End', 35);
      await key('ArrowLeft', 'ArrowLeft', 37);
      await key('ArrowLeft', 'ArrowLeft', 37);
      const moved = await field();
      await key('Delete', 'Delete', 46);
      const deleted = await field();
      await type('X');
      await cdp.send('Input.dispatchKeyEvent', {
        type: 'rawKeyDown',
        key: 'z',
        code: 'KeyZ',
        windowsVirtualKeyCode: 90,
        modifiers: MODKEY,
        commands: apple ? ['undo'] : [],
      });
      await cdp.send('Input.dispatchKeyEvent', {
        type: 'keyUp',
        key: 'z',
        code: 'KeyZ',
        windowsVirtualKeyCode: 90,
        modifiers: MODKEY,
      });
      await settle();
      const undone = await field();
      const now = JSON.parse(await doc()) as DiagramDoc;
      const box = (d: DiagramDoc) => {
        const n = d.nodes.find(m => m.id === 'W');
        return `${n?.x},${n?.y}`;
      };
      check(
        'while the field is open, the arrows, Delete and the undo chord act on the text, not the diagram',
        moved?.start === 5 &&
          deleted?.value === 'Web ap' &&
          undone?.value === 'Web ap' &&
          undone.focused &&
          now.nodes.length === before.nodes.length &&
          box(now) === box(before) &&
          (await state()).gesture &&
          history.canUndo === false,
        `caret ${moved?.start}, after Delete ${JSON.stringify(deleted?.value)}, after undo ${JSON.stringify(undone?.value)}`
      );
      await key('Escape', 'Escape', 27);
      check(
        'and Escape leaves the document as it was',
        JSON.stringify(JSON.parse(await doc())) === JSON.stringify(before)
      );
    }

    // Arabic, in a node and in a frame title.
    {
      await focusOn('PAY');
      await doubleClick(await centreOf('PAY'));
      const arabic = 'خدمة الدفع';
      await type(arabic);
      const f = await field();
      check(
        'Arabic typed into a node is right to left and centred, as the label will be',
        f?.rtl === true && f.align === 'center',
        JSON.stringify(f)
      );
      await shotBoth('19-text-arabic');
      await key('Enter', 'Enter', 13);
      const drawnRtl = await evaluate<string | null>(
        `document.querySelector('${nodeText('PAY')}')?.getAttribute('direction')`
      );
      check(
        'and commits unchanged, drawn right to left',
        (await labelOf('PAY')) === arabic && drawnRtl === 'rtl'
      );
      await key('z', 'KeyZ', 90, MODKEY);
      await settle();
      await focusOn('Data');
      const g = await geometry();
      const fr = g.groups.find(x => x.id === 'Data');
      if (!fr) throw new Error('no Data frame');
      await doubleClick(await toScreen({ x: fr.x + 18, y: fr.y + 14 }));
      await type('البيانات');
      const t = await field();
      const right = await evaluate<number>(
        `${FIELD}.getBoundingClientRect().right`
      );
      const frameRight = (await toScreen({ x: fr.x + fr.w, y: fr.y })).x;
      check(
        'an Arabic frame title is right-aligned at the right of the frame',
        t?.rtl === true &&
          t.align === 'right' &&
          right <= frameRight &&
          right > frameRight - 20,
        `${JSON.stringify(t)}, field right ${right.toFixed(1)}, frame right ${frameRight.toFixed(1)}`
      );
      await key('Escape', 'Escape', 27);
    }

    // An input method's confirming Enter is not a commit.
    {
      await focusOn('NOTIF');
      await doubleClick(await centreOf('NOTIF'));
      await cdp.send('Input.imeSetComposition', {
        text: 'つうち',
        selectionStart: 3,
        selectionEnd: 3,
      });
      await cdp.send('Input.dispatchKeyEvent', {
        type: 'rawKeyDown',
        key: 'Enter',
        code: 'Enter',
        windowsVirtualKeyCode: 229,
      });
      await cdp.send('Input.insertText', { text: '通知' });
      await cdp.send('Input.dispatchKeyEvent', {
        type: 'keyUp',
        key: 'Enter',
        code: 'Enter',
        windowsVirtualKeyCode: 13,
      });
      await settle();
      const composed = await field();
      check(
        'the Enter that confirms a composition does not commit the edit',
        composed?.value === '通知' && composed.focused,
        JSON.stringify(composed)
      );
      await key('Enter', 'Enter', 13);
      check(
        'and the next Enter does',
        !(await field()) && (await labelOf('NOTIF')) === '通知'
      );
      await key('z', 'KeyZ', 90, MODKEY);
      await settle();
    }
    await evaluate(
      `${STORE()}.run((ctx) => ({ ops: [{ op: 'update', id: 'RD', set: { locked: true } }] }), {})`
    );
    await focusOn('RD');
    await doubleClick(await centreOf('RD'));
    check('a double click on a locked node opens no field', !(await field()));
    await key('z', 'KeyZ', 90, MODKEY);
    await settle();

    // Far zoomed out, the field keeps a readable size about the element.
    {
      await focusOn('AUTH');
      await evaluate(`${ED()}.viewport.zoomTo(0.3)`);
      await settle();
      await evaluate(`${STORE()}.select(['AUTH'])`);
      await evaluate("document.querySelector('.edit-canvas svg').focus()");
      await key('F2', 'F2', 113);
      const small = await field();
      const middle = await evaluate<{ field: number; node: number }>(`(() => {
        const r = ${FIELD}.getBoundingClientRect();
        const g = ${ED()}.getGeometry().nodes.find(n => n.id === 'AUTH');
        const c = ${ED()}.viewport.toClient(g.x + g.w / 2, g.y + g.h / 2);
        return { field: r.left + r.width / 2, node: c.x };
      })()`);
      check(
        'zoomed far out, the field keeps a readable size, centred on the node',
        !!small &&
          small.size >= 11.9 &&
          Math.abs(middle.field - middle.node) <= 1.5,
        `${small?.size.toFixed(1)} px on screen, centre ${middle.field.toFixed(1)} vs ${middle.node.toFixed(1)}`
      );
      await shot('20-text-zoomed-out');
      await key('Escape', 'Escape', 27);
      await evaluate(`${ED()}.viewport.zoomTo(1)`);
      await settle();
    }

    // axe, with the field open.
    {
      await focusOn('GW');
      await doubleClick(await centreOf('GW'));
      const AXE_TEXT = readFileSync(
        createRequire(join(HERE, 'package.json')).resolve(
          'axe-core/axe.min.js'
        ),
        'utf8'
      );
      await evaluate(`window.axe || (0, eval)(${JSON.stringify(AXE_TEXT)})`);
      for (const mode of ['light', 'dark']) {
        await evaluate(
          `document.documentElement.classList.toggle('dark', ${mode === 'dark'}); document.documentElement.classList.toggle('light', ${mode === 'light'})`
        );
        await settle();
        const found = await evaluate<{ id: string; help: string }[]>(
          "axe.run(document, { resultTypes: ['violations'] }).then(r => r.violations.map(v => ({ id: v.id, help: v.help })))"
        );
        check(
          `axe: no violations with the field open, ${mode}`,
          found.length === 0 && !!(await field()),
          found.map(v => `${v.id}: ${v.help}`).join('; ')
        );
      }
      await evaluate(
        "document.documentElement.classList.remove('dark'); document.documentElement.classList.add('light')"
      );
      await key('Escape', 'Escape', 27);
    }
  }

  // Frames by hand: dropping into and out of them, Cmd or Ctrl to keep
  // membership, nesting, an emptied frame, locks and one step in paint
  // order by key, collapsing, what a drag draws on top, and snapping like
  // lines only.
  console.log('\nframes by hand');
  {
    const META = 4;
    const FMOD = (await evaluate<boolean>(
      '/Mac|iPhone|iPad/.test(navigator.platform)'
    ))
      ? META
      : CTRL;
    const FRAMES: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      groups: [
        { id: 'F1', label: 'Intake' },
        { id: 'F2', label: 'Billing' },
        { id: 'F4', label: 'Archive', x: 0, y: 420, w: 1000, h: 420 },
      ],
      nodes: [
        { id: 'n1', label: 'Receive', x: 0, y: 0, group: 'F1' },
        { id: 'n2', label: 'Check', x: 200, y: 0, group: 'F1' },
        { id: 'n4', label: 'Notify', x: 340, y: 240 },
        { id: 'n3', label: 'Invoice', x: 520, y: 0, group: 'F2' },
        { id: 'n5', label: 'Charge', x: 820, y: 0, group: 'F2' },
        { id: 'n6', label: 'Store', x: 60, y: 520, group: 'F4' },
      ],
      edges: [
        { id: 'e12', from: 'n1', to: 'n2' },
        { id: 'e23', from: 'n2', to: 'n3' },
        { id: 'e35', from: 'n3', to: 'n5' },
        { id: 'e41', from: 'n4', to: 'n1' },
        { id: 'e64', from: 'n6', to: 'n4' },
        { id: 'e43', from: 'n4', to: 'n3' },
      ],
    };
    await cdp.send('Page.navigate', { url: `${ORIGIN}/edit.html` });
    await ready();
    const load = async (d: DiagramDoc) => {
      await evaluate(`${STORE()}.load(${JSON.stringify(d)})`);
      await until(
        `${ED()}.getStatus() === 'ready' && ${ED()}.getGeometry().nodes.length === ${d.nodes.length} && ${ED()}.getGeometry().nodes.every(n => n.id !== 'GW')`
      );
      await evaluate(`${ED()}.viewport.fit()`);
      await settle();
    };
    await load(FRAMES);
    const groupOf = async (id: string) =>
      (JSON.parse(await doc()) as DiagramDoc).nodes.find(n => n.id === id)
        ?.group;
    const parentOf = async (id: string) =>
      (JSON.parse(await doc()) as DiagramDoc).groups?.find(g => g.id === id)
        ?.parent;
    const frameBox = async (id: string) =>
      (await geometry()).groups.find(g => g.id === id);
    const nodeBox = async (id: string) =>
      (await geometry()).nodes.find(n => n.id === id);
    const dropId = () =>
      evaluate<string | null>(`${ED()}.getOverlay().drop?.id ?? null`);
    /** Waits until the picture is drawn again from the document. */
    const redrawn = (test: string) =>
      until(`${ED()}.getStatus() === 'ready' && (${test})`);

    // A node from one frame dropped on another.
    const f2 = await frameBox('F2');
    const n3 = await nodeBox('n3');
    if (!f2 || !n3) throw new Error('no F2');
    // Open space inside Billing, between its two nodes.
    const intoF2 = await toScreen({ x: n3.x + n3.w + 40, y: n3.y + n3.h / 2 });
    const beforeMove = await doc();
    const beforeMoveGeometry = JSON.stringify(await geometry());
    const n2From = await centreOf('n2');
    await drag(n2From, intoF2, 16, { hold: true });
    const aimedWhileHeld = await dropId();
    await key('Escape', 'Escape', 27);
    await mouse('mouseReleased', intoF2);
    await settle();
    check(
      'Escape mid-drag over another frame puts positions and membership back byte for byte',
      aimedWhileHeld === 'F2' &&
        (await doc()) === beforeMove &&
        JSON.stringify(await geometry()) === beforeMoveGeometry &&
        !(await state()).canUndo,
      `aimed at ${aimedWhileHeld}`
    );
    let aimed: string | null = null;
    await drag(n2From, intoF2, 16, {
      hold: true,
      each: async step => {
        if (step === 16) aimed = await dropId();
      },
    });
    const f1Mid = await frameBox('F1');
    const n2Mid = await nodeBox('n2');
    const outlined = await evaluate<number>(
      "document.querySelectorAll('.ds-overlay .ds-drop').length"
    );
    await shotBoth('15-drop-target');
    await mouse('mouseReleased', intoF2);
    await settle();
    check(
      'the frame under the pointer is outlined mid-drag',
      aimed === 'F2' && outlined === 1,
      `aimed at ${aimed}, ${outlined} outlines drawn`
    );
    check(
      'the frame the node left no longer stretches after it mid-drag',
      !!f1Mid && !!n2Mid && f1Mid.x + f1Mid.w < n2Mid.x,
      `F1 ${JSON.stringify(f1Mid)}, n2 ${JSON.stringify(n2Mid)}`
    );
    await redrawn(
      `${STORE()}.getState().doc.nodes.find(n => n.id === 'n2').group === 'F2' && ${ED()}.getGeometry().groups.find(g => g.id === 'F2').x <= ${ED()}.getGeometry().nodes.find(n => n.id === 'n2').x`
    );
    await Bun.sleep(100);
    const movedDoc = await doc();
    const f1After = await frameBox('F1');
    const n2After = await nodeBox('n2');
    check(
      'a node dropped on another frame belongs to it, and its old frame does not reach it',
      (await groupOf('n2')) === 'F2' &&
        !!f1After &&
        !!n2After &&
        !holds(f1After, n2After) &&
        holds(await frameBox('F2'), n2After),
      `n2 in ${await groupOf('n2')}`
    );
    await shotBoth('16-after-drop');
    await evaluate("document.querySelector('.edit-tools button').click()");
    await redrawn(
      `JSON.stringify(${STORE()}.getState().doc) === ${JSON.stringify(beforeMove)}`
    );
    check(
      'one undo puts positions and membership back byte for byte',
      (await doc()) === beforeMove && !(await state()).canUndo
    );
    await evaluate(
      "document.querySelectorAll('.edit-tools button')[1].click()"
    );
    await redrawn(`${STORE()}.getState().canUndo`);
    check('and redo brings the drop back', (await doc()) === movedDoc);
    await Bun.sleep(100);

    // A small move inside a frame keeps the node there.
    const n3c = await centreOf('n3');
    await drag(n3c, { x: n3c.x + 12, y: n3c.y + 10 }, 6);
    check(
      'a small move inside its frame keeps the node in it',
      (await groupOf('n3')) === 'F2'
    );

    // Out onto open canvas: no frame. Intake is left empty and stays.
    const f1Before = await frameBox('F1');
    const n1c = await centreOf('n1');
    const openSpot = await toScreen({ x: 1300, y: 200 });
    await drag(n1c, openSpot, 16);
    await redrawn(
      `${STORE()}.getState().doc.groups.find(g => g.id === 'F1').w !== undefined && ${ED()}.getGeometry().groups.some(g => g.id === 'F1' && g.w === ${STORE()}.getState().doc.groups.find(g => g.id === 'F1').w)`
    );
    await Bun.sleep(200);
    const emptied = (JSON.parse(await doc()) as DiagramDoc).groups?.find(
      g => g.id === 'F1'
    );
    check(
      'a node dropped on open canvas belongs to no frame',
      (await groupOf('n1')) === undefined
    );
    check(
      'the frame it left empty stays, where it was, with a box of its own',
      !!emptied &&
        !!f1Before &&
        emptied.x === Math.round(f1Before.x) &&
        emptied.y === Math.round(f1Before.y) &&
        (emptied.w ?? 0) >= 160 &&
        !!(await frameBox('F1')),
      JSON.stringify(emptied)
    );

    // With Cmd or Ctrl held, over a frame, membership stays.
    const n4c = await centreOf('n4');
    await drag(n4c, intoF2, 16, {
      modifiers: FMOD,
      hold: true,
    });
    const aimedWithMod = await dropId();
    await mouse('mouseReleased', intoF2, FMOD);
    await settle();
    check(
      'with Cmd or Ctrl held a node dropped over a frame keeps its parent, and no frame is outlined',
      (await groupOf('n4')) === undefined && aimedWithMod === null,
      `n4 in ${await groupOf('n4')}, aimed at ${aimedWithMod}`
    );
    await evaluate("document.querySelector('.edit-tools button').click()");
    await redrawn(
      `${STORE()}.getState().doc.nodes.find(n => n.id === 'n4').x === 340`
    );

    // A frame dragged into another nests, and never into itself.
    const f1Now = await frameBox('F1');
    const f4 = await frameBox('F4');
    if (!f1Now || !f4) throw new Error('no F1 or F4');
    const title = await toScreen({ x: f1Now.x + 14, y: f1Now.y + 10 });
    await click(title);
    const pickedFrame = (await state()).selection.join(',');
    const selfAims: (string | null)[] = [];
    await drag(title, { x: title.x + 20, y: title.y + 14 }, 6, {
      each: async () => {
        selfAims.push(await dropId());
      },
    });
    await settle();
    check(
      'a frame dragged over itself is never its own drop target',
      pickedFrame === 'F1' &&
        !selfAims.includes('F1') &&
        (await parentOf('F1')) === undefined,
      `selected ${pickedFrame}; aimed at ${selfAims.join(',')}`
    );
    const titleNow = { x: title.x + 20, y: title.y + 14 };
    const intoF4 = await toScreen({ x: f4.x + f4.w - 260, y: f4.y + 120 });
    await drag(titleNow, intoF4, 16);
    await redrawn(
      `${STORE()}.getState().doc.groups.find(g => g.id === 'F1').parent === 'F4'`
    );
    check(
      'a frame dropped into another nests in it',
      (await parentOf('F1')) === 'F4'
    );

    // Lock by key: it can be selected, not dragged or deleted.
    await evaluate("document.querySelector('.edit-canvas svg').focus()");
    await evaluate(`${STORE()}.select(['n3'])`);
    await key('L', 'KeyL', 76, SHIFT | FMOD);
    const lockedNow = (JSON.parse(await doc()) as DiagramDoc).nodes.find(
      n => n.id === 'n3'
    )?.locked;
    await evaluate(`${STORE()}.clearSelection()`);
    const n3Locked = await centreOf('n3');
    await click(n3Locked);
    const pickedLocked = (await state()).selection.join(',');
    const n3Before = await nodeBox('n3');
    await drag(n3Locked, { x: n3Locked.x + 80, y: n3Locked.y + 60 }, 8);
    await key('Delete', 'Delete', 46);
    const n3After = await nodeBox('n3');
    const stillThere = (JSON.parse(await doc()) as DiagramDoc).nodes.some(
      n => n.id === 'n3'
    );
    check(
      'the lock chord locks the selection: still selectable, not dragged or deleted',
      lockedNow === true &&
        pickedLocked === 'n3' &&
        n3Before?.x === n3After?.x &&
        n3Before?.y === n3After?.y &&
        stillThere,
      `locked ${lockedNow}, selected ${pickedLocked}`
    );
    await key('L', 'KeyL', 76, SHIFT | FMOD);
    check(
      'and the chord unlocks it',
      (JSON.parse(await doc()) as DiagramDoc).nodes.find(n => n.id === 'n3')
        ?.locked === undefined
    );

    // One step in paint order.
    const order = async () =>
      (JSON.parse(await doc()) as DiagramDoc).nodes.map(n => n.id);
    await evaluate(`${STORE()}.select(['n4'])`);
    const o0 = await order();
    await key(']', 'BracketRight', 221, FMOD);
    const o1 = await order();
    await key('[', 'BracketLeft', 219, FMOD);
    const o2 = await order();
    check(
      'the one-step chords move the selection one place in paint order',
      o1.indexOf('n4') === o0.indexOf('n4') + 1 &&
        o2.join() === o0.join() &&
        (await evaluate<string>('location.pathname')) === '/edit.html',
      `${o0.join()} -> ${o1.join()} -> ${o2.join()}`
    );

    // A dragged node is drawn above the node it passes over.
    const n6 = await centreOf('n6');
    const n4At = await centreOf('n4');
    const drawnOrder = () =>
      evaluate<string[]>(
        "[...document.querySelectorAll('.edit-canvas [data-kind=node]')].map(e => e.getAttribute('data-id'))"
      );
    await drag(n4At, n6, 12, { hold: true, modifiers: 1 });
    const midOrder = await drawnOrder();
    const onTop = await evaluate<string | null>(
      `document.elementFromPoint(${n6.x}, ${n6.y})?.closest('[data-kind]')?.getAttribute('data-id') ?? null`
    );
    await shotBoth('17-dragged-on-top');
    await key('Escape', 'Escape', 27);
    await mouse('mouseReleased', n6, 1);
    await settle();
    const afterOrder = await drawnOrder();
    check(
      'a dragged node is drawn above the node it passes over',
      midOrder.indexOf('n4') > midOrder.indexOf('n6') && onTop === 'n4',
      `${midOrder.join()}; on top at n6: ${onTop}`
    );
    check(
      'and is back in document order afterwards',
      afterOrder.join() === (await order()).join(),
      afterOrder.join()
    );

    // Collapsing a frame by key, moving it, opening it by a double click.
    const f2Open = await frameBox('F2');
    const members = ['n2', 'n3', 'n5'];
    const relative = async (frame: Rect | undefined) => {
      const g = await geometry();
      return members.map(id => {
        const b = g.nodes.find(n => n.id === id);
        return b && frame ? [b.x - frame.x, b.y - frame.y] : null;
      });
    };
    const relBefore = JSON.stringify(await relative(f2Open));
    if (!f2Open) throw new Error('no F2');
    await click(await toScreen({ x: f2Open.x + 14, y: f2Open.y + 10 }));
    await key('l', 'KeyL', 76, 1);
    await redrawn(
      `!!document.querySelector('.edit-canvas .ds-collapsed[data-id=F2]')`
    );
    const folded = await frameBox('F2');
    const foldedDoc = JSON.parse(await doc()) as DiagramDoc;
    const g = await geometry();
    // n2, n3 and n5 are all in Billing now: only the edge from Notify is
    // drawn, to the box.
    const attached = ['e43', 'e23', 'e35'].map(id =>
      g.edges.find(e => e.id === id)
    );
    const onFold = (p: Point | undefined) =>
      !!p &&
      !!folded &&
      p.x >= folded.x - 1 &&
      p.x <= folded.x + folded.w + 1 &&
      p.y >= folded.y - 1 &&
      p.y <= folded.y + folded.h + 1;
    const e43 = attached[0]?.points.at(-1);
    const shownNodes = await evaluate<string[]>(
      "[...document.querySelectorAll('.edit-canvas [data-kind=node]')].map(e => e.getAttribute('data-id'))"
    );
    check(
      'a collapsed frame draws as one box with its edges attached',
      foldedDoc.groups?.find(x => x.id === 'F2')?.collapsed === true &&
        !shownNodes.includes('n3') &&
        onFold(e43) &&
        attached[1] === undefined &&
        attached[2] === undefined,
      `edge e43 ends at ${JSON.stringify(e43)}, box ${JSON.stringify(folded)}`
    );
    await shotBoth('18-collapsed');
    if (!folded) throw new Error('no folded box');
    const grip = await toScreen({
      x: folded.x + folded.w / 2,
      y: folded.y + folded.h / 2,
    });
    const zoomF = await evaluate<number>(`${ED()}.viewport.get().zoom`);
    await drag(grip, { x: grip.x + 60 * zoomF, y: grip.y + 40 * zoomF }, 8, {
      modifiers: 1,
    });
    await redrawn(
      `${ED()}.getGeometry().groups.find(g => g.id === 'F2').x !== ${folded.x}`
    );
    const movedFold = await frameBox('F2');
    const movedDocF = JSON.parse(await doc()) as DiagramDoc;
    const dx =
      (movedDocF.nodes.find(n => n.id === 'n3')?.x ?? 0) -
      (foldedDoc.nodes.find(n => n.id === 'n3')?.x ?? 0);
    check(
      'and moves as one, members with it',
      !!movedFold &&
        movedFold.x - folded.x === dx &&
        members.every(id => {
          const a = movedDocF.nodes.find(n => n.id === id);
          const b = foldedDoc.nodes.find(n => n.id === id);
          return (
            (a?.x ?? 0) - (b?.x ?? 0) === dx &&
            (a?.y ?? 0) - (b?.y ?? 0) === movedFold.y - folded.y
          );
        }),
      `box moved ${movedFold ? movedFold.x - folded.x : '?'}, members ${dx}`
    );
    const dbl = await toScreen({
      x: (movedFold?.x ?? 0) + 20,
      y: (movedFold?.y ?? 0) + 20,
    });
    for (const type of ['mousePressed', 'mouseReleased'] as const)
      await cdp.send('Input.dispatchMouseEvent', {
        type,
        x: dbl.x,
        y: dbl.y,
        button: 'left',
        buttons: type === 'mousePressed' ? 1 : 0,
        clickCount: 2,
        pointerType: 'mouse',
      });
    await redrawn(
      `${ED()}.getGeometry().nodes.length > 0 && !!document.querySelector('.edit-canvas [data-kind=node][data-id=n3]')`
    );
    await Bun.sleep(100);
    const opened = await frameBox('F2');
    check(
      'a double click expands it with every member where it was relative to the frame',
      (JSON.parse(await doc()) as DiagramDoc).groups?.find(x => x.id === 'F2')
        ?.collapsed === undefined &&
        JSON.stringify(await relative(opened)) === relBefore,
      `${relBefore} -> ${JSON.stringify(await relative(opened))}`
    );

    // Snapping pairs edges with edges and centres with centres.
    await load({
      version: 1,
      kind: 'flowchart',
      nodes: [
        { id: 'p', label: 'P', x: 0, y: 0, w: 160, h: 60 },
        { id: 'q', label: 'Q', x: 400, y: 200, w: 160, h: 100 },
      ],
      edges: [],
    });
    const zs = await evaluate<number>(`${ED()}.viewport.get().zoom`);
    const qFrom = await centreOf('q');
    const qy = async (askTop: number) => {
      const to = { x: qFrom.x + 30, y: qFrom.y + (askTop - 200) * zs };
      await drag(qFrom, to, 8, { hold: true });
      await settle();
      const y = (JSON.parse(await doc()) as DiagramDoc).nodes.find(
        n => n.id === 'q'
      )?.y;
      const lines = await evaluate<string[]>(
        `${ED()}.getOverlay().guides.filter(g => g.kind === 'align' && g.axis === 'y').map(g => g.side + '@' + g.at)`
      );
      await key('Escape', 'Escape', 27);
      await mouse('mouseReleased', to);
      await settle();
      return { y, lines };
    };
    const off = 3 / zs;
    // P's middle is at 30: a top asked 3 px below it stays put.
    const topToMiddle = await qy(30 + off);
    // A top asked 3 px below P's top lines up with it.
    const topToTop = await qy(off);
    // Q's middle asked 3 px below P's middle (Q's top at -20) lines up.
    const middleToMiddle = await qy(-20 + off);
    check(
      "a node's top never snaps to a neighbour's centre line",
      topToMiddle.y === Math.round(30 + off) && topToMiddle.lines.length === 0,
      JSON.stringify(topToMiddle)
    );
    check(
      'top to top and centre to centre still snap',
      topToTop.y === 0 &&
        topToTop.lines.includes('start@0') &&
        middleToMiddle.y === -20 &&
        middleToMiddle.lines.includes('centre@30'),
      `${JSON.stringify(topToTop)} ${JSON.stringify(middleToMiddle)}`
    );
  }

  // Two canvases on one page.
  console.log('\ntwo canvases');
  await cdp.send('Page.navigate', { url: `${ORIGIN}/edit.html?two` });
  check('both canvases draw', (await ready(0)) && (await ready(1)));
  await settle();
  await evaluate(`${STORE(0)}.select(['GW']); ${STORE(1)}.select(['GW'])`);
  await evaluate("document.querySelectorAll('.edit-canvas svg')[0].focus()");
  await key('Delete', 'Delete', 46);
  const has = (i: number) =>
    evaluate<boolean>(
      `${STORE(i)}.getState().doc.nodes.some(n => n.id === 'GW')`
    );
  check(
    'Delete in the focused canvas reaches only its store',
    !(await has(0)) && (await has(1))
  );
  await evaluate("document.querySelectorAll('.edit-canvas svg')[1].focus()");
  await key('a', 'KeyA', 65, CTRL);
  check(
    'and Ctrl+A in the other only that one',
    (await state(1)).selection.length > 5 &&
      (await state(0)).selection.length === 0
  );
  await shot('10-two-canvases');

  // Keys bound to commands, and the clipboard, in the canvas with focus.
  // The clipboard events are made here with their own data, which proves
  // the wiring; the system clipboard itself is not reached from a script.
  console.log('\nkeys and clipboard');
  const MOD = (await evaluate<boolean>(
    '/Mac|iPhone|iPad/.test(navigator.platform)'
  ))
    ? 4
    : CTRL;
  const nodes = (i: number) =>
    evaluate<number>(`${STORE(i)}.getState().doc.nodes.length`);
  await evaluate(`${STORE(1)}.select(['GW'])`);
  const had = await nodes(1);
  await key('d', 'KeyD', 68, MOD);
  check(
    'the duplicate chord adds a copy of the selection',
    (await nodes(1)) === had + 1,
    `${had} -> ${await nodes(1)}`
  );
  await key('z', 'KeyZ', 90, MOD);
  check('and one undo takes it away', (await nodes(1)) === had);

  await evaluate(`${STORE(1)}.select(['GW'])`);
  const copied = await evaluate<{ types: string[]; nodes: number }>(`(() => {
    const svg = document.querySelectorAll('.edit-canvas svg')[1];
    const data = new DataTransfer();
    const event = type =>
      new ClipboardEvent(type, { clipboardData: data, bubbles: true, cancelable: true });
    svg.dispatchEvent(event('copy'));
    const types = [...data.types];
    svg.dispatchEvent(event('paste'));
    return { types, nodes: ${STORE(1)}.getState().doc.nodes.length };
  })()`);
  check(
    'copy writes the selection in our own form and as text',
    copied.types.includes('application/vnd.drawsmith.fragment+json') &&
      copied.types.includes('text/plain'),
    copied.types.join(', ')
  );
  check(
    'and paste adds it as a new node',
    copied.nodes === had + 1,
    `${had} -> ${copied.nodes}`
  );
  await evaluate(`(() => {
    const svg = document.querySelectorAll('.edit-canvas svg')[1];
    const data = new DataTransfer();
    data.setData('text/plain', 'flowchart LR\\n  P1[Pasted one] --> P2[Pasted two]');
    svg.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })
    );
  })()`);
  let withMermaid = copied.nodes;
  for (let i = 0; i < 100 && withMermaid === copied.nodes; i++) {
    await Bun.sleep(100);
    withMermaid = await nodes(1);
  }
  const placed = await evaluate<boolean>(
    `${STORE(1)}.getState().doc.nodes.filter(n => n.id === 'P1' || n.id === 'P2').every(n => Number.isFinite(n.x) && Number.isFinite(n.y))`
  );
  check(
    'pasted Mermaid text adds its nodes, each with a place',
    withMermaid === copied.nodes + 2 && placed,
    `${copied.nodes} -> ${withMermaid}`
  );
  await settle();
  await shot('14-pasted');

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
  rmSync(profile, { recursive: true, force: true });
}

console.log(`\nscreenshots: ${shots}`);
console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);
