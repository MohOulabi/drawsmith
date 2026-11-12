// Builds the example, serves it, and drives the page whose nodes are the
// page's own React components (custom.html) in a real, headless Chrome over
// the DevTools protocol, with real pointer events: the cards are drawn in
// the viewer and in the editor and sit exactly on their nodes at 50%, 100%
// and 200%, and after panning and zooming; panning renders no card again;
// dragging a card moves its node with the card on it in every frame; the
// button inside a node counts clicks while the node neither moves nor is
// selected; a double click on a card opens no text field; the pill sits on
// its edge; 200 nodes with cards drag at 60 frames a second; axe finds
// nothing in light and dark; and nothing is logged as an error.
//
// Chrome is found at CHROME_PATH or the standard paths; without it the
// check skips and says so. Screenshots go to the folder given with
// --shots (or a temporary one), to be looked at by a person.
//
//   bun scripts/check-custom.ts            (from examples/react-vite)
//   bun scripts/check-custom.ts --shots /some/folder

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
import type { Point } from '@drawsmith/core';
import { Cdp, findChrome } from './chrome.ts';

const HERE = join(import.meta.dir, '..');

function argument(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const chromePath = findChrome();
if (!chromePath) {
  console.log(
    'Chrome not found (set CHROME_PATH): custom content check SKIPPED'
  );
  process.exit(0);
}

const shots =
  argument('shots') ?? mkdtempSync(join(tmpdir(), 'drawsmith-custom-shots-'));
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
    '--window-size=1400,1000',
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

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The largest difference between two lists of boxes by id, in pixels. */
function worst(
  a: Record<string, Box>,
  b: Record<string, Box>
): { off: number; missing: string[] } {
  let off = 0;
  const missing: string[] = [];
  for (const [id, p] of Object.entries(a)) {
    const q = b[id];
    if (!p || !q) {
      missing.push(id);
      continue;
    }
    off = Math.max(
      off,
      Math.abs(p.x - q.x),
      Math.abs(p.y - q.y),
      Math.abs(p.w - q.w),
      Math.abs(p.h - q.h)
    );
  }
  return { off, missing };
}

const CARDS = ['orders', 'payments', 'stock', 'shipping', 'counter'];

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
  await cdp.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: 'light' }],
  });
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1400,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false,
  });

  async function evaluate<T>(expression: string): Promise<T> {
    const r = (await cdp.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    })) as { result: { value: T }; exceptionDetails?: unknown };
    if (r.exceptionDetails)
      throw new Error(`page error: ${JSON.stringify(r.exceptionDetails)}`);
    return r.result.value;
  }

  const settle = () =>
    evaluate(
      'new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))'
    );

  async function until(expression: string, ms = 20_000): Promise<boolean> {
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

  const PAGE = 'window.customPage';
  const ED = `${PAGE}.canvas.current.getEditor()`;
  const STORE = `${PAGE}.store`;
  const VIEWER = `${PAGE}.diagram.current`;

  const mouse = (
    type: 'mousePressed' | 'mouseMoved' | 'mouseReleased',
    at: Point,
    options: { pressed?: boolean; clickCount?: number } = {}
  ) =>
    cdp.send('Input.dispatchMouseEvent', {
      type,
      x: at.x,
      y: at.y,
      button: type === 'mouseMoved' && !options.pressed ? 'none' : 'left',
      buttons: options.pressed || type === 'mousePressed' ? 1 : 0,
      clickCount: type === 'mouseMoved' ? 0 : (options.clickCount ?? 1),
      pointerType: 'mouse',
    });

  async function click(at: Point, clickCount = 1): Promise<void> {
    await mouse('mouseMoved', at);
    await mouse('mousePressed', at, { clickCount });
    await mouse('mouseReleased', at, { clickCount });
    await settle();
  }

  async function doubleClick(at: Point): Promise<void> {
    await mouse('mouseMoved', at);
    for (const clickCount of [1, 2]) {
      await mouse('mousePressed', at, { clickCount });
      await mouse('mouseReleased', at, { clickCount });
    }
    await settle();
  }

  async function key(k: string, code: string, vk: number): Promise<void> {
    for (const type of ['rawKeyDown', 'keyUp'] as const)
      await cdp.send('Input.dispatchKeyEvent', {
        type,
        key: k,
        code,
        windowsVirtualKeyCode: vk,
      });
    await settle();
  }

  /** The client boxes of the content placed in a view, by node id. */
  const cardBoxes = (view: string, part = 'node') =>
    evaluate<Record<string, Box>>(`(() => {
      const out = {};
      for (const el of document.querySelectorAll('${view} .ds-content > [data-part="${part}"]')) {
        const r = el.getBoundingClientRect();
        out[el.getAttribute('data-id')] = { x: r.left, y: r.top, w: r.width, h: r.height };
      }
      return out;
    })()`);
  /** The client boxes of the nodes as the editor's geometry has them. */
  const editorBoxes = (ids: string[] | null = null) =>
    evaluate<Record<string, Box>>(`(() => {
      const ed = ${ED};
      const z = ed.viewport.get().zoom;
      const want = ${JSON.stringify(ids)};
      const out = {};
      for (const b of ed.getGeometry().nodes) {
        if (want && !want.includes(b.id)) continue;
        const p = ed.viewport.toClient(b.x, b.y);
        out[b.id] = { x: p.x, y: p.y, w: b.w * z, h: b.h * z };
      }
      return out;
    })()`);
  /** The client boxes of the viewer's drawn node shapes, by node id. */
  const viewerShapes = () =>
    evaluate<Record<string, Box>>(`(() => {
      const out = {};
      for (const g of document.querySelectorAll('.custom-viewer svg [data-kind="node"][data-id]')) {
        const shape = g.querySelector('.ds-shape') ?? g;
        const r = shape.getBoundingClientRect();
        out[g.getAttribute('data-id')] = { x: r.left, y: r.top, w: r.width, h: r.height };
      }
      return out;
    })()`);
  const renders = () =>
    evaluate<Record<string, number>>(`({ ...${PAGE}.renders })`);
  const total = (r: Record<string, number>) =>
    Object.values(r).reduce((a, b) => a + b, 0);

  await cdp.send('Page.navigate', { url: `${ORIGIN}/custom.html` });
  const editorReady = () =>
    until(
      `!!${PAGE}?.canvas.current?.getEditor() && ${ED}.getStatus() === 'ready' && !!${ED}.getGeometry()`
    );
  check('the editor draws the diagram', await editorReady());
  check(
    'the viewer and the editor each draw five cards',
    await until(
      `document.querySelectorAll('.custom-viewer [data-card]').length === 5 && document.querySelectorAll('.custom-editor [data-card]').length === 5`
    )
  );
  // The viewer's first fit glides; let it come to rest.
  await Bun.sleep(800);
  await shot('01-custom-light');

  check(
    'the plain node keeps its drawn label in both',
    await evaluate<boolean>(
      `['.custom-viewer', '.custom-editor'].every(v => [...document.querySelectorAll(v + ' svg [data-kind="node"][data-id="plain"] text')].some(t => t.textContent === 'A plain node'))`
    )
  );
  check(
    'a card node keeps its shape and loses its drawn label',
    await evaluate<boolean>(
      `['.custom-viewer', '.custom-editor'].every(v => { const g = document.querySelector(v + ' svg [data-kind="node"][data-id="orders"]'); return !!g && !!g.querySelector('path') && g.querySelectorAll('text').length === 0; })`
    )
  );

  // Where the cards sit, at three zooms, in both views.
  for (const zoom of [0.5, 1, 2]) {
    await evaluate(`${VIEWER}.zoomTo(${zoom})`);
    await evaluate(`${ED}.viewport.zoomTo(${zoom})`);
    await Bun.sleep(700);
    await settle();
    const shapes = await viewerShapes();
    const cards = await cardBoxes('.custom-viewer');
    const inViewer = worst(
      Object.fromEntries(CARDS.map(id => [id, shapes[id] as Box])),
      cards
    );
    check(
      `viewer cards sit on their nodes at ${zoom * 100}%`,
      inViewer.off <= 1 && inViewer.missing.length === 0,
      `${inViewer.off.toFixed(2)} px off${inViewer.missing.length ? `, missing ${inViewer.missing}` : ''}`
    );
    const inEditor = worst(
      await editorBoxes(CARDS),
      await cardBoxes('.custom-editor')
    );
    check(
      `editor cards sit on their nodes at ${zoom * 100}%`,
      inEditor.off <= 1 && inEditor.missing.length === 0,
      `${inEditor.off.toFixed(2)} px off${inEditor.missing.length ? `, missing ${inEditor.missing}` : ''}`
    );
    await shot(`02-zoom-${zoom * 100}`);
  }
  await evaluate(`${VIEWER}.zoomTo(1)`);
  await evaluate(`${ED}.viewport.zoomTo(1)`);
  await Bun.sleep(700);

  // Panning moves the cards with the drawing and renders none of them.
  {
    const before = await renders();
    for (let i = 0; i < 20; i++) {
      await evaluate(`${ED}.viewport.panBy(7, 3)`);
      await settle();
    }
    const after = await renders();
    const off = worst(
      await editorBoxes(CARDS),
      await cardBoxes('.custom-editor')
    );
    check(
      'panning the editor keeps every card on its node',
      off.off <= 1,
      `${off.off.toFixed(2)} px off`
    );
    check(
      'and renders no card again',
      total(after) === total(before),
      `${total(before)} -> ${total(after)}`
    );
    const r = await evaluate<Box>(
      `(() => { const r = document.querySelector('.custom-viewer svg').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`
    );
    const v0 = await renders();
    await mouse('mouseMoved', { x: r.x + 20, y: r.y + 20 });
    await mouse('mousePressed', { x: r.x + 20, y: r.y + 20 });
    for (let i = 1; i <= 12; i++) {
      await mouse(
        'mouseMoved',
        { x: r.x + 20 + i * 8, y: r.y + 20 + i * 3 },
        { pressed: true }
      );
      await settle();
    }
    await mouse('mouseReleased', { x: r.x + 116, y: r.y + 56 });
    await settle();
    const shapes = await viewerShapes();
    const inViewer = worst(
      Object.fromEntries(CARDS.map(id => [id, shapes[id] as Box])),
      await cardBoxes('.custom-viewer')
    );
    check(
      'panning the viewer by a drag keeps every card on its node',
      inViewer.off <= 1,
      `${inViewer.off.toFixed(2)} px off`
    );
    check('and renders no card again', total(await renders()) === total(v0));
  }

  // A diagram that grows moves its nodes to their new places; the cards
  // ride along in every frame.
  {
    await evaluate(`${VIEWER}.fit()`);
    await Bun.sleep(700);
    await evaluate(`${PAGE}.grow()`);
    let off = 0;
    let frames = 0;
    let moving = 0;
    const end = Date.now() + 1500;
    let last = '';
    while (Date.now() < end) {
      await settle();
      const shapes = await viewerShapes();
      const cards = await cardBoxes('.custom-viewer');
      const ids = Object.keys(cards);
      const o = worst(
        Object.fromEntries(ids.map(id => [id, shapes[id] as Box])),
        cards
      );
      off = Math.max(off, o.off + (o.missing.length ? 99 : 0));
      if (o.missing.length) console.log(`     missing ${o.missing}`);
      const now = JSON.stringify(shapes.payments);
      if (last && now !== last) moving++;
      last = now;
      frames++;
    }
    check(
      'cards ride along as a growing diagram glides to its new layout',
      off <= 1 && moving > 3,
      `${frames} frames, ${moving} with movement, worst ${off.toFixed(2)} px off`
    );
    check(
      'and the new card is drawn',
      await evaluate<boolean>(
        '!!document.querySelector(\'.custom-viewer [data-card="audit"]\')'
      )
    );
  }

  // Dragging a card drags its node, with the card on it in every frame.
  {
    await key('Escape', 'Escape', 27);
    const start = (await editorBoxes(['orders'])).orders as Box;
    const from = { x: start.x + start.w / 2, y: start.y + start.h / 2 };
    const before = await renders();
    await mouse('mouseMoved', from);
    await mouse('mousePressed', from);
    let off = 0;
    let frames = 0;
    for (let i = 1; i <= 24; i++) {
      await mouse(
        'mouseMoved',
        { x: from.x + i * 6, y: from.y + i * 4 },
        { pressed: true }
      );
      await settle();
      const geo = await editorBoxes(['orders']);
      const card = await cardBoxes('.custom-editor');
      const o = worst(geo, { orders: card.orders as Box });
      off = Math.max(off, o.off);
      frames++;
    }
    await mouse('mouseReleased', { x: from.x + 144, y: from.y + 96 });
    await settle();
    const end = (await editorBoxes(['orders'])).orders as Box;
    const after = await renders();
    check(
      'a press on a card selects its node',
      (
        await evaluate<string[]>(`[...${STORE}.getState().selection]`)
      ).join() === 'orders'
    );
    check(
      'dragging a card moves its node',
      Math.abs(end.x - start.x - 144) <= 12 &&
        Math.abs(end.y - start.y - 96) <= 12,
      `moved by ${(end.x - start.x).toFixed(0)}, ${(end.y - start.y).toFixed(0)}`
    );
    check(
      'and the card stays on its node in every frame of the drag',
      off <= 1,
      `${frames} frames, worst ${off.toFixed(2)} px off`
    );
    const others = Object.keys(after).filter(
      id => id !== 'orders' && after[id] !== before[id]
    );
    check(
      'and no other card is rendered again',
      others.length === 0,
      `${others.join(', ')}`
    );
    await shot('03-after-drag');
    await evaluate(`${STORE}.undo()`);
    await settle();
  }

  // The button inside a node takes its own clicks.
  for (const view of ['.custom-editor', '.custom-viewer']) {
    if (view === '.custom-editor') {
      await key('Escape', 'Escape', 27);
      await evaluate(`${STORE}.select([])`);
    }
    const doc0 = await evaluate<string>(
      `JSON.stringify(${STORE}.getState().doc)`
    );
    const b = await evaluate<Box>(
      `(() => { const r = document.querySelector('${view} [data-card="counter"] button').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`
    );
    const at = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    await click(at);
    await click(at);
    await click(at);
    const text = await evaluate<string>(
      `document.querySelector('${view} [data-card="counter"] button').textContent`
    );
    check(
      `the button in a node counts its clicks (${view === '.custom-editor' ? 'editor' : 'viewer'})`,
      text === 'Clicked 3 times',
      text
    );
    if (view === '.custom-editor') {
      check(
        'and the node is neither selected nor moved',
        (await evaluate<string[]>(`[...${STORE}.getState().selection]`))
          .length === 0 &&
          (await evaluate<string>(
            `JSON.stringify(${STORE}.getState().doc)`
          )) === doc0
      );
      // A drag that starts on the button moves nothing either.
      await mouse('mouseMoved', at);
      await mouse('mousePressed', at);
      for (let i = 1; i <= 8; i++) {
        await mouse(
          'mouseMoved',
          { x: at.x + i * 10, y: at.y + i * 5 },
          { pressed: true }
        );
        await settle();
      }
      await mouse('mouseReleased', { x: at.x + 80, y: at.y + 40 });
      await settle();
      check(
        'a drag from the button moves nothing',
        (await evaluate<string>(`JSON.stringify(${STORE}.getState().doc)`)) ===
          doc0
      );
    }
  }

  // A card's label is not drawn, so a double click opens no field over it;
  // a plain node's does.
  {
    const card = (await editorBoxes(['payments'])).payments as Box;
    const at = { x: card.x + card.w / 2, y: card.y + card.h / 2 };
    await doubleClick(at);
    check(
      'a double click on a card opens no text field',
      !(await evaluate<boolean>(
        "!!document.querySelector('.custom-editor textarea')"
      ))
    );
    await key('F2', 'F2', 113);
    check(
      'nor does F2',
      !(await evaluate<boolean>(
        "!!document.querySelector('.custom-editor textarea')"
      ))
    );
    await evaluate(`${ED}.viewport.fit()`);
    await Bun.sleep(600);
    const plain = (await editorBoxes(['plain'])).plain as Box;
    const p = { x: plain.x + plain.w / 2, y: plain.y + plain.h / 2 };
    await doubleClick(p);
    check(
      'while one on the plain node does',
      await until("!!document.querySelector('.custom-editor textarea')", 3000)
    );
    await key('Escape', 'Escape', 27);
    await key('Escape', 'Escape', 27);
  }

  // The pill sits on its edge's label box.
  {
    const label = await evaluate<Box | null>(`(() => {
      const ed = ${ED};
      const z = ed.viewport.get().zoom;
      const l = ed.getGeometry().edges.find(e => e.id === 'paid')?.label;
      if (!l) return null;
      const p = ed.viewport.toClient(l.x, l.y);
      return { x: p.x, y: p.y, w: l.w * z, h: l.h * z };
    })()`);
    const pill = await evaluate<Box | null>(
      `(() => { const e = document.querySelector('.custom-editor [data-pill="paid"]'); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`
    );
    const dx =
      label && pill
        ? Math.abs(label.x + label.w / 2 - (pill.x + pill.w / 2))
        : 99;
    const dy =
      label && pill
        ? Math.abs(label.y + label.h / 2 - (pill.y + pill.h / 2))
        : 99;
    check(
      'the pill is centred on its edge label',
      dx <= 1 && dy <= 1,
      `${dx.toFixed(2)}, ${dy.toFixed(2)} px off`
    );
    check(
      'and the plain label of the other edge is still drawn',
      await evaluate<boolean>(
        `[...document.querySelectorAll('.custom-editor svg [data-kind="edge"][data-id="ships"] text')].some(t => t.textContent === 'ships')`
      )
    );
  }

  // axe, light and dark.
  const AXE = readFileSync(
    createRequire(join(HERE, 'package.json')).resolve('axe-core/axe.min.js'),
    'utf8'
  );
  await evaluate(`(0, eval)(${JSON.stringify(AXE)})`);
  async function axe(when: string): Promise<void> {
    const found = await evaluate<
      { id: string; nodes: number; help: string; targets: string }[]
    >(
      "axe.run(document, { resultTypes: ['violations'] }).then(r => r.violations.map(v => ({ id: v.id, nodes: v.nodes.length, help: v.help, targets: v.nodes.slice(0, 3).map(n => n.target.join(' ') + ': ' + ((n.any[0] || n.all[0] || {}).message || '')).join(' | ') })))"
    );
    check(
      `axe: no violations, ${when}`,
      found.length === 0,
      found.map(v => `${v.id} x${v.nodes}: ${v.help} [${v.targets}]`).join('; ')
    );
  }
  await axe('light');
  check(
    'a card without controls is hidden from assistive technology, the counter is not',
    await evaluate<boolean>(
      `document.querySelector('.custom-editor .ds-content [data-id="orders"]').getAttribute('aria-hidden') === 'true' && !document.querySelector('.custom-editor .ds-content [data-id="counter"]').hasAttribute('aria-hidden')`
    )
  );
  await cdp.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: 'dark' }],
  });
  await settle();
  await shot('04-custom-dark');
  await axe('dark');
  await cdp.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: 'light' }],
  });

  // 200 nodes, every one a card: dragging one stays at 60 frames a second.
  {
    await cdp.send('Page.navigate', { url: `${ORIGIN}/custom.html?n=200` });
    check('the page with 200 cards draws', await editorReady());
    check(
      'and draws a card for each node in sight',
      await until(
        `document.querySelectorAll('.custom-editor [data-card]').length > 50`
      )
    );
    await evaluate(`${ED}.viewport.zoomTo(1)`);
    await settle();
    await shot('05-200-cards');
    const startTiming = () =>
      evaluate(`(() => {
        const t = window.__timing = { busy: [], run: true, drew: false };
        const ed = ${ED};
        t.off = ed.subscribe(() => { t.drew = true; });
        const loop = () => {
          if (!t.run) return;
          const start = performance.now();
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
      evaluate<number[]>(
        '(() => { const t = window.__timing; t.run = false; t.off(); return t.busy; })()'
      );
    async function timeDrag(
      id: string,
      all: boolean
    ): Promise<{ p95: number; off: number }> {
      if (all)
        await evaluate(
          `${STORE}.select(${STORE}.getState().doc.nodes.map(n => n.id))`
        );
      const b = (await editorBoxes([id]))[id] as Box;
      const c = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
      await mouse('mouseMoved', c);
      await mouse('mousePressed', c);
      await startTiming();
      let off = 0;
      let moved = false;
      for (let i = 1; i <= 120; i++) {
        const t = i / 120;
        await mouse(
          'mouseMoved',
          {
            x: c.x + 120 * Math.sin(t * Math.PI * 2),
            y: c.y + 80 * Math.sin(t * Math.PI * 4),
          },
          { pressed: true }
        );
        await Bun.sleep(16);
        if (i % 20 === 10) {
          const now = (await editorBoxes([id]))[id] as Box;
          if (now.x !== b.x || now.y !== b.y) moved = true;
          const o = worst(await editorBoxes([id]), {
            [id]: (await cardBoxes('.custom-editor'))[id] as Box,
          });
          off = Math.max(off, o.off);
        }
      }
      const busy = (await stopTiming()).slice(1);
      await mouse('mouseReleased', c);
      await settle();
      if (!moved) off = Number.POSITIVE_INFINITY;
      const p95 = percentile(busy, 95);
      console.log(
        `     ${all ? 'all 200' : 'one'}: ${busy.length} frames; median ${percentile(busy, 50).toFixed(1)} ms, p95 ${p95.toFixed(1)} ms, max ${Math.max(...busy).toFixed(1)} ms`
      );
      await evaluate(`${STORE}.undo()`);
      await settle();
      return { p95, off };
    }
    // The card nearest the middle of the view.
    const middle = await evaluate<string>(`(() => {
      const ed = ${ED};
      const r = document.querySelector('.custom-editor').getBoundingClientRect();
      const c = ed.viewport.toContent(r.left + r.width / 2, r.top + r.height / 2);
      let best = '';
      let d = Infinity;
      for (const b of ed.getGeometry().nodes) {
        const e = Math.hypot(b.x + b.w / 2 - c.x, b.y + b.h / 2 - c.y);
        if (e < d) { d = e; best = b.id; }
      }
      return best;
    })()`);
    const before = await renders();
    let one = await timeDrag(middle, false);
    if (one.p95 > 16.7) one = await timeDrag(middle, false);
    check(
      '60 frames a second dragging one card at 200 cards (p95 at or under 16.7 ms)',
      one.p95 <= 16.7,
      `p95 ${one.p95.toFixed(1)} ms`
    );
    check(
      'with the card on its node while it is dragged',
      one.off <= 1,
      `${one.off.toFixed(2)} px off`
    );
    const after = await renders();
    // Its own card is rendered again once, for being selected.
    const again = Object.keys(after).filter(
      id => id !== middle && after[id] !== before[id]
    );
    check(
      'and moving it renders no other card again',
      again.length === 0,
      again.slice(0, 5).join(', ')
    );
    await evaluate(`${STORE}.select([])`);
    let many = await timeDrag(middle, true);
    if (many.p95 > 16.7) many = await timeDrag(middle, true);
    check(
      '60 frames a second dragging all 200 cards (p95 at or under 16.7 ms)',
      many.p95 <= 16.7,
      `p95 ${many.p95.toFixed(1)} ms`
    );
    const p0 = await renders();
    for (let i = 0; i < 30; i++) {
      await evaluate(`${ED}.viewport.panBy(-9, -4)`);
      await settle();
    }
    const p1 = await renders();
    const panned = Object.keys(p1).filter(id => (p0[id] ?? 0) !== p1[id]);
    check(
      'panning at 200 cards renders no card that was in sight before',
      panned.every(id => p0[id] === undefined),
      `${panned.length} rendered: ${panned.slice(0, 5).join(', ')}`
    );
  }

  // Above the culling threshold: only cards near the view are mounted, and
  // a dragged card, drawn by a transform, stays on its node.
  {
    await cdp.send('Page.navigate', { url: `${ORIGIN}/custom.html?n=1000` });
    check('the page with 1,000 cards draws', await editorReady());
    await evaluate(`${ED}.viewport.zoomTo(1)`);
    await settle();
    await Bun.sleep(300);
    const mounted = await evaluate<number>(
      "document.querySelectorAll('.custom-editor [data-card]').length"
    );
    check(
      'only cards near the view are mounted',
      mounted > 10 && mounted < 400,
      `${mounted} of 1,000`
    );
    const id = await evaluate<string>(`(() => {
      const ed = ${ED};
      const r = document.querySelector('.custom-editor').getBoundingClientRect();
      const c = ed.viewport.toContent(r.left + r.width / 2, r.top + r.height / 2);
      let best = '';
      let d = Infinity;
      for (const b of ed.getGeometry().nodes) {
        const e = Math.hypot(b.x + b.w / 2 - c.x, b.y + b.h / 2 - c.y);
        if (e < d) { d = e; best = b.id; }
      }
      return best;
    })()`);
    const b = (await editorBoxes([id]))[id] as Box;
    const c = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    await mouse('mouseMoved', c);
    await mouse('mousePressed', c);
    let off = 0;
    for (let i = 1; i <= 16; i++) {
      await mouse(
        'mouseMoved',
        { x: c.x + i * 9, y: c.y + i * 5 },
        { pressed: true }
      );
      await settle();
      // Where the drawing shows the node, which may be its item moved by
      // a transform.
      const drawn = await evaluate<Box>(
        `(() => { const g = document.querySelector('.custom-editor svg [data-kind="node"][data-id="${id}"] .ds-shape'); const r = g.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`
      );
      const card = (await cardBoxes('.custom-editor'))[id] as Box;
      off = Math.max(off, worst({ [id]: drawn }, { [id]: card }).off);
    }
    await mouse('mouseReleased', { x: c.x + 144, y: c.y + 80 });
    await settle();
    const moved = (await editorBoxes([id]))[id] as Box;
    check(
      'a card dragged at 1,000 nodes stays on its drawn node in every frame',
      off <= 1 && Math.abs(moved.x - b.x - 144) <= 12,
      `worst ${off.toFixed(2)} px off, moved by ${(moved.x - b.x).toFixed(0)}`
    );
    await shot('06-1000-cards');
    // Far across the diagram, the cards there are mounted and those left
    // behind are not.
    await evaluate(`${ED}.viewport.panBy(-2400, -900)`);
    await settle();
    await Bun.sleep(300);
    const later = await evaluate<number>(
      "document.querySelectorAll('.custom-editor [data-card]').length"
    );
    check(
      'and after panning far across, still only those near the view',
      later > 10 &&
        later < 400 &&
        !(await evaluate<boolean>(
          `!!document.querySelector('.custom-editor [data-card="${id}"]')`
        )),
      `${later} of 1,000`
    );
  }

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
