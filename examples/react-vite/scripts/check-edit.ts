// Builds the example, serves it, and drives the editing page in a real,
// headless browser through the driver in browser.ts (Chrome by default,
// Playwright's WebKit build with `--engine webkit`), with real pointer and
// key events: selecting (a node in a frame, the frame by its title), the
// selection rectangle, dragging with the edges following, snapping with
// its guide and without it while Alt is held, resizing with a handle,
// undo and redo, Escape, the first layout of a Mermaid import, frame
// times at 200 and 2,000 nodes with snapping on, two canvases on one
// page, a host's connection rule refusing and allowing lines, marks changed
// ten times a second on 200 nodes with nothing but the marks written, a
// large node sent behind the lines by one more Send to back, by the menu
// and by key, and brought in front by Bring forward (lines and labels
// above it, a click on a line over it, dragging it, a drop on its body,
// Tidy up and Auto layout round it, undo, and a drag over it at the frame
// bar), groups and frames (Group drawing nothing, a double click going
// inside at the member under the pointer, Escape going out one level, a
// frame's empty title reached from its title strip, a style staying on a
// frame, and a background box grouped with the boxes on it and dragged by
// it), text elements and the text and pan tools with their keys, Space,
// a double click a host answers, and axe in light and dark.
//
// Chrome is found at CHROME_PATH or the standard paths; without the engine
// asked for the check skips and says so. Screenshots go to the folder given
// with --shots (or a temporary one), to be looked at by a person.
//
//   bun scripts/check-edit.ts            (from examples/react-vite)
//   bun scripts/check-edit.ts --engine webkit
//   bun scripts/check-edit.ts --shots /some/folder

import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  BUILTIN_SHAPES,
  type DiagramDoc,
  type DiagramEdge,
  type Geometry,
  type Point,
  type Rect,
} from '@drawsmith/core';
import { labelCentre, labelPlaceAt } from '@drawsmith/core/routing/edit';
import { DEFAULT_BINDINGS } from '@drawsmith/react/edit';
import {
  edgesThroughNodes,
  routingProblems,
} from '../../../packages/core/src/routing/test-checks.ts';
import { carryPath } from '../../../packages/react/src/editor/session/carry.ts';
import {
  ALT,
  CTRL,
  type Driver,
  ENGINE_NAME,
  engineArgument,
  type Finger,
  type Key,
  type KeyOptions,
  META,
  missing,
  openBrowser,
  SHIFT,
  serveFolder,
} from './browser.ts';
import { createChecks, startWatchdog } from './checks.ts';
import { buildExample, waitInPage } from './chrome.ts';
import { pageTouch, safariComposition } from './events.ts';
import { createPace, FRAME_START, holdFrames, percentile } from './timing.ts';

const HERE = join(import.meta.dir, '..');

function argument(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const ENGINE = engineArgument();
const absent = await missing(ENGINE);
if (absent) {
  console.log(`${absent}: editor check SKIPPED`);
  process.exit(0);
}

const shots =
  argument('shots') ?? mkdtempSync(join(tmpdir(), 'drawsmith-edit-shots-'));
mkdirSync(shots, { recursive: true });

// Pictures for comparing the engines by eye, named `<name>.<engine>.png`.
const pictures = argument('pictures');
if (pictures) mkdirSync(pictures, { recursive: true });

/** Cmd on a Mac, Ctrl elsewhere: a drag held with it goes exactly where
 *  the pointer takes it, with no snapping, no grid and no change of frame. */
const EXACT = process.platform === 'darwin' ? META : CTRL;

const DIST = buildExample(HERE);
const server = serveFolder(DIST);
const ORIGIN = server.origin;

const checks = createChecks(ENGINE);
const { check } = checks;

let driver: Driver | undefined;
const stopWatchdog = startWatchdog('check-edit.ts', async () => {
  await driver?.close();
  server.stop();
  rmSync(DIST, { recursive: true, force: true });
});
try {
  driver = await openBrowser(ENGINE, { width: 1400, height: 900 });
  const browser = driver;
  console.log(browser.version);

  const errors = browser.errors;
  await browser.addInitScript(FRAME_START);
  // The page follows the reader's setting; start in light.
  await browser.emulateMedia({ colorScheme: 'light' });
  await browser.setScreen({
    width: 1400,
    height: 900,
    scale: 1,
    mobile: false,
  });

  const evaluate = <T>(expression: string): Promise<T> =>
    browser.evaluate<T>(expression);

  const settle = () =>
    evaluate(
      'new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))'
    );

  const until = waitInPage(evaluate);

  async function shot(name: string): Promise<void> {
    await settle();
    await Bun.write(join(shots, `${name}.png`), await browser.screenshot());
  }

  /** A picture to set beside the other engine's, when --pictures is given. */
  async function shotPair(name: string): Promise<void> {
    if (!pictures) return;
    await settle();
    await Bun.write(
      join(pictures, `${name}.${ENGINE}.png`),
      await browser.screenshot()
    );
  }

  // The page under test, reached through what edit.tsx leaves on window.
  const ED = (i = 0) => `window.editPage.canvases[${i}].getSession()`;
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
      `!!window.editPage?.canvases[${i}]?.getSession() && ${ED(i)}.getStatus() === 'ok' && !!${ED(i)}.getGeometry()`
    );
  /** A canvas point on screen. */
  const toScreen = (p: Point, i = 0) =>
    evaluate<Point>(
      `(() => { const p = ${ED(i)}.viewport.toClient(${p.x}, ${p.y}); return { x: p.x, y: p.y }; })()`
    );
  async function centerOf(id: string, i = 0): Promise<Point> {
    const g = await geometry(i);
    const b = g.nodes.find(n => n.id === id);
    if (!b) throw new Error(`no node ${id}`);
    return toScreen({ x: b.x + b.w / 2, y: b.y + b.h / 2 }, i);
  }

  const MOUSE = {
    mouseMoved: 'move',
    mousePressed: 'down',
    mouseReleased: 'up',
  } as const;
  const mouse = (
    type: 'mousePressed' | 'mouseMoved' | 'mouseReleased',
    at: Point,
    modifiers = 0,
    pressed = false,
    options: { clickCount?: number; button?: 'left' | 'right' } = {}
  ) => browser.mouse(MOUSE[type], at, { modifiers, pressed, ...options });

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
    modifiers = 0,
    options: KeyOptions = {}
  ): Promise<void> {
    const pressed: Key = { key: k, code, keyCode: vk };
    await browser.key('down', pressed, modifiers, options);
    await browser.key('up', pressed, modifiers);
    await settle();
  }

  /** Moves the caret of a text field to the end of its line. A Mac's
   *  WebKit gives End to scrolling and leaves the caret, so there it is
   *  Cmd+Right, as a person on a Mac types it. */
  const lineEnd = () =>
    ENGINE === 'webkit' && process.platform === 'darwin'
      ? key('ArrowRight', 'ArrowRight', 39, META)
      : key('End', 'End', 35);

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

  /** How fast the page runs a fixed piece of work, against its best, so a
   *  frame bar is stretched only as far as the machine is slowed. */
  const pace = createPace(evaluate);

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
        // From the start of the frame's first callback (see timing.ts).
        const start = window.__frameStart || performance.now();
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
    const c = await centerOf(id);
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

  /** Runs `body` and gives the work of each frame in which the editor drew
   *  something or the view moved, timed as `startTiming` times it. */
  async function timeWork(body: () => Promise<void>): Promise<number[]> {
    await evaluate(`(() => {
      const t = window.__work = { busy: [], run: true, drew: false };
      const ed = ${ED()};
      const offs = [ed.subscribe(() => { t.drew = true; }), ed.viewport.subscribe(() => { t.drew = true; })];
      t.off = () => offs.forEach(off => off());
      const loop = () => {
        if (!t.run) return;
        // From the start of the frame's first callback (see timing.ts).
        const start = window.__frameStart || performance.now();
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
    await body();
    await settle();
    return evaluate<number[]>(
      '(() => { const t = window.__work; t.run = false; t.off(); return t.busy; })()'
    );
  }

  /** The median, 95th percentile and worst of some frame times, in
   *  words. */
  function frameTimes(busy: number[]): string {
    return `${busy.length} frames; median ${percentile(busy, 50).toFixed(1)} ms, p95 ${percentile(busy, 95).toFixed(1)} ms, max ${Math.max(...busy).toFixed(1)} ms`;
  }

  /** The `count` nodes whose middles are nearest the middle of `id`'s. */
  function nearest(g: Geometry, id: string, count: number): string[] {
    const b = g.nodes.find(n => n.id === id);
    if (!b) return [];
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    return g.nodes
      .map(n => ({
        id: n.id,
        d: Math.hypot(n.x + n.w / 2 - cx, n.y + n.h / 2 - cy),
      }))
      .sort((p, q) => p.d - q.d)
      .slice(0, count)
      .map(n => n.id);
  }

  /** A point on screen over empty canvas, where a press draws a selection
   *  rectangle: away from every node, frame border or title, and edge. */
  const emptyPoint = () =>
    evaluate<Point | null>(`(() => {
      const ed = ${ED()};
      const r = document.querySelector('.edit-canvas svg').getBoundingClientRect();
      const g = ed.getGeometry();
      // Clear of everything by the pointer's reach, 5 px on screen, in
      // canvas units at this zoom, and by 10 units at the least.
      const clear = Math.max(10, 5 / ed.viewport.get().zoom);
      const near = (a, lo, hi) => a > lo - clear && a < hi + clear;
      for (let y = r.y + 40; y < r.y + r.height / 2; y += 7)
        for (let x = r.x + 40; x < r.x + r.width / 2; x += 7) {
          const q = ed.viewport.toCanvas(x, y);
          const box = g.nodes.some(n => near(q.x, n.x, n.x + n.w) && near(q.y, n.y, n.y + n.h));
          const frame = g.groups.some(f => near(q.x, f.x, f.x + f.w) && near(q.y, f.y, f.y + f.h) &&
            (Math.abs(q.x - f.x) < clear || Math.abs(q.x - f.x - f.w) < clear || Math.abs(q.y - f.y - f.h) < clear || q.y - f.y < 22 + clear));
          const edge = g.edges.some(e => e.points.some((a, i) => {
            const b = e.points[i + 1];
            return !!b && near(q.x, Math.min(a.x, b.x), Math.max(a.x, b.x)) && near(q.y, Math.min(a.y, b.y), Math.max(a.y, b.y));
          }));
          if (!box && !frame && !edge) return { x, y };
        }
      return null;
    })()`);

  // Load.
  console.log('\nloading');
  await browser.goto(`${ORIGIN}/edit.html`);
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
  await click(await centerOf('W'));
  const one = (await state()).selection;
  check(
    'a click on a node inside a frame selects the node',
    one.join() === 'W',
    JSON.stringify(one)
  );
  await click(await centerOf('CDN'), SHIFT);
  const two = (await state()).selection;
  check('Shift-click adds', two.join() === 'W,CDN', JSON.stringify(two));
  const readout = await evaluate<string>(
    "document.querySelector('.edit-selection').textContent"
  );
  const told = await evaluate<string>(
    "document.querySelector('.drawsmith-canvas [role=status]').textContent"
  );
  check(
    'the readout and the status region say what is selected',
    readout === '2 nodes selected' && told === readout,
    `${readout} / ${told}`
  );
  await shot('02-selection');
  await click(await centerOf('CDN'), SHIFT);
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
  await click(await centerOf('PAY'));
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
    await evaluate<boolean>("!!document.querySelector('.drawsmith-marquee')")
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
  const from = await centerOf('ORD');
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
  const pay = await centerOf('PAY');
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
    const from = await centerOf('ORD');
    const to = { x: from.x + 24, y: from.y + dy * zoom };
    const beforeSnap = await doc();
    const yOf = async () =>
      (JSON.parse(await doc()) as DiagramDoc).nodes.find(n => n.id === 'ORD')
        ?.y;
    await drag(from, to, 8, { hold: true });
    await settle();
    const snapped = await yOf();
    const guide = await evaluate<number>(
      "document.querySelectorAll('.drawsmith-guides path').length"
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
    await drag(from, to, 8, { hold: true, modifiers: EXACT });
    await settle();
    const free = await yOf();
    const noGuide = await evaluate<number>(
      "document.querySelectorAll('.drawsmith-guides path').length"
    );
    check(
      'with Alt held it does not snap, and no guide is drawn',
      free === a.y + Math.round(dy) && noGuide === 0,
      `y ${free}, raw ${a.y + Math.round(dy)}, ${noGuide} guides`
    );
    await key('Escape', 'Escape', 27);
    await mouse('mouseReleased', to, EXACT);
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
      "document.querySelectorAll('.drawsmith-handles rect').length"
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
    const off: string[] = [];
    let checked = 0;
    await drag(seAt, to, 10, {
      hold: true,
      modifiers: EXACT,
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
    await mouse('mouseReleased', to, EXACT);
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
      `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().nodes.length === 200`,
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
  // The drag goes round a loop back to where it started, so a run that
  // missed can be run again from the same place.
  await pace.sample(30);
  let snapped200 = 0;
  const t200 = await holdFrames(pace, async () => {
    const t = await timeDrag(
      `200 nodes, ${g200.edges.length} edges routed, dragging ${target200}`,
      target200
    );
    snapped200 = t.snapped;
    return { busy: t.busy, ok: t.snapped > 0 };
  });
  check(
    '60 frames a second dragging one node at 200 nodes with routing and snapping (p95 at or under 16.7 ms)',
    t200.ok,
    `${t200.detail}, snapped in ${snapped200} updates`,
    { timing: t200.rest }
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

  // Scaling all 200 together by a corner of the box round them: each
  // frame runs one command over 200 nodes, measures them again and routes
  // their edges within the frame's budget.
  {
    const ids = g200.nodes.map(n => n.id);
    await evaluate(`${STORE()}.select(${JSON.stringify(ids)})`);
    await settle();
    const all = await evaluate<Rect | null>(
      `(() => { const b = ${ED()}.getOverlay().resizeBox; return b && { x: b.x, y: b.y, w: b.w, h: b.h }; })()`
    );
    // The whole box in the canvas, with room past its corner to drag.
    if (all)
      await evaluate(
        `(() => { const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); const zoom = Math.min(1, (r.width - 240) / ${all.w}, (r.height - 200) / ${all.h}); ${ED()}.viewport.set({ x: 40 - ${all.x} * zoom, y: 40 - ${all.y} * zoom, zoom }); })()`
      );
    await settle();
    const corner = await evaluate<Point | null>(
      `(() => { const m = ${ED()}.getOverlay().handles.find(h => h.handle === 'se'); if (!m) return null; const p = ${ED()}.viewport.toClient(m.x, m.y); return { x: p.x, y: p.y }; })()`
    );
    const tScale = await holdFrames(pace, async () => {
      if (!corner || !Number.isFinite(corner.x)) return { busy: [], ok: false };
      await startTiming();
      // In to three quarters of the size and out again, and back.
      await drag(corner, corner, 120, {
        modifiers: EXACT,
        path: t => ({
          x: corner.x - 160 * Math.sin(t * Math.PI * 2),
          y: corner.y - 100 * Math.sin(t * Math.PI * 2),
        }),
      });
      const t = await stopTiming();
      const busy = t.busy.slice(1);
      console.log(
        `     200 nodes, ${g200.edges.length} edges routed, scaling all 200 by a corner: ${frameTimes(busy)}`
      );
      await evaluate(`${STORE()}.undo()`);
      await settle();
      return { busy, ok: busy.length > 30 };
    });
    check(
      '60 frames a second scaling 200 nodes together by a corner of their box (p95 at or under 16.7 ms)',
      tScale.ok,
      tScale.detail,
      { timing: tScale.rest }
    );
    await evaluate(`${STORE()}.clearSelection()`);
    await settle();
  }

  await chooseSample('large');
  const largeReady = await until(
    `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().nodes.length === 2000`,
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
    // At 100%, with the node in the middle of the view. Edges are carried,
    // not routed, while things move at this size; what only moves is
    // drawn moved by a transform, and only what is near the view is in
    // the page.
    let shotTaken = false;
    const tl = await holdFrames(pace, async () => {
      const t = await timeDrag(
        `2,000 nodes, ${gl.edges.length} edges carried, not routed, dragging ${pick}`,
        pick
      );
      if (!shotTaken) await shot('09-2000-nodes');
      shotTaken = true;
      await evaluate(`${STORE()}.undo()`);
      await settle();
      return { busy: t.busy };
    });
    check(
      '60 frames a second dragging one node at 2,000 nodes without routing (p95 at or under 16.7 ms)',
      tl.ok,
      tl.detail,
      { timing: tl.rest }
    );

    const many = nearest(gl, pick, 200);
    const t200l = await holdFrames(pace, async () => {
      await evaluate(`${STORE()}.select(${JSON.stringify(many)})`);
      await settle();
      const t = await timeDrag(
        `2,000 nodes, dragging ${many.length} selected nodes`,
        pick
      );
      await evaluate(`${STORE()}.undo()`);
      await settle();
      return { busy: t.busy, ok: many.length === 200 };
    });
    check(
      '60 frames a second dragging 200 nodes at 2,000 nodes (p95 at or under 16.7 ms)',
      t200l.ok,
      t200l.detail,
      { timing: t200l.rest }
    );
    await evaluate(`${STORE()}.clearSelection()`);
    await settle();

    const sweepFrom = await emptyPoint();
    if (sweepFrom) {
      const sweepTo = { x: sweepFrom.x + 700, y: sweepFrom.y + 450 };
      const sweep = await holdFrames(pace, async () => {
        await evaluate(`${STORE()}.clearSelection()`);
        await settle();
        const busy = await timeWork(() => drag(sweepFrom, sweepTo, 90));
        console.log(
          `     selection rectangle at 2,000 nodes: ${frameTimes(busy)}`
        );
        return { busy, ok: (await state()).selection.length > 0 };
      });
      check(
        '60 frames a second drawing a selection rectangle at 2,000 nodes (p95 at or under 16.7 ms)',
        sweep.ok,
        `${sweep.detail}, ${(await state()).selection.length} selected`,
        { timing: sweep.rest }
      );
    } else check('an empty point to start a selection rectangle from', false);
    await evaluate(`${STORE()}.clearSelection()`);
    await settle();

    const middle = await centerOf(pick);
    await mouse('mouseMoved', middle);
    // Out and back by the same wheel steps, so a run that missed starts
    // again from the same view.
    const pan = await holdFrames(pace, async () => {
      const busy = await timeWork(async () => {
        for (let i = 0; i < 120; i++) {
          await browser.wheel(middle, i < 60 ? 25 : -25, 10 * Math.sin(i / 10));
          await Bun.sleep(16);
        }
      });
      console.log(`     panning at 2,000 nodes: ${frameTimes(busy)}`);
      return { busy, ok: busy.length > 30 };
    });
    check(
      '60 frames a second panning at 2,000 nodes (p95 at or under 16.7 ms)',
      pan.ok,
      pan.detail,
      { timing: pan.rest }
    );

    // From far away (see far.ts in the React package) the canvas draws the
    // diagram merged into a few paths, without text or arrowheads, once
    // nodes are under 5 px on screen. Selecting, dragging and the selection
    // rectangle go through the diagram index as at any zoom, and fitted, a
    // frame's work stays within the bar.
    console.log('\n2,000 nodes from far away');
    {
      const farLevel = () =>
        evaluate<string | null>(
          `document.querySelector('.edit-canvas svg').getAttribute('data-drawsmith-far')`
        );
      // The services are 56 units tall: 3 px on screen, merged and still
      // large enough to press.
      const zoom = 3 / 56;
      const node = gl.nodes[1000];
      if (node)
        await evaluate(
          `(() => { const v = ${ED()}.viewport; const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); v.set({ x: r.width / 2 - ${node.x + node.w / 2} * ${zoom}, y: r.height / 2 - ${node.y + node.h / 2} * ${zoom}, zoom: ${zoom} }); })()`
        );
      await settle();
      await evaluate(`${STORE()}.clearSelection()`);
      await settle();
      const at = await centerOf(pick);
      check(
        'nodes 3 px tall are drawn merged',
        (await farLevel()) === '2' &&
          (await evaluate<number>(
            `document.querySelectorAll('.edit-canvas .drawsmith-far path').length`
          )) > 0
      );
      await click(at);
      check(
        'merged, a click selects the node under it',
        JSON.stringify((await state()).selection) === JSON.stringify([pick]),
        (await state()).selection.join(' ')
      );
      const was = (await geometry()).nodes.find(n => n.id === pick);
      // Alt held, so snapping leaves the move as the pointer made it.
      await drag(at, { x: at.x + 60, y: at.y + 40 }, 20, { modifiers: EXACT });
      const now = (await geometry()).nodes.find(n => n.id === pick);
      const dx = (now?.x ?? 0) - (was?.x ?? 0);
      const dy = (now?.y ?? 0) - (was?.y ?? 0);
      check(
        'merged, a drag moves the node under the pointer',
        Math.abs(dx - 60 / zoom) <= 1 / zoom &&
          Math.abs(dy - 40 / zoom) <= 1 / zoom &&
          (await farLevel()) === '2',
        `moved ${dx.toFixed(0)}, ${dy.toFixed(0)} for ${(60 / zoom).toFixed(0)}, ${(40 / zoom).toFixed(0)}`
      );
      await evaluate(`${STORE()}.undo()`);
      await evaluate(`${STORE()}.clearSelection()`);
      await settle();
      // A point near the node clear of everything by more than the
      // pointer's reach, which from this far covers a hundred units; the
      // rectangle runs from there past the node.
      const mid = await centerOf(pick);
      const from = await evaluate<Point | null>(`(() => {
        const ed = ${ED()};
        const g = ed.getGeometry();
        const m = 12 / ed.viewport.get().zoom;
        const near = (a, lo, hi) => a > lo - m && a < hi + m;
        for (let d = 30; d < 300; d += 5)
          for (let k = 0; k < 16; k++) {
            const x = ${mid.x} - d * Math.cos((k * Math.PI) / 32);
            const y = ${mid.y} - d * Math.sin((k * Math.PI) / 32);
            const q = ed.viewport.toCanvas(x, y);
            const box = g.nodes.some(n => near(q.x, n.x, n.x + n.w) && near(q.y, n.y, n.y + n.h));
            const frame = g.groups.some(f => near(q.x, f.x, f.x + f.w) && near(q.y, f.y, f.y + f.h) &&
              (Math.abs(q.x - f.x) < m || Math.abs(q.x - f.x - f.w) < m || Math.abs(q.y - f.y - f.h) < m || q.y - f.y < 32 + m));
            const edge = g.edges.some(e => e.points.some((a, i) => {
              const b = e.points[i + 1];
              return !!b && near(q.x, Math.min(a.x, b.x), Math.max(a.x, b.x)) && near(q.y, Math.min(a.y, b.y), Math.max(a.y, b.y));
            }));
            if (!box && !frame && !edge) return { x, y };
          }
        return null;
      })()`);
      if (from) {
        const to = {
          x: mid.x + (mid.x - from.x) * 1.5,
          y: mid.y + (mid.y - from.y) * 1.5,
        };
        await drag(from, to, 30);
        const sel = await evaluate<{
          selected: string[];
          inside: string[];
        }>(`(() => {
          const ed = ${ED()};
          const p = ed.viewport.toCanvas(${from.x}, ${from.y});
          const q = ed.viewport.toCanvas(${to.x}, ${to.y});
          const a = { x: Math.min(p.x, q.x), y: Math.min(p.y, q.y) };
          const b = { x: Math.max(p.x, q.x), y: Math.max(p.y, q.y) };
          const inside = ed.getGeometry().nodes
            .filter(n => n.x >= a.x && n.y >= a.y && n.x + n.w <= b.x && n.y + n.h <= b.y)
            .map(n => n.id).sort();
          const nodes = new Set(ed.getGeometry().nodes.map(n => n.id));
          const selected = [...${STORE()}.getState().selection].filter(id => nodes.has(id)).sort();
          return { selected, inside };
        })()`);
        check(
          'merged, the selection rectangle selects the nodes wholly inside it',
          sel.selected.includes(pick) &&
            sel.selected.join(' ') === sel.inside.join(' '),
          `${sel.selected.length} selected, ${sel.inside.length} inside`
        );
        await shot('09b-2000-merged-selection');
      } else check('an empty point to start a far selection from', false);
      await evaluate(`${STORE()}.clearSelection()`);

      // Fitted: the whole diagram, a node under a pixel tall.
      await evaluate(`${ED()}.viewport.fit()`);
      await settle();
      check('fitted, the diagram is drawn merged', (await farLevel()) === '2');
      const fitPan = await holdFrames(pace, async () => {
        const mid = await centerOf(pick);
        await mouse('mouseMoved', mid);
        const busy = await timeWork(async () => {
          for (let i = 0; i < 120; i++) {
            await browser.wheel(mid, i < 60 ? 25 : -25, 10 * Math.sin(i / 10));
            await Bun.sleep(16);
          }
        });
        console.log(`     panning 2,000 nodes fitted: ${frameTimes(busy)}`);
        return { busy, ok: busy.length > 30 };
      });
      check(
        '60 frames a second panning 2,000 nodes fitted (p95 at or under 16.7 ms)',
        fitPan.ok,
        fitPan.detail,
        { timing: fitPan.rest }
      );
      await evaluate(`${ED()}.viewport.fit()`);
      await settle();
      const fitOne = await holdFrames(pace, async () => {
        const t = await timeDrag(`2,000 nodes fitted, dragging ${pick}`, pick);
        // Fitted, a node is under a pixel tall: the press takes whichever
        // node is under the pointer's pixel, and drags it.
        const chosen = (await state()).selection;
        const moved =
          chosen.length === 1 && gl.nodes.some(n => n.id === chosen[0]);
        console.log(`     the press took ${chosen.join(' ')}`);
        await evaluate(`${STORE()}.undo()`);
        await evaluate(`${STORE()}.clearSelection()`);
        await settle();
        return { busy: t.busy, ok: moved };
      });
      check(
        '60 frames a second dragging one node at 2,000 nodes fitted (p95 at or under 16.7 ms)',
        fitOne.ok,
        fitOne.detail,
        { timing: fitOne.rest }
      );
      const fitMany = await holdFrames(pace, async () => {
        await evaluate(`${STORE()}.select(${JSON.stringify(many)})`);
        await settle();
        const t = await timeDrag(
          `2,000 nodes fitted, dragging ${many.length} selected nodes`,
          pick
        );
        await evaluate(`${STORE()}.undo()`);
        await evaluate(`${STORE()}.clearSelection()`);
        await settle();
        return { busy: t.busy, ok: many.length === 200 };
      });
      check(
        '60 frames a second dragging 200 nodes at 2,000 nodes fitted (p95 at or under 16.7 ms)',
        fitMany.ok,
        fitMany.detail,
        { timing: fitMany.rest }
      );
      const fitFrom = await emptyPoint();
      if (fitFrom) {
        // Fitted, the pointer reaches far in canvas units; the point is
        // clear by that reach, so a click there lands on nothing.
        await evaluate(`${STORE()}.select(['${pick}'])`);
        await click(fitFrom);
        check(
          'a point found empty at a low zoom is clear of the pointer’s reach',
          (await state()).selection.length === 0,
          `zoom ${await evaluate<number>(`${ED()}.viewport.get().zoom`)}, ${(await state()).selection.join(' ')}`
        );
        const fitTo = { x: fitFrom.x + 700, y: fitFrom.y + 450 };
        const fitSweep = await holdFrames(pace, async () => {
          await evaluate(`${STORE()}.clearSelection()`);
          await settle();
          const busy = await timeWork(() => drag(fitFrom, fitTo, 90));
          console.log(
            `     selection rectangle at 2,000 nodes fitted: ${frameTimes(busy)}`
          );
          return { busy, ok: (await state()).selection.length > 0 };
        });
        check(
          '60 frames a second drawing a selection rectangle at 2,000 nodes fitted (p95 at or under 16.7 ms)',
          fitSweep.ok,
          `${fitSweep.detail}, ${(await state()).selection.length} selected`,
          { timing: fitSweep.rest }
        );
      } else check('an empty point to start a fitted selection from', false);
      await evaluate(`${STORE()}.clearSelection()`);
      await settle();
    }
  }

  // Connecting nodes with the pointer, and moving an edge's end.
  console.log('\nconnecting');
  {
    await browser.goto(`${ORIGIN}/edit.html`);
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
    await mouse('mouseMoved', await centerOf(source));
    await settle();
    const hovered = await marks();
    const drawnPoints = await evaluate<number>(
      `document.querySelectorAll('.drawsmith-connect circle[data-drawsmith-port-node="${source}"]').length`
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
          "document.querySelectorAll('.drawsmith-connect-preview path').length"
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

    await mouse('mouseMoved', await centerOf(source));
    await settle();
    await drag(from.at, EMPTY, 12);
    check(
      'a drop on empty canvas changes nothing',
      (await doc()) === before && !(await state()).canUndo
    );
    await mouse('mouseMoved', await centerOf(source));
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

    // The preview is the route the drop gives, ends, sides and corners: on
    // a side's point, on a body, on a point a shape names, and moving the
    // end of a straight line.
    {
      const SIDES = ['top', 'right', 'bottom', 'left'];
      const routeOf = (id: string) =>
        evaluate<Point[] | null>(
          `JSON.parse(JSON.stringify(${ED()}.getGeometry().edges.find(e => e.id === ${JSON.stringify(id)})?.points ?? null))`
        );
      /** Within a unit point by point, as a settled route may slide. */
      const alike = (a: Point[] | null | undefined, b: Point[] | null) =>
        !!a &&
        !!b &&
        a.length === b.length &&
        a.every(
          (p, i) =>
            Math.abs(p.x - (b[i] as Point).x) <= 1 &&
            Math.abs(p.y - (b[i] as Point).y) <= 1
        );
      /** Drags from `at` to `onto`, and gives the preview on the last
       *  frame, the side marked, and the route drawn after the drop. */
      async function dropped(
        at: Point,
        onto: Point,
        moving?: string
      ): Promise<{
        live: Point[] | null;
        side: unknown;
        drawn: Point[] | null;
        id: string;
      }> {
        const d0 = JSON.parse(await doc()) as DiagramDoc;
        const was = moving ? await routeOf(moving) : null;
        await drag(at, onto, 16, { hold: true });
        await settle();
        const live = (await marks())?.preview ?? null;
        const side = await evaluate(
          `JSON.parse(JSON.stringify(${ED()}.getOverlay().connect?.side ?? null))`
        );
        await mouse('mouseReleased', onto);
        const d1 = JSON.parse(await doc()) as DiagramDoc;
        const id =
          moving ??
          d1.edges.find(e => !d0.edges.some(f => f.id === e.id))?.id ??
          '';
        await until(
          `(() => { const p = ${ED()}.getGeometry().edges.find(e => e.id === ${JSON.stringify(id)}); return !!p && JSON.stringify(p.points) !== ${JSON.stringify(JSON.stringify(was))}; })()`
        );
        await settle();
        await Bun.sleep(200);
        return { live, side, drawn: await routeOf(id), id };
      }
      const g2 = await geometry();
      const far = others.at(-1)?.id ?? '';
      const cases: {
        name: string;
        run: () => Promise<Awaited<ReturnType<typeof dropped>>>;
      }[] = [
        {
          name: "a side's point",
          run: async () => {
            await mouse('mouseMoved', await centerOf(source));
            await settle();
            return dropped(
              (await facing(source, far)).at,
              (await facing(far, source)).at
            );
          },
        },
        {
          name: 'a body',
          run: async () => {
            await mouse('mouseMoved', await centerOf(source));
            await settle();
            return dropped((await facing(source, far)).at, await centerOf(far));
          },
        },
      ];
      // A point a shape names besides its sides, where one has one.
      let named: { id: string; at: Point } | null = null;
      for (const n of g2.nodes) {
        if (n.id === source) continue;
        await mouse('mouseMoved', await centerOf(n.id));
        await settle();
        const p = (
          await evaluate<{ id: string; port: string; x: number; y: number }[]>(
            `JSON.parse(JSON.stringify(${ED()}.getOverlay().connect?.ports ?? []))`
          )
        ).find(q => q.id === n.id && !SIDES.includes(q.port));
        if (p) {
          named = { id: n.id, at: await toScreen(p) };
          break;
        }
      }
      if (named) {
        const n = named;
        cases.push({
          name: 'a point the shape names',
          run: async () => {
            await mouse('mouseMoved', await centerOf(source));
            await settle();
            return dropped((await facing(source, n.id)).at, n.at);
          },
        });
      }
      cases.push({
        name: 'the end of a straight line moved to a side point',
        run: async () => {
          const line = d0.edges.find(
            e => e.from === source
          ) as DiagramDoc['edges'][number];
          await evaluate(
            `${STORE()}.apply([{ op: 'update', id: ${JSON.stringify(line.id)}, set: { routing: 'straight' } }])`
          );
          await settle();
          await evaluate(`${STORE()}.select([${JSON.stringify(line.id)}])`);
          await settle();
          const end = (await marks())?.ends.find(e => e.end === 'to');
          if (!end) throw new Error('no end handle');
          return dropped(
            await toScreen(end),
            (await facing(far, source)).at,
            line.id
          );
        },
      });
      for (const c of cases) {
        const before2 = await doc();
        const r = await c.run();
        check(
          `dropping on ${c.name}: the last frame's preview is the route drawn after the drop, its side marked`,
          alike(r.live, r.drawn) && r.side !== null,
          `${JSON.stringify(r.live)} -> ${JSON.stringify(r.drawn)}; side ${JSON.stringify(r.side)}`
        );
        await shot(`17b-preview-${c.name.replace(/[^a-z]+/g, '-')}`);
        while ((await doc()) !== before2 && (await state()).canUndo) {
          await evaluate(`${STORE()}.undo()`);
          await settle();
        }
      }
      // The built-in shapes name no points of their own, so on this page
      // the case runs only for a host's shape; the session's tests hold it.
      if (!named) console.log('     no shape here names a point of its own');
    }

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
    await drag(await centerOf(source), await centerOf(target), 16);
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
      "document.querySelectorAll('.drawsmith-connect rect[data-drawsmith-end]').length"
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
    await drag(endAt, await centerOf(third), 16, { hold: true });
    await settle();
    await shotBoth('19-reconnect-mid-drag');
    await mouse('mouseReleased', await centerOf(third));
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
      `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().nodes.length === 200`,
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
      await mouse('mouseMoved', await centerOf(pick.id));
      await settle();
      const start = await toScreen({
        x: pick.x + pick.w + PORT_OFFSET,
        y: pick.y + pick.h / 2,
      });
      // Escape lets the edge go, so a run that missed can be run again.
      const connect = await holdFrames(pace, async () => {
        await mouse('mouseMoved', await centerOf(pick.id));
        await settle();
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
        console.log(
          `     200 nodes, ${gs.edges.length} edges, drawing an edge from ${pick.id}: ${frameTimes(busy)}`
        );
        return { busy, ok: busy.length > 20 };
      });
      check(
        '60 frames a second drawing an edge at 200 nodes (p95 at or under 16.7 ms)',
        connect.ok,
        connect.detail,
        { timing: connect.rest }
      );
      // A drop at 200 nodes: how long until the new edge is drawn.
      const a200 = gs.nodes[100];
      const b200 = gs.nodes[101];
      if (a200 && b200) {
        await evaluate(`${ED()}.setTool('connect')`);
        const before200 = JSON.parse(await doc()) as DiagramDoc;
        await drag(await centerOf(a200.id), await centerOf(b200.id), 10, {
          hold: true,
        });
        const t0 = Date.now();
        await mouse('mouseReleased', await centerOf(b200.id));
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
    await browser.goto(`${ORIGIN}/edit.html`);
    check('the editor draws the sample again', await ready());
    await evaluate('document.fonts.ready.then(() => true)');
    await settle();
    const apple = await evaluate<boolean>(
      '/Mac|iPhone|iPad/.test(navigator.platform)'
    );
    const MODKEY = apple ? 4 : CTRL;
    const FIELD = "document.querySelector('.drawsmith-text-field')";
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
          await mouse(type, at, 0, false, { clickCount });
      await settle();
    }
    const type = async (text: string) => {
      await browser.insertText(text);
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
    const nodeText = (id: string) =>
      `.drawsmith-node[data-drawsmith-id="${id}"] text`;
    const focusOn = async (id: string, zoom = 1) => {
      const g = await geometry();
      const b =
        g.nodes.find(n => n.id === id) ?? g.groups.find(n => n.id === id);
      if (b)
        await evaluate(
          `(() => { const v = ${ED()}.viewport; const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); v.set({ x: r.width / 2 - ${(b.x + b.w / 2) * zoom}, y: r.height / 2 - ${(b.y + b.h / 2) * zoom}, zoom: ${zoom} }); })()`
        );
      await settle();
    };

    // A node, by a double click.
    await focusOn('ORD');
    const original = await doc();
    const drawnBefore = await drawnStart(nodeText('ORD'));
    await doubleClick(await centerOf('ORD'));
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

    // At other zooms the text in the field is drawn where the label was,
    // read from the pixels shown: the label's region before the field
    // opens, and again with the field open (caret at the end, outline and
    // caret hidden), laid where they agree best. Escape then gives the
    // canvas its focus back. Below 80% the field is scaled up to stay
    // readable, which a later check holds.
    const pixelShift = async (
      before: Uint8Array,
      after: Uint8Array
    ): Promise<{ dx: number; dy: number }> =>
      evaluate(`(async () => {
        const read = async b64 => {
          const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
          const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
          const c = new OffscreenCanvas(bitmap.width, bitmap.height);
          const g = c.getContext('2d');
          g.drawImage(bitmap, 0, 0);
          return g.getImageData(0, 0, bitmap.width, bitmap.height);
        };
        const a = await read(${JSON.stringify(Buffer.from(before).toString('base64'))});
        const b = await read(${JSON.stringify(Buffer.from(after).toString('base64'))});
        const lum = (d, i) => d[i] + d[i + 1] + d[i + 2];
        let best = null;
        for (let dy = -4; dy <= 4; dy++)
          for (let dx = -4; dx <= 4; dx++) {
            let sum = 0;
            for (let y = 4; y < a.height - 4; y++)
              for (let x = 4; x < a.width - 4; x++) {
                const i = (y * a.width + x) * 4;
                const j = ((y + dy) * b.width + x + dx) * 4;
                sum += Math.abs(lum(a.data, i) - lum(b.data, j));
              }
            if (!best || sum < best.sum) best = { dx, dy, sum };
          }
        return { dx: best.dx, dy: best.dy };
      })()`);
    for (const zoom of [0.8, 1.5, 2]) {
      const percent = `${Math.round(zoom * 100)}%`;
      await focusOn('ORD', zoom);
      await Bun.sleep(100);
      const clip = await evaluate<{
        x: number;
        y: number;
        width: number;
        height: number;
      }>(
        `(() => { const r = document.querySelector('${nodeText('ORD')}').getBoundingClientRect(); return { x: Math.floor(r.left) - 6, y: Math.floor(r.top) - 6, width: Math.ceil(r.width) + 12, height: Math.ceil(r.height) + 12 }; })()`
      );
      const before = await browser.screenshot(clip, 1);
      await doubleClick(await centerOf('ORD'));
      await evaluate(
        `(() => { const f = ${FIELD}; window.__fieldLook = [f.style.outline, f.style.caretColor]; f.style.outline = 'none'; f.style.caretColor = 'transparent'; f.setSelectionRange(f.value.length, f.value.length); })()`
      );
      await Bun.sleep(100);
      await settle();
      const after = await browser.screenshot(clip, 1);
      const shift = await pixelShift(before, after);
      // In both engines the field's text sits up to a canvas unit higher
      // than the drawn label, so the bar is a unit, a whole pixel at least.
      const unit = Math.max(1, Math.ceil(zoom));
      check(
        `at ${percent}, the text in the field is drawn within a canvas unit of where the label was`,
        Math.abs(shift.dx) <= unit && Math.abs(shift.dy) <= unit,
        `moved ${shift.dx}, ${shift.dy} px; a unit is ${zoom} px`
      );
      if (zoom === 2) {
        await evaluate(
          `(() => { const f = ${FIELD}; [f.style.outline, f.style.caretColor] = window.__fieldLook; f.select(); })()`
        );
        await shotPair('text-field');
      }
      await key('Escape', 'Escape', 27);
      check(
        `at ${percent}, Escape closes the field, leaves the label as it was and focuses the canvas`,
        !(await field()) &&
          (await labelOf('ORD')) === 'Orders service' &&
          (await svgFocused()) &&
          !(await state()).canUndo
      );
    }
    await focusOn('ORD');

    // A long label grows the node as layout would.
    {
      const d0 = JSON.parse(await doc()) as DiagramDoc;
      const box0 = (await geometry()).nodes.find(n => n.id === 'ORD');
      await doubleClick(await centerOf('ORD'));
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
        for (const g of document.querySelectorAll('.drawsmith-node[data-drawsmith-id]')) {
          const shape = g.querySelector('path, rect, ellipse, polygon');
          const texts = g.querySelectorAll('text');
          if (!shape || !texts.length) continue;
          const s = shape.getBoundingClientRect();
          for (const t of texts) {
            const r = t.getBoundingClientRect();
            if (r.left < s.left - 0.5 || r.right > s.right + 0.5 || r.top < s.top - 0.5 || r.bottom > s.bottom + 0.5)
              out.push(g.dataset.drawsmithId + ': ' + t.textContent);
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
      await doubleClick(await centerOf('PAY'));
      // A real key with its text, so the field's own default adds the line.
      const shiftEnter = () => key('Enter', 'Enter', 13, SHIFT, { text: '\r' });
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
      await key('E', 'KeyE', 69, SHIFT, { text: 'E' });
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
        '.drawsmith-frame-title[data-drawsmith-id="Services"] text'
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
      await doubleClick(await centerOf('W'));
      await lineEnd();
      await key('ArrowLeft', 'ArrowLeft', 37);
      await key('ArrowLeft', 'ArrowLeft', 37);
      const moved = await field();
      await key('Delete', 'Delete', 46);
      const deleted = await field();
      await type('X');
      await key('z', 'KeyZ', 90, MODKEY, { commands: apple ? ['undo'] : [] });
      const undone = await field();
      const now = JSON.parse(await doc()) as DiagramDoc;
      const box = (d: DiagramDoc) => {
        const n = d.nodes.find(m => m.id === 'W');
        return `${n?.x},${n?.y}`;
      };
      // The field's own undo takes back the typed X in Chrome; WebKit
      // groups typing with the delete before it and takes back both.
      const afterUndo = ENGINE === 'webkit' ? 'Web app' : 'Web ap';
      check(
        'while the field is open, the arrows, Delete and the undo chord act on the text, not the diagram',
        moved?.start === 5 &&
          deleted?.value === 'Web ap' &&
          undone?.value === afterUndo &&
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
      await doubleClick(await centerOf('PAY'));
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
    if (browser.compose) {
      await focusOn('NOTIF');
      await doubleClick(await centerOf('NOTIF'));
      await browser.compose('つうち');
      // Chrome's order: the Enter's key down while composing, then the
      // text, then its key up.
      const enter = { key: 'Enter', code: 'Enter', keyCode: 229 };
      await browser.key('down', enter);
      await browser.insertText('通知');
      await browser.key('up', { ...enter, keyCode: 13 });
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
    } else {
      const why = "Playwright's WebKit has no input method to compose with";
      checks.notDriven(
        'the Enter that confirms a composition does not commit the edit',
        why
      );
      checks.notDriven('and the next Enter does', why);
    }
    // Safari's order, made by the page in both engines: the composition
    // ends first, and the Enter that confirmed it arrives after with key
    // code 229 and isComposing false.
    {
      await focusOn('NOTIF');
      await doubleClick(await centerOf('NOTIF'));
      await evaluate(safariComposition('通知'));
      await settle();
      const composed = await field();
      check(
        "in Safari's order of composition events, the Enter that confirms the text does not commit the edit",
        composed?.value === '通知' && composed.focused,
        JSON.stringify(composed)
      );
      await key('Escape', 'Escape', 27);
      check(
        'and Escape then puts the label back',
        !(await field()) && (await labelOf('NOTIF')) !== '通知'
      );
    }
    await evaluate(
      `${STORE()}.run((ctx) => ({ ops: [{ op: 'update', id: 'RD', set: { locked: true } }] }), {})`
    );
    await focusOn('RD');
    await doubleClick(await centerOf('RD'));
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

    // The field on every built-in shape stands where its text is drawn:
    // with no text, its caret where the first letter typed appears and that
    // letter where it is drawn once committed; with one line and with three,
    // on the drawn text; at the shape's own size and resized, in the
    // corners of the alignments the style allows.
    {
      const sample = await doc();
      type Case = {
        id: string;
        label: string;
        w?: number;
        h?: number;
        align?: 'left' | 'center' | 'right';
        valign?: 'top' | 'middle' | 'bottom';
      };
      const VARIANTS: Omit<Case, 'id'>[] = [
        { label: '' },
        { label: 'One line' },
        { label: 'Three\nline\nlabel' },
        { label: '', w: 200, h: 150, align: 'left', valign: 'top' },
        { label: 'One line', w: 200, h: 150, align: 'left', valign: 'top' },
        { label: 'One line', w: 200, h: 150, align: 'right', valign: 'bottom' },
      ];
      const cases: (Case & { shape: string })[] = [];
      for (const shape of BUILTIN_SHAPES)
        for (const [i, v] of VARIANTS.entries())
          cases.push({ ...v, shape, id: `${shape}-${i}` });
      const d: DiagramDoc = {
        version: 1,
        kind: 'flowchart',
        nodes: cases.map((c, i) => ({
          id: c.id,
          shape: c.shape as DiagramDoc['nodes'][number]['shape'],
          label: c.label,
          x: (i % 18) * 280,
          y: Math.floor(i / 18) * 280,
          ...(c.w ? { w: c.w, h: c.h } : {}),
          ...(c.align ? { style: { align: c.align, valign: c.valign } } : {}),
        })),
        edges: [],
      };
      await evaluate(`${STORE()}.load(${JSON.stringify(d)})`);
      await until(`${ED()}.getGeometry()?.nodes.length === ${cases.length}`);
      await settle();
      /** The caret of the field: the middle of its box, for a field with
       *  nothing in it, aligned as its text will be. */
      const caret = () =>
        evaluate<{ x: number; y: number; align: string } | null>(`(() => {
          const t = ${FIELD}; if (!t) return null;
          const r = t.getBoundingClientRect(); const cs = getComputedStyle(t);
          const pl = parseFloat(cs.paddingLeft), pr = parseFloat(cs.paddingRight);
          const align = cs.textAlign;
          const x = align === 'left' || align === 'start' ? r.left + pl : align === 'right' || align === 'end' ? r.right - pr : r.left + r.width / 2;
          return { x, y: r.top + r.height / 2, align };
        })()`);
      const zoom = 1;
      const misses: string[] = [];
      let worst = { id: '', off: 0 };
      for (const c of cases) {
        await focusOn(c.id, zoom);
        // Read before the field opens, which takes the drawn text away.
        const before = c.label ? await drawnStart(nodeText(c.id)) : null;
        await evaluate(`${STORE()}.select([${JSON.stringify(c.id)}])`);
        await evaluate("document.querySelector('.edit-canvas svg').focus()");
        await key('Enter', 'Enter', 13, 0, { text: '\r' });
        let apart: number;
        if (c.label) {
          apart = off(await fieldStart(), before);
          await key('Escape', 'Escape', 27);
        } else {
          const empty = await caret();
          await type('W');
          const typed = await fieldStart();
          const width = await evaluate<number>(
            `(() => { const t = ${FIELD}; const c = document.createElement('canvas').getContext('2d'); const cs = getComputedStyle(t); c.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily; return c.measureText('W').width; })()`
          );
          await key('Enter', 'Enter', 13, 0, { text: '\r' });
          await until(
            `!!document.querySelector(${JSON.stringify(nodeText(c.id))})`
          );
          const drawn = await drawnStart(nodeText(c.id));
          // The caret against where the letter's cell starts, by the side
          // the text is aligned to; its middle against the letter's line.
          const lead =
            empty && typed
              ? empty.align === 'center'
                ? Math.abs(empty.x - (typed.x + width / 2))
                : empty.align === 'right' || empty.align === 'end'
                  ? Math.abs(empty.x - (typed.x + width))
                  : Math.abs(empty.x - typed.x)
              : Number.POSITIVE_INFINITY;
          apart = Math.max(lead, off(typed, drawn));
          await evaluate(`${STORE()}.undo()`);
          await settle();
        }
        const canvas = apart / zoom;
        // A fragment's title is centred in a tab that grows to the right
        // with it, so its middle moves by half of what a letter adds.
        const reach = c.shape === 'fragment' ? 4 : 1;
        if (!(canvas <= reach)) misses.push(`${c.id} ${canvas.toFixed(2)}`);
        if (canvas > worst.off) worst = { id: c.id, off: canvas };
      }
      check(
        'on every built-in shape, empty, one line and three, at its own size and resized, the field stands within a unit of the drawn text',
        misses.length === 0,
        misses.slice(0, 12).join(', ')
      );
      if (worst.id) {
        await focusOn(worst.id, 2);
        await evaluate(`${STORE()}.select([${JSON.stringify(worst.id)}])`);
        await evaluate("document.querySelector('.edit-canvas svg').focus()");
        await key('Enter', 'Enter', 13, 0, { text: '\r' });
        await shot('20b-text-field-worst-shape');
        await key('Escape', 'Escape', 27);
      }
      await evaluate(`${STORE()}.load(${sample})`);
      await settle();
    }

    // axe, with the field open.
    {
      await focusOn('GW');
      await doubleClick(await centerOf('GW'));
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
    await browser.goto(`${ORIGIN}/edit.html`);
    await ready();
    const load = async (d: DiagramDoc) => {
      await evaluate(`${STORE()}.load(${JSON.stringify(d)})`);
      await until(
        `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().nodes.length === ${d.nodes.length} && ${ED()}.getGeometry().nodes.every(n => n.id !== 'GW')`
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
        ?.group;
    const frameBox = async (id: string) =>
      (await geometry()).groups.find(g => g.id === id);
    const nodeBox = async (id: string) =>
      (await geometry()).nodes.find(n => n.id === id);
    const dropId = () =>
      evaluate<string | null>(`${ED()}.getOverlay().drop?.id ?? null`);
    /** Waits until the picture is drawn again from the document. */
    const redrawn = (test: string) =>
      until(`${ED()}.getStatus() === 'ok' && (${test})`);

    // A node from one frame dropped on another.
    const f2 = await frameBox('F2');
    const n3 = await nodeBox('n3');
    if (!f2 || !n3) throw new Error('no F2');
    // Open space inside Billing, between its two nodes.
    const intoF2 = await toScreen({ x: n3.x + n3.w + 40, y: n3.y + n3.h / 2 });
    const beforeMove = await doc();
    const beforeMoveGeometry = JSON.stringify(await geometry());
    const n2From = await centerOf('n2');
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
      "document.querySelectorAll('.drawsmith-overlay .drawsmith-drop').length"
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
    const n3c = await centerOf('n3');
    await drag(n3c, { x: n3c.x + 12, y: n3c.y + 10 }, 6);
    check(
      'a small move inside its frame keeps the node in it',
      (await groupOf('n3')) === 'F2'
    );

    // Out onto open canvas: no frame. Intake is left empty and stays.
    const f1Before = await frameBox('F1');
    const n1c = await centerOf('n1');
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
    const n4c = await centerOf('n4');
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
      `${STORE()}.getState().doc.groups.find(g => g.id === 'F1').group === 'F4'`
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
    const n3Locked = await centerOf('n3');
    await click(n3Locked);
    const pickedLocked = (await state()).selection.join(',');
    const n3Before = await nodeBox('n3');
    // A drag on a locked node draws the selection rectangle instead.
    let rectangle = false;
    await drag(n3Locked, { x: n3Locked.x + 80, y: n3Locked.y + 60 }, 8, {
      each: async () => {
        rectangle ||= await evaluate<boolean>(`!!${ED()}.getOverlay().marquee`);
      },
    });
    await evaluate(`${STORE()}.select(['n3'])`);
    await key('Delete', 'Delete', 46);
    const n3After = await nodeBox('n3');
    const stillThere = (JSON.parse(await doc()) as DiagramDoc).nodes.some(
      n => n.id === 'n3'
    );
    check(
      'the lock chord locks the selection: still selectable, not dragged (a drag on it draws the selection rectangle) or deleted',
      lockedNow === true &&
        pickedLocked === 'n3' &&
        rectangle &&
        n3Before?.x === n3After?.x &&
        n3Before?.y === n3After?.y &&
        stillThere,
      `locked ${lockedNow}, selected ${pickedLocked}, rectangle ${rectangle}`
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
    const behind = (JSON.parse(await doc()) as DiagramDoc).nodes.find(
      n => n.id === 'n4'
    )?.backdrop;
    // n4 overlaps nothing: no step forward has anything to pass, and the
    // step back finds it at the edge and takes it behind the lines.
    check(
      'with nothing overlapping, the one-step chords pass nothing, and the step back crosses the lines at once',
      o1.join() === o0.join() &&
        o2.join() === o0.join() &&
        behind === true &&
        (await evaluate<string>('location.pathname')) === '/edit.html',
      `${o0.join()} -> ${o1.join()} -> ${o2.join()}, behind ${behind}`
    );
    await evaluate(`${STORE()}.undo()`);
    await until(
      `${ED()}.getStatus() === 'ok' && !${STORE()}.getState().doc.nodes.find(n => n.id === 'n4').backdrop`
    );
    await settle();

    // A dragged node is drawn above the node it passes over.
    const n6 = await centerOf('n6');
    const n4At = await centerOf('n4');
    const drawnOrder = () =>
      evaluate<string[]>(
        "[...document.querySelectorAll('.edit-canvas [data-drawsmith-kind=node]')].map(e => e.getAttribute('data-drawsmith-id'))"
      );
    await drag(n4At, n6, 12, { hold: true, modifiers: EXACT });
    const midOrder = await drawnOrder();
    const onTop = await evaluate<string | null>(
      `document.elementFromPoint(${n6.x}, ${n6.y})?.closest('[data-drawsmith-kind]')?.getAttribute('data-drawsmith-id') ?? null`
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
      `!!document.querySelector('.edit-canvas .drawsmith-collapsed[data-drawsmith-id=F2]')`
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
      "[...document.querySelectorAll('.edit-canvas [data-drawsmith-kind=node]')].map(e => e.getAttribute('data-drawsmith-id'))"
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
      modifiers: EXACT,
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
      await mouse(type, dbl, 0, false, { clickCount: 2 });
    await redrawn(
      `${ED()}.getGeometry().nodes.length > 0 && !!document.querySelector('.edit-canvas [data-drawsmith-kind=node][data-drawsmith-id=n3]')`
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
    const qFrom = await centerOf('q');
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
        middleToMiddle.lines.includes('center@30'),
      `${JSON.stringify(topToTop)} ${JSON.stringify(middleToMiddle)}`
    );
  }

  // Adding nodes, the view and the menu from outside the canvas.
  {
    console.log('\nadding nodes, the view and the menu');
    await browser.goto(`${ORIGIN}/edit.html`);
    await ready();
    const PLACE_DOC: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      groups: [{ id: 'PF', label: 'Frame', x: 600, y: 200, w: 400, h: 300 }],
      nodes: [
        { id: 'pa', label: 'Alpha', x: 0, y: 0 },
        { id: 'pb', label: 'Beta', x: 300, y: 0 },
        { id: 'pc', label: 'Gamma', x: 660, y: 260, group: 'PF' },
      ],
      edges: [{ id: 'pab', from: 'pa', to: 'pb' }],
    };
    await evaluate(`${STORE()}.load(${JSON.stringify(PLACE_DOC)})`);
    await until(
      `${ED()}.getGeometry()?.nodes.some(n => n.id === 'pc') && ${ED()}.getGeometry().nodes.length === 3`
    );
    await settle();
    const ids = () =>
      evaluate<string[]>(`${STORE()}.getState().doc.nodes.map(n => n.id)`);
    const nodeOf = (id: string) =>
      evaluate<DiagramDoc['nodes'][number] | undefined>(
        `${STORE()}.getState().doc.nodes.find(n => n.id === ${JSON.stringify(id)})`
      );
    const centerOfSel = (selector: string) =>
      evaluate<Point>(
        `(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`
      );
    const zoomNow = () => evaluate<number>(`${ED()}.viewport.get().zoom`);
    const readout = () =>
      evaluate<string>("document.querySelector('.edit-zoom').textContent");
    /** The node that is new since `before`, once it is drawn. */
    async function newNode(before: string[]) {
      await until(
        `${STORE()}.getState().doc.nodes.length > ${before.length}`,
        5000
      );
      const id = (await ids()).find(i => !before.includes(i)) ?? '';
      await until(
        `${ED()}.getGeometry().nodes.some(n => n.id === ${JSON.stringify(id)})`,
        5000
      );
      await settle();
      const g = await geometry();
      return {
        id,
        box: g.nodes.find(n => n.id === id),
        node: await nodeOf(id),
      };
    }
    async function rightClick(at: Point): Promise<void> {
      for (const type of [
        'mouseMoved',
        'mousePressed',
        'mouseReleased',
      ] as const)
        await mouse(type, at, 0, false, { button: 'right' });
      await settle();
    }

    // The zoom buttons, outside the canvas.
    const z0 = await zoomNow();
    const r0 = await readout();
    await click(await centerOfSel('button[aria-label="Zoom out"]'));
    await until(`${ED()}.viewport.get().zoom < ${z0 - 0.01}`, 3000);
    await settle();
    const z1 = await zoomNow();
    check(
      'the zoom out button zooms out, and the readout follows',
      z1 < z0 && (await readout()) === `${Math.round(z1 * 100)}%`,
      `${z0} (${r0}) -> ${z1} (${await readout()})`
    );
    await click(await centerOfSel('button[aria-label="Zoom in"]'));
    await until(`${ED()}.viewport.get().zoom > ${z1 + 0.01}`, 3000);
    await settle();
    check('and zoom in zooms in', (await zoomNow()) > z1);
    await click(await centerOfSel('button[aria-label="Zoom out"]'));
    await until(`${ED()}.viewport.get().zoom < ${z1 + 0.01}`, 3000);
    await settle();

    // Click to place, under the pointer, and one undo. The pointer is at
    // a whole pixel, as a mouse gives it and as WebKit takes it.
    const emptyAt = await toScreen({ x: 150, y: 350 });
    const empty = { x: Math.round(emptyAt.x), y: Math.round(emptyAt.y) };
    const before1 = await ids();
    await click(
      await centerOfSel('.edit-palette button[data-shape="diamond"]')
    );
    check(
      'a shape button arms the canvas',
      (await evaluate<string>(`${ED()}.getTool()`)) === 'place'
    );
    // Alt held, so nothing snaps and the middle is exactly the pointer.
    await mouse('mouseMoved', empty, EXACT);
    await settle();
    const ghost = await evaluate<{ box: Rect } | null>(
      `${ED()}.getOverlay().ghost`
    );
    check('a ghost follows the pointer', ghost !== null);
    await shot('30-place-ghost');
    await click(empty, EXACT);
    const placed = await newNode(before1);
    const at = await evaluate<Point>(
      `(() => { const p = ${ED()}.viewport.toCanvas(${empty.x}, ${empty.y}); return { x: p.x, y: p.y }; })()`
    );
    check(
      'a click places the node centred under the pointer, selected, and the tool goes back',
      placed.node?.shape === 'diamond' &&
        !!placed.box &&
        Math.abs(placed.box.x + placed.box.w / 2 - at.x) <= 1 &&
        Math.abs(placed.box.y + placed.box.h / 2 - at.y) <= 1 &&
        (await state()).selection.join() === placed.id &&
        (await evaluate<string>(`${ED()}.getTool()`)) === 'select',
      JSON.stringify({ box: placed.box, at })
    );
    await shot('31-placed');
    await evaluate("document.querySelector('.edit-tools button').click()");
    await settle();
    check(
      'one undo takes it away',
      (await ids()).join() === before1.join(),
      (await ids()).join()
    );

    // Dragging in from the palette.
    const before2 = await ids();
    const from = await centerOfSel(
      '.edit-palette button[data-shape="ellipse"]'
    );
    await drag(from, empty, 12, { hold: true });
    await settle();
    check(
      'a drag from the palette shows a ghost over the canvas',
      (await evaluate<boolean>(`${ED()}.getOverlay().ghost !== null`)) &&
        (await evaluate<boolean>(`${ED()}.place.get()?.shape === 'ellipse'`))
    );
    await shot('32-drag-in');
    await mouse('mouseReleased', empty);
    await settle();
    const dropped = await newNode(before2);
    check(
      'and letting go places it, with nothing left armed',
      dropped.node?.shape === 'ellipse' &&
        (await evaluate<boolean>(`${ED()}.place.get() === null`)) &&
        (await evaluate<string>(`${ED()}.getTool()`)) === 'select'
    );

    // Let go outside the canvas.
    const before3 = await ids();
    const rectButton = await centerOfSel(
      '.edit-palette button[data-shape="rect"]'
    );
    await drag(rectButton, empty, 8, { hold: true });
    const shown = await evaluate<boolean>(
      `${ED()}.getOverlay().ghost !== null`
    );
    // Back out over the bar, still pressed, and let go there.
    const away = { x: rectButton.x, y: 20 };
    for (let i = 1; i <= 8; i++) {
      await mouse(
        'mouseMoved',
        {
          x: empty.x + ((away.x - empty.x) * i) / 8,
          y: empty.y + ((away.y - empty.y) * i) / 8,
        },
        0,
        true
      );
      await Bun.sleep(16);
    }
    await mouse('mouseReleased', away);
    await settle();
    await Bun.sleep(150);
    check(
      'letting go outside the canvas adds nothing',
      shown &&
        (await ids()).join() === before3.join() &&
        (await evaluate<boolean>(`${ED()}.getOverlay().ghost === null`))
    );

    // Into a frame.
    const inFrame = await toScreen({ x: 900, y: 450 });
    const before4 = await ids();
    await drag(
      await centerOfSel('.edit-palette button[data-shape="cylinder"]'),
      inFrame,
      12,
      { hold: true }
    );
    await settle();
    const outlined = await evaluate<string | undefined>(
      `${ED()}.getOverlay().drop?.id`
    );
    await shot('33-into-frame');
    await mouse('mouseReleased', inFrame);
    await settle();
    const framed = await newNode(before4);
    check(
      'a node placed over a frame joins it, outlined beforehand',
      outlined === 'PF' && framed.node?.group === 'PF',
      `${outlined} ${framed.node?.group}`
    );

    // The context menu, by right click and by Shift+F10.
    await evaluate(`${STORE()}.clearSelection()`);
    await rightClick(await centerOf('pa'));
    const menu = await evaluate<{
      input: string;
      target: { kind: string; hit?: { id: string } };
      selection: string[];
    } | null>(`${ED()}.getContextMenu()`);
    check(
      'a right click on a node asks for a menu and selects the node',
      menu?.input === 'pointer' &&
        menu.target.hit?.id === 'pa' &&
        (await state()).selection.join() === 'pa' &&
        (await evaluate<boolean>("!!document.querySelector('.edit-menu')")),
      JSON.stringify(menu)
    );
    await shot('34-context-menu');
    await key('Escape', 'Escape', 27);
    check(
      'Escape closes it',
      !(await evaluate<boolean>("!!document.querySelector('.edit-menu')"))
    );
    await evaluate(`${STORE()}.select(['pb'])`);
    await evaluate("document.querySelector('.edit-canvas svg').focus()");
    await key('F10', 'F10', 121, SHIFT);
    const keyed = await evaluate<{ input: string; at: Point } | null>(
      `${ED()}.getContextMenu()`
    );
    const pb = (await geometry()).nodes.find(n => n.id === 'pb');
    check(
      'Shift+F10 asks for one at the selection',
      keyed?.input === 'keyboard' &&
        !!pb &&
        Math.abs(keyed.at.x - (pb.x + pb.w / 2)) < 0.5 &&
        Math.abs(keyed.at.y - (pb.y + pb.h / 2)) < 0.5,
      JSON.stringify(keyed)
    );
    await shot('35-context-menu-keys');
    await key('Escape', 'Escape', 27);
    check(
      'no console errors while adding nodes and using the menu',
      errors.length === 0,
      errors.slice(0, 5).join(' | ')
    );
  }

  // Bending an edge by hand.
  console.log('\nbending edges');
  {
    await browser.goto(`${ORIGIN}/edit.html`);
    check('the architecture sample is drawn for bending', await ready());
    await evaluate('document.fonts.ready.then(() => true)');
    await settle();
    const errorsBefore = errors.length;
    type Bend = { index: number; middle: boolean; x: number; y: number };
    const bendMarks = () =>
      evaluate<Bend[]>(
        `JSON.parse(JSON.stringify(${ED()}.getOverlay().bends))`
      );
    const routeOf = (id: string) =>
      evaluate<Point[]>(
        `JSON.parse(JSON.stringify(${ED()}.getGeometry().edges.find(e => e.id === ${JSON.stringify(id)})?.points ?? []))`
      );
    const waypointsOf = (id: string) =>
      evaluate<Point[] | null>(
        `JSON.parse(JSON.stringify(${STORE()}.getState().doc.edges.find(e => e.id === ${JSON.stringify(id)})?.waypoints ?? null))`
      );
    const same = (a: Point[], b: Point[]) =>
      JSON.stringify(a) === JSON.stringify(b);
    const square = (pts: Point[]) =>
      pts.every((p, i) => {
        const q = pts[i + 1];
        return !q || Math.abs(p.x - q.x) < 0.01 || Math.abs(p.y - q.y) < 0.01;
      });
    /** Whether a point lies on the box of node `id`, within a unit. */
    const onNode = (g: Geometry, id: string, p: Point | undefined) => {
      const b = g.nodes.find(n => n.id === id);
      if (!b || !p) return false;
      const near = (v: number, w: number) => Math.abs(v - w) <= 1;
      const within = (v: number, lo: number, hi: number) =>
        v >= lo - 1 && v <= hi + 1;
      return (
        ((near(p.x, b.x) || near(p.x, b.x + b.w)) &&
          within(p.y, b.y, b.y + b.h)) ||
        ((near(p.y, b.y) || near(p.y, b.y + b.h)) &&
          within(p.x, b.x, b.x + b.w))
      );
    };
    /** A double click with real presses, as a person makes one. */
    async function doubleClick(at: Point): Promise<void> {
      await mouse('mouseMoved', at);
      for (const clickCount of [1, 2])
        for (const type of ['mousePressed', 'mouseReleased'] as const)
          await mouse(type, at, 0, false, { clickCount });
      await settle();
    }

    // An orthogonal edge with a bend, the one with the longest segment
    // between two bends if there is one.
    const d0 = JSON.parse(await doc()) as DiagramDoc;
    const g0 = await geometry();
    const candidates = g0.edges
      .filter(p => {
        const e = d0.edges.find(x => x.id === p.id);
        return e && !e.routing && e.from !== e.to && p.points.length >= 3;
      })
      .sort((a, b) => b.points.length - a.points.length);
    const edge = candidates[0];
    check('the sample has an orthogonal edge with a bend', !!edge);
    if (edge) {
      const id = edge.id;
      const e0 = d0.edges.find(x => x.id === id) as DiagramDoc['edges'][0];
      // Close enough to see the handles.
      const mid = edge.points[Math.floor(edge.points.length / 2)] as Point;
      await evaluate(
        `(() => { const v = ${ED()}.viewport; const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); v.set({ x: r.width / 2 - ${mid.x} * 1.6, y: r.height / 2 - ${mid.y} * 1.6, zoom: 1.6 }); })()`
      );
      await evaluate(`${STORE()}.select([${JSON.stringify(id)}])`);
      await settle();
      const marks = await bendMarks();
      check(
        'one selected edge shows a handle at each bend and the middle of its segments',
        marks.some(m => !m.middle) && marks.some(m => m.middle),
        JSON.stringify(marks)
      );
      const drawnHandles = await evaluate<{ bends: number; middles: number }>(
        `({ bends: document.querySelectorAll('.drawsmith-bends [data-drawsmith-bend=bend]').length, middles: document.querySelectorAll('.drawsmith-bends [data-drawsmith-bend=middle]').length })`
      );
      check(
        'the canvas draws them',
        drawnHandles.bends === marks.filter(m => !m.middle).length &&
          drawnHandles.middles === marks.filter(m => m.middle).length,
        JSON.stringify(drawnHandles)
      );
      await shotBoth('15-bend-handles');

      // The first drawing has the import's routes; after one bend and its
      // undo the edge is drawn from the document by the router, which is
      // what an undo is compared with.
      const ms = await toScreen(marks.find(m => m.middle) as Bend);
      await drag(ms, { x: ms.x + 30, y: ms.y + 30 }, 8);
      const warm = await routeOf(id);
      await evaluate(`${STORE()}.undo()`);
      await until(
        `JSON.stringify(${ED()}.getGeometry().edges.find(e => e.id === ${JSON.stringify(id)})?.points) !== ${JSON.stringify(JSON.stringify(warm))}`
      );
      await Bun.sleep(200);
      await evaluate(`${STORE()}.select([${JSON.stringify(id)}])`);
      await settle();
      const was = await routeOf(id);
      const middle = (await bendMarks()).find(m => m.middle) as Bend;
      // Only the part of the movement square to the segment slides it.
      const from = await toScreen(middle);
      const to = await toScreen({ x: middle.x + 36, y: middle.y + 36 });
      const before = await state();
      await drag(from, to, 12);
      const g1 = await geometry();
      const now = await routeOf(id);
      check(
        'dragging a middle handle slides its segment, and the route stays orthogonal',
        !same(now, was) && square(now),
        JSON.stringify(now)
      );
      check(
        'both ends stay on their nodes',
        onNode(g1, e0.from, now[0]) && onNode(g1, e0.to, now.at(-1)),
        `${JSON.stringify(now[0])} ${JSON.stringify(now.at(-1))}`
      );
      const wps = (await waypointsOf(id)) ?? [];
      // Within a unit: the router may slide an end a little along a side
      // it shares with other edges, and the first bend with it.
      check(
        'the drop writes the bends as waypoints, and the route passes through them',
        wps.length > 0 &&
          wps.every(w =>
            now.some((p, i) => {
              const q = now[i + 1];
              if (!q) return false;
              const inX =
                Math.min(p.x, q.x) - 1 <= w.x && w.x <= Math.max(p.x, q.x) + 1;
              const inY =
                Math.min(p.y, q.y) - 1 <= w.y && w.y <= Math.max(p.y, q.y) + 1;
              return inX && inY;
            })
          ),
        JSON.stringify(wps)
      );
      await shot('16-bent');
      await evaluate(`${STORE()}.undo()`);
      check(
        'one undo puts the old route back',
        (await until(
          `JSON.stringify(${ED()}.getGeometry().edges.find(e => e.id === ${JSON.stringify(id)})?.points) === ${JSON.stringify(JSON.stringify(was))}`
        )) &&
          (await waypointsOf(id)) === null &&
          (await state()).canUndo === before.canUndo
      );

      // Escape in the middle of a drag.
      await evaluate(`${STORE()}.select([${JSON.stringify(id)}])`);
      await settle();
      const bend = (await bendMarks()).find(m => !m.middle) as Bend;
      const bf = await toScreen(bend);
      await drag(bf, { x: bf.x + 50, y: bf.y + 40 }, 8, { hold: true });
      const midDrag = await routeOf(id);
      await key('Escape', 'Escape', 27);
      await mouse('mouseReleased', { x: bf.x + 50, y: bf.y + 40 });
      await settle();
      check(
        'Escape mid-drag puts the route back and changes nothing',
        !same(midDrag, was) &&
          same(await routeOf(id), was) &&
          (await waypointsOf(id)) === null,
        JSON.stringify(midDrag)
      );

      // A bend dragged, then taken away by a double click.
      await evaluate(`${STORE()}.select([${JSON.stringify(id)}])`);
      await settle();
      const b2 = (await bendMarks()).find(m => !m.middle) as Bend;
      const b2s = await toScreen(b2);
      await drag(b2s, { x: b2s.x + 30, y: b2s.y + 30 }, 8);
      const bent = (await waypointsOf(id)) ?? [];
      await evaluate(`${STORE()}.select([${JSON.stringify(id)}])`);
      await settle();
      const b3 = (await bendMarks()).find(m => !m.middle) as Bend;
      await doubleClick(await toScreen(b3));
      const after = await waypointsOf(id);
      check(
        'a double click on a bend removes it',
        bent.length > 0 && (after?.length ?? 0) === bent.length - 1,
        `${bent.length} -> ${after?.length ?? 0}`
      );
    }

    // A line drawn as one straight segment: its middle handle slides it
    // and its ends along their nodes, and the drop keeps it there by the
    // places of its two ends on their sides, with no bend. The line taken
    // is the one with the most room to slide while both its ends stay on
    // the facing sides of their nodes, and it is slid that way: past a
    // side's end the line rightly gains a step.
    {
      await evaluate(`${STORE()}.select([])`);
      await settle();
      const d1 = JSON.parse(await doc()) as DiagramDoc;
      const g1 = await geometry();
      const SLIDE = 8;
      const CORNER = 14;
      const lines = g1.edges.flatMap(p => {
        const e = d1.edges.find(x => x.id === p.id);
        const a = e && g1.nodes.find(n => n.id === e.from);
        const b = e && g1.nodes.find(n => n.id === e.to);
        if (!e || !a || !b || e.routing || e.waypoints) return [];
        if (p.points.length !== 2) return [];
        const [p0, p1] = p.points as [Point, Point];
        if (Math.abs(p0.y - p1.y) >= 0.01 || Math.abs(p0.x - p1.x) <= 120)
          return [];
        const lo = Math.max(a.y, b.y) + CORNER;
        const hi = Math.min(a.y + a.h, b.y + b.h) - CORNER;
        const up = p0.y - lo;
        const down = hi - p0.y;
        return [{ path: p, room: Math.max(up, down), by: up >= down ? -1 : 1 }];
      });
      const best = lines.sort((x, y) => y.room - x.room)[0];
      const one = best && best.room >= SLIDE + 1 ? best.path : undefined;
      check('the sample has a line of one straight segment', !!one);
      if (one) {
        const id = one.id;
        const mid = one.points[0] as Point;
        await evaluate(
          `(() => { const v = ${ED()}.viewport; const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); v.set({ x: r.width / 2 - ${mid.x} * 1.6, y: r.height / 2 - ${mid.y} * 1.6, zoom: 1.6 }); })()`
        );
        await evaluate(`${STORE()}.select([${JSON.stringify(id)}])`);
        await settle();
        const marks = await bendMarks();
        const middle = marks.find(m => m.middle);
        check(
          'it shows one handle, at the middle of its segment',
          marks.length === 1 && !!middle,
          JSON.stringify(marks)
        );
        if (middle) {
          const from = await toScreen(middle);
          const by = (best?.by ?? -1) * SLIDE;
          await drag(from, { x: from.x, y: from.y + by * 1.6 }, 8);
          await Bun.sleep(300);
          await settle();
          const now = await routeOf(id);
          const was = (one.points[0] as Point).y;
          const held = await evaluate<{
            fromPort?: string;
            fromAt?: number;
            toPort?: string;
            toAt?: number;
            waypoints?: Point[];
          }>(
            `JSON.parse(JSON.stringify(${STORE()}.getState().doc.edges.find(e => e.id === ${JSON.stringify(id)})))`
          );
          check(
            'dragging it moves the line and the drop keeps it there, straight',
            now.length === 2 &&
              Math.abs((now[0] as Point).y - (now[1] as Point).y) < 0.01 &&
              ((now[0] as Point).y - was) * Math.sign(by) > 4,
            JSON.stringify({ now, was, by })
          );
          // Each end at the fraction of its side the drop shows, and no
          // made-up bend in the middle.
          const box = (nid: string) => g1.nodes.find(n => n.id === nid) as Rect;
          const e1 = d1.edges.find(x => x.id === id) as DiagramDoc['edges'][0];
          const fa = box(e1.from);
          const ta = box(e1.to);
          const y = (now[0] as Point).y;
          check(
            "the drop sets both ends' places on their sides and writes no bend",
            held.waypoints === undefined &&
              (held.fromPort === 'left' || held.fromPort === 'right') &&
              (held.toPort === 'left' || held.toPort === 'right') &&
              Math.abs((held.fromAt ?? -1) * fa.h + fa.y - y) <= 0.5 &&
              Math.abs((held.toAt ?? -1) * ta.h + ta.y - y) <= 0.5,
            JSON.stringify(held)
          );
          await evaluate(`${STORE()}.undo()`);
          await settle();
          const back = await evaluate<boolean>(
            `(() => { const e = ${STORE()}.getState().doc.edges.find(e => e.id === ${JSON.stringify(id)}); return e.fromAt === undefined && e.toAt === undefined && e.waypoints === undefined; })()`
          );
          check('one undo gives the ends back their automatic places', back);
        }
      }
    }

    // A line bent by hand keeps its bends when one of its nodes moves: only
    // the stretch next to the moved end is routed again. Moved over its
    // nearest bend, the line drops it in the same undo step and the status
    // region says so; undo and redo give back each picture.
    {
      const boxIn = (g: Geometry, nid: string): Rect | undefined =>
        g.nodes.find(n => n.id === nid);
      await chooseSample('architecture');
      await until(`${ED()}.getStatus() === 'ok'`);
      await settle();
      await Bun.sleep(300);
      await evaluate(`${STORE()}.select([])`);
      const d4 = JSON.parse(await doc()) as DiagramDoc;
      const g4 = await geometry();
      const pick = g4.edges.find(p => {
        const e = d4.edges.find(x => x.id === p.id);
        const from = e && d4.nodes.find(n => n.id === e.from);
        return (
          e &&
          from &&
          !from.locked &&
          !e.routing &&
          !e.waypoints &&
          e.from !== e.to &&
          p.points.length >= 4
        );
      });
      check('the sample has a line with two bends to keep', !!pick);
      if (pick) {
        const id = pick.id;
        const e4 = d4.edges.find(x => x.id === id) as DiagramDoc['edges'][0];
        const bent = pick.points
          .slice(1, -1)
          .map(p => ({ x: Math.round(p.x), y: Math.round(p.y) }));
        await evaluate(
          `${ED()}.perform({ type: 'command', name: 'setWaypoints', args: { id: ${JSON.stringify(id)}, waypoints: ${JSON.stringify(bent)} } })`
        );
        await Bun.sleep(300);
        await settle();
        const fb = boxIn(await geometry(), e4.from) as Rect;
        const c = { x: fb.x + fb.w / 2, y: fb.y + fb.h / 2 };
        await evaluate(
          `(() => { const v = ${ED()}.viewport; const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); v.set({ x: r.width / 2 - ${c.x}, y: r.height / 2 - ${c.y}, zoom: 1 }); })()`
        );
        await evaluate(`${STORE()}.select([${JSON.stringify(id)}])`);
        await settle();
        await shot('17-bent-before-move');
        await shotPair('bends-kept-before');
        await evaluate(`${STORE()}.select([])`);
        // A little, away from the nearest bend.
        const w1 = bent[0] as Point;
        const away = (v: number, lo: number, hi: number) =>
          v > hi ? -6 : v < lo ? 6 : 0;
        const by = {
          x: away(w1.x, fb.x, fb.x + fb.w),
          y: away(w1.y, fb.y, fb.y + fb.h),
        };
        await drag(
          await toScreen(c),
          await toScreen({ x: c.x + by.x, y: c.y + by.y }),
          8,
          { modifiers: EXACT }
        );
        await Bun.sleep(300);
        await settle();
        const kept = (await waypointsOf(id)) ?? [];
        const moved = await routeOf(id);
        const through = (w: Point) =>
          moved.some((p, i) => {
            const q = moved[i + 1];
            return (
              !!q &&
              Math.min(p.x, q.x) - 1 <= w.x &&
              w.x <= Math.max(p.x, q.x) + 1 &&
              Math.min(p.y, q.y) - 1 <= w.y &&
              w.y <= Math.max(p.y, q.y) + 1
            );
          });
        // The nearest bend belongs to the stretch routed again, which the
        // router may draw a step short of it; the others are passed
        // through as they were.
        check(
          "a node moved a little keeps its line's bends where they were",
          JSON.stringify(kept) === JSON.stringify(bent) &&
            bent.slice(1).every(through),
          JSON.stringify({ kept, bent, moved })
        );
        check(
          'and the stretch next to it is routed to its new place',
          onNode(await geometry(), e4.from, moved[0]) && square(moved),
          JSON.stringify(moved[0])
        );
        await evaluate(`${STORE()}.select([${JSON.stringify(id)}])`);
        await settle();
        await shot('18-bent-moved-a-little');
        await shotPair('bends-kept-moved');
        await evaluate(`${STORE()}.select([])`);
        await settle();

        // Over its nearest bend: the bend goes, in the same step.
        const docBefore = await doc();
        const routeBefore = await routeOf(id);
        const fb2 = boxIn(await geometry(), e4.from) as Rect;
        const c2 = { x: fb2.x + fb2.w / 2, y: fb2.y + fb2.h / 2 };
        await drag(await toScreen(c2), await toScreen(w1), 12, {
          modifiers: EXACT,
        });
        await Bun.sleep(300);
        await settle();
        const left = (await waypointsOf(id)) ?? [];
        const said = await evaluate<string>(
          "document.querySelector('.edit-canvas [role=status]')?.textContent ?? ''"
        );
        check(
          'moved over its nearest bend, the line drops it and keeps the rest',
          left.length < bent.length &&
            JSON.stringify(left) ===
              JSON.stringify(bent.slice(bent.length - left.length)),
          JSON.stringify({ left, bent })
        );
        check(
          'and the status region says how many bends went',
          /^\d+ bends? removed from (a line|\d+ lines)$/.test(said),
          said
        );
        await evaluate(`${STORE()}.select([${JSON.stringify(id)}])`);
        await settle();
        await shot('19-bent-pruned');
        await shotPair('bends-pruned');
        await evaluate(`${STORE()}.select([])`);
        const routeAfter = await routeOf(id);
        const docAfter = await doc();
        await evaluate(`${STORE()}.undo()`);
        await Bun.sleep(300);
        await settle();
        check(
          'one undo gives back the move and the bends, and the picture',
          (await doc()) === docBefore &&
            JSON.stringify(await routeOf(id)) === JSON.stringify(routeBefore),
          JSON.stringify(await routeOf(id))
        );
        await evaluate(`${STORE()}.redo()`);
        await Bun.sleep(300);
        await settle();
        check(
          'and redo the picture after',
          (await doc()) === docAfter &&
            JSON.stringify(await routeOf(id)) === JSON.stringify(routeAfter),
          JSON.stringify(await routeOf(id))
        );
      }

      // A labelled line keeps its label's centre through a move of one of
      // its nodes while that spot is still on the line, and else is put on
      // the line at the free spot nearest it. Each labelled line is tried
      // in turn: the router may move a whole stretch when the move spreads
      // the other ends of a side again.
      const d5 = JSON.parse(await doc()) as DiagramDoc;
      const onLine = (pts: Point[], c: Point) =>
        pts.some((p, i) => {
          const q = pts[i + 1];
          return (
            !!q &&
            Math.min(p.x, q.x) - 0.5 <= c.x &&
            c.x <= Math.max(p.x, q.x) + 0.5 &&
            Math.min(p.y, q.y) - 0.5 <= c.y &&
            c.y <= Math.max(p.y, q.y) + 0.5
          );
        });
      let kept = 0;
      const wrong: string[] = [];
      for (const e5 of d5.edges) {
        const to = d5.nodes.find(n => n.id === e5.to);
        if (!e5.label || !to || to.locked || e5.from === e5.to) continue;
        const g5 = await geometry();
        const was = g5.edges.find(p => p.id === e5.id);
        const tb = boxIn(g5, e5.to);
        if (!was?.label || !tb) continue;
        const lc = {
          x: was.label.x + was.label.w / 2,
          y: was.label.y + was.label.h / 2,
        };
        const tc = { x: tb.x + tb.w / 2, y: tb.y + tb.h / 2 };
        await drag(
          await toScreen(tc),
          await toScreen({ x: tc.x + 6, y: tc.y }),
          8,
          { modifiers: EXACT }
        );
        await Bun.sleep(300);
        await settle();
        const now = (await geometry()).edges.find(p => p.id === e5.id);
        const nc = now?.label && {
          x: now.label.x + now.label.w / 2,
          y: now.label.y + now.label.h / 2,
        };
        if (now && nc) {
          if (onLine(now.points, lc)) {
            kept++;
            if (Math.abs(nc.x - lc.x) > 0.01 || Math.abs(nc.y - lc.y) > 0.01)
              wrong.push(`${e5.id} left ${JSON.stringify(lc)}`);
          } else if (!onLine(now.points, nc))
            wrong.push(`${e5.id} off its line at ${JSON.stringify(nc)}`);
        }
        await evaluate(`${STORE()}.undo()`);
        await Bun.sleep(200);
        await settle();
      }
      check(
        'a label keeps its centre through a move while that spot is on its line, and is on its line otherwise',
        kept > 0 && wrong.length === 0,
        `${kept} kept; ${wrong.join('; ')}`
      );
    }

    // A labelled line's labels stay on the last frame of a drag where they
    // are after the drop: a middle and a bend handle, on a plain line and
    // on a line leaving a decision.
    for (const sample of ['architecture', 'checkout']) {
      await chooseSample(sample);
      await until(`${ED()}.getStatus() === 'ok'`);
      await settle();
      await Bun.sleep(300);
      const d2 = JSON.parse(await doc()) as DiagramDoc;
      const out = new Map<string, number>();
      for (const e of d2.edges)
        if (e.label) out.set(e.from, (out.get(e.from) ?? 0) + 1);
      const line = d2.edges.find(e =>
        e.label && sample === 'checkout'
          ? (out.get(e.from) ?? 0) > 1
          : e.label === 'order.created'
      );
      check(`the ${sample} sample has the labelled line to bend`, !!line);
      if (!line) continue;
      const id = line.id;
      const labelNow = () =>
        evaluate<Rect | null>(
          `JSON.parse(JSON.stringify(${ED()}.getGeometry().edges.find(e => e.id === ${JSON.stringify(id)})?.label ?? null))`
        );
      for (const middle of [true, false]) {
        const g3 = await geometry();
        const p0 = g3.edges.find(e => e.id === id)?.points ?? [];
        const c = p0[Math.floor(p0.length / 2)] as Point;
        await evaluate(
          `(() => { const v = ${ED()}.viewport; const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); v.set({ x: r.width / 2 - ${c.x} * 1.4, y: r.height / 2 - ${c.y} * 1.4, zoom: 1.4 }); })()`
        );
        await evaluate(`${STORE()}.select([${JSON.stringify(id)}])`);
        await settle();
        const handle = (await bendMarks()).find(m => m.middle === middle);
        if (!handle) {
          check(
            `the ${sample} line has a ${middle ? 'middle' : 'bend'} handle`,
            false
          );
          continue;
        }
        const from = await toScreen(handle);
        const to = { x: from.x + 50, y: from.y + 40 };
        await drag(from, to, 10, { hold: true });
        await settle();
        const live = await labelNow();
        if (middle && sample === 'checkout') await shot('16b-label-dragging');
        await mouse('mouseReleased', to);
        await settle();
        await Bun.sleep(300);
        await settle();
        const after = await labelNow();
        if (middle && sample === 'checkout') await shot('16c-label-dropped');
        check(
          `on the ${sample} line, a ${middle ? 'middle' : 'bend'} handle dragged: the label on the last frame is where it is after the drop`,
          !!live && JSON.stringify(live) === JSON.stringify(after),
          `${JSON.stringify(live)} -> ${JSON.stringify(after)}`
        );
        // The bend the middle handle made stays for the bend handle to
        // drag; both are undone after it.
        if (!middle) {
          await evaluate(`${STORE()}.undo()`);
          await settle();
          await evaluate(`${STORE()}.undo()`);
          await settle();
        }
      }
    }
    await chooseSample('architecture');
    await until(`${ED()}.getStatus() === 'ok'`);
    await settle();

    // Frame times while bending at 200 nodes.
    await chooseSample('services-200');
    check(
      'the 200-node sample is drawn for bending',
      await until(
        `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().nodes.length === 200`,
        60_000
      )
    );
    await Bun.sleep(300);
    const g2 = await geometry();
    const d2 = JSON.parse(await doc()) as DiagramDoc;
    const long = g2.edges
      .filter(p => !d2.edges.find(x => x.id === p.id)?.routing)
      .map(p => ({
        p,
        len: Math.max(
          ...p.points.slice(1).map((q, i) => {
            const a = p.points[i] as Point;
            return Math.abs(q.x - a.x) + Math.abs(q.y - a.y);
          })
        ),
      }))
      .sort((a, b) => b.len - a.len)[0]?.p;
    if (long) {
      const c = long.points[Math.floor(long.points.length / 2)] as Point;
      await evaluate(
        `(() => { const v = ${ED()}.viewport; const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); v.set({ x: r.width / 2 - ${c.x}, y: r.height / 2 - ${c.y}, zoom: 1 }); })()`
      );
      await evaluate(`${STORE()}.select([${JSON.stringify(long.id)}])`);
      await settle();
      const m = (await bendMarks()).find(k => k.middle);
      if (m) {
        const at = await toScreen(m);
        let runs = 0;
        const bend = await holdFrames(pace, async () => {
          // A run that missed starts again from the edge as it was.
          if (runs++ > 0) {
            await evaluate(`${STORE()}.undo()`);
            await evaluate(`${STORE()}.select([${JSON.stringify(long.id)}])`);
            await settle();
          }
          await startTiming();
          await drag(at, at, 120, {
            path: t => ({
              x: at.x + 90 * Math.sin(t * Math.PI * 2),
              y: at.y + 60 * Math.sin(t * Math.PI * 4),
            }),
          });
          const t = await stopTiming();
          const busy = t.busy.slice(1);
          console.log(
            `     bending ${long.id} at 200 nodes: ${frameTimes(busy)}`
          );
          return { busy, ok: busy.length > 20 };
        });
        check(
          'bending an edge at 200 nodes takes under 16.7 ms a frame (p95)',
          bend.ok,
          bend.detail,
          { timing: bend.rest }
        );
        await shot('17-bent-200');
      } else check('the long edge at 200 nodes has a middle handle', false);
    }
    check(
      'no console errors while bending',
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
    );
  }

  // A line's middle label placed by hand: dragged along its line and off
  // it, held through a move of a node and through undo and redo, given
  // back by a drop on its automatic spot, put back by Escape, and dragged
  // by a finger.
  console.log("\nplacing a line's label");
  {
    await browser.goto(`${ORIGIN}/edit.html`);
    check('the page is drawn for placing labels', await ready());
    await evaluate('document.fonts.ready.then(() => true)');
    const errorsBefore = errors.length;
    const LABEL_DOC: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      nodes: [
        { id: 'la', label: 'Order', x: 0, y: 0 },
        { id: 'lb', label: 'Ship', x: 460, y: 0 },
        { id: 'lc', label: 'Bill', x: 460, y: 240 },
      ],
      edges: [
        { id: 'lab', from: 'la', to: 'lb', label: 'when paid' },
        { id: 'lbc', from: 'lb', to: 'lc', label: 'invoice' },
      ],
    };
    await evaluate(`${STORE()}.load(${JSON.stringify(LABEL_DOC)})`);
    await until(`${ED()}.getGeometry()?.nodes.length === 3`);
    await evaluate(`${ED()}.viewport.set({ x: 360, y: 300, zoom: 1 })`);
    await settle();
    await Bun.sleep(100);
    const labelOf = (id: string) =>
      evaluate<Rect | null>(
        `JSON.parse(JSON.stringify(${ED()}.getGeometry().edges.find(e => e.id === ${JSON.stringify(id)})?.label ?? null))`
      );
    const pathOf = (id: string) =>
      evaluate<Point[]>(
        `JSON.parse(JSON.stringify(${ED()}.getGeometry().edges.find(e => e.id === ${JSON.stringify(id)})?.points ?? []))`
      );
    const edgeOf = (id: string) =>
      evaluate<DiagramDoc['edges'][0]>(
        `JSON.parse(JSON.stringify(${STORE()}.getState().doc.edges.find(e => e.id === ${JSON.stringify(id)})))`
      );
    const markOf = () =>
      evaluate<{
        at: Point;
        auto: Rect | null;
        onAuto: boolean;
      } | null>(
        `JSON.parse(JSON.stringify(${ED()}.getOverlay().labelPlace ?? null))`
      );
    const centre = (r: Rect): Point => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
    const close = (p: Point, q: Point, by: number) =>
      Math.abs(p.x - q.x) <= by && Math.abs(p.y - q.y) <= by;
    const steps = () =>
      evaluate<number>(`${STORE()}.getState().history.undo.length`);
    const MOD_KEY = (await evaluate<boolean>(
      '/Mac|iPhone|iPad/.test(navigator.platform)'
    ))
      ? META
      : CTRL;

    const l0 = await labelOf('lab');
    check('the line has a label to drag', !!l0);
    if (l0) {
      const from = await toScreen(centre(l0));
      const to = { x: from.x + 110, y: from.y - 36 };
      const stepsBefore = await steps();
      await drag(from, to, 12, { hold: true });
      const dragging = await markOf();
      check(
        'while dragging, the label follows the pointer and its automatic spot is marked',
        !!dragging?.auto &&
          (await evaluate<number>(
            "document.querySelectorAll('.drawsmith-label-place [data-drawsmith-label-place=automatic]').length"
          )) === 1 &&
          close(await toScreen(centre((await labelOf('lab')) as Rect)), to, 2),
        JSON.stringify(dragging)
      );
      check(
        'nothing else moves while the label is dragged',
        JSON.stringify(await pathOf('lab')) !== '[]' &&
          JSON.stringify(await labelOf('lbc')) !== 'null'
      );
      await shotPair('label-dragging');
      await mouse('mouseReleased', to);
      await settle();
      await until(
        `${STORE()}.getState().doc.edges.find(e => e.id === 'lab')?.labelAt !== undefined`
      );
      await Bun.sleep(150);
      await settle();
      const e1 = await edgeOf('lab');
      const placed = (await labelOf('lab')) as Rect;
      check(
        'the drop sets its place along the line and its offset, as one undo step',
        e1.labelAt !== undefined &&
          e1.labelAt > 0 &&
          e1.labelAt < 1 &&
          e1.labelOffset === 36 &&
          (await steps()) === stepsBefore + 1,
        JSON.stringify(e1)
      );
      check(
        'and the label stays where it was dropped',
        close(await toScreen(centre(placed)), to, 2),
        JSON.stringify(placed)
      );
      await evaluate(`${STORE()}.select(['lab'])`);
      await settle();
      check(
        'a selected line whose label is set shows the mark at the label',
        (await evaluate<number>(
          "document.querySelectorAll('.drawsmith-label-place [data-drawsmith-label-place=set]').length"
        )) === 1
      );
      await shotPair('label-placed');

      // Through a move of the node at its end: the same fraction of the
      // new line, the same offset.
      const b = await centerOf('lb');
      await drag(b, { x: b.x + 70, y: b.y + 90 }, 12);
      await until(
        `JSON.stringify(${ED()}.getGeometry().edges.find(e => e.id === 'lab')?.label) !== ${JSON.stringify(JSON.stringify(placed))}`
      );
      await Bun.sleep(200);
      await settle();
      const moved = (await labelOf('lab')) as Rect;
      // Where the one rule puts it on the new line, beside the moved node
      // if it would cover it.
      const g2 = await geometry();
      const want = labelCentre(
        await pathOf('lab'),
        'orthogonal',
        { at: e1.labelAt ?? 0, offset: e1.labelOffset ?? 0 },
        { w: moved.w, h: moved.h },
        g2.nodes
      );
      const back = labelPlaceAt(await pathOf('lab'), 'orthogonal', want);
      check(
        'a node moved: the label keeps its fraction of the line and its offset, by the one rule',
        close(centre(moved), want, 0.05) &&
          Math.abs(back.at - (e1.labelAt ?? -1)) < 0.01,
        `${JSON.stringify(centre(moved))} ${JSON.stringify(want)}`
      );
      await evaluate(`${STORE()}.select(['lab'])`);
      await settle();
      await shotPair('label-after-move');
      // Undo the move, then the place; redo the place.
      await evaluate(`${STORE()}.undo()`);
      await until(
        `JSON.stringify(${ED()}.getGeometry().edges.find(e => e.id === 'lab')?.label) === ${JSON.stringify(JSON.stringify(placed))}`
      );
      check(
        'undoing the move puts the label back where it was dropped',
        JSON.stringify(await labelOf('lab')) === JSON.stringify(placed)
      );
      await evaluate(`${STORE()}.undo()`);
      await until(
        `JSON.stringify(${ED()}.getGeometry().edges.find(e => e.id === 'lab')?.label) === ${JSON.stringify(JSON.stringify(l0))}`
      );
      check(
        'undoing the place gives the label back to the placer, where it was',
        JSON.stringify(await labelOf('lab')) === JSON.stringify(l0) &&
          (await edgeOf('lab')).labelAt === undefined
      );
      await evaluate(`${STORE()}.redo()`);
      check(
        'redo places it again',
        await until(
          `JSON.stringify(${ED()}.getGeometry().edges.find(e => e.id === 'lab')?.label) === ${JSON.stringify(JSON.stringify(placed))}`
        )
      );

      // A drop on the automatic spot gives the label back.
      await Bun.sleep(100);
      const now = await toScreen(centre((await labelOf('lab')) as Rect));
      await drag(now, { x: now.x - 20, y: now.y + 10 }, 6, { hold: true });
      const spot = (await markOf())?.auto;
      check('the automatic spot is known while dragging', !!spot);
      if (spot) {
        const s = await toScreen(centre(spot));
        await mouse('mouseMoved', { x: s.x + 3, y: s.y - 2 }, 0, true);
        await settle();
        check(
          'near the automatic spot the label snaps onto it',
          (await markOf())?.onAuto === true &&
            JSON.stringify(await labelOf('lab')) === JSON.stringify(spot)
        );
        await shotPair('label-on-automatic-spot');
        await mouse('mouseReleased', { x: s.x + 3, y: s.y - 2 });
        await settle();
        check(
          'a drop there gives the label back',
          (await until(
            `${STORE()}.getState().doc.edges.find(e => e.id === 'lab')?.labelAt === undefined`
          )) && (await edgeOf('lab')).labelOffset === undefined
        );
      }

      // Cmd or Ctrl turns the snap onto the line off.
      await Bun.sleep(150);
      const near = await toScreen(centre((await labelOf('lab')) as Rect));
      await drag(near, { x: near.x + 60, y: near.y + 4 }, 8, {
        modifiers: MOD_KEY,
      });
      await until(
        `${STORE()}.getState().doc.edges.find(e => e.id === 'lab')?.labelAt !== undefined`
      );
      check(
        'with Cmd or Ctrl held a label just off its line stays off it',
        (await edgeOf('lab')).labelOffset === -4,
        JSON.stringify(await edgeOf('lab'))
      );
      await Bun.sleep(150);
      const near2 = await toScreen(centre((await labelOf('lab')) as Rect));
      await drag(near2, { x: near2.x + 30, y: near2.y + 4 }, 8);
      await until(
        `${STORE()}.getState().doc.edges.find(e => e.id === 'lab')?.labelOffset === undefined`
      );
      check(
        'without it, it snaps onto the line',
        (await edgeOf('lab')).labelOffset === undefined &&
          (await edgeOf('lab')).labelAt !== undefined
      );

      // Escape.
      await Bun.sleep(150);
      const was = await labelOf('lab');
      const e2 = await edgeOf('lab');
      const at = await toScreen(centre(was as Rect));
      await drag(at, { x: at.x - 70, y: at.y + 50 }, 8, { hold: true });
      const mid = await labelOf('lab');
      await key('Escape', 'Escape', 27);
      await mouse('mouseReleased', { x: at.x - 70, y: at.y + 50 });
      await settle();
      check(
        'Escape mid-drag puts the label back and changes nothing',
        JSON.stringify(mid) !== JSON.stringify(was) &&
          JSON.stringify(await labelOf('lab')) === JSON.stringify(was) &&
          JSON.stringify(await edgeOf('lab')) === JSON.stringify(e2)
      );

      // A finger drags it as a pointer does.
      let touchId = 100;
      const touch = async (type: 'start' | 'move' | 'end', points: Point[]) => {
        const fingers: Finger[] = points.map((p, i) => ({
          x: p.x,
          y: p.y,
          id: touchId + i,
        }));
        if (browser.touch) await browser.touch(type, fingers);
        else await evaluate(pageTouch(type, fingers));
      };
      const f0 = await toScreen(centre((await labelOf('lbc')) as Rect));
      const f1 = { x: f0.x + 40, y: f0.y + 50 };
      touchId += 2;
      await touch('start', [f0]);
      for (let i = 1; i <= 12; i++) {
        await touch('move', [
          {
            x: f0.x + ((f1.x - f0.x) * i) / 12,
            y: f0.y + ((f1.y - f0.y) * i) / 12,
          },
        ]);
        await Bun.sleep(16);
      }
      await touch('end', []);
      await settle();
      check(
        'a finger drags a label along and off its line',
        (await until(
          `${STORE()}.getState().doc.edges.find(e => e.id === 'lbc')?.labelAt !== undefined`
        )) && (await edgeOf('lbc')).labelOffset !== undefined,
        JSON.stringify(await edgeOf('lbc'))
      );
    }
    check(
      'no console errors while placing labels',
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
    );
  }

  // Editing a large diagram. Above the routing limit, edges are carried
  // with their nodes while they move; once a move ends, the edges of a
  // node that moved are routed round every box. Only what is near the view
  // is kept in the page.
  console.log('\nediting a large diagram');
  await chooseSample('large');
  const bigReady = await until(
    `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().nodes.length === 2000`,
    120_000
  );
  check('the 2,000-node sample is drawn again', bigReady);
  if (bigReady) {
    await Bun.sleep(500);
    const gb = await geometry();
    const one = gb.nodes[1000];
    if (one)
      await evaluate(
        `(() => { const v = ${ED()}.viewport; const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); v.set({ x: r.width / 2 - ${one.x + one.w / 2}, y: r.height / 2 - ${one.y + one.h / 2}, zoom: 1 }); })()`
      );
    await settle();
    const kept = await evaluate<{ drawn: number; items: number }>(
      `({ drawn: document.querySelectorAll('.edit-canvas svg [data-drawsmith-kind]').length, items: ${ED()}.getScene().items.length })`
    );
    check(
      'at 100% the canvas keeps only the items near the view in the page',
      kept.drawn > 0 && kept.drawn < kept.items / 2,
      `${kept.drawn} of ${kept.items} items`
    );

    // A move whose carried edges would run through a node, to a spot with
    // room for the node.
    const LMOD = (await evaluate<boolean>(
      '/Mac|iPhone|iPad/.test(navigator.platform)'
    ))
      ? 4
      : CTRL;
    const bigDoc = JSON.parse(await doc()) as DiagramDoc;
    const id = one?.id ?? '';
    const own = bigDoc.edges.filter(e => e.from === id || e.to === id);
    const mine = (list: string[]) =>
      list.filter(t => own.some(e => t.startsWith(`edge ${e.id} `)));
    const carried = (dx: number, dy: number): string[] => {
      const d = { x: dx, y: dy };
      const moved: Geometry = {
        ...gb,
        nodes: gb.nodes.map(n =>
          n.id === id ? { ...n, x: n.x + dx, y: n.y + dy } : n
        ),
        edges: gb.edges.map(p => {
          const e = own.find(o => o.id === p.id);
          return e
            ? carryPath(p, e.from === id ? d : null, e.to === id ? d : null)
            : p;
        }),
      };
      return mine(edgesThroughNodes(bigDoc, moved));
    };
    const room = (dx: number, dy: number) =>
      !!one &&
      gb.nodes.every(
        n =>
          n.id === id ||
          one.x + dx + one.w + 30 < n.x ||
          n.x + n.w + 30 < one.x + dx ||
          one.y + dy + one.h + 30 < n.y ||
          n.y + n.h + 30 < one.y + dy
      );
    let best: { dx: number; dy: number; through: number } | null = null;
    for (const r of [120, 180, 240, 300, 360, 420])
      for (let a = 0; a < 16; a++) {
        const dx = Math.round(r * Math.cos((a * Math.PI) / 8));
        const dy = Math.round(r * Math.sin((a * Math.PI) / 8));
        if (!room(dx, dy)) continue;
        const through = carried(dx, dy).length;
        if (!best || through > best.through) best = { dx, dy, through };
      }
    if (one && best) {
      const from = await centerOf(id);
      const to = { x: from.x + best.dx, y: from.y + best.dy };
      // Cmd or Ctrl held keeps the node in its frame, so the move is only a
      // move.
      await drag(from, to, 30, { modifiers: LMOD, hold: true });
      const dropped = await timeWork(async () => {
        await mouse('mouseReleased', to, LMOD);
        await Bun.sleep(1000);
      });
      console.log(`     the frames after the drop: ${frameTimes(dropped)}`);
      const after = mine(
        edgesThroughNodes(JSON.parse(await doc()), await geometry())
      );
      const at = (await geometry()).nodes.find(n => n.id === id);
      check(
        'after a drop at 2,000 nodes the moved node’s edges do not run through a node',
        after.length === 0 &&
          !!at &&
          Math.abs(at.x - (one.x + best.dx)) <= 8 &&
          Math.abs(at.y - (one.y + best.dy)) <= 8,
        `${own.length} edges; carried, ${best.through} would run through a node; ${after.slice(0, 2).join('; ')}`
      );
      await shot('16-large-drop');
      // The picture follows an undone move at once, without drawing the
      // document again, which would take a frame or more to arrive.
      const undone = await evaluate<{ ms: number; x?: number; y?: number }>(
        `(() => { const t = performance.now(); ${STORE()}.undo(); const ms = performance.now() - t; const b = ${ED()}.getGeometry().nodes.find(n => n.id === ${JSON.stringify(id)}); return { ms, x: b?.x, y: b?.y }; })()`
      );
      await settle();
      check(
        'and undo puts it back at once, without drawing the diagram again',
        undone.x === one.x && undone.y === one.y,
        `${undone.ms.toFixed(1)} ms`
      );
    } else check('a free spot to move a node of the large diagram to', false);
    // A node added beside another in the large diagram, by key: drawn by
    // the paths a diagram that large uses, with its line, in one step.
    {
      const near = one?.id ?? '';
      const nodesBefore = (JSON.parse(await doc()) as DiagramDoc).nodes.length;
      await evaluate(`${STORE()}.select([${JSON.stringify(near)}])`);
      const steps = await evaluate<number>(
        `${STORE()}.getState().history.undo.length`
      );
      const ran = await evaluate<boolean>(
        `${ED()}.perform({ type: 'command', name: 'addConnectedNode', args: { side: 'bottom' } })`
      );
      const made = await evaluate<string>(
        `${STORE()}.getState().selection[0] ?? ''`
      );
      const t0 = Date.now();
      const drawn = await until(
        `(() => { const line = ${STORE()}.getState().doc.edges.find(e => e.to === ${JSON.stringify(made)}); const g = ${ED()}.getGeometry(); return !!line && g.nodes.some(n => n.id === ${JSON.stringify(made)}) && g.edges.some(e => e.id === line.id); })()`,
        30_000
      );
      const ms = Date.now() - t0;
      const nodesAfter = (JSON.parse(await doc()) as DiagramDoc).nodes.length;
      const stepsAfter = await evaluate<number>(
        `${STORE()}.getState().history.undo.length`
      );
      check(
        'at 2,000 nodes a connected node by key is drawn with its line, in one step',
        ran &&
          drawn &&
          nodesAfter === nodesBefore + 1 &&
          stepsAfter === steps + 1,
        `${made}: ran ${ran}, drawn ${drawn} after ${ms} ms, ${nodesBefore} -> ${nodesAfter} nodes, ${steps} -> ${stepsAfter} steps`
      );
      await evaluate(`${ED()}.perform({ type: 'escape' })`);
      await evaluate(`${STORE()}.undo()`);
      await settle();
    }
  }

  // Building a flow from connection points: a click on one makes a
  // connected copy on that side with its text field open, a line dropped
  // on empty canvas offers a choice of what to make there, and a finger
  // taps a point as a mouse clicks it.
  {
    console.log('\nbuilding a flow from connection points');
    await browser.goto(`${ORIGIN}/edit.html`);
    await ready();
    const errorsBefore = errors.length;
    const FLOW_DOC: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      nodes: [{ id: 'fs', label: 'Start', x: 0, y: 0 }],
      edges: [],
    };
    const load = async () => {
      await evaluate(`${STORE()}.load(${JSON.stringify(FLOW_DOC)})`);
      await until(
        `${ED()}.getGeometry()?.nodes.length === 1 && ${ED()}.getGeometry().nodes[0].id === 'fs'`
      );
      // Start at natural size near the left of the view.
      await evaluate(`(() => {
        const r = document.querySelector('.edit-canvas svg').getBoundingClientRect();
        ${ED()}.viewport.set({ x: 120, y: r.height / 2 - 30, zoom: 1 });
      })()`);
      await settle();
    };
    await load();
    const flowDoc = async () => JSON.parse(await doc()) as DiagramDoc;
    const steps = () =>
      evaluate<number>(`${STORE()}.getState().history.undo.length`);
    const fieldFor = () =>
      evaluate<string | null>(`${ED()}.getOverlay().field?.id ?? null`);
    /** Hovers node `id`, then its connection point on `side`, and gives
     *  where that point is on screen. */
    async function pointOf(id: string, side: string): Promise<Point> {
      await mouse('mouseMoved', await centerOf(id));
      await settle();
      const p = await evaluate<Point | null>(
        `(() => { const p = ${ED()}.getOverlay().connect?.ports.find(p => p.id === ${JSON.stringify(id)} && p.port === ${JSON.stringify(side)}); return p ? { x: p.x, y: p.y } : null; })()`
      );
      if (!p) throw new Error(`no ${side} point on ${id}`);
      const at = await toScreen(p);
      await mouse('mouseMoved', at);
      await settle();
      return at;
    }
    /** Waits for the text field of a node that is new since `before`. */
    async function namedNew(before: string[]): Promise<string> {
      await until(
        `(() => { const f = ${ED()}.getOverlay().field; return !!f && !${JSON.stringify(before)}.includes(f.id); })()`,
        5000
      );
      return (await fieldFor()) ?? '';
    }

    // The ghost while the pointer is on a point.
    const start = await pointOf('fs', 'right');
    const ghost = await evaluate<{ x: number; y: number } | null>(
      `${ED()}.getOverlay().ghost?.box ?? null`
    );
    const startBox = (await geometry()).nodes[0];
    check(
      'the pointer on a connection point shows a still outline where a click puts the node',
      !!ghost &&
        !!startBox &&
        ghost.x > startBox.x + startBox.w &&
        (await evaluate<number>(
          "document.querySelectorAll('.drawsmith-ghost').length"
        )) === 1,
      JSON.stringify(ghost)
    );
    await shotBoth('flow-1-ghost');

    // Click, name, click the new node's point, name: three nodes, two
    // lines.
    const ids0 = (await flowDoc()).nodes.map(n => n.id);
    const steps0 = await steps();
    await click(start);
    const second = await namedNew(ids0);
    const d1 = await flowDoc();
    check(
      'a click on a point adds a connected copy, one undo step, with its field open',
      d1.nodes.length === 2 &&
        d1.edges.length === 1 &&
        d1.edges[0]?.from === 'fs' &&
        d1.edges[0]?.to === second &&
        d1.edges[0]?.fromPort === 'right' &&
        d1.edges[0]?.toPort === 'left' &&
        (await steps()) === steps0 + 1 &&
        (await state()).selection.join() === second,
      JSON.stringify(d1.edges)
    );
    await browser.insertText('Check stock');
    await key('Enter', 'Enter', 13, 0, { text: '\r' });
    await until(
      `${STORE()}.getState().doc.nodes.some(n => n.label === 'Check stock')`
    );
    await settle();
    const ids1 = (await flowDoc()).nodes.map(n => n.id);
    await click(await pointOf(second, 'right'));
    const third = await namedNew(ids1);
    await browser.insertText('Ship');
    await key('Enter', 'Enter', 13, 0, { text: '\r' });
    await until(
      `${STORE()}.getState().doc.nodes.some(n => n.label === 'Ship')`
    );
    await settle();
    const d2 = await flowDoc();
    const flowSteps = (await steps()) - steps0;
    check(
      'naming it and clicking its point again gives a flow of three nodes and two lines',
      d2.nodes.length === 3 &&
        d2.edges.map(e => `${e.from}>${e.to}`).join() ===
          `fs>${second},${second}>${third}` &&
        d2.nodes.find(n => n.id === third)?.label === 'Ship',
      JSON.stringify(d2.nodes.map(n => [n.id, n.label, n.x, n.y]))
    );
    await shotBoth('flow-2-three-clicks');
    // Each click and each name is a step of its own.
    await evaluate(`${STORE()}.undo()`);
    await evaluate(`${STORE()}.undo()`);
    await settle();
    const undone = await flowDoc();
    check(
      'each node with its line, and each name, is one undo step',
      flowSteps === 4 && undone.nodes.length === 2 && undone.edges.length === 1,
      `${flowSteps} steps`
    );
    await evaluate(`${STORE()}.redo()`);
    await evaluate(`${STORE()}.redo()`);
    await settle();

    // A line dropped on empty canvas: the choice, by keys.
    const ids2 = (await flowDoc()).nodes.map(n => n.id);
    const from = await pointOf(third, 'bottom');
    const drop = { x: from.x + 60, y: from.y + 220 };
    await drag(from, drop, 16);
    const asked = await until(
      "!!document.querySelector('.edit-choices')",
      3000
    );
    const held = await evaluate<boolean>(
      `!!${ED()}.getOverlay().connect?.preview && !!${ED()}.getNewNodeRequest()`
    );
    check(
      'a line dropped on empty canvas offers a choice there and stays drawn',
      asked && held
    );
    await shotBoth('flow-3-choice');
    await key('ArrowRight', 'ArrowRight', 39);
    const chosen = await evaluate<string>(
      "document.activeElement?.getAttribute('data-shape') ?? ''"
    );
    await key('Enter', 'Enter', 13, 0, { text: '\r' });
    const fourth = await namedNew(ids2);
    const d3 = await flowDoc();
    const made = d3.nodes.find(n => n.id === fourth);
    check(
      'a shape picked by keys is made at the drop point, connected',
      !!chosen &&
        made?.shape === chosen &&
        d3.edges.some(
          e => e.from === third && e.to === fourth && e.fromPort === 'bottom'
        ) &&
        !(await evaluate<boolean>("!!document.querySelector('.edit-choices')")),
      `${chosen} ${JSON.stringify(made)}`
    );
    // Escape leaves it empty and selected.
    await key('Escape', 'Escape', 27);
    check(
      'Escape in its field leaves it empty and selected',
      !(await fieldFor()) &&
        (await state()).selection.join() === fourth &&
        (await flowDoc()).nodes.find(n => n.id === fourth)?.label === undefined
    );

    // Escape at the choice makes nothing, and the canvas has the keys.
    const before = await doc();
    const again = await pointOf(third, 'right');
    await drag(again, { x: again.x + 260, y: again.y - 40 }, 16);
    const offered = await until(
      "!!document.querySelector('.edit-choices')",
      3000
    );
    await key('Escape', 'Escape', 27);
    check(
      'Escape at the choice makes nothing, the line goes and the canvas has the keys',
      offered &&
        (await doc()) === before &&
        !(await evaluate<boolean>(
          `!!document.querySelector('.edit-choices') || !!${ED()}.getOverlay().connect?.preview`
        )) &&
        (await evaluate<boolean>(
          "document.activeElement === document.querySelector('.edit-canvas svg')"
        ))
    );

    // A finger: a tap on a point of the selected node makes the copy.
    await load();
    await evaluate(`${STORE()}.select(['fs'])`);
    await settle();
    if (!browser.touch)
      console.log(
        "     fingers here are pointer events made by the page: Playwright's WebKit only taps"
      );
    const tapPoint = await evaluate<Point | null>(
      `(() => { const p = ${ED()}.getOverlay().connect?.ports.find(p => p.id === 'fs' && p.port === 'bottom'); return p ? { x: p.x, y: p.y } : null; })()`
    );
    if (tapPoint) {
      const at = await toScreen(tapPoint);
      const finger: Finger[] = [{ x: at.x, y: at.y, id: 41 }];
      if (browser.touch) {
        await browser.touch('start', finger);
        await browser.touch('end', []);
      } else {
        await evaluate(pageTouch('start', finger));
        await evaluate(pageTouch('end', []));
      }
      await settle();
    }
    const tapped = await flowDoc();
    check(
      'a tap on a connection point makes the connected copy',
      tapped.nodes.length === 2 &&
        tapped.edges[0]?.fromPort === 'bottom' &&
        (await evaluate<string>(`${ED()}.getPointerType()`)) === 'touch',
      JSON.stringify(tapped.edges)
    );

    // With the connected copy taken off the running session, as a host
    // without it has the editor: no ghost, a click makes nothing, a drag
    // from the point still draws a line. The selection, the history and
    // the view stay as they were.
    await load();
    await evaluate(
      `${STORE()}.load(${JSON.stringify({
        ...FLOW_DOC,
        nodes: [...FLOW_DOC.nodes, { id: 'ft', label: 'Target', x: 0, y: 220 }],
      })})`
    );
    await until(`${ED()}.getGeometry()?.nodes.length === 2`);
    await settle();
    await evaluate(`${STORE()}.select(['ft'])`);
    const viewOn = await evaluate<string>(
      `JSON.stringify(${ED()}.viewport.get())`
    );
    await evaluate(`${ED()}.setDefinitions({ extensions: [] })`);
    await settle();
    const kept =
      (await state()).selection.join() === 'ft' &&
      (await evaluate<string>(`JSON.stringify(${ED()}.viewport.get())`)) ===
        viewOn;
    const off = await pointOf('fs', 'right');
    const offGhost = await evaluate<boolean>(
      `${ED()}.getOverlay().ghost === null && document.querySelectorAll('.drawsmith-ghost').length === 0 && !!${ED()}.getOverlay().connect?.ports.some(p => p.hovered)`
    );
    const offBefore = await doc();
    const offSteps = await steps();
    await click(off);
    await settle();
    const clickedOff =
      (await doc()) === offBefore && (await steps()) === offSteps;
    const target = await centerOf('ft');
    await drag(await pointOf('fs', 'bottom'), target, 16);
    await until(`${STORE()}.getState().doc.edges.length === 1`, 3000);
    const lined = await flowDoc();
    check(
      'without the connected copy, the point is drawn larger under the pointer with no ghost, a click makes nothing and a drag still draws a line',
      kept &&
        offGhost &&
        clickedOff &&
        lined.nodes.length === 2 &&
        lined.edges[0]?.from === 'fs' &&
        lined.edges[0]?.to === 'ft' &&
        lined.edges[0]?.fromPort === 'bottom',
      JSON.stringify({ kept, offGhost, clickedOff, edges: lined.edges })
    );
    await shotBoth('flow-4-without-copy');
    check(
      'no console errors while building a flow',
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
    );
  }

  // A line's end slid along its node's side: the drop holds and undo
  // gives it back, the middle mark gives the place back, each end's handle
  // shows how it is held, and a finger slides one too.
  {
    console.log("\na line's end slid along its side");
    await browser.goto(`${ORIGIN}/edit.html`);
    await ready();
    const errorsBefore = errors.length;
    const SLIDE_DOC: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      nodes: [
        { id: 'sa', label: 'Alpha', x: 0, y: 0, w: 160, h: 100 },
        { id: 'sb', label: 'Beta', x: 420, y: 30, w: 160, h: 100 },
        { id: 'sc', label: 'Gamma', x: 0, y: 260, w: 160, h: 100 },
      ],
      edges: [
        { id: 'sab', from: 'sa', to: 'sb' },
        { id: 'sac', from: 'sa', to: 'sc', fromPort: 'bottom' },
        { id: 'scb', from: 'sc', to: 'sb', fromPort: 'right', fromAt: 0.3 },
      ],
    };
    await evaluate(`${STORE()}.load(${JSON.stringify(SLIDE_DOC)})`);
    await until(`${ED()}.getGeometry()?.edges.length === 3`);
    await evaluate(`${ED()}.viewport.set({ x: 200, y: 160, zoom: 1 })`);
    await settle();
    const edgeOf = async (id: string): Promise<DiagramEdge | undefined> =>
      (JSON.parse(await doc()) as DiagramDoc).edges.find(e => e.id === id);
    const boxOf = async (id: string): Promise<Rect> => {
      const b = (await geometry()).nodes.find(n => n.id === id);
      if (!b) throw new Error(`no node ${id}`);
      return b;
    };
    const fromEnd = async (id: string): Promise<Point> => {
      const p = (await geometry()).edges.find(e => e.id === id)?.points[0];
      if (!p) throw new Error(`no route for ${id}`);
      return p;
    };
    const settings = () =>
      evaluate<string[]>(
        "[...document.querySelectorAll('.drawsmith-connect rect[data-drawsmith-end]')].map(r => r.dataset.drawsmithEnd + ':' + r.dataset.drawsmithEndSetting)"
      );

    // The three ways an end is held, drawn on the handles.
    const drawn: string[] = [];
    for (const id of ['sab', 'sac', 'scb']) {
      await evaluate(`${STORE()}.select([${JSON.stringify(id)}])`);
      await settle();
      drawn.push(...(await settings()));
    }
    check(
      "each end's handle shows whether it is automatic, on a side or fixed",
      drawn.join() ===
        'from:automatic,to:automatic,from:side,to:automatic,from:fixed,to:automatic' &&
        (await evaluate<number>(
          "document.querySelectorAll('.drawsmith-connect .drawsmith-end-tick').length"
        )) === 1,
      drawn.join()
    );
    await evaluate(`${STORE()}.select(['sac'])`);
    await settle();
    await shotPair('end-states-side');
    await evaluate(`${STORE()}.select(['scb'])`);
    await settle();
    await shotPair('end-states-fixed');

    // Slid along its side: ticks while sliding, the drop holds, undo.
    const before = await doc();
    await evaluate(`${STORE()}.select(['sab'])`);
    await settle();
    await shotPair('end-states-automatic');
    const a = await boxOf('sa');
    const from = await toScreen(await fromEnd('sab'));
    const along = await toScreen({ x: a.x + a.w, y: a.y + 0.2 * a.h });
    await drag(from, along, 10, { hold: true });
    await settle();
    const sliding = await evaluate<{
      side: string | null;
      ticks: number;
      drawnTicks: number;
    }>(
      `(() => { const s = ${ED()}.getOverlay().connect?.slide; return { side: s?.side ?? null, ticks: s?.ticks.length ?? 0, drawnTicks: document.querySelectorAll('[data-drawsmith-slide-tick]').length }; })()`
    );
    await shotPair('end-slide-ticks');
    await mouse('mouseReleased', along);
    await settle();
    const slid = await edgeOf('sab');
    check(
      'an end slid along its side shows the marks while sliding, and the drop holds that side and place',
      sliding.side === 'right' &&
        sliding.ticks === 2 &&
        sliding.drawnTicks === 2 &&
        slid?.fromPort === 'right' &&
        Math.abs((slid.fromAt ?? -1) - 0.2) < 0.02,
      JSON.stringify({ sliding, slid })
    );
    await until(
      `(() => { const p = ${ED()}.getGeometry().edges.find(e => e.id === 'sab')?.points[0]; return !!p && Math.abs(p.y - ${a.y + 0.2 * a.h}) < 1; })()`
    );
    const shown = await fromEnd('sab');
    check(
      'and the line is drawn from that place',
      Math.abs(shown.x - (a.x + a.w)) < 1 &&
        Math.abs(shown.y - (a.y + 0.2 * a.h)) < 1,
      JSON.stringify(shown)
    );
    await evaluate(`${STORE()}.undo()`);
    await settle();
    check('and undo gives it back', (await doc()) === before);

    // Onto the middle mark: the place goes, the side stays.
    await evaluate(`${STORE()}.select(['scb'])`);
    await settle();
    const c = await boxOf('sc');
    const cFrom = await toScreen(await fromEnd('scb'));
    await drag(
      cFrom,
      await toScreen({ x: c.x + c.w, y: c.y + c.h / 2 + 4 }),
      10
    );
    const middle = await edgeOf('scb');
    check(
      'an end dropped on the middle mark gives its place back and keeps its side',
      middle?.fromPort === 'right' && middle.fromAt === undefined,
      JSON.stringify(middle)
    );

    // Hovering an end names how it is held.
    await evaluate(`${STORE()}.undo()`);
    await evaluate(`${STORE()}.select(['scb'])`);
    await settle();
    await mouse('mouseMoved', await toScreen(await fromEnd('scb')));
    await until(`${ED()}.getOverlay().hint !== null`, 2000);
    const hint = await evaluate<string>(
      "document.querySelector('.drawsmith-hint')?.textContent ?? ''"
    );
    check(
      'hovering an end handle names it with its way back',
      hint.startsWith('Fixed at 30% of the right side'),
      hint
    );
    await shotPair('end-hint');
    await mouse('mouseMoved', { x: 5, y: 5 });
    await settle();

    // A finger slides an end.
    let touchId = 600;
    const touch = async (
      type: 'start' | 'move' | 'end',
      points: Point[]
    ): Promise<void> => {
      const fingers: Finger[] = points.map(p => ({
        x: p.x,
        y: p.y,
        id: touchId,
      }));
      if (browser.touch) await browser.touch(type, fingers);
      else await evaluate(pageTouch(type, fingers));
    };
    await evaluate(`${STORE()}.select(['sab'])`);
    await settle();
    const fFrom = await toScreen(await fromEnd('sab'));
    // Clear of the marks: the middle, and the straight place, which is
    // within the common stretch of the two facing sides.
    const fTo = await toScreen({ x: a.x + a.w, y: a.y + 0.9 * a.h });
    touchId += 2;
    await touch('start', [fFrom]);
    for (let i = 1; i <= 12; i++) {
      await touch('move', [
        {
          x: fFrom.x + ((fTo.x - fFrom.x) * i) / 12,
          y: fFrom.y + ((fTo.y - fFrom.y) * i) / 12,
        },
      ]);
      await Bun.sleep(16);
    }
    await touch('end', []);
    await settle();
    const byFinger = await edgeOf('sab');
    check(
      'a finger slides an end along its side',
      byFinger?.fromPort === 'right' &&
        Math.abs((byFinger.fromAt ?? -1) - 0.9) < 0.02,
      JSON.stringify(byFinger)
    );
    // On shapes that are not boxes the end slides along the drawn
    // outline: a diamond's slanted edges and a circle's curve.
    const SHAPED_DOC: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      nodes: [
        {
          id: 'dd',
          label: 'Diamond',
          shape: 'diamond',
          x: 0,
          y: 0,
          w: 200,
          h: 100,
        },
        {
          id: 'dc',
          label: 'Circle',
          shape: 'circle',
          x: 0,
          y: 260,
          w: 110,
          h: 110,
        },
        { id: 'dz', label: 'Zeta', x: 460, y: 140, w: 140, h: 80 },
      ],
      edges: [
        { id: 'ddz', from: 'dd', to: 'dz' },
        { id: 'dcz', from: 'dc', to: 'dz' },
        { id: 'dds', from: 'dz', to: 'dd', toPort: 'bottom' },
        { id: 'ddf', from: 'dz', to: 'dd', toPort: 'top', toAt: 0.3 },
      ],
    };
    await evaluate(`${STORE()}.load(${JSON.stringify(SHAPED_DOC)})`);
    await until(`${ED()}.getGeometry()?.edges.length === 4`);
    await evaluate(`${ED()}.viewport.set({ x: 240, y: 160, zoom: 1.4 })`);
    await settle();
    // The three states on a diamond.
    for (const [id, name] of [
      ['ddz', 'automatic'],
      ['dds', 'side'],
      ['ddf', 'fixed'],
    ] as const) {
      await evaluate(`${STORE()}.select([${JSON.stringify(id)}])`);
      await settle();
      await shotPair(`end-states-diamond-${name}`);
    }
    const handleNow = () =>
      evaluate<{ x: number; y: number; side: string | null } | null>(
        `(() => { const c = ${ED()}.getOverlay().connect; const h = c?.ends[0]; return h ? { x: h.x, y: h.y, side: c.slide?.side ?? null } : null; })()`
      );
    // Along the diamond's upper right edge, where y = (x - 100) / 2.
    await evaluate(`${STORE()}.select(['ddz'])`);
    await settle();
    const dStart = await toScreen(await fromEnd('ddz'));
    const dPath = (t: number): Point => {
      const x = 196 - t * 60;
      return { x: x + 2, y: (x - 100) / 2 - 3 };
    };
    const onEdge: boolean[] = [];
    const dScreen: Point[] = [];
    for (let i = 0; i <= 10; i++) dScreen.push(await toScreen(dPath(i / 10)));
    await mouse('mouseMoved', dStart);
    await mouse('mousePressed', dStart);
    for (const p of dScreen) {
      await mouse('mouseMoved', p, 0, true);
      await Bun.sleep(16);
      await settle();
      const h = await handleNow();
      onEdge.push(
        !!h && h.side === 'top' && Math.abs(h.y - (h.x - 100) / 2) < 1
      );
    }
    await shotPair('end-slide-diamond');
    await mouse('mouseReleased', dScreen.at(-1) as Point);
    await settle();
    const dSlid = await edgeOf('ddz');
    check(
      "an end slides along a diamond's slanted edge, the handle on the edge all the way, and the drop holds",
      onEdge.every(Boolean) &&
        dSlid?.fromPort === 'top' &&
        Math.abs((dSlid.fromAt ?? -1) - 0.69) < 0.03,
      JSON.stringify({ onEdge, dSlid })
    );
    // Round the circle.
    await evaluate(`${STORE()}.select(['dcz'])`);
    await settle();
    const cStart = await toScreen(await fromEnd('dcz'));
    const cScreen: Point[] = [];
    for (let a = -0.2; a <= 1.25; a += 0.15)
      cScreen.push(
        await toScreen({ x: 55 + 58 * Math.cos(a), y: 315 + 58 * Math.sin(a) })
      );
    const onCircle: boolean[] = [];
    await mouse('mouseMoved', cStart);
    await mouse('mousePressed', cStart);
    for (const p of cScreen) {
      await mouse('mouseMoved', p, 0, true);
      await Bun.sleep(16);
      await settle();
      const h = await handleNow();
      onCircle.push(
        !!h && Math.abs(Math.hypot(h.x - 55, h.y - 315) - 55) < 1.5
      );
    }
    await shotPair('end-slide-circle');
    await mouse('mouseReleased', cScreen.at(-1) as Point);
    await settle();
    const cSlid = await edgeOf('dcz');
    check(
      'an end slides round a circle with its handle on it, and the drop holds',
      onCircle.every(Boolean) &&
        cSlid?.fromPort === 'bottom' &&
        cSlid.fromAt !== undefined,
      JSON.stringify({ onCircle, cSlid })
    );
    check(
      "no console errors while sliding a line's end",
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
    );
  }

  // Editing by touch.
  {
    console.log('\nediting by touch');
    await browser.goto(`${ORIGIN}/edit.html`);
    await ready();
    const errorsBefore = errors.length;
    const TOUCH_DOC: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      nodes: [
        { id: 'ta', label: 'Alpha', x: 0, y: 0 },
        { id: 'tb', label: 'Beta', x: 320, y: 0 },
        { id: 'tc', label: 'Gamma', x: 0, y: 220 },
        { id: 'td', label: 'Delta', x: 320, y: 220 },
      ],
      edges: [{ id: 'tab', from: 'ta', to: 'tb' }],
    };
    await evaluate(`${STORE()}.load(${JSON.stringify(TOUCH_DOC)})`);
    await until(`${ED()}.getGeometry()?.nodes.length === 4`);
    await evaluate(`${ED()}.viewport.set({ x: 300, y: 250, zoom: 1 })`);
    await settle();
    if (!browser.touch)
      console.log(
        "     fingers here are pointer events made by the page: Playwright's WebKit only taps"
      );
    let touchId = 0;
    /** Fingers down, moved or lifted: the points still down, in client
     *  pixels; none lifts them all. */
    const touch = async (
      type: 'touchStart' | 'touchMove' | 'touchEnd',
      points: Point[]
    ) => {
      const fingers: Finger[] = points.map((p, i) => ({
        x: p.x,
        y: p.y,
        id: touchId + i,
      }));
      const kind = (
        { touchStart: 'start', touchMove: 'move', touchEnd: 'end' } as const
      )[type];
      if (browser.touch) await browser.touch(kind, fingers);
      else await evaluate(pageTouch(kind, fingers));
    };
    async function touchTap(at: Point): Promise<void> {
      touchId += 2;
      await touch('touchStart', [at]);
      await touch('touchEnd', []);
      await settle();
    }
    /** One finger from `from` to `to`, after resting `rest` ms. */
    async function touchDrag(
      from: Point,
      to: Point,
      { steps = 12, rest = 0 } = {}
    ): Promise<void> {
      touchId += 2;
      await touch('touchStart', [from]);
      if (rest) await Bun.sleep(rest);
      for (let i = 1; i <= steps; i++) {
        await touch('touchMove', [
          {
            x: from.x + ((to.x - from.x) * i) / steps,
            y: from.y + ((to.y - from.y) * i) / steps,
          },
        ]);
        await Bun.sleep(16);
      }
      await touch('touchEnd', []);
      await settle();
    }
    const view = () =>
      evaluate<{ x: number; y: number; zoom: number }>(
        `(() => { const v = ${ED()}.viewport.get(); return { x: v.x, y: v.y, zoom: v.zoom }; })()`
      );
    const nodeAt = (id: string) =>
      evaluate<{ x: number; y: number }>(
        `(() => { const n = ${STORE()}.getState().doc.nodes.find(n => n.id === '${id}'); return { x: n.x, y: n.y }; })()`
      );
    const widthOf = async (id: string) =>
      (await geometry()).nodes.find(n => n.id === id)?.w ?? 0;
    /** Nothing pressed or drawn by a gesture, no store gesture open. */
    const atRest = async () =>
      !(await state()).gesture &&
      (await evaluate<boolean>(
        `(() => { const o = ${ED()}.getOverlay(); return o.marquee === null && !o.connect?.preview && o.ghost === null && o.guides.length === 0; })()`
      ));
    const rests: string[] = [];
    async function rested(name: string): Promise<void> {
      if (!(await atRest())) rests.push(name);
    }

    // A tap selects.
    await touchTap(await centerOf('ta'));
    check(
      'a tap selects the node under the finger',
      (await state()).selection.join() === 'ta' &&
        (await evaluate<string>(`${ED()}.getPointerType()`)) === 'touch'
    );
    await rested('tap');

    // One finger on a node drags it, and one undo puts it back.
    const ta0 = await nodeAt('ta');
    const a = await centerOf('ta');
    await touchDrag(a, { x: a.x + 40, y: a.y + 90 });
    const ta1 = await nodeAt('ta');
    check(
      'one finger drags a node',
      ta1.x === ta0.x + 40 && ta1.y === ta0.y + 90,
      JSON.stringify({ ta0, ta1 })
    );
    await shot('40-touch-drag');
    await evaluate(`${STORE()}.undo()`);
    await settle();
    const ta2 = await nodeAt('ta');
    check(
      'and one undo puts it back',
      ta2.x === ta0.x && ta2.y === ta0.y,
      JSON.stringify(ta2)
    );
    await rested('drag');

    // One finger on empty canvas pans and selects nothing.
    await evaluate(`${STORE()}.clearSelection()`);
    const v0 = await view();
    const open = await toScreen({ x: 160, y: 380 });
    await touchDrag(open, { x: open.x + 70, y: open.y - 50 });
    const v1 = await view();
    check(
      'one finger on empty canvas pans the view and selects nothing',
      Math.abs(v1.x - v0.x - 70) <= 1 &&
        Math.abs(v1.y - v0.y + 50) <= 1 &&
        v1.zoom === v0.zoom &&
        (await state()).selection.length === 0 &&
        (await evaluate<boolean>(
          "!document.querySelector('.drawsmith-marquee')"
        )),
      JSON.stringify({ v0, v1 })
    );
    await rested('pan');

    // Two fingers zoom about their middle.
    const mid = await toScreen({ x: 160, y: 120 });
    const under = await evaluate<Point>(
      `(() => { const p = ${ED()}.viewport.toCanvas(${mid.x}, ${mid.y}); return { x: p.x, y: p.y }; })()`
    );
    touchId += 2;
    await touch('touchStart', [
      { x: mid.x - 60, y: mid.y },
      { x: mid.x + 60, y: mid.y },
    ]);
    for (let i = 1; i <= 10; i++) {
      await touch('touchMove', [
        { x: mid.x - 60 - 6 * i, y: mid.y },
        { x: mid.x + 60 + 6 * i, y: mid.y },
      ]);
      await Bun.sleep(16);
    }
    await touch('touchEnd', []);
    await settle();
    const v2 = await view();
    const still = await evaluate<Point>(
      `(() => { const p = ${ED()}.viewport.toClient(${under.x}, ${under.y}); return { x: p.x, y: p.y }; })()`
    );
    check(
      'two fingers zoom about the point between them',
      v2.zoom > v1.zoom * 1.4 &&
        Math.abs(still.x - mid.x) <= 2 &&
        Math.abs(still.y - mid.y) <= 2,
      `zoom ${v1.zoom.toFixed(2)} -> ${v2.zoom.toFixed(2)}, middle moved ${(still.x - mid.x).toFixed(1)}, ${(still.y - mid.y).toFixed(1)}`
    );
    await shot('41-touch-pinch');
    await rested('pinch');
    await evaluate(`${ED()}.viewport.set({ x: 300, y: 250, zoom: 1 })`);
    await settle();

    // A long press on a node asks for the menu, selecting the node.
    const b = await centerOf('tb');
    touchId += 2;
    await touch('touchStart', [b]);
    await Bun.sleep(700);
    const asked = await evaluate<{
      input: string;
      selection: string[];
    } | null>(
      `(() => { const m = ${ED()}.getContextMenu(); return m && { input: m.input, selection: [...m.selection] }; })()`
    );
    const marked = await evaluate<boolean>(
      `${ED()}.getOverlay().hold !== null && !!document.querySelector('.drawsmith-hold')`
    );
    await shot('42-touch-long-press');
    await touch('touchEnd', []);
    await settle();
    check(
      'a long press on a node asks for the menu as touch, with the node selected',
      asked?.input === 'touch' &&
        asked.selection.join() === 'tb' &&
        (await state()).selection.join() === 'tb' &&
        marked,
      JSON.stringify({ asked, marked })
    );
    if (browser.touch)
      check(
        'the browser shows no menu or selection of its own',
        (await evaluate<string>('String(window.getSelection())')) === ''
      );
    else
      checks.notDriven(
        'the browser shows no menu or selection of its own',
        'with fingers made by the page the browser has no long press of its own'
      );
    await shot('43-touch-menu');
    await evaluate(`${ED()}.closeContextMenu()`);
    await rested('long press');

    // A long press on empty canvas, then a drag, selects by rectangle.
    const r0 = await toScreen({ x: -30, y: -30 });
    const g = await geometry();
    const tbBox = g.nodes.find(n => n.id === 'tb');
    const r1 = await toScreen({
      x: (tbBox?.x ?? 0) + (tbBox?.w ?? 0) + 30,
      y: (tbBox?.y ?? 0) + (tbBox?.h ?? 0) + 30,
    });
    const v3 = await view();
    touchId += 2;
    await touch('touchStart', [r0]);
    await Bun.sleep(700);
    for (let i = 1; i <= 12; i++) {
      await touch('touchMove', [
        {
          x: r0.x + ((r1.x - r0.x) * i) / 12,
          y: r0.y + ((r1.y - r0.y) * i) / 12,
        },
      ]);
      await Bun.sleep(16);
    }
    const drawn = await evaluate<boolean>(
      "!!document.querySelector('.drawsmith-marquee')"
    );
    await shot('44-touch-marquee');
    await touch('touchEnd', []);
    await settle();
    const boxed = (await state()).selection.slice().sort();
    const v4 = await view();
    check(
      'a long press on empty canvas, then a drag, selects by rectangle',
      drawn && boxed.join() === 'ta,tab,tb' && v4.x === v3.x && v4.y === v3.y,
      JSON.stringify(boxed)
    );
    await rested('rectangle');

    // A drag from a connection point of the one selected node connects.
    await evaluate(`${STORE()}.select(['tc'])`);
    await settle();
    const port = await evaluate<{ x: number; y: number } | null>(
      `(() => { const p = ${ED()}.getOverlay().connect?.ports.find(p => p.id === 'tc' && p.port === 'right'); return p ? { x: p.x, y: p.y } : null; })()`
    );
    await shot('45-touch-ports');
    const edges0 = (JSON.parse(await doc()) as DiagramDoc).edges.length;
    if (port) {
      const p = await toScreen(port);
      await touchDrag({ x: p.x + 6, y: p.y - 6 }, await centerOf('td'), {
        steps: 16,
      });
    }
    const made = (JSON.parse(await doc()) as DiagramDoc).edges;
    check(
      "a drag from the selected node's connection point to another node connects them",
      !!port &&
        made.length === edges0 + 1 &&
        made.at(-1)?.from === 'tc' &&
        made.at(-1)?.to === 'td',
      JSON.stringify(made.at(-1))
    );
    await until(`${ED()}.getGeometry()?.edges.length === ${edges0 + 1}`, 5000);
    await rested('connect');

    // A resize handle is found 20 pixels off its middle by a finger, not
    // by a mouse.
    await evaluate(`${STORE()}.select(['ta'])`);
    await settle();
    const handle = await evaluate<{ x: number; y: number } | null>(
      `(() => { const h = ${ED()}.getOverlay().handles.find(h => h.handle === 'se'); return h ? { x: h.x, y: h.y } : null; })()`
    );
    const hs = handle ? await toScreen(handle) : { x: 0, y: 0 };
    const off = { x: hs.x + 20, y: hs.y };
    const w0 = await widthOf('ta');
    const undoable = (await state()).canUndo;
    await drag(off, { x: off.x + 50, y: off.y + 20 }, 8);
    const byMouse = await widthOf('ta');
    const mouseKept = byMouse === w0 && (await state()).canUndo === undoable;
    await evaluate(`${STORE()}.select(['ta'])`);
    await settle();
    await shot('46-touch-handles');
    await touchDrag(off, { x: off.x + 50, y: off.y + 20 });
    const byTouch = await widthOf('ta');
    check(
      'a resize handle is hit 20 pixels off its middle by a finger and not by a mouse',
      !!handle && mouseKept && byTouch >= w0 + 40,
      `width ${w0}, by mouse ${byMouse}, by finger ${byTouch}`
    );
    await evaluate(`${STORE()}.undo()`);
    await settle();
    await rested('resize');

    // A double tap opens the text field.
    await evaluate(`${STORE()}.clearSelection()`);
    const d = await centerOf('td');
    await touchTap(d);
    await Bun.sleep(60);
    await touchTap(d);
    const field = await until(
      "document.activeElement?.classList.contains('drawsmith-text-field') === true",
      3000
    );
    await shot('47-touch-text');
    check(
      'a double tap on a node opens its text field',
      field &&
        (await evaluate<string | null>(
          `${ED()}.getOverlay().field?.id ?? null`
        )) === 'td'
    );
    await key('Escape', 'Escape', 27);
    await rested('double tap');

    check(
      'after every touch sequence the session is at rest',
      rests.length === 0,
      rests.join(', ')
    );
    check(
      'no console errors while editing by touch',
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
    );
    await browser.stopTouch?.();
  }

  // Routes stay where they are. An edit changes only the routes it has
  // to: those of edges attached to what moved, was resized or was
  // reconnected, new edges, and edges whose old route would now run
  // through or too close to a box that moved, grew or appeared. Every
  // other edge keeps its points and its label's place, and undo gives back
  // the picture from before point for point.
  console.log('\nroutes stay where they are');
  {
    await browser.goto(`${ORIGIN}/edit.html`);
    check('the architecture sample is drawn to keep routes', await ready());
    await evaluate('document.fonts.ready.then(() => true)');
    await settle();
    await Bun.sleep(300);
    type EdgeAt = Geometry['edges'][number];
    type Pic = { geometry: Geometry; doc: DiagramDoc };
    /** The router's clearance round a box. */
    const CLEAR = 12;
    const MODK = (await evaluate<boolean>(
      '/Mac|iPhone|iPad/.test(navigator.platform)'
    ))
      ? 4
      : CTRL;
    const now = async (): Promise<Pic> => {
      await settle();
      return {
        geometry: await geometry(),
        doc: JSON.parse(await doc()) as DiagramDoc,
      };
    };
    const drawnAs = (p: EdgeAt | undefined): string =>
      p ? JSON.stringify([p.points, p.label ?? null]) : '';
    const sameRect = (a?: Rect, b?: Rect) =>
      !!a && !!b && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
    /** Edges drawn in `b` whose points or label differ from `a`'s. */
    const changedIn = (a: Pic, b: Pic): string[] =>
      b.geometry.edges
        .filter(
          p => drawnAs(p) !== drawnAs(a.geometry.edges.find(q => q.id === p.id))
        )
        .map(p => p.id);
    /** Whether a polyline comes closer than `by` to a box. */
    const near = (pts: Point[], r: Rect, by: number) =>
      pts.some((p, i) => {
        const q = pts[i + 1];
        if (!q) return false;
        return (
          Math.max(p.x, q.x) > r.x - by &&
          Math.min(p.x, q.x) < r.x + r.w + by &&
          Math.max(p.y, q.y) > r.y - by &&
          Math.min(p.y, q.y) < r.y + r.h + by
        );
      });
    /** The edges the rule lets change between `a` and `b`. */
    const allowedIn = (a: Pic, b: Pic, bent: string[] = []): Set<string> => {
      const out = new Set(bent);
      const boxA = (id: string) =>
        a.geometry.nodes.find(n => n.id === id) ??
        a.geometry.groups.find(g => g.id === id);
      const boxB = (id: string) =>
        b.geometry.nodes.find(n => n.id === id) ??
        b.geometry.groups.find(g => g.id === id);
      const grown = b.geometry.nodes.filter(n => !sameRect(n, boxA(n.id)));
      for (const p of b.geometry.edges) {
        const was = a.geometry.edges.find(q => q.id === p.id);
        const e = b.doc.edges.find(x => x.id === p.id);
        const o = a.doc.edges.find(x => x.id === p.id);
        if (!was || !e || !o) {
          out.add(p.id);
          continue;
        }
        const ends = [e.from, e.to];
        if (
          e.from !== o.from ||
          e.to !== o.to ||
          e.fromPort !== o.fromPort ||
          e.toPort !== o.toPort ||
          JSON.stringify(e.waypoints) !== JSON.stringify(o.waypoints) ||
          ends.some(id => !sameRect(boxA(id), boxB(id))) ||
          grown.some(
            n => !ends.includes(n.id) && near(was.points, n, CLEAR - 0.5)
          )
        )
          out.add(p.id);
      }
      return out;
    };
    /** How far the middle of an edge's label is from its line. */
    const offLine = (p: EdgeAt): number => {
      const l = p.label;
      if (!l) return 0;
      const c = { x: l.x + l.w / 2, y: l.y + l.h / 2 };
      let best = Number.POSITIVE_INFINITY;
      p.points.forEach((s, i) => {
        const t = p.points[i + 1];
        if (!t) return;
        const dx = t.x - s.x;
        const dy = t.y - s.y;
        const len = dx * dx + dy * dy;
        const k =
          len === 0
            ? 0
            : Math.max(
                0,
                Math.min(1, ((c.x - s.x) * dx + (c.y - s.y) * dy) / len)
              );
        best = Math.min(
          best,
          Math.hypot(c.x - (s.x + k * dx), c.y - (s.y + k * dy))
        );
      });
      return best;
    };
    const offLabels = (g: Geometry) =>
      g.edges
        .filter(p => offLine(p) > 1)
        .map(p => `${p.id} ${offLine(p).toFixed(1)} off`);
    /** Pairs of edges that run along the same stretch. */
    const shared = (g: Geometry): string[] => {
      const out: string[] = [];
      const segs = g.edges.flatMap(p =>
        p.points.slice(1).map((q, i) => ({
          id: p.id,
          a: p.points[i] as Point,
          b: q,
        }))
      );
      for (const s of segs)
        for (const t of segs) {
          if (s.id >= t.id) continue;
          // On one line, as rounding leaves it, the rule the router's
          // own checks hold.
          const h =
            s.a.y === s.b.y &&
            t.a.y === t.b.y &&
            Math.abs(s.a.y - t.a.y) <= 0.02;
          const v =
            s.a.x === s.b.x &&
            t.a.x === t.b.x &&
            Math.abs(s.a.x - t.a.x) <= 0.02;
          if (!h && !v) continue;
          const lo = (u: typeof s) =>
            h ? Math.min(u.a.x, u.b.x) : Math.min(u.a.y, u.b.y);
          const hi = (u: typeof s) =>
            h ? Math.max(u.a.x, u.b.x) : Math.max(u.a.y, u.b.y);
          if (Math.min(hi(s), hi(t)) - Math.max(lo(s), lo(t)) > 1)
            out.push(`${s.id}/${t.id}`);
        }
      return [...new Set(out)];
    };
    const sharedAtStart = shared((await now()).geometry);
    const offAtStart = new Set(
      offLabels((await now()).geometry).map(x => x.split(' ')[0])
    );
    /** Holds the rule for one step and prints its counts. */
    const holdRule = (step: string, a: Pic, b: Pic, bent: string[] = []) => {
      const changed = changedIn(a, b);
      const allowed = allowedIn(a, b, bent);
      const wrong = changed.filter(id => !allowed.has(id));
      console.log(
        `     ${step}: ${changed.length} routes changed, ${allowed.size} allowed to (${changed.join(', ') || 'none'})`
      );
      check(
        `${step}: only the routes it has to change`,
        wrong.length === 0,
        wrong.join(', ')
      );
      // A label the first layout set beside its line, for want of room on
      // it, may stay there; no edit moves another off its line.
      const off = offLabels(b.geometry).filter(
        x => !offAtStart.has(x.split(' ')[0] as string)
      );
      check(
        `${step}: every label is on its line`,
        off.length === 0,
        off.join('; ')
      );
      const sharing = shared(b.geometry).filter(
        s => !sharedAtStart.includes(s)
      );
      check(
        `${step}: no two edges run along one stretch`,
        sharing.length === 0,
        sharing.join(', ')
      );
    };
    const samePicture = (a: Pic, b: Pic): string[] => {
      const out: string[] = [];
      for (const p of a.geometry.edges)
        if (drawnAs(p) !== drawnAs(b.geometry.edges.find(q => q.id === p.id)))
          out.push(p.id);
      for (const p of b.geometry.edges)
        if (!a.geometry.edges.some(q => q.id === p.id)) out.push(p.id);
      return out;
    };
    const focusCanvas = () =>
      evaluate("document.querySelector('.edit-canvas svg').focus()");
    /** A node and a move for it, in canvas units, to a spot 40 units
     *  clear of every other node, where the moved box comes near no edge
     *  (`cross` false) or near edges not its own (`cross` true). */
    const findMove = (
      g: Geometry,
      d: DiagramDoc,
      cross: boolean
    ): { id: string; dx: number; dy: number; crossed: string[] } | null => {
      let best: {
        id: string;
        dx: number;
        dy: number;
        crossed: string[];
      } | null = null;
      for (const n of g.nodes)
        for (const r of [60, 90, 120, 160, 200, 260])
          for (let k = 0; k < 16; k++) {
            const dx = Math.round(r * Math.cos((k * Math.PI) / 8));
            const dy = Math.round(r * Math.sin((k * Math.PI) / 8));
            const box = { x: n.x + dx, y: n.y + dy, w: n.w, h: n.h };
            if (
              g.nodes.some(
                m =>
                  m.id !== n.id &&
                  box.x < m.x + m.w + 40 &&
                  m.x < box.x + box.w + 40 &&
                  box.y < m.y + m.h + 40 &&
                  m.y < box.y + box.h + 40
              )
            )
              continue;
            const own = d.edges
              .filter(e => e.from === n.id || e.to === n.id)
              .map(e => e.id);
            const crossed = g.edges
              .filter(p => !own.includes(p.id) && near(p.points, box, 30))
              .map(p => p.id);
            if (cross ? crossed.length === 0 : crossed.length > 0) continue;
            if (
              !best ||
              (cross
                ? crossed.length > best.crossed.length
                : r < Math.hypot(best.dx, best.dy))
            )
              best = { id: n.id, dx, dy, crossed };
          }
      return best;
    };
    const dragBy = async (id: string, dx: number, dy: number) => {
      const from = await centerOf(id);
      const zoom = await evaluate<number>(`${ED()}.viewport.get().zoom`);
      return { from, to: { x: from.x + dx * zoom, y: from.y + dy * zoom } };
    };
    const pics: { step: string; pic: Pic }[] = [];
    const start = await now();
    pics.push({ step: 'the first picture', pic: start });
    console.log(
      `     ${start.geometry.edges.length} edges; labels off their line at first: ${offLabels(start.geometry).join('; ') || 'none'}`
    );
    await shot('routes-1-before');

    // A nudge of one unit.
    const nudged = start.geometry.nodes.find(n => n.id === 'RD')
      ? 'RD'
      : (start.geometry.nodes[0]?.id ?? '');
    await evaluate(`${STORE()}.select([${JSON.stringify(nudged)}])`);
    await focusCanvas();
    await key('ArrowRight', 'ArrowRight', 39);
    await Bun.sleep(900);
    const afterNudge = await now();
    holdRule('a nudge of one unit', start, afterNudge);
    pics.push({ step: 'the nudge', pic: afterNudge });

    // A drag to a free spot.
    const free = findMove(afterNudge.geometry, afterNudge.doc, false);
    check('a free spot to drag a node to', !!free);
    if (free) {
      const { from, to } = await dragBy(free.id, free.dx, free.dy);
      await drag(from, to, 12, { modifiers: MODK });
      await Bun.sleep(300);
      const afterFree = await now();
      holdRule(`a drag of ${free.id} to a free spot`, afterNudge, afterFree);
      pics.push({ step: 'the drag to a free spot', pic: afterFree });
    }

    // A drag across edges, resting a second before the drop.
    const before = pics.at(-1)?.pic as Pic;
    const across = findMove(before.geometry, before.doc, true);
    check('a spot across some edges to drag a node to', !!across);
    if (across) {
      const { from, to } = await dragBy(across.id, across.dx, across.dy);
      await drag(from, to, 12, { modifiers: MODK, hold: true });
      await Bun.sleep(1000);
      const resting = await now();
      await mouse('mouseReleased', to, MODK);
      await Bun.sleep(300);
      const afterAcross = await now();
      const jumped = samePicture(resting, afterAcross);
      console.log(
        `     resting a second over ${across.crossed.join(', ')} and letting go: ${jumped.length} routes changed on release`
      );
      check(
        'the routes shown while the drag rests are the routes kept on release',
        jumped.length === 0,
        jumped.join(', ')
      );
      holdRule(`a drag of ${across.id} across edges`, before, afterAcross);
      const through = edgesThroughNodes(afterAcross.doc, afterAcross.geometry);
      check(
        'and no edge runs through a node after it',
        through.length === 0,
        through.slice(0, 3).join('; ')
      );
      pics.push({ step: 'the drag across edges', pic: afterAcross });
      await shot('routes-2-after-drag');
    }

    // Resizing a node with a handle.
    {
      const was = pics.at(-1)?.pic as Pic;
      const id = was.geometry.nodes.find(n => n.id === 'AUTH')
        ? 'AUTH'
        : (was.geometry.nodes[1]?.id ?? '');
      await evaluate(`${STORE()}.select([${JSON.stringify(id)}])`);
      await settle();
      const se = await evaluate<{ x: number; y: number } | undefined>(
        `(() => { const h = ${ED()}.getOverlay().handles.find(h => h.handle === 'se'); return h && { x: h.x, y: h.y }; })()`
      );
      check('a handle to resize with', !!se);
      if (se) {
        const at = await toScreen(se);
        const zoom = await evaluate<number>(`${ED()}.viewport.get().zoom`);
        await drag(at, { x: at.x + 30 * zoom, y: at.y + 16 * zoom }, 8, {
          modifiers: EXACT,
        });
        await Bun.sleep(300);
        const resized = await now();
        holdRule(`a resize of ${id}`, was, resized);
        pics.push({ step: 'the resize', pic: resized });
      }
    }

    // Typing into a node's label until it grows.
    {
      const was = pics.at(-1)?.pic as Pic;
      const id = was.geometry.nodes.find(n => n.id === 'PG')
        ? 'PG'
        : (was.geometry.nodes[2]?.id ?? '');
      await evaluate(`${STORE()}.select([${JSON.stringify(id)}])`);
      await focusCanvas();
      await key('Enter', 'Enter', 13);
      await lineEnd();
      await browser.insertText(' and its replicas');
      await settle();
      await key('Enter', 'Enter', 13);
      await Bun.sleep(300);
      const grown = await now();
      const a = was.geometry.nodes.find(n => n.id === id);
      const b = grown.geometry.nodes.find(n => n.id === id);
      check(
        'typing into a label grows its node',
        !!a && !!b && (b.w > a.w || b.h > a.h)
      );
      holdRule(`typing into ${id}`, was, grown);
      pics.push({ step: 'the typing', pic: grown });
    }

    // Connecting two nodes with the keys.
    {
      const was = pics.at(-1)?.pic as Pic;
      await evaluate(`${STORE()}.select(['W', 'AUTH'])`);
      await focusCanvas();
      await key('c', 'KeyC', 67, ALT);
      await Bun.sleep(300);
      const joined = await now();
      check(
        'Alt+C connects the two selected nodes',
        joined.geometry.edges.length === was.geometry.edges.length + 1
      );
      holdRule('a new edge', was, joined);
      pics.push({ step: 'the new edge', pic: joined });
    }

    // Deleting an edge.
    {
      const was = pics.at(-1)?.pic as Pic;
      const gone = was.doc.edges.find(
        e => e.from === 'AUTH' && e.to === 'RD'
      )?.id;
      check('an edge to delete', !!gone);
      await evaluate(`${STORE()}.select([${JSON.stringify(gone ?? '')}])`);
      await focusCanvas();
      await key('Delete', 'Delete', 46);
      await Bun.sleep(300);
      const deleted = await now();
      check(
        'Delete takes the edge away',
        !deleted.geometry.edges.some(p => p.id === gone)
      );
      holdRule('a deleted edge', was, deleted);
      pics.push({ step: 'the deletion', pic: deleted });
      await shot('routes-3-after-edits');
    }

    // Undo, step by step, and redo once.
    await focusCanvas();
    for (let i = pics.length - 1; i > 0; i--) {
      const step = pics[i] as { step: string; pic: Pic };
      const back = pics[i - 1] as { step: string; pic: Pic };
      await key('z', 'KeyZ', 90, MODK);
      await Bun.sleep(300);
      const undone = await now();
      const differ = samePicture(back.pic, undone);
      console.log(
        `     undoing ${step.step}: ${differ.length} routes differ from before it`
      );
      check(
        `undoing ${step.step} gives back the picture from before it`,
        differ.length === 0,
        differ.join(', ')
      );
    }
    await key('z', 'KeyZ', 90, MODK | SHIFT);
    await Bun.sleep(300);
    const redone = samePicture((pics[1] as { pic: Pic }).pic, await now());
    console.log(`     redoing the nudge: ${redone.length} routes differ`);
    check(
      'and redo gives back the picture after it',
      redone.length === 0,
      redone.join(', ')
    );
    await shot('routes-4-undone');

    // Restyling a line's label keeps it centred where it was while it
    // fits there: weight and size change its box, colour changes nothing.
    {
      const p0 = await now();
      const id = p0.doc.edges.find(e => e.label === 'order.created')?.id ?? '';
      const was = p0.geometry.edges.find(e => e.id === id)?.label;
      check('the sample has a labelled line to restyle', !!was);
      const centre = (r?: Rect) => r && { x: r.x + r.w / 2, y: r.y + r.h / 2 };
      for (const set of [
        { fontWeight: 700 },
        { fontSize: 16 },
        { color: 'rose' },
      ]) {
        await evaluate(
          `${STORE()}.apply([{ op: 'update', id: ${JSON.stringify(id)}, set: { style: ${JSON.stringify(set)} } }])`
        );
        await Bun.sleep(300);
        const p1 = await now();
        const box = p1.geometry.edges.find(e => e.id === id)?.label;
        const a = centre(was);
        const b = centre(box);
        const name = Object.keys(set)[0];
        check(
          name === 'color'
            ? 'a colour changed on a line leaves its label exactly where it was'
            : `a ${name} changed on a line keeps its label centred where it was`,
          !!a &&
            !!b &&
            (name === 'color'
              ? sameRect(was, box)
              : Math.abs(a.x - b.x) <= 0.5 && Math.abs(a.y - b.y) <= 0.5) &&
            changedIn(p0, p1).every(e => e === id),
          `${JSON.stringify(was)} -> ${JSON.stringify(box)}; changed ${changedIn(p0, p1).join(', ')}`
        );
        if (name === 'fontWeight') await shot('routes-5-label-restyled');
        await evaluate(`${STORE()}.undo()`);
        await settle();
      }
    }
  }

  // Auto layout, the grid, selecting connected and copying style.
  console.log('\nauto layout, the grid, selecting connected and copying style');
  {
    const errorsBefore = errors.length;
    const MODT = (await evaluate<boolean>(
      '/Mac|iPhone|iPad/.test(navigator.platform)'
    ))
      ? 4
      : CTRL;
    const canvasSel = '.edit-canvas svg';
    /** Pairs of nodes whose boxes overlap. */
    const overlapping = (g: Geometry): string[] => {
      const out: string[] = [];
      g.nodes.forEach((p, i) => {
        for (const q of g.nodes.slice(i + 1))
          if (
            p.x < q.x + q.w &&
            q.x < p.x + p.w &&
            p.y < q.y + q.h &&
            q.y < p.y + p.h
          )
            out.push(`${p.id}/${q.id}`);
      });
      return out;
    };
    const boxOf = (g: Geometry, id: string): Rect | undefined =>
      g.nodes.find(n => n.id === id);
    const pictureOf = (g: Geometry): string =>
      JSON.stringify({ nodes: g.nodes, groups: g.groups, edges: g.edges });
    /** Runs a command through the session, as a palette entry would, and
     *  waits for the layout to finish: how long it took, the longest gap
     *  between frames meanwhile, and how many items were moving on screen
     *  just after the new picture was shown. */
    async function layOutBy(
      name: string,
      args?: unknown
    ): Promise<{ ran: boolean; ms: number; longest: number; moving: number }> {
      return evaluate(`(async () => {
        const ed = ${ED()};
        const t0 = performance.now();
        let last = t0, longest = 0, run = true;
        const loop = now => {
          if (!run) return;
          longest = Math.max(longest, now - last);
          last = now;
          requestAnimationFrame(loop);
        };
        requestAnimationFrame(loop);
        const ran = ed.perform({ type: 'command', name: '${name}'${args ? `, args: ${JSON.stringify(args)}` : ''} });
        while (ed.isBusy()) await new Promise(r => setTimeout(r, 5));
        const ms = performance.now() - t0;
        await new Promise(r => requestAnimationFrame(r));
        const moving = [...document.querySelectorAll('${canvasSel} [data-drawsmith-kind]')]
          .filter(el => el.getAnimations().some(a => a.playState === 'running')).length;
        await new Promise(r => setTimeout(r, 450));
        run = false;
        return { ran, ms, longest, moving };
      })()`);
    }
    const perform = (action: object) =>
      evaluate<boolean>(`${ED()}.perform(${JSON.stringify(action)})`);
    const selection = async () => (await state()).selection;

    await browser.goto(`${ORIGIN}/edit.html`);
    check('the architecture sample is drawn for auto layout', await ready());
    await evaluate('document.fonts.ready.then(() => true)');
    await settle();

    // Lock AUTH with its key, then pile two nodes onto others by hand.
    await click(await centerOf('AUTH'));
    await key('L', 'KeyL', 76, MODT | SHIFT);
    const lockedNow = await evaluate<boolean>(
      `${STORE()}.getState().doc.nodes.find(n => n.id === 'AUTH').locked === true`
    );
    check('Shift+Mod+L locks the node to keep in place', lockedNow);
    const authBox = boxOf(await geometry(), 'AUTH');
    for (const [from, onto] of [
      ['PAY', 'ORD'],
      ['NOTIF', 'Q'],
    ] as const) {
      const a = await centerOf(from);
      const b = await centerOf(onto);
      await drag(a, { x: b.x + 12, y: b.y + 9 }, 12, { modifiers: EXACT });
      await Bun.sleep(150);
    }
    const messy = await geometry();
    check(
      'two nodes were dropped onto others',
      overlapping(messy).length >= 2,
      overlapping(messy).join(', ')
    );
    const messyDoc = await doc();
    const messyPicture = pictureOf(messy);

    // Lay everything out again.
    const all = await layOutBy('autoLayout');
    await Bun.sleep(200);
    const tidied = await geometry();
    const tidiedDoc = JSON.parse(await doc()) as DiagramDoc;
    console.log(
      `     auto layout of the architecture sample: ${all.ms.toFixed(0)} ms, longest frame ${all.longest.toFixed(0)} ms, ${all.moving} items gliding`
    );
    check('auto layout runs and finishes', all.ran);
    check(
      'after auto layout no nodes overlap',
      overlapping(tidied).length === 0,
      overlapping(tidied).join(', ')
    );
    const through = edgesThroughNodes(tidiedDoc, tidied);
    check(
      'and no edge runs through a node',
      through.length === 0,
      through.slice(0, 3).join('; ')
    );
    check(
      'the locked node did not move',
      JSON.stringify(boxOf(tidied, 'AUTH')) === JSON.stringify(authBox),
      `${JSON.stringify(authBox)} -> ${JSON.stringify(boxOf(tidied, 'AUTH'))}`
    );
    check(
      'nodes glide to their places',
      all.moving > 0,
      `${all.moving} items moving`
    );
    await shot('50-tidied');
    await key('z', 'KeyZ', 90, MODT);
    await Bun.sleep(400);
    check(
      'one undo gives back the document from before the auto layout',
      (await doc()) === messyDoc
    );
    const undone = pictureOf(await geometry());
    check(
      'and the picture from before, point for point',
      undone === messyPicture
    );
    await key('z', 'KeyZ', 90, MODT | SHIFT);
    await Bun.sleep(400);
    check(
      'redo gives back the laid-out picture',
      pictureOf(await geometry()) === pictureOf(tidied)
    );

    // Lay the Services and Data frames' members out again, top to
    // bottom, and only them.
    const chosen = ['ORD', 'PAY', 'NOTIF', 'PG', 'RD', 'Q'];
    await evaluate(`${STORE()}.select(${JSON.stringify(chosen)})`);
    await settle();
    const beforePart = await geometry();
    const part = await layOutBy('autoLayoutSelection', { direction: 'TB' });
    await Bun.sleep(200);
    const afterPart = await geometry();
    console.log(
      `     auto layout of six selected nodes: ${part.ms.toFixed(0)} ms, longest frame ${part.longest.toFixed(0)} ms`
    );
    const movedOutside = beforePart.nodes
      .filter(n => !chosen.includes(n.id))
      .filter(n => JSON.stringify(n) !== JSON.stringify(boxOf(afterPart, n.id)))
      .map(n => n.id);
    check(
      'auto layout of a selection moves nothing outside it',
      part.ran && movedOutside.length === 0,
      movedOutside.join(', ')
    );
    const inside = {
      ...afterPart,
      nodes: afterPart.nodes.filter(n => chosen.includes(n.id)),
    };
    check(
      'and leaves its nodes clear of each other',
      overlapping(inside).length === 0 &&
        chosen.some(
          id =>
            JSON.stringify(boxOf(beforePart, id)) !==
            JSON.stringify(boxOf(afterPart, id))
        ),
      overlapping(inside).join(', ')
    );
    await key('z', 'KeyZ', 90, MODT);
    await Bun.sleep(300);

    // Auto layout is a new layout over the lines: bends, places along
    // sides and label places set by hand are given back, and its history
    // step says how many.
    {
      const dg = JSON.parse(await doc()) as DiagramDoc;
      const gg = await geometry();
      const free = dg.edges.filter(e => {
        const a = dg.nodes.find(n => n.id === e.from);
        const b = dg.nodes.find(n => n.id === e.to);
        return a && b && !a.locked && !b.locked && e.from !== e.to;
      });
      const [bentLine, placedLine] = free;
      check('the sample has two lines to set by hand', !!placedLine);
      if (bentLine && placedLine) {
        const route = gg.edges.find(p => p.id === bentLine.id)?.points ?? [];
        const mid = route[Math.floor(route.length / 2)] as Point;
        const wps = [
          { x: Math.round(mid.x) + 40, y: Math.round(mid.y) },
          { x: Math.round(mid.x) + 40, y: Math.round(mid.y) + 60 },
        ];
        await perform({
          type: 'command',
          name: 'setWaypoints',
          args: { id: bentLine.id, waypoints: wps },
        });
        await perform({
          type: 'command',
          name: 'reconnect',
          args: {
            id: placedLine.id,
            end: 'from',
            target: placedLine.from,
            port: 'right',
            at: 0.25,
          },
        });
        await Bun.sleep(300);
        await shot('52-set-by-hand');
        await shotPair('auto-layout-before');
        const set = await doc();
        const given = await layOutBy('autoLayout');
        await Bun.sleep(300);
        const after = JSON.parse(await doc()) as DiagramDoc;
        const b2 = after.edges.find(e => e.id === bentLine.id);
        const p2 = after.edges.find(e => e.id === placedLine.id);
        check(
          'auto layout gives back the bends and the places set by hand, keeping the side',
          given.ran &&
            b2?.waypoints === undefined &&
            p2?.fromAt === undefined &&
            p2?.fromPort === 'right',
          JSON.stringify({ b2, p2 })
        );
        const step = await evaluate<{ bends?: number; places?: number }>(
          `JSON.parse(JSON.stringify(${STORE()}.getState().history.undo[0].name))`
        );
        const title = await evaluate<string>(
          "document.querySelector('.edit-tools button')?.title ?? ''"
        );
        check(
          'and its history step names how many bends and places it gave back',
          step.bends === 2 &&
            step.places === 1 &&
            title.includes('2 bends and 1 place given back'),
          `${JSON.stringify(step)} ${title}`
        );
        await shot('53-laid-out-given-back');
        await shotPair('auto-layout-after');
        await key('z', 'KeyZ', 90, MODT);
        await Bun.sleep(400);
        check(
          'one undo gives them all back',
          (await doc()) === set,
          'the document differs'
        );
        await key('z', 'KeyZ', 90, MODT);
        await key('z', 'KeyZ', 90, MODT);
        await Bun.sleep(300);
      }
    }

    // Selecting what is connected.
    await evaluate(`${STORE()}.select(['GW'])`);
    await perform({ type: 'selectConnected' });
    const one = await selection();
    check(
      'select connected adds the edges at the selection and their ends',
      ['CDN', 'M', 'AUTH', 'ORD', 'PAY'].every(id => one.includes(id)) &&
        !one.includes('W'),
      one.join(' ')
    );
    await perform({ type: 'selectReachable' });
    const reach = await selection();
    const nodeCount = (JSON.parse(await doc()) as DiagramDoc).nodes.length;
    check(
      'and select everything connected reaches every node',
      reach.filter(id => !id.startsWith('link:')).length >= nodeCount,
      `${reach.length} selected`
    );

    // Copying a style from one node and pasting it onto two.
    await evaluate(
      `${STORE()}.apply([{ op: 'update', id: 'W', set: { style: { fill: 'rose', color: 'indigo', strokeWidth: 3 } } }])`
    );
    await Bun.sleep(300);
    await click(await centerOf('W'));
    await key('c', 'KeyC', 67, ALT | MODT);
    await click(await centerOf('M'));
    await click(await centerOf('CDN'), SHIFT);
    const styledBefore = await doc();
    await key('v', 'KeyV', 86, ALT | MODT);
    const styled = JSON.parse(await doc()) as DiagramDoc;
    const styleOf = (id: string) => {
      const st = (styled.nodes.find(n => n.id === id)?.style ?? {}) as Record<
        string,
        unknown
      >;
      return JSON.stringify(
        Object.keys(st)
          .sort()
          .map(k => [k, st[k]])
      );
    };
    check(
      'Alt+Mod+C and Alt+Mod+V give two nodes the style of a third',
      styleOf('M') === styleOf('W') && styleOf('CDN') === styleOf('W'),
      `${styleOf('W')} ${styleOf('M')} ${styleOf('CDN')}`
    );
    await Bun.sleep(300);
    await shot('51-style-pasted');
    await key('z', 'KeyZ', 90, MODT);
    check('and one undo takes it off both', (await doc()) === styledBefore);

    // The align keys on a Mermaid import, whose sizes layout decides.
    const lined = ['W', 'GW', 'ORD'];
    await evaluate(`${STORE()}.select(${JSON.stringify(lined)})`);
    await settle();
    const lefts = async () => {
      const g = await geometry();
      return lined.map(id => boxOf(g, id)?.x);
    };
    const leftsBefore = await lefts();
    await key('a', 'KeyA', 65, ALT);
    await Bun.sleep(300);
    const leftsAfter = await lefts();
    check(
      'Alt+A lines up the left edges of nodes from a Mermaid import',
      new Set(leftsAfter).size === 1 &&
        new Set(leftsBefore).size > 1 &&
        (JSON.parse(await doc()) as DiagramDoc).nodes.every(
          n => n.w === undefined
        ),
      `${leftsBefore.join(', ')} -> ${leftsAfter.join(', ')}`
    );
    await key('z', 'KeyZ', 90, MODT);
    await Bun.sleep(300);

    // The grid.
    await evaluate(`${STORE()}.clearSelection()`);
    await perform({ type: 'command', name: 'toggleGrid' });
    await settle();
    const drawn = await evaluate<{ grid: string | null; pattern: number }>(
      `(() => { const svg = document.querySelector('${canvasSel}'); return { grid: svg.getAttribute('data-drawsmith-grid'), pattern: svg.querySelectorAll('.drawsmith-grid pattern').length }; })()`
    );
    check(
      'switching the grid on draws it behind the diagram',
      drawn.grid === 'dots' && drawn.pattern === 1,
      JSON.stringify(drawn)
    );
    const exported = await evaluate<string>(
      `JSON.stringify(${ED()}.getScene())`
    );
    check(
      'and it is not part of the scene an export draws',
      !exported.includes('pattern') && !exported.includes('drawsmith-grid')
    );
    await evaluate(`${ED()}.viewport.zoomTo(1)`);
    await settle();
    // A free spot in view: no node within 40 units of the box W would
    // have there, and no node's lines within 10 of its own, so only the
    // grid is in reach.
    const spot = await evaluate<Point | null>(`(() => {
      const ed = ${ED()};
      const g = ed.getGeometry();
      const w = g.nodes.find(n => n.id === 'W');
      const r = ed.viewport.visibleRect();
      const lines = (n, a) => a === 'x' ? [n.x, n.x + n.w / 2, n.x + n.w] : [n.y, n.y + n.h / 2, n.y + n.h];
      const near = (v, a) => g.nodes.some(n => n.id !== 'W' && lines(n, a).some(l => Math.abs(l - v) < 10));
      for (let y = Math.ceil(r.y / 10) * 10 + 60; y < r.y + r.h - w.h - 60; y += 10)
        for (let x = Math.ceil(r.x / 10) * 10 + 60; x < r.x + r.w - w.w - 60; x += 10) {
          const clear = !g.nodes.some(n => n.id !== 'W' && x - 40 < n.x + n.w && n.x < x + w.w + 40 && y - 40 < n.y + n.h && n.y < y + w.h + 40)
            && !g.groups.some(f => x - 40 < f.x + f.w && f.x < x + w.w + 40 && y - 40 < f.y + f.h && f.y < y + w.h + 40);
          if (clear && !lines({ x, y, w: w.w, h: w.h }, 'x').some(v => near(v, 'x')) && !lines({ x, y, w: w.w, h: w.h }, 'y').some(v => near(v, 'y')))
            return { x, y };
        }
      return null;
    })()`);
    check('a free spot in view to drop a node on', spot !== null);
    if (spot) {
      const w = boxOf(await geometry(), 'W') as Rect;
      const from = await centerOf('W');
      const to = await toScreen({
        x: spot.x + 3 + w.w / 2,
        y: spot.y + 4 + w.h / 2,
      });
      await drag(from, to, 12);
      await Bun.sleep(200);
      const landed = boxOf(await geometry(), 'W') as Rect;
      check(
        'with the grid on a drag lands on grid points',
        landed.x === spot.x && landed.y === spot.y,
        `(${landed.x}, ${landed.y}) for (${spot.x}, ${spot.y})`
      );
      await key('ArrowRight', 'ArrowRight', 39);
      const stepped = boxOf(await geometry(), 'W') as Rect;
      check(
        'and an arrow key moves the selection one grid step',
        stepped.x === spot.x + 10 && stepped.y === spot.y,
        `(${stepped.x}, ${stepped.y})`
      );
      await shotBoth('52-grid');
      await key('z', 'KeyZ', 90, MODT);
      await key('z', 'KeyZ', 90, MODT);
      await Bun.sleep(300);
      const back = await centerOf('W');
      await drag(back, to, 12, { modifiers: EXACT });
      await Bun.sleep(200);
      const free = boxOf(await geometry(), 'W') as Rect;
      check(
        'and Alt held does not snap',
        free.x === spot.x + 3 && free.y === spot.y + 4,
        `(${free.x}, ${free.y})`
      );
      await key('z', 'KeyZ', 90, MODT);
    }
    await perform({
      type: 'command',
      name: 'setGrid',
      args: { grid: 'lines' },
    });
    await settle();
    await shotBoth('53-grid-lines');
    await evaluate(`${ED()}.viewport.zoomTo(0.25)`);
    await settle();
    const faded = await evaluate<string | null>(
      `document.querySelector('${canvasSel} .drawsmith-grid rect')?.getAttribute('opacity') ?? null`
    );
    check(
      'the grid fades out when its cells get small on screen',
      faded === '0',
      String(faded)
    );

    // Frame times dragging with the grid on, and auto layout, at 200
    // nodes.
    await chooseSample('services-200');
    const ready200 = await until(
      `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().nodes.length === 200`,
      60_000
    );
    check('the 200-node sample is drawn for the grid', ready200);
    if (ready200) {
      await Bun.sleep(300);
      await perform({ type: 'command', name: 'toggleGrid' });
      await settle();
      const g = await geometry();
      const target = g.nodes.find(n => n.id === 's4_10') ?? g.nodes[90];
      if (target)
        await evaluate(
          `(() => { const v = ${ED()}.viewport; const r = document.querySelector('${canvasSel}').getBoundingClientRect(); v.set({ x: r.width / 2 - ${target.x + target.w / 2}, y: r.height / 2 - ${target.y + target.h / 2}, zoom: 1 }); })()`
        );
      await settle();
      const t = await holdFrames(pace, async () => {
        const run = await timeDrag(
          `200 nodes with the grid on, dragging ${target?.id}`,
          target?.id ?? 's4_10'
        );
        await evaluate(`${STORE()}.undo()`);
        await Bun.sleep(300);
        return { busy: run.busy };
      });
      check(
        '60 frames a second dragging at 200 nodes with the grid on (p95 at or under 16.7 ms)',
        t.ok,
        t.detail,
        { timing: t.rest }
      );
      const t200 = await layOutBy('autoLayout');
      console.log(
        `     auto layout of 200 nodes: ${t200.ms.toFixed(0)} ms, longest frame ${t200.longest.toFixed(0)} ms`
      );
      const g200 = await geometry();
      check(
        'auto layout of 200 nodes leaves none overlapping',
        t200.ran && overlapping(g200).length === 0,
        overlapping(g200).slice(0, 5).join(', ')
      );
    }

    // Auto layout of 2,000 nodes runs in the layout worker and keeps
    // the page drawing frames.
    await chooseSample('large');
    const ready2000 = await until(
      `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().nodes.length === 2000`,
      120_000
    );
    check('the 2,000-node sample is drawn for auto layout', ready2000);
    if (ready2000) {
      await Bun.sleep(500);
      const big = await layOutBy('autoLayout');
      console.log(
        `     auto layout of 2,000 nodes: ${big.ms.toFixed(0)} ms, longest frame ${big.longest.toFixed(0)} ms`
      );
      check(
        'auto layout of 2,000 nodes finishes without freezing the page (no frame over a second)',
        big.ran && big.longest < 1000,
        `${big.ms.toFixed(0)} ms, longest frame ${big.longest.toFixed(0)} ms`,
        { timing: big.ran }
      );
    }

    check(
      'no console errors from auto layout, the grid, selecting and styling',
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
    );
  }

  // Tidy up keeps the arrangement: on the Architecture and Nested groups
  // samples, a node dragged out of its group and the diagram tidied moves
  // only a few nodes and swaps no pair nobody touched; tidying again moves
  // nothing; Auto layout still lays everything out afresh. Each step is
  // pictured before and after.
  console.log('\ntidy up and auto layout on the samples');
  {
    const errorsBefore = errors.length;
    type Box = Rect & { id: string };
    const all = (g: Geometry): Box[] => [...g.nodes, ...g.groups];
    const parentsOf = (d: DiagramDoc): Map<string, string | undefined> => {
      const up = new Map<string, string | undefined>();
      for (const g of d.groups ?? []) up.set(g.id, g.group);
      for (const n of d.nodes) up.set(n.id, n.group);
      return up;
    };
    const meet = (a: Rect, b: Rect) =>
      a.x < b.x + b.w - 0.5 &&
      b.x < a.x + a.w - 0.5 &&
      a.y < b.y + b.h - 0.5 &&
      b.y < a.y + a.h - 0.5;
    /** Pairs of siblings that overlap, and frames over what is not
     *  theirs. */
    function overlapsIn(g: Geometry, d: DiagramDoc): string[] {
      const up = parentsOf(d);
      const within = (a: string, b: string) => {
        for (let p = up.get(a), k = 0; p && k < 100; p = up.get(p), k++)
          if (p === b) return true;
        return false;
      };
      const out: string[] = [];
      const boxes = all(g);
      boxes.forEach((a, i) => {
        for (const b of boxes.slice(i + 1))
          if (meet(a, b) && !within(a.id, b.id) && !within(b.id, a.id))
            out.push(`${a.id}/${b.id}`);
      });
      return out;
    }
    /** Sibling pairs, neither of them in `skip`, where one was wholly left
     *  of or above the other in `was` and is not in `now`. */
    function swapped(
      was: Geometry,
      now: Geometry,
      d: DiagramDoc,
      skip: string
    ): string[] {
      const up = parentsOf(d);
      const at = new Map(all(now).map(b => [b.id, b]));
      const out: string[] = [];
      const boxes = all(was).filter(b => b.id !== skip);
      boxes.forEach((a, i) => {
        for (const b of boxes.slice(i + 1)) {
          if (up.get(a.id) !== up.get(b.id)) continue;
          const A = at.get(a.id);
          const B = at.get(b.id);
          if (!A || !B) continue;
          if (a.x + a.w <= b.x && A.x + A.w > B.x + 0.5)
            out.push(`${a.id}<${b.id}`);
          if (b.x + b.w <= a.x && B.x + B.w > A.x + 0.5)
            out.push(`${b.id}<${a.id}`);
          if (a.y + a.h <= b.y && A.y + A.h > B.y + 0.5)
            out.push(`${a.id}^${b.id}`);
          if (b.y + b.h <= a.y && B.y + B.h > A.y + 0.5)
            out.push(`${b.id}^${a.id}`);
        }
      });
      return out;
    }
    const movedNodes = (was: Geometry, now: Geometry): string[] =>
      now.nodes
        .filter(n => {
          const b = was.nodes.find(x => x.id === n.id);
          return !b || b.x !== n.x || b.y !== n.y;
        })
        .map(n => n.id);
    /** The picture once it shows the document and nothing glides. */
    const shown = async (): Promise<Geometry> => {
      await until(
        `(() => { const g = ${ED()}.getGeometry(); const d = ${STORE()}.getState().doc; return d.nodes.every(n => n.x === undefined || g.nodes.some(b => b.id === n.id && b.x === n.x && b.y === n.y)); })()`
      );
      await Bun.sleep(450);
      await settle();
      return geometry();
    };
    const run = (name: string, args?: object) =>
      evaluate<{ ran: boolean; ms: number; busy: boolean }>(`(() => {
        const t0 = performance.now();
        const ran = ${ED()}.perform({ type: 'command', name: '${name}'${args ? `, args: ${JSON.stringify(args)}` : ''} });
        return { ran, ms: performance.now() - t0, busy: ${ED()}.isBusy() };
      })()`);
    const fit = async () => {
      await evaluate(`${ED()}.viewport.fit()`);
      await Bun.sleep(400);
      await settle();
    };

    // Each sample with the node dragged out of its group: dropped just
    // below the group, on open canvas or in the frame round it.
    const samples: [string, string][] = [
      ['architecture', 'NOTIF'],
      ['k8s', 'prom'],
    ];
    // A taller page for the tall sample, so its pictures can be read.
    const page = (height: number) =>
      browser.setScreen({ width: 1400, height, scale: 1, mobile: false });
    for (const [sample, dragged] of samples) {
      await page(sample === 'k8s' ? 1900 : 900);
      await browser.goto(`${ORIGIN}/edit.html`);
      check(`the ${sample} sample is drawn for tidying`, await ready());
      await evaluate('document.fonts.ready.then(() => true)');
      if (sample !== 'architecture') {
        await chooseSample(sample);
        await until(
          `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().nodes.some(n => n.id === '${dragged}')`
        );
      }
      await fit();
      const start = await shown();
      const startDoc = await doc();

      // (a) One node dragged out of its group to open canvas, then Tidy up.
      const group = (JSON.parse(startDoc) as DiagramDoc).nodes.find(
        n => n.id === dragged
      )?.group;
      const own = start.groups.find(f => f.id === group) as Rect;
      const target = { x: own.x + own.w / 2, y: own.y + own.h + 70 };
      await drag(await centerOf(dragged), await toScreen(target), 14, {
        modifiers: 0,
      });
      const outDoc = JSON.parse(await doc()) as DiagramDoc;
      const nowIn = outDoc.nodes.find(n => n.id === dragged)?.group;
      check(
        `${sample}: ${dragged} dragged out of its group`,
        group !== undefined && nowIn !== group,
        `from ${group} to ${nowIn ?? 'open canvas'}`
      );
      const before = await shown();
      await shot(`tidy-${sample}-a-dragged-out-1-before`);
      const tidied = await run('tidy');
      const after = await shown();
      await shot(`tidy-${sample}-a-dragged-out-2-tidied`);
      const afterDoc = JSON.parse(await doc()) as DiagramDoc;
      const moved = movedNodes(before, after);
      console.log(
        `     ${sample}: Tidy up took ${tidied.ms.toFixed(1)} ms in the page and moved ${moved.length} nodes: ${moved.join(', ')}`
      );
      check(`${sample}: Tidy up runs at once, never busy`, !tidied.busy);
      const swaps = swapped(before, after, afterDoc, dragged);
      check(
        `${sample}: no pair nobody touched swapped sides`,
        swaps.length === 0,
        swaps.join(' ')
      );
      const over = overlapsIn(after, afterDoc);
      check(`${sample}: nothing overlaps`, over.length === 0, over.join(' '));
      check(
        `${sample}: only a few nodes moved`,
        moved.length <= 5,
        moved.join(', ')
      );
      check(
        `${sample}: nothing changed groups`,
        afterDoc.nodes.every(
          n => n.group === outDoc.nodes.find(m => m.id === n.id)?.group
        )
      );
      const again = await run('tidy');
      await Bun.sleep(300);
      check(
        `${sample}: tidying again moves nothing`,
        !again.ran && movedNodes(after, await geometry()).length === 0
      );
      if (tidied.ran) {
        await evaluate(`${STORE()}.undo()`);
        check(
          `${sample}: one undo gives back the picture from before Tidy up`,
          movedNodes(before, await shown()).length === 0
        );
      }

      // (b) Several nodes nudged crooked, then Tidy up.
      await evaluate(`${STORE()}.load(${startDoc})`);
      await ready();
      await fit();
      await shown();
      await evaluate(`(() => {
        const s = ${STORE()};
        const nodes = s.getState().doc.nodes.filter(n => n.x !== undefined);
        const ops = nodes.filter((_, i) => i % 3 === 0).map((n, i) => ({
          op: 'update', id: n.id,
          set: { x: n.x + (i % 2 ? 7 : -6), y: n.y + (i % 2 ? -8 : 6) },
        }));
        s.apply(ops, { source: 'user' });
      })()`);
      const crooked = await shown();
      const crookedDoc = await doc();
      await shot(`tidy-${sample}-b-nudged-1-before`);
      await run('tidy');
      const straight = await shown();
      await shot(`tidy-${sample}-b-nudged-2-tidied`);
      const straightDoc = JSON.parse(await doc()) as DiagramDoc;
      const swapsB = swapped(crooked, straight, straightDoc, '');
      const overB = overlapsIn(straight, straightDoc);
      check(
        `${sample}: nudged nodes come back in line with nothing swapped or overlapping`,
        swapsB.length === 0 && overB.length === 0,
        [...swapsB, ...overB].join(' ')
      );

      // (c) The same nudged picture, then Auto layout.
      await evaluate(`${STORE()}.load(${crookedDoc})`);
      await ready();
      await fit();
      await shown();
      await shot(`tidy-${sample}-c-nudged-1-before`);
      const laid = await run('autoLayout');
      await until(`!${ED()}.isBusy()`, 20_000);
      const fresh = await shown();
      await fit();
      await shot(`tidy-${sample}-c-nudged-2-auto-layout`);
      const freshDoc = JSON.parse(await doc()) as DiagramDoc;
      const overC = overlapsIn(fresh, freshDoc);
      check(
        `${sample}: Auto layout still lays the diagram out afresh`,
        laid.ran &&
          laid.busy &&
          movedNodes(crooked, fresh).length > 0 &&
          overC.length === 0,
        overC.join(' ')
      );
    }

    await page(900);

    // Time in the page at 200 and 2,000 nodes, for the record: the
    // command itself, with no layout to wait for.
    for (const [sample, count] of [
      ['services-200', 200],
      ['large', 2000],
    ] as const) {
      await chooseSample(sample);
      const ok = await until(
        `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().nodes.length === ${count}`,
        120_000
      );
      if (!ok) continue;
      await Bun.sleep(500);
      await evaluate(`(() => {
        const s = ${STORE()};
        const nodes = s.getState().doc.nodes.filter(n => n.x !== undefined);
        s.apply(nodes.filter((_, i) => i % 7 === 0).map(n => ({ op: 'update', id: n.id, set: { x: n.x + 5, y: n.y - 4 } })), { source: 'user' });
      })()`);
      await shown();
      const t = await run('tidy');
      console.log(
        `     Tidy up at ${count} nodes: ${t.ms.toFixed(1)} ms in the page`
      );
      check(`Tidy up runs at ${count} nodes`, t.ran && !t.busy);
    }

    check(
      'no console errors from tidying up and auto layout on the samples',
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
    );
  }

  // Backdrops: a large node over the whole diagram, sent behind the lines.
  // Every line and label is drawn above it and stays readable, a click on
  // a line over it takes the line, dragging it does not lift it over the
  // lines, a drop on its body makes no line, Tidy up and Auto layout leave
  // it where it is, each step undoes on its own, and a drag over it still
  // holds the frame bar.
  console.log('\nbackdrops');
  {
    const errorsBefore = errors.length;
    await browser.setScreen({
      width: 1400,
      height: 900,
      scale: 1,
      mobile: false,
    });
    await browser.goto(`${ORIGIN}/edit.html`);
    await ready();
    await evaluate('document.fonts.ready.then(() => true)');
    await chooseSample('checkout');
    check(
      'the checkout sample is drawn for backdrops',
      await until(
        `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().edges.length > 3`
      )
    );
    await evaluate(`${ED()}.viewport.fit()`);
    await Bun.sleep(400);
    await settle();
    const base = await geometry();
    const b = base.bounds;
    const SHEET = {
      id: 'sheet',
      label: 'Sheet',
      x: Math.round(b.x - 40),
      y: Math.round(b.y - 40),
      w: Math.round(b.w + 80),
      h: Math.round(b.h + 80),
    };
    const perform = (name: string, args: object = {}) =>
      evaluate<boolean>(
        `${ED()}.perform({ type: 'command', name: '${name}', args: ${JSON.stringify(args)} })`
      );
    /** Ids of the scene's items as painted, `part:id`. */
    const painted = () =>
      evaluate<string[]>(
        `${ED()}.getScene().items.filter(i => i.id !== undefined).map(i => i.part + ':' + i.id)`
      );
    /** What a person sees at each edge label's middle: the id of the
     *  element drawn topmost there. */
    const atLabels = () =>
      evaluate<(string | null)[]>(`(() => {
        const ed = ${ED()};
        return ed.getGeometry().edges.filter(e => e.label).map(e => {
          const l = e.label;
          const p = ed.viewport.toClient(l.x + l.w / 2, l.y + l.h / 2);
          return document.elementFromPoint(p.x, p.y)?.closest('[data-drawsmith-kind]')?.getAttribute('data-drawsmith-id') ?? null;
        });
      })()`);

    // By the menu and then by key: a large rectangle
    // over the sample; Send to back leaves it over the lines; Send to back
    // again, now reading "Send behind lines", sends it behind them and
    // says so; Bring forward, reading "Bring in front of lines", brings it
    // in front again.
    const FMOD = (await evaluate<boolean>(
      '/Mac|iPhone|iPad/.test(navigator.platform)'
    ))
      ? 4
      : CTRL;
    const TO_BACK = FMOD === 4 ? ALT | FMOD : SHIFT | FMOD;
    const sheetCorner = () =>
      toScreen({ x: SHEET.x + 12, y: SHEET.y + SHEET.h - 12 });
    /** The words of the context menu's rows, opened on the sheet. */
    const menuRows = async (): Promise<string[]> => {
      const at = await sheetCorner();
      await mouse('mouseMoved', at);
      await mouse('mousePressed', at, 0, false, { button: 'right' });
      await mouse('mouseReleased', at, 0, false, { button: 'right' });
      await until("!!document.querySelector('.edit-menu')");
      return evaluate<string[]>(
        "[...document.querySelectorAll('.edit-menu button')].map(b => b.textContent.trim())"
      );
    };
    const choose = (words: string) =>
      evaluate<boolean>(`(() => {
        const b = [...document.querySelectorAll('.edit-menu button')].find(b => b.textContent.trim() === ${JSON.stringify(words)});
        if (!b || b.disabled) return false;
        b.click();
        return true;
      })()`);
    const over = async () => {
      const now = await painted();
      return (
        now.indexOf('node:sheet') >
        now.findLastIndex(p => p.startsWith('edge:'))
      );
    };
    const sheetBehind = async () =>
      (JSON.parse(await doc()) as DiagramDoc).nodes.find(n => n.id === 'sheet')
        ?.backdrop === true;
    const said = () => evaluate<string>(`${ED()}.getAnnouncement()`);
    await perform('addNode', { node: SHEET });
    await settle();
    const firstRows = await menuRows();
    const chose = await choose('Send to back');
    await until(`${ED()}.getStatus() === 'ok'`);
    await settle();
    check(
      'by the menu: Send to back leaves the large node over the lines (as reported)',
      firstRows.includes('Send to back') && chose && (await over()),
      firstRows.join(' | ')
    );
    await shotBoth('backdrop-1-sent-to-back');
    if (pictures) await shotPair('backdrop-1-sent-to-back');
    const edgeRows = await menuRows();
    await shot('backdrop-menu-at-the-edge');
    const crossed = await choose('Send behind lines');
    await until(`${ED()}.getStatus() === 'ok'`);
    await settle();
    check(
      'by the menu: at the back, the row reads "Send behind lines" and sends it behind them, said once',
      edgeRows.includes('Send behind lines') &&
        !edgeRows.includes('Send to back') &&
        crossed &&
        (await sheetBehind()) &&
        !(await over()) &&
        (await said()) === 'Sent Sheet behind the lines',
      `${edgeRows.join(' | ')}; said ${await said()}`
    );
    const behindRows = await menuRows();
    await shot('backdrop-menu-after-crossing');
    const broughtBack = await choose('Bring in front of lines');
    await until(`${ED()}.getStatus() === 'ok'`);
    await settle();
    check(
      'by the menu: behind the lines, Bring forward reads "Bring in front of lines" and brings it in front',
      behindRows.includes('Bring in front of lines') &&
        broughtBack &&
        !(await sheetBehind()) &&
        (await over()) &&
        (await said()) === 'Brought Sheet in front of the lines',
      behindRows.join(' | ')
    );
    // By key, from the start again: the sheet just added, in front,
    // selected and the canvas focused.
    for (let i = 0; i < 3; i++) await evaluate(`${STORE()}.undo()`);
    await until(`${ED()}.getStatus() === 'ok'`);
    await evaluate(`${STORE()}.select(['sheet'])`);
    await evaluate("document.querySelector('.edit-canvas svg').focus()");
    const bracket = (front: boolean, mods: number) =>
      key(
        front ? ']' : '[',
        front ? 'BracketRight' : 'BracketLeft',
        front ? 221 : 219,
        mods
      );
    await bracket(false, TO_BACK);
    await until(`${ED()}.getStatus() === 'ok'`);
    const keyedOver = (await over()) && !(await sheetBehind());
    await bracket(false, TO_BACK);
    await until(`${ED()}.getStatus() === 'ok'`);
    const keyedBehind =
      (await sheetBehind()) &&
      !(await over()) &&
      (await said()) === 'Sent Sheet behind the lines';
    await bracket(true, FMOD);
    await until(`${ED()}.getStatus() === 'ok'`);
    const keyedFront = !(await sheetBehind()) && (await over());
    check(
      'by key: Send to back keeps it over the lines, again sends it behind them, Bring forward brings it back',
      keyedOver && keyedBehind && keyedFront,
      `${keyedOver} ${keyedBehind} ${keyedFront}`
    );
    // Behind the lines again for what follows.
    await bracket(false, FMOD);
    await until(`${ED()}.getStatus() === 'ok'`);
    await settle();
    check(
      'by key: Send backward at the back sends it behind',
      await sheetBehind()
    );
    const order = await painted();
    const sheetAt = order.indexOf('node:sheet');
    check(
      'sent behind the lines, every line and label is painted above it',
      sheetAt >= 0 &&
        order.every((p, i) => !(p.startsWith('edge') && i < sheetAt)) &&
        order.filter(p => p.startsWith('edge-label:')).length > 0,
      order.slice(0, 6).join(' ')
    );
    const seen = await atLabels();
    check(
      'each edge label is what shows at its middle, not the backdrop',
      seen.length > 0 && seen.every(id => id !== null && id !== 'sheet'),
      seen.join(', ')
    );
    const backings = await evaluate<string[]>(
      `${ED()}.getScene().items.filter(i => i.part === 'edge-label').map(i => i.elements[0].fill)`
    );
    check(
      'labels on it are backed by its fill, so they read on it',
      backings.length > 0 &&
        backings.every(f => f === 'var(--drawsmith-slate-soft)'),
      [...new Set(backings)].join(', ')
    );
    await shotBoth('backdrop-2-behind-lines');
    if (pictures) await shotPair('backdrop-2-behind-lines');
    // Close, where the labels can be read.
    const label = (await geometry()).edges.find(e => e.label)?.label;
    if (label) {
      await evaluate(
        `(() => { const v = ${ED()}.viewport; const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); v.set({ x: r.width / 2 - ${label.x + label.w / 2}, y: r.height / 2 - ${label.y + label.h / 2}, zoom: 1.2 }); })()`
      );
      await shotBoth('backdrop-2-behind-lines-close');
      await evaluate(`${ED()}.viewport.fit()`);
      await Bun.sleep(400);
      await settle();
    }

    // A click on a line over it takes the line.
    const line = await evaluate<Point | null>(`(() => {
      const ed = ${ED()};
      for (const e of ed.getGeometry().edges)
        for (let i = 1; i < e.points.length; i++) {
          const a = e.points[i - 1], b = e.points[i];
          if (Math.hypot(b.x - a.x, b.y - a.y) < 80) continue;
          const q = ed.viewport.toClient((a.x + b.x) / 2, (a.y + b.y) / 2);
          return { x: q.x, y: q.y, id: e.id };
        }
      return null;
    })()`);
    if (line) {
      await click(line);
      check(
        'a click on a line over the backdrop selects the line',
        (await state()).selection.join() ===
          (line as Point & { id: string }).id,
        (await state()).selection.join()
      );
      await click({ x: line.x + 2, y: line.y + 3 });
      check(
        'and so does a click just beside it, within reach',
        (await state()).selection.join() === (line as Point & { id: string }).id
      );
    }

    // Dragging it moves it, beneath the lines.
    const undoDepth = () =>
      evaluate<number>(`${STORE()}.getState().history.undo.length`);
    const stepsBefore = await undoDepth();
    const corner = await toScreen({ x: SHEET.x + 12, y: SHEET.y + 12 });
    const dropAt = await toScreen({ x: SHEET.x + 42, y: SHEET.y + 32 });
    let liftedOver = false;
    await drag(corner, dropAt, 8, {
      modifiers: EXACT,
      each: async () => {
        const now = await painted();
        const at = now.indexOf('node:sheet');
        if (now.some((p, i) => p.startsWith('edge') && i < at))
          liftedOver = true;
      },
    });
    const movedSheet = (JSON.parse(await doc()) as DiagramDoc).nodes.find(
      n => n.id === 'sheet'
    );
    check(
      'dragging the backdrop moves it',
      // Within a unit: the drop is a screen pixel, at a zoom under 1.
      Math.abs((movedSheet?.x ?? 0) - SHEET.x - 30) <= 1 &&
        Math.abs((movedSheet?.y ?? 0) - SHEET.y - 20) <= 1,
      `from ${SHEET.x}, ${SHEET.y} to ${movedSheet?.x}, ${movedSheet?.y}`
    );
    check('while it is dragged it stays beneath the lines', !liftedOver);
    await evaluate(`${STORE()}.undo()`);
    await until(`${ED()}.getStatus() === 'ok'`);
    check(
      'one undo puts it back',
      (JSON.parse(await doc()) as DiagramDoc).nodes.find(n => n.id === 'sheet')
        ?.x === SHEET.x && (await undoDepth()) === stepsBefore
    );

    // A line dropped on its body joins nothing.
    const g1 = await geometry();
    const first = g1.nodes.find(n => n.id !== 'sheet') as Rect & { id: string };
    const edgesBefore = (JSON.parse(await doc()) as DiagramDoc).edges.length;
    await mouse(
      'mouseMoved',
      await toScreen({ x: first.x + first.w / 2, y: first.y + first.h / 2 })
    );
    await settle();
    const port = await evaluate<Point | null>(
      `(() => { const p = ${ED()}.getOverlay().connect?.ports.find(q => q.id === ${JSON.stringify(first.id)}); return p ? { x: p.x, y: p.y } : null; })()`
    );
    const from = await toScreen(
      port ?? { x: first.x + first.w / 2, y: first.y - 20 }
    );
    await drag(
      from,
      await toScreen({ x: SHEET.x + 20, y: SHEET.y + SHEET.h - 20 }),
      8
    );
    check(
      'a line dropped on the backdrop body makes no line',
      (JSON.parse(await doc()) as DiagramDoc).edges.length === edgesBefore
    );

    // Tidy up and Auto layout leave it where it is, the diagram over it.
    const sheetOf = async () =>
      (JSON.parse(await doc()) as DiagramDoc).nodes.find(n => n.id === 'sheet');
    const inside = (g: Geometry) => {
      const s = g.nodes.find(n => n.id === 'sheet') as Rect;
      return g.nodes
        .filter(n => n.id !== 'sheet')
        .every(
          n =>
            n.x >= s.x &&
            n.y >= s.y &&
            n.x + n.w <= s.x + s.w &&
            n.y + n.h <= s.y + s.h
        );
    };
    await evaluate(`(() => {
      const s = ${STORE()};
      const nodes = s.getState().doc.nodes.filter(n => n.id !== 'sheet' && n.x !== undefined);
      s.apply(nodes.filter((_, i) => i % 2 === 0).map(n => ({ op: 'update', id: n.id, set: { x: n.x + 6, y: n.y - 5 } })), { source: 'user' });
    })()`);
    await until(`${ED()}.getStatus() === 'ok'`);
    const tidySteps = await undoDepth();
    await perform('tidy');
    await settle();
    check(
      'Tidy up leaves the backdrop where it is',
      JSON.stringify(await sheetOf()) ===
        JSON.stringify({ ...SHEET, backdrop: true })
    );
    await evaluate(`${STORE()}.undo()`);
    check('Tidy up undoes as one step', (await undoDepth()) === tidySteps);
    await perform('autoLayout');
    await until(`!${ED()}.isBusy()`, 20_000);
    await Bun.sleep(450);
    await settle();
    const laid = await geometry();
    check(
      'Auto layout leaves the backdrop where it is',
      JSON.stringify(await sheetOf()) ===
        JSON.stringify({ ...SHEET, backdrop: true })
    );
    check('and the diagram is laid out over it', inside(laid));
    await shotBoth('backdrop-3-auto-layout');
    await evaluate(`${STORE()}.undo()`);
    check('Auto layout undoes as one step', (await undoDepth()) === tidySteps);

    // Undo gives back each step: the nudge, then behind the lines, then
    // in front again.
    await evaluate(`${STORE()}.undo()`);
    await evaluate(`${STORE()}.undo()`);
    await until(`${ED()}.getStatus() === 'ok'`);
    const front = await painted();
    check(
      'undoing the send behind the lines puts it over the lines again',
      (await sheetOf())?.backdrop === undefined &&
        front.indexOf('node:sheet') >
          front.findLastIndex(p => p.startsWith('edge'))
    );
    await evaluate(`${STORE()}.redo()`);
    await until(`${ED()}.getStatus() === 'ok'`);

    // A drag over a backdrop still holds the frame bar.
    await chooseSample('services-200');
    const big = await until(
      `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().nodes.length === 200`,
      60_000
    );
    if (big) {
      const g = await geometry();
      await perform('addNode', {
        node: {
          id: 'sheet',
          x: Math.round(g.bounds.x - 40),
          y: Math.round(g.bounds.y - 40),
          w: Math.round(g.bounds.w + 80),
          h: Math.round(g.bounds.h + 80),
          backdrop: true,
        },
      });
      await until(`${ED()}.getStatus() === 'ok'`);
      await Bun.sleep(300);
      await evaluate(`${ED()}.viewport.zoomTo(1)`);
      const target = g.nodes.find(n => n.id === 's4_10') as Rect;
      await evaluate(
        `(() => { const v = ${ED()}.viewport; const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); v.set({ x: r.width / 2 - ${target.x + target.w / 2}, y: r.height / 2 - ${target.y + target.h / 2}, zoom: 1 }); })()`
      );
      await settle();
      await pace.sample(30);
      const t = await holdFrames(pace, async () => {
        const r = await timeDrag(
          '200 nodes over a backdrop, dragging s4_10',
          's4_10'
        );
        return { busy: r.busy };
      });
      check(
        '60 frames a second dragging a node over a backdrop at 200 nodes (p95 at or under 16.7 ms)',
        t.ok,
        t.detail,
        { timing: t.rest }
      );
    }
    check(
      'no console errors from backdrops',
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
    );
  }

  // Groups and frames, as people know them from
  // other editors. Group (Mod+G) makes a group that is not drawn: a click
  // on any member selects it, a drag moves it whole, a double click goes
  // inside at the member under the pointer, which then moves alone and
  // stays in; Escape goes out one level and a click outside all the way.
  // Frame selection makes a drawn frame whose title is always reachable,
  // and a style given to a frame stays on the frame.
  console.log('\ngroups and frames');
  {
    const errorsBefore = errors.length;
    const MODG = (await evaluate<boolean>(
      '/Mac|iPhone|iPad/.test(navigator.platform)'
    ))
      ? META
      : CTRL;
    const BOARD: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      nodes: [
        { id: 'a', label: 'Order', x: 60, y: 140, w: 140, h: 60 },
        { id: 'b', label: 'Pay', x: 330, y: 140, w: 140, h: 60 },
        { id: 'c', label: 'Ship', x: 600, y: 140, w: 140, h: 60 },
        { id: 'out', label: 'Outside', x: 330, y: 460, w: 140, h: 60 },
      ],
      edges: [
        { id: 'ab', from: 'a', to: 'b' },
        { id: 'bc', from: 'b', to: 'c' },
        { id: 'bo', from: 'b', to: 'out' },
      ],
    };
    const BACK = {
      id: 'back',
      label: 'Fulfilment',
      x: 20,
      y: 40,
      w: 760,
      h: 220,
      backdrop: true,
    };
    async function load(d: DiagramDoc): Promise<void> {
      await evaluate(`${STORE()}.load(${JSON.stringify(d)})`);
      await until(
        `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().nodes.length === ${d.nodes.length}`
      );
      await evaluate(`${ED()}.viewport.fit()`);
      await Bun.sleep(300);
      await settle();
    }
    async function dbl(at: Point): Promise<void> {
      await mouse('mouseMoved', at);
      for (const clickCount of [1, 2])
        for (const type of ['mousePressed', 'mouseReleased'] as const)
          await mouse(type, at, 0, false, { clickCount });
      await settle();
    }
    const now = () =>
      evaluate<{ selection: string[]; entered: string | null }>(
        `(() => { const s = ${STORE()}.getState(); return { selection: [...s.selection], entered: s.entered }; })()`
      );
    const current = async () => JSON.parse(await doc()) as DiagramDoc;
    const nodeOf = async (id: string) =>
      (await current()).nodes.find(n => n.id === id);
    const groupItems = () =>
      evaluate<number>(
        `${ED()}.getScene().items.filter(i => i.kind === 'group').length`
      );
    const field = () =>
      evaluate<string | null>(`${ED()}.getOverlay().field?.id ?? null`);
    const at = (x: number, y: number) => toScreen({ x, y });
    const sameSel = (
      s: { selection: string[]; entered: string | null },
      sel: string[],
      entered: string | null
    ) =>
      JSON.stringify([...s.selection].sort()) ===
        JSON.stringify([...sel].sort()) && s.entered === entered;
    async function pictureBoth(name: string): Promise<void> {
      if (!pictures) return;
      await settle();
      await Bun.write(
        join(pictures, `${name}-light.${ENGINE}.png`),
        await browser.screenshot()
      );
      await evaluate(
        "document.documentElement.classList.add('dark'); document.documentElement.classList.remove('light')"
      );
      await settle();
      await Bun.write(
        join(pictures, `${name}-dark.${ENGINE}.png`),
        await browser.screenshot()
      );
      await evaluate(
        "document.documentElement.classList.remove('dark'); document.documentElement.classList.add('light')"
      );
      await settle();
    }

    // The first story: two elements grouped, then a double click.
    await load(BOARD);
    await evaluate(`${STORE()}.select(['a', 'b'])`);
    await evaluate(`${ED()}.focus()`);
    await key('g', 'KeyG', 71, MODG);
    await until(`${ED()}.getStatus() === 'ok'`);
    await settle();
    const made = (await current()).groups?.[0];
    check(
      'Group makes a group that is not drawn, and draws nothing new',
      made?.frame === false && (await groupItems()) === 0,
      JSON.stringify(made)
    );
    const g = made?.id ?? '';
    check(
      'it is selected and outlined round what it holds, with one box of handles that resizes what it holds',
      await evaluate<boolean>(`(() => {
        const o = ${ED()}.getOverlay();
        const a = ${ED()}.getGeometry().nodes.find(n => n.id === 'a');
        const b = ${ED()}.getGeometry().nodes.find(n => n.id === 'b');
        const box = o.selection[0]?.box;
        return o.selection.length === 1 && o.handles.length === 8 && JSON.stringify(o.resizeBox) === JSON.stringify(box) && !!box &&
          box.x === a.x && box.y === Math.min(a.y, b.y) && box.x + box.w === b.x + b.w;
      })()`)
    );
    check(
      'and said to be a group of two',
      (await evaluate<string>(`${ED()}.getAnnouncement()`)) ===
        'Group of 2 elements selected'
    );
    await pictureBoth('group-selected');
    await dbl(await centerOf('b'));
    check(
      'a double click on a member goes inside at that member, with no text field yet',
      sameSel(await now(), ['b'], g) && (await field()) === null,
      JSON.stringify(await now())
    );
    check(
      'and a faint outline shows the group while inside it',
      await evaluate<boolean>(
        `!!document.querySelector('.edit-canvas .drawsmith-entered[data-drawsmith-outline="${g}"]')`
      )
    );
    await pictureBoth('group-entered');
    await dbl(await centerOf('b'));
    check('a second double click edits its text', (await field()) === 'b');
    await key('Escape', 'Escape', 27);
    check(
      'Escape closes the field first',
      (await field()) === null && sameSel(await now(), ['b'], g)
    );
    await key('Escape', 'Escape', 27);
    check(
      'then goes out one level, to the group',
      sameSel(await now(), [g], null)
    );
    await key('Escape', 'Escape', 27);
    check('then clears', sameSel(await now(), [], null));

    // A frame's title, reached even when it has none.
    await load(BOARD);
    await evaluate(`${STORE()}.select(['a', 'b'])`);
    await evaluate(`${ED()}.focus()`);
    await key('g', 'KeyG', 71, MODG | ALT);
    await until(
      `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().groups.length === 1`
    );
    await settle();
    const frame = (await current()).groups?.[0];
    check(
      'Frame selection makes a titled frame',
      frame?.label === 'Frame' && frame.frame === undefined
    );
    const fid = frame?.id ?? '';
    await pictureBoth('frame-selected');
    await key('Enter', 'Enter', 13);
    check('Enter opens a selected frame’s title', (await field()) === fid);
    await key('a', 'KeyA', 65, MODG);
    await key('Backspace', 'Backspace', 8);
    await key('Enter', 'Enter', 13);
    await until(`${ED()}.getStatus() === 'ok'`);
    await settle();
    check(
      'an empty title stays empty',
      (await current()).groups?.[0]?.label === undefined
    );
    await evaluate(`${STORE()}.clearSelection()`);
    const fb = (await geometry()).groups.find(x => x.id === fid);
    const aBox = (await geometry()).nodes.find(n => n.id === 'a');
    // Open canvas in the strip, between the members.
    const strip = await at(
      ((aBox?.x ?? 0) + (aBox?.w ?? 0) + 330) / 2,
      (fb?.y ?? 0) + 8
    );
    await dbl(strip);
    check(
      'a double click in the title strip of a frame with no title opens it',
      (await field()) === fid
    );
    await browser.insertText('Checkout');
    await settle();
    await pictureBoth('frame-title-typing');
    await key('Enter', 'Enter', 13);
    await until(`${ED()}.getStatus() === 'ok'`);
    check(
      'and what is typed becomes its title',
      (await current()).groups?.[0]?.label === 'Checkout'
    );
    const below = await at(
      ((aBox?.x ?? 0) + (aBox?.w ?? 0) + 330) / 2,
      (fb?.y ?? 0) + (fb?.h ?? 0) - 4
    );
    await dbl(below);
    check(
      'a double click lower in the frame does not',
      (await field()) === null
    );

    // The second story: styling the container.
    const titled = (await geometry()).groups.find(x => x.id === fid);
    await click(await at((titled?.x ?? 0) + 24, (titled?.y ?? 0) + 12));
    check(
      'a click on the title selects the frame',
      sameSel(await now(), [fid], null)
    );
    await evaluate(
      `${ED()}.perform({ type: 'command', name: 'styleSelection', args: { style: { color: 'rose', fill: 'amber', shape: 'circle' } } })`
    );
    await until(`${ED()}.getStatus() === 'ok'`);
    const styled = await current();
    check(
      'a style given to a frame changes the frame alone',
      styled.groups?.[0]?.style?.color === 'rose' &&
        styled.nodes.every(n => n.style === undefined && n.shape === undefined),
      JSON.stringify(styled.groups?.[0])
    );
    await evaluate(
      `${ED()}.perform({ type: 'command', name: 'setFrame', args: { frame: false } })`
    );
    await until(
      `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().groups.length === 0`
    );
    check(
      'turned into a group, nothing of it is drawn, as one undo step',
      (await groupItems()) === 0 &&
        (await current()).groups?.[0]?.frame === false
    );
    await click(await centerOf('a'));
    check(
      'a click on a member selects the group',
      sameSel(await now(), [fid], null)
    );
    await evaluate(
      `${ED()}.perform({ type: 'command', name: 'styleSelection', args: { style: { fill: 'teal' } } })`
    );
    await until(`${ED()}.getStatus() === 'ok'`);
    const passed = await current();
    check(
      'a style given to a group that is not drawn reaches what it holds',
      passed.nodes
        .filter(n => n.group === fid)
        .every(n => n.style?.fill === 'teal') &&
        passed.groups?.[0]?.style?.fill === 'amber' &&
        (await nodeOf('c'))?.style === undefined
    );
    await key('z', 'KeyZ', 90, MODG);
    await key('z', 'KeyZ', 90, MODG);
    await until(
      `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().groups.length === 1`
    );
    check(
      'two undos give the frame back',
      (await current()).groups?.[0]?.frame === undefined
    );

    // The third story: a background box and the boxes on it grouped.
    await load({ ...BOARD, nodes: [BACK, ...BOARD.nodes] });
    const tl = await at(BACK.x - 12, BACK.y - 12);
    const br = await at(BACK.x + BACK.w + 12, BACK.y + BACK.h + 12);
    await drag(tl, br, 6);
    check(
      'a rectangle round the background takes it and the boxes on it',
      sameSel(await now(), ['back', 'a', 'b', 'c', 'ab', 'bc'], null),
      JSON.stringify(await now())
    );
    await key('g', 'KeyG', 71, MODG);
    await until(`${ED()}.getStatus() === 'ok'`);
    await settle();
    const board = await current();
    const bg = board.groups?.[0]?.id ?? '';
    check(
      'grouped, nothing new is drawn and the four are one group',
      (await groupItems()) === 0 &&
        board.groups?.length === 1 &&
        board.groups[0]?.frame === false &&
        ['back', 'a', 'b', 'c'].every(
          id => board.nodes.find(n => n.id === id)?.group === bg
        )
    );
    await click(await at(BACK.x + 20, BACK.y + 20));
    check(
      'a click on the background box selects the group',
      sameSel(await now(), [bg], null)
    );
    const before = await current();
    const from = await at(BACK.x + 20, BACK.y + 20);
    await drag(from, { x: from.x + 60, y: from.y + 40 }, 8, {
      modifiers: EXACT,
    });
    await until(`${ED()}.getStatus() === 'ok'`);
    await settle();
    const after = await current();
    const moved = (id: string) => {
      const p = before.nodes.find(n => n.id === id);
      const q = after.nodes.find(n => n.id === id);
      return { dx: (q?.x ?? 0) - (p?.x ?? 0), dy: (q?.y ?? 0) - (p?.y ?? 0) };
    };
    const d0 = moved('back');
    check(
      'a drag on the background box moves all four together',
      d0.dx > 0 &&
        d0.dy > 0 &&
        ['a', 'b', 'c'].every(
          id => JSON.stringify(moved(id)) === JSON.stringify(d0)
        ) &&
        JSON.stringify(moved('out')) === '{"dx":0,"dy":0}',
      JSON.stringify({ back: d0, a: moved('a'), out: moved('out') })
    );
    const order = await evaluate<string[]>(
      `${ED()}.getScene().items.filter(i => i.id !== undefined).map(i => i.part + ':' + i.id)`
    );
    check(
      'with the lines still above the background box',
      order.indexOf('node:back') >= 0 &&
        order.indexOf('node:back') < order.indexOf('edge:ab') &&
        after.nodes.find(n => n.id === 'back')?.backdrop === true
    );
    await pictureBoth('group-with-background');

    // Working inside: the member under the pointer, alone, kept in.
    const cAt = await centerOf('c');
    await dbl(cAt);
    check(
      'a double click goes inside at the member under the pointer',
      sameSel(await now(), ['c'], bg)
    );
    const c0 = await nodeOf('c');
    await drag(cAt, { x: cAt.x + 30, y: cAt.y + 90 }, 6, { modifiers: EXACT });
    await settle();
    const c1 = await nodeOf('c');
    check(
      'the next drag moves that member alone, and it stays in the group',
      (c1?.y ?? 0) > (c0?.y ?? 0) &&
        c1?.group === bg &&
        JSON.stringify(await nodeOf('a')) ===
          JSON.stringify(after.nodes.find(n => n.id === 'a'))
    );
    await click(await centerOf('a'));
    check(
      'inside, a click selects another member alone',
      sameSel(await now(), ['a'], bg)
    );
    const backAt = await at(BACK.x + 70, BACK.y + 50);
    await click(backAt);
    check(
      'and a click on the background box selects it alone',
      sameSel(await now(), ['back'], bg)
    );
    const b0 = await nodeOf('back');
    await drag(backAt, { x: backAt.x + 20, y: backAt.y + 10 }, 4, {
      modifiers: EXACT,
    });
    await settle();
    const b1 = await nodeOf('back');
    check(
      'inside, the background box is dragged alone and stays behind the lines',
      (b1?.x ?? 0) > (b0?.x ?? 0) &&
        JSON.stringify(await nodeOf('a')) ===
          JSON.stringify(after.nodes.find(n => n.id === 'a')) &&
        b1?.backdrop === true &&
        b1.group === bg
    );
    await click(await centerOf('out'));
    check(
      'a click outside the group leaves it',
      sameSel(await now(), ['out'], null)
    );

    // Inside a group with open canvas round its members, the rectangle
    // selects among them; nested groups go one level at a time, by pointer
    // and by key.
    await load({
      ...BOARD,
      groups: [
        { id: 'outer', frame: false },
        { id: 'inner', frame: false, group: 'outer' },
      ],
      nodes: BOARD.nodes.map(n =>
        n.id === 'a' || n.id === 'b'
          ? { ...n, group: 'inner' }
          : n.id === 'c'
            ? { ...n, group: 'outer' }
            : n
      ),
    });
    await click(await centerOf('a'));
    check(
      'nested: a click selects the outermost group',
      sameSel(await now(), ['outer'], null)
    );
    await dbl(await centerOf('a'));
    check(
      'one double click goes one level in',
      sameSel(await now(), ['inner'], 'outer')
    );
    await dbl(await centerOf('a'));
    check('and another one level more', sameSel(await now(), ['a'], 'inner'));
    const ga = (await geometry()).nodes.find(n => n.id === 'a');
    await drag(
      await at((ga?.x ?? 0) - 20, (ga?.y ?? 0) - 30),
      await at((ga?.x ?? 0) + (ga?.w ?? 0) + 330, (ga?.y ?? 0) + 90),
      5
    );
    check(
      'inside, the rectangle selects among the members',
      sameSel(await now(), ['a', 'b', 'ab'], 'inner'),
      JSON.stringify(await now())
    );
    await key('Escape', 'Escape', 27);
    check(
      'Escape goes out one level',
      sameSel(await now(), ['inner'], 'outer')
    );
    await key('Escape', 'Escape', 27);
    check('and one more', sameSel(await now(), ['outer'], null));
    await key('Enter', 'Enter', 13, ALT);
    check(
      'Alt+Enter goes inside as a double click does',
      (await now()).entered === 'outer'
    );
    await key('Enter', 'Enter', 13, ALT | SHIFT);
    check(
      'Alt+Shift+Enter comes out to the group',
      sameSel(await now(), ['outer'], null)
    );
    await dbl(await centerOf('a'));
    await click(await at(520, 330));
    check(
      'a click on open canvas goes all the way out',
      sameSel(await now(), [], null)
    );
    const ok = await evaluate<boolean>(
      `${ED()}.perform({ type: 'selectContents' })`
    );
    check(
      'selecting contents with nothing selected does nothing',
      ok === false
    );
    await evaluate(`${STORE()}.select(['outer'])`);
    await evaluate(`${ED()}.perform({ type: 'selectContents' })`);
    check(
      'select contents enters a group and selects what it holds',
      sameSel(await now(), ['inner', 'c'], 'outer')
    );

    check(
      'no console errors from groups and frames',
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
    );
  }

  // Two canvases on one page.
  console.log('\ntwo canvases');
  await browser.goto(`${ORIGIN}/edit.html?two`);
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

  // Where editors like this one have gone wrong in Safari: handles and the
  // grid across zooms, the browser's own context menu, a drag that leaves
  // the canvas or the window, cut, and chords the browser might take.
  console.log('\nhandles, the grid, menus, drags out and chords');
  {
    await browser.goto(`${ORIGIN}/edit.html`);
    check('the architecture sample is drawn again', await ready());
    await evaluate('document.fonts.ready.then(() => true)');
    await settle();
    const errorsBefore = errors.length;
    const canvasBox = () =>
      evaluate<{ x: number; y: number; w: number; h: number }>(
        "(() => { const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()"
      );
    const viewOn = async (id: string, zoom: number) => {
      const b = (await geometry()).nodes.find(n => n.id === id);
      if (!b) throw new Error(`no node ${id}`);
      await evaluate(
        `(() => { const v = ${ED()}.viewport; const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); v.set({ x: r.width / 2 - ${(b.x + b.w / 2) * zoom}, y: r.height / 2 - ${(b.y + b.h / 2) * zoom}, zoom: ${zoom} }); })()`
      );
      await settle();
    };

    // Handles are the same size on screen at every zoom.
    await evaluate(`${STORE()}.select(['ORD'])`);
    const sides: string[] = [];
    let handlesOk = true;
    for (const zoom of [0.5, 1, 2, 4]) {
      await viewOn('ORD', zoom);
      const r = await evaluate<{ n: number; w: number; h: number }>(
        "(() => { const hs = [...document.querySelectorAll('.edit-canvas .drawsmith-handles rect[data-drawsmith-handle]')]; const r = hs.map(h => h.getBoundingClientRect()); return { n: hs.length, w: Math.max(...r.map(b => b.width)), h: Math.max(...r.map(b => b.height)) }; })()"
      );
      sides.push(
        `${zoom * 100}%: ${r.n} of ${r.w.toFixed(2)} by ${r.h.toFixed(2)}`
      );
      handlesOk &&=
        r.n === 8 && Math.abs(r.w - 8) <= 0.5 && Math.abs(r.h - 8) <= 0.5;
      if (zoom === 1) await shotPair('selection-handles');
    }
    check(
      'the eight resize handles are 8 pixels on screen at 50%, 100%, 200% and 400%',
      handlesOk,
      sides.join('; ')
    );

    // The grid: lines a pixel wide, a cell apart and as strong at every
    // zoom where it is drawn at full strength. Read from the pixels shown,
    // along a row through the middle of a cell, over empty canvas.
    const SIZE = 40;
    await evaluate(
      `${ED()}.perform({ type: 'command', name: 'setGrid', args: { grid: 'lines' } }); ${ED()}.perform({ type: 'command', name: 'setGridSize', args: { size: ${SIZE} } })`
    );
    await until(
      `document.querySelector('.edit-canvas svg')?.dataset.drawsmithGrid === 'lines' && document.querySelector('.edit-canvas .drawsmith-grid pattern')?.getAttribute('width') === '${SIZE}'`
    );
    await evaluate(`${STORE()}.clearSelection()`);
    const lines: string[] = [];
    let gridOk = true;
    let strength = 0;
    for (const zoom of [0.5, 1, 2, 4]) {
      const box = await canvasBox();
      // A view whose top left corner is far from the drawing.
      await evaluate(
        `${ED()}.viewport.set({ x: ${box.w} + 4000 * ${zoom}, y: ${box.h} + 4000 * ${zoom}, zoom: ${zoom} })`
      );
      await settle();
      await Bun.sleep(50);
      const cell = SIZE * zoom;
      const row = await evaluate<{ x: number; y: number }>(
        `(() => { const ed = ${ED()}; const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); const c = ed.viewport.toCanvas(r.left + 20, r.top + 20); const y = Math.floor(c.y / ${SIZE}) * ${SIZE} + ${SIZE}; const p = ed.viewport.toClient(c.x, y); return { x: Math.ceil(r.left + 20), y: Math.round(p.y) }; })()`
      );
      const width = Math.min(Math.floor(box.w) - 40, Math.round(cell * 6));
      const png = await browser.screenshot(
        { x: row.x, y: row.y, width, height: 1 },
        1
      );
      const read = await evaluate<{
        runs: number[];
        gaps: number[];
        peak: number;
      }>(
        `(async () => {
          const bytes = Uint8Array.from(atob(${JSON.stringify(Buffer.from(png).toString('base64'))}), c => c.charCodeAt(0));
          const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
          const c = new OffscreenCanvas(bitmap.width, bitmap.height);
          const g = c.getContext('2d');
          g.drawImage(bitmap, 0, 0);
          const d = g.getImageData(0, 0, bitmap.width, 1).data;
          const lum = [];
          for (let i = 0; i < d.length; i += 4) lum.push(d[i] + d[i + 1] + d[i + 2]);
          const bg = [...lum].sort((a, b) => a - b)[Math.floor(lum.length / 2)];
          const ink = lum.map(v => Math.abs(v - bg));
          const peak = Math.max(...ink);
          const runs = [], starts = [];
          for (let i = 0; i < ink.length; i++) {
            if (ink[i] <= peak / 3) continue;
            let j = i;
            while (j + 1 < ink.length && ink[j + 1] > peak / 3) j++;
            runs.push(j - i + 1);
            starts.push((i + j) / 2);
            i = j;
          }
          const gaps = starts.slice(1).map((s, k) => s - starts[k]);
          return { runs, gaps, peak };
        })()`
      );
      const wide = Math.max(...read.runs);
      const apart = read.gaps.length
        ? read.gaps.reduce((a, b) => a + b, 0) / read.gaps.length
        : Number.NaN;
      if (zoom === 1) strength = read.peak;
      lines.push(
        `${zoom * 100}%: ${read.runs.length} lines, widest ${wide} px, ${apart.toFixed(1)} px apart, strength ${read.peak}`
      );
      gridOk &&=
        read.runs.length >= 3 &&
        wide <= 2 &&
        Math.abs(apart - cell) <= 1 &&
        (strength === 0 || read.peak >= strength / 2);
      if (zoom === 2) await shotPair('grid');
    }
    check(
      'the grid draws lines one pixel wide (two at most where they fall between pixels), a cell apart and as strong, at 50%, 100%, 200% and 400%',
      gridOk,
      lines.join('; ')
    );
    await evaluate(`${STORE()}.undo(); ${STORE()}.undo()`);
    await until(
      `!document.querySelector('.edit-canvas svg')?.dataset.drawsmithGrid || document.querySelector('.edit-canvas svg').dataset.drawsmithGrid === 'none'`,
      3000
    );
    await evaluate(`${ED()}.viewport.fit()`);
    await settle();

    // The browser's own context menu stays shut whenever the editor opens
    // its own, by the pointer or by a key.
    await evaluate(`(() => {
      window.__menus = [];
      window.addEventListener('contextmenu', e => window.__menus.push(e.defaultPrevented));
    })()`);
    await evaluate(`${STORE()}.clearSelection()`);
    const on = await centerOf('ORD');
    await mouse('mouseMoved', on);
    await mouse('mousePressed', on, 0, false, { button: 'right' });
    await mouse('mouseReleased', on, 0, false, { button: 'right' });
    await settle();
    const byPointer = await evaluate<{ menu: boolean; events: boolean[] }>(
      `({ menu: !!${ED()}.getContextMenu() && !!document.querySelector('.edit-menu'), events: window.__menus.slice() })`
    );
    await shotPair('context-menu');
    check(
      "a right click opens the editor's menu, and the browser's own is kept shut",
      byPointer.menu &&
        byPointer.events.length >= 1 &&
        byPointer.events.every(Boolean),
      JSON.stringify(byPointer)
    );
    await key('Escape', 'Escape', 27);
    await evaluate(`${ED()}.closeContextMenu()`);
    await evaluate(`window.__menus = []; ${STORE()}.select(['ORD'])`);
    await evaluate("document.querySelector('.edit-canvas svg').focus()");
    const byKeys: string[] = [];
    let keysOk = true;
    for (const [name, k, mods] of [
      ['Shift+F10', { key: 'F10', code: 'F10', keyCode: 121 }, SHIFT],
      [
        'the ContextMenu key',
        { key: 'ContextMenu', code: 'ContextMenu', keyCode: 93 },
        0,
      ],
    ] as const) {
      await evaluate(
        "window.__menus = []; document.querySelector('.edit-canvas svg').focus()"
      );
      await browser.key('down', k, mods);
      await browser.key('up', k, mods);
      await settle();
      const r = await evaluate<{
        menu: boolean;
        input: string;
        selection: string;
        events: boolean[];
      }>(
        `({ menu: !!${ED()}.getContextMenu(), input: ${ED()}.getContextMenu()?.input ?? '', selection: [...${STORE()}.getState().selection].join(), events: window.__menus.slice() })`
      );
      byKeys.push(`${name}: ${JSON.stringify(r)}`);
      keysOk &&=
        r.menu &&
        r.input === 'keyboard' &&
        r.events.every(Boolean) &&
        r.selection === 'ORD';
      await evaluate(`${ED()}.closeContextMenu()`);
      await settle();
    }
    check(
      "Shift+F10 and the ContextMenu key open the editor's menu, and any contextmenu event they bring is kept from the browser",
      keysOk,
      byKeys.join('; ')
    );

    // A drag that leaves the canvas keeps following the pointer, and ends
    // where it is let go.
    {
      await evaluate(`${STORE()}.clearSelection()`);
      await viewOn('ORD', 1);
      const box = await canvasBox();
      const from = await centerOf('ORD');
      const before = (await geometry()).nodes.find(n => n.id === 'ORD');
      // Out over the page's bar above the canvas, and let go there.
      const out = { x: from.x + 60, y: box.y - 20 };
      await drag(from, out, 12);
      const after = (await geometry()).nodes.find(n => n.id === 'ORD');
      const st = await state();
      check(
        'a drag let go outside the canvas moves the node all the way and ends',
        !!before &&
          !!after &&
          Math.abs(after.x - before.x - 60) <= 1 &&
          Math.abs(after.y - before.y - (out.y - from.y)) <= 1 &&
          !st.gesture &&
          st.canUndo,
        `moved ${after && before ? `${after.x - before.x}, ${after.y - before.y}` : '?'}, pointer ${60}, ${(out.y - from.y).toFixed(1)}; gesture ${st.gesture}`
      );
      await evaluate(`${STORE()}.undo()`);
      await settle();

      // Out of the window altogether, and let go there.
      const from2 = await centerOf('ORD');
      const gone = { x: -40, y: from2.y - 30 };
      await drag(from2, gone, 12);
      await settle();
      const st2 = await state();
      const rest = await evaluate<boolean>(
        `(() => { const o = ${ED()}.getOverlay(); return o.marquee === null && o.guides.length === 0 && o.drop == null; })()`
      );
      // The next press on empty canvas is an ordinary one.
      const empty = await emptyPoint();
      if (empty) await click(empty);
      const after2 = await state();
      check(
        'a drag let go outside the window ends, and the next click is an ordinary one',
        !st2.gesture &&
          rest &&
          after2.selection.length === 0 &&
          !after2.gesture,
        JSON.stringify({
          gesture: st2.gesture,
          rest,
          selection: after2.selection,
        })
      );
      if ((await state()).canUndo) await evaluate(`${STORE()}.undo()`);
      await settle();
    }

    // Cut through the browser's own cut event, and one undo.
    {
      await evaluate(`${STORE()}.select(['ORD'])`);
      const before = await doc();
      const cut = await evaluate<{ types: string[]; gone: boolean }>(`(() => {
        const svg = document.querySelector('.edit-canvas svg');
        const data = new DataTransfer();
        svg.dispatchEvent(new ClipboardEvent('cut', { clipboardData: data, bubbles: true, cancelable: true }));
        return { types: [...data.types], gone: !${STORE()}.getState().doc.nodes.some(n => n.id === 'ORD') };
      })()`);
      check(
        'a cut event writes the selection in our own form and as text, and takes it out',
        cut.gone &&
          cut.types.includes('application/vnd.drawsmith.fragment+json') &&
          cut.types.includes('text/plain'),
        cut.types.join(', ')
      );
      await evaluate(`${STORE()}.undo()`);
      await settle();
      check('and one undo puts it back', (await doc()) === before);
    }

    // Copy and paste through the keys, with the browser's own clipboard.
    if (browser.grantClipboard) {
      await browser.grantClipboard();
      const MODC = process.platform === 'darwin' ? META : CTRL;
      await evaluate(`${STORE()}.select(['ORD'])`);
      await evaluate("document.querySelector('.edit-canvas svg').focus()");
      const count = (JSON.parse(await doc()) as DiagramDoc).nodes.length;
      await key('c', 'KeyC', 67, MODC, { commands: ['copy'] });
      await key('v', 'KeyV', 86, MODC, { commands: ['paste'] });
      const pasted = await until(
        `${STORE()}.getState().doc.nodes.length === ${count + 1}`,
        5000
      );
      check(
        "the copy and paste chords go through the browser's own clipboard and add a copy",
        pasted,
        `${count} -> ${(JSON.parse(await doc()) as DiagramDoc).nodes.length}`
      );
      await evaluate(`${STORE()}.undo()`);
      await settle();
    } else
      checks.notDriven(
        "the copy and paste chords go through the browser's own clipboard and add a copy",
        "Playwright's WebKit on a Mac shares the system pasteboard, which a check must not overwrite"
      );

    // Every chord the editor binds reaches the page, and the editor keeps
    // it from the browser. Which chords a browser keeps for itself before
    // the page sees them (closing a tab, its developer tools) cannot be
    // shown headless.
    {
      const MODC = process.platform === 'darwin' ? META : CTRL;
      const apple = process.platform === 'darwin';
      const BITS: Record<string, number> = {
        Shift: SHIFT,
        Alt: ALT,
        Ctrl: CTRL,
        Meta: META,
        Mod: MODC,
      };
      const CODES: Record<string, [string, number]> = {
        ']': ['BracketRight', 221],
        '[': ['BracketLeft', 219],
      };
      await evaluate(`(() => {
        window.__keys = [];
        window.addEventListener('keydown', e => window.__keys.push((e.metaKey ? 'Meta+' : '') + (e.ctrlKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '') + (e.shiftKey ? 'Shift+' : '') + e.code + (e.defaultPrevented ? '' : ' not kept')));
      })()`);
      const tried: string[] = [];
      const missed: string[] = [];
      for (const b of DEFAULT_BINDINGS) {
        const parts = b.keys.split('+');
        const last = parts.pop() as string;
        if (!parts.some(p => p === 'Mod' || p === 'Meta' || p === 'Ctrl'))
          continue;
        if (b.platform && b.platform !== (apple ? 'apple' : 'other')) continue;
        // A host's own action is kept only when the host handles it, and
        // this page handles none.
        if ('action' in b && b.action.type === 'host') continue;
        const mods = parts.reduce((m, p) => m | (BITS[p] ?? 0), 0);
        // Cmd with C, X or V alone would reach the system pasteboard in
        // WebKit; none is bound, but the driver refuses them anyway.
        const [code, keyCode] = CODES[last] ?? [
          `Key${last.toUpperCase()}`,
          last.toUpperCase().charCodeAt(0),
        ];
        // Paste style does something only with a style copied from
        // another element.
        if ('action' in b && b.action.type === 'pasteStyle')
          await evaluate(
            `${STORE()}.apply([{ op: 'update', id: 'PAY', set: { style: { fill: 'violet' } } }]); ${STORE()}.select(['PAY']); ${ED()}.perform({ type: 'copyStyle' })`
          );
        await evaluate(`${STORE()}.select(['ORD']); window.__keys = []`);
        await evaluate("document.querySelector('.edit-canvas svg').focus()");
        const k: Key = { key: last.toLowerCase(), code, keyCode };
        await browser.key('down', k, mods);
        await browser.key('up', k, mods);
        await settle();
        const seen = await evaluate<string[]>('window.__keys.slice()');
        const mine = seen.find(x => x.includes(code));
        tried.push(b.keys);
        if (!mine || mine.endsWith(' not kept'))
          missed.push(`${b.keys}: ${mine ?? 'never seen'}`);
        await evaluate(`${ED()}.closeContextMenu?.()`);
        const palette = await evaluate<boolean>(
          "!!document.querySelector('dialog[open]')"
        );
        if (palette) await key('Escape', 'Escape', 27);
        await evaluate(
          `(() => { const s = ${STORE()}; while (s.getState().canUndo) s.undo(); })()`
        );
        await settle();
      }
      check(
        'every chord the editor binds with Cmd or Ctrl reaches the page and is kept from the browser',
        tried.length > 10 && missed.length === 0,
        `${tried.length} chords${missed.length ? `; ${missed.join('; ')}` : ''}`
      );
    }

    check(
      'no console errors from handles, the grid, menus, drags out and chords',
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
    );
  }

  // Selecting by keyboard: Alt with . and , steps through reading order,
  // Alt+Enter and Alt+Shift+Enter go into a frame and out, Alt+E follows
  // an edge, Shift adds, and Tab still leaves the canvas.
  console.log('\nselecting by keyboard');
  {
    const errorsBefore = errors.length;
    const canvasSel = '.edit-canvas svg';
    const selected = async () => (await state()).selection;
    const said = () =>
      evaluate<string>(
        "document.querySelector('.drawsmith-canvas [role=status]').textContent"
      );
    const walkKey = async (
      k: string,
      code: string,
      vk: number,
      mods = 0
    ): Promise<string[]> => {
      await key(k, code, vk, ALT | mods);
      return selected();
    };
    const next = (mods = 0) => walkKey('.', 'Period', 190, mods);
    const inside = () => walkKey('Enter', 'Enter', 13);
    const outside = () => walkKey('Enter', 'Enter', 13, SHIFT);
    const follow = () => walkKey('e', 'KeyE', 69);
    /** The focus ring's box on screen, or null when none is drawn. */
    const ring = () =>
      evaluate<Rect | null>(
        `(() => { const r = document.querySelector('${canvasSel} .drawsmith-focus')?.getBoundingClientRect(); return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null; })()`
      );

    await browser.goto(`${ORIGIN}/edit.html`);
    check('the architecture sample is drawn for walking', await ready());
    await evaluate('document.fonts.ready.then(() => true)');
    await evaluate(`${ED()}.viewport.fit(); ${STORE()}.clearSelection()`);
    await evaluate(`document.querySelector('${canvasSel}').focus()`);
    await settle();
    const d = JSON.parse(await doc()) as DiagramDoc;
    const frames = new Set((d.groups ?? []).map(g => g.id));
    const parent = (id: string) => d.nodes.find(n => n.id === id)?.group;

    const first = await next();
    check(
      'from nothing selected, Alt+. selects the first element, a frame',
      first.length === 1 &&
        frames.has(first[0] ?? '') &&
        /1/.test(await said()),
      `${first.join(' ')}: ${await said()}`
    );
    check(
      'with a focus ring round it',
      (await ring()) !== null &&
        (await evaluate<boolean>(
          `document.activeElement === document.querySelector('${canvasSel}')`
        ))
    );

    // On through the top level to an edge between frames.
    let edge: string | undefined;
    for (let i = 0; i < 12 && edge === undefined; i++)
      edge = (await next()).find(id => d.edges.some(e => e.id === id));
    check(
      'Alt+. walks on through the top level to an edge',
      edge !== undefined && (await ring()) !== null,
      edge ?? (await selected()).join(' ')
    );
    await Bun.sleep(300);
    await shotPair('walk-1-edge');

    // Into the Edge frame and out again.
    let at: string[] = await selected();
    for (let i = 0; i < 12 && at[0] !== 'Edge'; i++) at = await next();
    const member = await inside();
    check(
      'Alt+Enter on a frame selects its first member',
      at[0] === 'Edge' &&
        member.length === 1 &&
        parent(member[0] ?? '') === 'Edge',
      `${at.join(' ')} -> ${member.join(' ')}`
    );
    await Bun.sleep(300);
    await shotPair('walk-2-inside-frame');
    const sibling = await next();
    check(
      'Alt+. walks on among the frame’s members',
      sibling.length === 1 &&
        sibling[0] !== member[0] &&
        (parent(sibling[0] ?? '') === 'Edge' ||
          d.edges.some(
            e =>
              e.id === sibling[0] &&
              parent(e.from) === 'Edge' &&
              parent(e.to) === 'Edge'
          )),
      sibling.join(' ')
    );
    check(
      'and Alt+Shift+Enter goes back out to the frame',
      (await outside()).join(' ') === 'Edge'
    );

    // Along edges: from a node to the node at the other end of one of
    // its edges, the next edge each time.
    const from = (await inside())[0] ?? '';
    const reached = await follow();
    const ends = d.edges
      .filter(e => e.from === from || e.to === from)
      .map(e => (e.from === from ? e.to : e.from));
    check(
      'Alt+E follows an edge to the node at its other end',
      reached.length === 1 && ends.includes(reached[0] ?? ''),
      `${from} -> ${reached.join(' ')} (ends ${ends.join(' ')})`
    );
    const further = await follow();
    const onward = d.edges
      .filter(e => e.from === reached[0] || e.to === reached[0])
      .map(e => (e.from === reached[0] ? e.to : e.from));
    check(
      'and again from there',
      further.length === 1 && onward.includes(further[0] ?? ''),
      `${reached.join(' ')} -> ${further.join(' ')}`
    );
    await Bun.sleep(300);
    await shotPair('walk-3-followed');

    // Adding the next elements to the selection.
    const base = further[0] ?? '';
    await next(SHIFT);
    const grown = await next(SHIFT);
    check(
      'Alt+Shift+. adds the next element to the selection, twice',
      grown.length === 3 && grown[0] === base,
      grown.join(' ')
    );
    check(
      'the status region says the selection',
      /3|selected/.test(await said()),
      await said()
    );

    // Escape, then from nothing again; then out of the walk by Tab.
    await key('Escape', 'Escape', 27);
    check(
      'after Escape, Alt+. starts again at the first element',
      (await next()).join(' ') === first.join(' ')
    );
    await key('Tab', 'Tab', 9);
    check(
      'Tab still leaves the canvas',
      !(await evaluate<boolean>(
        `document.activeElement === document.querySelector('${canvasSel}')`
      ))
    );

    // Out of view: zoomed in on one corner, a walk brings what it reaches
    // into view.
    await evaluate(`document.querySelector('${canvasSel}').focus()`);
    await evaluate(
      `(() => { const v = ${ED()}.viewport; v.set({ x: 0, y: 0, zoom: 2.5 }); })()`
    );
    await settle();
    let shown = true;
    for (let i = 0; i < 6; i++) {
      const sel = (await next())[0] ?? '';
      await Bun.sleep(350);
      const g = await geometry();
      const box =
        g.nodes.find(n => n.id === sel) ?? g.groups.find(n => n.id === sel);
      const view = await evaluate<{
        x: number;
        y: number;
        w: number;
        h: number;
      }>(`${ED()}.viewport.visibleRect()`);
      if (
        box &&
        box.w < view.w &&
        box.h < view.h &&
        (box.x < view.x - 1 ||
          box.y < view.y - 1 ||
          box.x + box.w > view.x + view.w + 1 ||
          box.y + box.h > view.y + view.h + 1)
      )
        shown = false;
    }
    check('a walk brings what it reaches into view', shown);

    // Far away, merged: the ring still shows where the selection is.
    await chooseSample('large');
    const big = await until(
      `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().nodes.length === 2000`,
      120_000
    );
    if (big) {
      await Bun.sleep(500);
      const gl = await geometry();
      const node = gl.nodes[1000];
      const zoom = 3 / 56;
      if (node)
        await evaluate(
          `(() => { const v = ${ED()}.viewport; const r = document.querySelector('${canvasSel}').getBoundingClientRect(); v.set({ x: r.width / 2 - ${node.x + node.w / 2} * ${zoom}, y: r.height / 2 - ${node.y + node.h / 2} * ${zoom}, zoom: ${zoom} }); })()`
        );
      await evaluate(
        `${STORE()}.select(['${node?.id}']); document.querySelector('${canvasSel}').focus()`
      );
      await settle();
      // Right along the row: an edge, then the next node.
      const steps: string[] = [];
      let right: string[] = [];
      for (let i = 0; i < 4; i++) {
        right = await walkKey('ArrowRight', 'ArrowRight', 39);
        steps.push(right.join(' '));
        if (gl.nodes.some(n => n.id === right[0])) break;
      }
      await Bun.sleep(350);
      const r = await ring();
      check(
        'far away, with nodes merged, Alt+→ moves on and a ring 14 px or more across shows where',
        (await evaluate<string | null>(
          `document.querySelector('${canvasSel}').getAttribute('data-drawsmith-far')`
        )) === '2' &&
          right.length === 1 &&
          right[0] !== node?.id &&
          gl.nodes.some(n => n.id === right[0]) &&
          r !== null &&
          r.w >= 14 &&
          r.h >= 14,
        `${steps.join(' -> ')}, ring ${JSON.stringify(r)}`
      );
      await shotPair('walk-4-far');
    } else check('the 2,000-node sample is drawn for walking', false);

    check(
      'no console errors from selecting by keyboard',
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
    );
  }

  // A host's canConnect, and marks changed at speed.
  console.log('\ncanConnect and marks');
  {
    await browser.goto(`${ORIGIN}/edit.html`);
    check('the architecture sample is drawn again', await ready());
    await evaluate('document.fonts.ready.then(() => true)');
    await settle();
    const errorsBefore = errors.length;
    const g = await geometry();
    const [first, second, third] = g.nodes;
    if (!first || !second || !third) throw new Error('too few nodes');
    /** The right connection point of node `id` on screen. */
    async function rightPoint(id: string): Promise<Point> {
      const b = (await geometry()).nodes.find(n => n.id === id) as Rect;
      const zoom = await evaluate<number>(`${ED()}.viewport.get().zoom`);
      return toScreen({ x: b.x + b.w + 20 / zoom, y: b.y + b.h / 2 });
    }
    const status = () =>
      evaluate<string>(
        "document.querySelector('.drawsmith-canvas [role=status]').textContent"
      );
    // Nothing goes into the second node, with a reason.
    await evaluate(
      `${ED()}.setCanConnect(q => q.to.id === '${second.id}' ? { allowed: false, reason: 'takes no input' } : true)`
    );
    const before = await doc();
    await evaluate(`${STORE()}.select(['${first.id}'])`);
    await settle();
    await drag(await rightPoint(first.id), await centerOf(second.id), 12, {
      hold: true,
    });
    const refused = await evaluate<{
      id: string;
      reason: string;
      drawn: string;
    } | null>(`(() => {
      const r = ${ED()}.getOverlay().connect?.refused;
      const el = document.querySelector('.drawsmith-refused');
      return r ? { id: r.id, reason: r.reason, drawn: el?.textContent ?? '' } : null;
    })()`);
    check(
      'dragging onto a refused node draws it refused with the host’s reason',
      refused?.id === second.id &&
        refused.reason === 'takes no input' &&
        refused.drawn === 'takes no input',
      JSON.stringify(refused)
    );
    await shot('connect-1-refused');
    await mouse('mouseReleased', await centerOf(second.id));
    await settle();
    check(
      'and dropping there changes nothing and says why',
      (await doc()) === before &&
        (await status()) === 'Not connected: takes no input',
      await status()
    );
    // Only the third node's left point is open; its body takes it.
    await evaluate(
      `${ED()}.setCanConnect(q => q.to.id !== '${third.id}' || q.to.port === 'left')`
    );
    await evaluate(`${STORE()}.select(['${first.id}'])`);
    await settle();
    await drag(await rightPoint(first.id), await centerOf(third.id), 12, {
      hold: true,
    });
    const offered = await evaluate<string[]>(
      `Array.from(document.querySelectorAll('.drawsmith-connect circle[data-drawsmith-port-node="${third.id}"]'), c => c.getAttribute('data-drawsmith-port'))`
    );
    await mouse('mouseReleased', await centerOf(third.id));
    await settle();
    const made = (JSON.parse(await doc()) as DiagramDoc).edges.find(
      e => e.from === first.id && e.to === third.id && e.toPort === 'left'
    );
    check(
      'only the points canConnect allows are offered, and a drop on the body takes one',
      offered.join() === 'left' && made !== undefined,
      `offered ${offered.join()}`
    );
    // Alt+C is asked too.
    await evaluate(
      `${ED()}.setCanConnect(() => ({ allowed: false, reason: 'not today' })); ${STORE()}.select(['${first.id}', '${second.id}']); document.querySelector('.edit-canvas svg').focus()`
    );
    const edgesBefore = (JSON.parse(await doc()) as DiagramDoc).edges.length;
    await key('c', 'KeyC', 67, ALT);
    check(
      'Alt+C asks canConnect and says its reason',
      (JSON.parse(await doc()) as DiagramDoc).edges.length === edgesBefore &&
        (await status()) === 'Not connected: not today',
      await status()
    );
    await evaluate(`${ED()}.setCanConnect(undefined)`);
    await key('c', 'KeyC', 67, ALT);
    check(
      'without canConnect Alt+C connects them',
      (JSON.parse(await doc()) as DiagramDoc).edges.length === edgesBefore + 1
    );

    // A hundred marks changed ten times a second on 200 nodes: no new
    // scene, no element added or removed, only the mark attribute written
    // on the items whose mark changed, and every frame under the bar.
    await chooseSample('services-200');
    check(
      'the 200-node sample is drawn for marks',
      await until(
        `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().nodes.length === 200`,
        60_000
      )
    );
    await Bun.sleep(300);
    await evaluate(`${ED()}.viewport.fit()`);
    await settle();
    await pace.sample(30);
    type MarkRun = {
      busy: number[];
      changes: number;
      attributes: number;
      other: string[];
      childList: number;
      sameScene: boolean;
      sameGeometry: boolean;
      drawn: number;
      expected: number;
    };
    let markRun: MarkRun | null = null;
    const marked = await holdFrames(pace, async () => {
      const r = await evaluate<MarkRun>(`new Promise(done => {
        const ed = ${ED()};
        const scene = ed.getScene();
        const geometry = ed.getGeometry();
        const ids = [...geometry.nodes.slice(0, 80).map(n => n.id), ...geometry.edges.slice(0, 20).map(e => e.id)];
        const words = ['waiting', 'running', 'done', 'failed', 'flowing'];
        const out = { busy: [], changes: 0, attributes: 0, other: [], childList: 0, sameScene: true, sameGeometry: true, drawn: 0, expected: 0 };
        const root = document.querySelector('.edit-canvas svg').parentElement;
        const watch = new MutationObserver(records => {
          for (const m of records)
            if (m.type === 'childList') out.childList++;
            else if (m.attributeName === 'data-drawsmith-mark') out.attributes++;
            else out.other.push(m.attributeName);
        });
        watch.observe(root, { subtree: true, childList: true, attributes: true });
        let frame = 0;
        let round = 0;
        const tick = () => {
          frame++;
          // Ten times a second at sixty frames.
          if (frame % 6 === 0) {
            const start = window.__frameStart || performance.now();
            round++;
            const next = {};
            ids.forEach((id, i) => { next[id] = words[(i + round) % words.length]; });
            ed.marks.set(next);
            out.changes++;
            const ch = new MessageChannel();
            ch.port1.onmessage = () => out.busy.push(performance.now() - start);
            ch.port2.postMessage(0);
          }
          if (round < 20) requestAnimationFrame(tick);
          else {
            watch.takeRecords();
            watch.disconnect();
            out.sameScene = ed.getScene() === scene;
            out.sameGeometry = ed.getGeometry() === geometry;
            out.drawn = document.querySelectorAll('.edit-canvas [data-drawsmith-mark]').length;
            const wanted = new Set(ids);
            out.expected = [...document.querySelectorAll('.edit-canvas [data-drawsmith-id]')].filter(g => wanted.has(g.dataset.drawsmithId)).length;
            ed.marks.set({});
            done(out);
          }
        };
        requestAnimationFrame(tick);
      })`);
      markRun = r;
      return { busy: r.busy, ok: true };
    });
    const mr = markRun as MarkRun | null;
    console.log(
      `     marks: ${mr?.changes} changes of 100 marks; ${mr?.attributes} attribute writes, ${mr?.childList} elements added or removed, ${mr?.other.length} other attributes; ${frameTimes(mr?.busy ?? [])}`
    );
    check(
      'changing a hundred marks ten times a second builds no new scene or layout',
      mr?.sameScene === true && mr.sameGeometry === true
    );
    check(
      'and only writes the mark on the items whose mark changed',
      mr !== null &&
        mr.childList === 0 &&
        mr.other.length === 0 &&
        mr.attributes > 0 &&
        mr.attributes <= mr.changes * (100 + 20),
      `${mr?.attributes} writes, ${mr?.childList} added or removed, other: ${mr?.other.slice(0, 5).join()}`
    );
    check(
      'with every frame under the bar (p95 at or under 16.7 ms)',
      marked.ok,
      marked.detail,
      { timing: marked.rest }
    );
    check(
      'every marked item in the page carries its mark',
      (mr?.drawn ?? 0) > 0 && mr?.drawn === mr?.expected,
      `${mr?.drawn} of ${mr?.expected}`
    );
    check(
      'no console errors from canConnect and marks',
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
    );
  }

  // The hands people bring from draw.io, Figma and tldraw: each modifier's
  // meaning on each gesture (and the old meanings gone), copies by Alt and
  // drag, Shift keeping to an axis, the rectangle taking lines and, with
  // Alt, what it touches, selecting beneath, a step in paint order passing
  // only what overlaps, the small commands, a frame's body, and what was
  // found by hand.
  console.log('\nthe hands people bring');
  {
    await browser.goto(`${ORIGIN}/edit.html`);
    await ready();
    const errorsBefore = errors.length;
    /* x lies under a's right part and over nothing else; b is a little
       lower than a, so a drag of a along snaps into line with it; F holds
       c and d with room in its body beside the line between them; G is a
       frame with bounds of its own that holds g. */
    const HANDS: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      groups: [
        { id: 'F', label: 'Frame' },
        { id: 'G', label: 'Sized', x: 700, y: 300, w: 300, h: 260 },
      ],
      nodes: [
        { id: 'x', label: 'Under', x: 60, y: 20, w: 160, h: 80 },
        { id: 'b', label: 'Beta', x: 340, y: 6, w: 120, h: 60 },
        { id: 'a', label: 'Alpha', x: 0, y: 0, w: 120, h: 60 },
        { id: 'c', label: 'Gamma', x: 0, y: 300, w: 120, h: 60, group: 'F' },
        { id: 'd', label: 'Delta', x: 0, y: 520, w: 120, h: 60, group: 'F' },
        { id: 'g', label: 'Inside', x: 760, y: 380, w: 120, h: 60, group: 'G' },
      ],
      edges: [
        { id: 'ab', from: 'a', to: 'b' },
        { id: 'cd', from: 'c', to: 'd' },
      ],
    };
    const load = async () => {
      await evaluate(`${STORE()}.load(${JSON.stringify(HANDS)})`);
      await until(
        `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry()?.nodes.length === ${HANDS.nodes.length}`
      );
      await evaluate(`${ED()}.viewport.set({ x: 160, y: 120, zoom: 1 })`);
      await settle();
    };
    await load();
    const start = await doc();
    const current = async () => JSON.parse(await doc()) as DiagramDoc;
    const nodeOf = async (id: string) =>
      (await current()).nodes.find(n => n.id === id);
    const count = async () => (await current()).nodes.length;
    const steps = () =>
      evaluate<number>(`${STORE()}.getState().history.undo.length`);
    const selected = async () => (await state()).selection;
    /** Undoes, and waits for the picture to be drawn from the document. */
    const undo = async () => {
      await evaluate(`${STORE()}.undo()`);
      await until(
        `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry()?.nodes.length === ${STORE()}.getState().doc.nodes.length && ${STORE()}.getState().doc.nodes.every(n => { const b = ${ED()}.getGeometry().nodes.find(g => g.id === n.id); return b && b.x === n.x && b.y === n.y; })`
      );
      await settle();
    };
    /** The point of the canvas `p` (canvas units) on screen. */
    const at = (p: Point) => toScreen(p);
    const middleOf = async (id: string) => {
      const g = await geometry();
      const b =
        g.nodes.find(n => n.id === id) ?? g.groups.find(n => n.id === id);
      if (!b) throw new Error(`no box ${id}`);
      return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    };
    /** Lets go of every modifier: the driver keeps one given with the
     *  pointer held until an input without it. */
    const unhold = async (p: Point) => {
      await mouse('mouseMoved', p, 0);
      await settle();
    };

    // Each modifier on a move: nothing snaps into line, Cmd puts it
    // exactly, Alt no longer turns snapping off but copies.
    const a0 = await at(await middleOf('a'));
    await drag(a0, { x: a0.x + 40, y: a0.y + 3 }, 8);
    check(
      'a plain drag snaps into line with what is drawn',
      (await nodeOf('a'))?.y === 6,
      JSON.stringify(await nodeOf('a'))
    );
    await undo();
    await drag(a0, { x: a0.x + 40, y: a0.y + 3 }, 8, { modifiers: EXACT });
    await unhold(a0);
    const exact = await nodeOf('a');
    check(
      'Cmd (Ctrl elsewhere) puts it exactly where the pointer took it',
      exact?.x === 40 && exact.y === 3,
      JSON.stringify(exact)
    );
    await undo();

    // Copies by Alt and drag, the picture showing them as they move.
    const stepsBefore = await steps();
    const to = { x: a0.x, y: a0.y + 200 };
    await drag(a0, to, 12, { modifiers: ALT | EXACT, hold: true });
    const shown = await until(
      `${ED()}.getGeometry()?.nodes.length === ${HANDS.nodes.length + 1}`
    );
    await mouse('mouseMoved', to, ALT | EXACT, true);
    await settle();
    await shotPair('hands-clone-in-progress');
    const midClone = await current();
    await mouse('mouseReleased', to, ALT | EXACT);
    await settle();
    await unhold(to);
    const cloned = await current();
    const copy = cloned.nodes.find(n => !HANDS.nodes.some(m => m.id === n.id));
    check(
      'Alt and drag leaves the original where it was and moves a copy, drawn while it moves',
      shown &&
        midClone.nodes.length === HANDS.nodes.length + 1 &&
        cloned.nodes.find(n => n.id === 'a')?.y === 0 &&
        copy?.x === 0 &&
        copy.y === 200 &&
        copy.label === 'Alpha',
      JSON.stringify(copy)
    );
    check(
      'and the copy is one undo step, which undo takes back whole',
      (await steps()) === stepsBefore + 1
    );
    await undo();
    check('undone, the document is as it was', (await doc()) === start);

    await drag(a0, to, 12, { modifiers: ALT, hold: true });
    await until(
      `${ED()}.getGeometry()?.nodes.length === ${HANDS.nodes.length + 1}`
    );
    await key('Escape', 'Escape', 27, ALT);
    await mouse('mouseReleased', to, ALT);
    await settle();
    await unhold(to);
    check(
      'Escape during an Alt drag takes everything back, the copy too',
      (await doc()) === start && (await steps()) === stepsBefore,
      `${await count()} nodes, ${await steps()} steps`
    );

    await drag(a0, to, 12, { modifiers: ALT | EXACT, hold: true });
    await until(
      `${ED()}.getGeometry()?.nodes.length === ${HANDS.nodes.length + 1}`
    );
    // Alt let go mid-drag: the next input comes without it.
    await mouse('mouseMoved', to, EXACT, true);
    await settle();
    const withoutAlt = await count();
    await mouse('mouseReleased', to, EXACT);
    await settle();
    await unhold(to);
    check(
      'letting go of Alt mid-drag takes the copy back and moves the original',
      withoutAlt === HANDS.nodes.length &&
        (await count()) === HANDS.nodes.length &&
        (await nodeOf('a'))?.y === 200 &&
        (await steps()) === stepsBefore + 1,
      `${withoutAlt} nodes mid-drag, a at ${JSON.stringify(await nodeOf('a'))}`
    );
    await undo();

    // Shift keeps a move to one axis.
    await drag(a0, { x: a0.x + 150, y: a0.y + 30 }, 10, {
      modifiers: SHIFT | EXACT,
    });
    await unhold(a0);
    const along = await nodeOf('a');
    check(
      'Shift keeps a move along the axis the pointer went further along',
      along?.x === 150 && along.y === 0,
      JSON.stringify(along)
    );
    await undo();
    await evaluate(`${STORE()}.clearSelection()`);

    // Cmd keeps what belongs where; without it a node leaves its frame.
    const c0 = await at(await middleOf('c'));
    await drag(c0, { x: c0.x + 500, y: c0.y - 180 }, 12, { modifiers: EXACT });
    await unhold(c0);
    const kept = (await nodeOf('c'))?.group;
    await undo();
    await drag(c0, { x: c0.x + 500, y: c0.y - 180 }, 12);
    const left = (await nodeOf('c'))?.group;
    check(
      'with Cmd a node dragged out of its frame stays in it, and without it leaves',
      kept === 'F' && left === undefined,
      `${kept} then ${left}`
    );
    await undo();

    // Resizing: Alt from the centre, Cmd with no snapping.
    await evaluate(`${STORE()}.select(['a'])`);
    await settle();
    const handle = (h: string) =>
      evaluate<Point | null>(
        `(() => { const x = ${ED()}.getOverlay().handles.find(m => m.handle === '${h}'); return x ? { x: x.x, y: x.y } : null; })()`
      );
    const se = await handle('se');
    if (se) {
      const p = await at(se);
      await drag(p, { x: p.x + 20, y: p.y + 10 }, 8, { modifiers: ALT });
      await unhold(p);
      const grown = await nodeOf('a');
      check(
        'Alt on a resize handle sizes from the centre, and copies nothing',
        grown?.x === -20 &&
          grown.y === -10 &&
          grown.w === 160 &&
          grown.h === 80 &&
          (await count()) === HANDS.nodes.length,
        JSON.stringify(grown)
      );
      await undo();
      await drag(p, { x: p.x + 7, y: p.y + 3 }, 8, { modifiers: EXACT });
      await unhold(p);
      const sized = await nodeOf('a');
      check(
        'Cmd on a resize handle sizes exactly, with no snapping',
        sized?.w === 127 && sized.h === 63,
        JSON.stringify(sized)
      );
      await undo();
    } else check('a resize handle on the selected node', false);

    // An end moved with Cmd lands on no point; without it, on the point.
    await evaluate(`${STORE()}.select(['ab'])`);
    await settle();
    const end = await evaluate<Point | null>(
      `(() => { const e = ${ED()}.getOverlay().connect?.ends.find(e => e.end === 'to'); return e ? { x: e.x, y: e.y } : null; })()`
    );
    const g0 = (await geometry()).nodes.find(n => n.id === 'g');
    if (end && g0) {
      const from = await at(end);
      // Just above g's top, where its top point stands.
      const near = await at({ x: g0.x + g0.w / 2, y: g0.y - 18 });
      await drag(from, near, 14, { modifiers: EXACT });
      await unhold(near);
      const exactEnd = (await current()).edges.find(e => e.id === 'ab');
      await drag(from, near, 14);
      const snapped = (await current()).edges.find(e => e.id === 'ab');
      check(
        'an end moved with Cmd snaps to no point and lands on nothing; without it, on the point',
        exactEnd?.to === 'b' && snapped?.to === 'g' && snapped.toPort === 'top',
        `${exactEnd?.to}/${exactEnd?.toPort} then ${snapped?.to}/${snapped?.toPort}`
      );
      if (snapped?.to === 'g') await undo();
    } else check('end handles on the selected line', false);

    // A bend dragged with Alt copies nothing.
    await load();
    await evaluate(`${STORE()}.select(['ab'])`);
    await settle();
    const mid = await evaluate<Point | null>(
      `(() => { const b = ${ED()}.getOverlay().bends.find(b => b.middle); return b ? { x: b.x, y: b.y } : null; })()`
    );
    if (mid) {
      const p = await at(mid);
      // Away from the nodes, so the slid segment cannot fall in line.
      await drag(p, { x: p.x, y: p.y - 90 }, 10, { modifiers: ALT });
      await unhold(p);
      const bent = (await current()).edges.find(e => e.id === 'ab');
      check(
        'Alt on a bend handle copies nothing and bends the line',
        (await count()) === HANDS.nodes.length &&
          (bent?.waypoints?.length ?? 0) > 0,
        `${await count()} nodes, ${JSON.stringify(bent)}, handle at ${JSON.stringify(mid)}`
      );
      await undo();
    } else check('a middle handle on the selected line', false);

    // Placing with Cmd joins no frame.
    const body = async (): Promise<Point> => {
      const c = (await geometry()).nodes.find(n => n.id === 'c') as Rect;
      return at({ x: c.x + c.w + 8, y: c.y + c.h + 80 });
    };
    for (const [mods, want, words] of [
      [EXACT, undefined, 'with Cmd a node placed in a frame joins none'],
      [0, 'F', 'and without it joins the frame'],
    ] as const) {
      const before = (await current()).nodes.map(n => n.id);
      await evaluate(`${ED()}.place.arm({ label: 'New' })`);
      const p = await body();
      await mouse('mouseMoved', p, mods);
      await click(p, mods);
      await unhold(p);
      const made = (await current()).nodes.find(n => !before.includes(n.id));
      check(words, !!made && made.group === want, JSON.stringify(made));
      if (made) await undo();
    }

    // The rectangle takes lines inside it, and with Alt what it touches.
    await evaluate(`${STORE()}.clearSelection()`);
    const aBox = (await geometry()).nodes.find(n => n.id === 'a') as Rect;
    const bBox = (await geometry()).nodes.find(n => n.id === 'b') as Rect;
    await drag(
      await at({ x: aBox.x - 30, y: aBox.y - 40 }),
      await at({ x: bBox.x + bBox.w + 20, y: 120 }),
      10
    );
    const boxed = [...(await selected())].sort();
    check(
      'the selection rectangle takes the line wholly inside it',
      boxed.includes('ab') && boxed.includes('a') && boxed.includes('b'),
      boxed.join(' ')
    );
    const band = [
      await at({ x: aBox.x + 30, y: aBox.y - 40 }),
      await at({ x: bBox.x + 30, y: aBox.y + 8 }),
    ] as const;
    await drag(band[0], band[1], 10, { modifiers: ALT });
    await unhold(band[1]);
    const touched = [...(await selected())].sort();
    await drag(band[0], band[1], 10);
    check(
      'with Alt it takes what it touches, and without Alt only what is inside',
      touched.includes('a') &&
        touched.includes('b') &&
        !touched.includes('x') &&
        (await selected()).length === 0,
      `${touched.join(' ')} then ${(await selected()).join(' ')}`
    );

    // Select beneath, Shift and a click, a press on a line.
    const onBoth = await at({ x: 100, y: 40 });
    await click(onBoth);
    const top = (await selected()).join();
    await click(onBoth, ALT);
    const under = (await selected()).join();
    await click(onBoth, ALT);
    const round = (await selected()).join();
    await unhold(onBoth);
    check(
      'Alt and a click on the selected element selects the one beneath, going round',
      top === 'a' && under === 'x' && round === 'a',
      `${top} -> ${under} -> ${round}`
    );
    await evaluate(`${STORE()}.select(['a', 'b'])`);
    await click(await at(await middleOf('a')), SHIFT);
    await unhold(onBoth);
    check(
      'Shift and a click takes a selected element out of the selection',
      (await selected()).join() === 'b'
    );
    const line = (await geometry()).edges.find(e => e.id === 'ab')?.points;
    if (line && line.length >= 2) {
      // The middle of the longest stretch, clear of the nodes.
      let p0 = line[0] as Point;
      let p1 = line[1] as Point;
      for (let i = 1; i < line.length; i++) {
        const q0 = line[i - 1] as Point;
        const q1 = line[i] as Point;
        if (
          Math.hypot(q1.x - q0.x, q1.y - q0.y) >
          Math.hypot(p1.x - p0.x, p1.y - p0.y)
        ) {
          p0 = q0;
          p1 = q1;
        }
      }
      const on = await at({ x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 });
      const before = await doc();
      await evaluate(`${STORE()}.select(['a'])`);
      await drag(on, { x: on.x + 40, y: on.y + 90 }, 10);
      check(
        'a press and drag on a line only selects it',
        (await selected()).join() === 'ab' && (await doc()) === before,
        `${(await selected()).join()} at ${JSON.stringify(on)}, changed ${(await doc()) !== before}`
      );
    }

    // One step in paint order passes the next element overlapped, and
    // only that.
    const order = async () => (await current()).nodes.map(n => n.id).join(' ');
    await evaluate(`${STORE()}.select(['x'])`);
    await key(']', 'BracketRight', 221, EXACT);
    const stepped = await order();
    await key(']', 'BracketRight', 221, EXACT);
    const again = await order();
    await key('[', 'BracketLeft', 219, EXACT);
    const back = await order();
    check(
      'Bring forward passes the element it overlaps, and the next press finds nothing more to pass',
      stepped === 'b a x c d g' && again === stepped && back === 'b x a c d g',
      `${stepped} | ${again} | ${back}`
    );
    await load();

    // The small commands.
    const perform = (action: string) =>
      evaluate<boolean>(`${ED()}.perform(${action})`);
    await evaluate(`${STORE()}.select(['ab'])`);
    await perform(`{ type: 'command', name: 'reverseEdge' }`);
    const reversed = (await current()).edges.find(e => e.id === 'ab');
    check(
      'Reverse line turns it round',
      reversed?.from === 'b' && reversed.to === 'a',
      JSON.stringify(reversed)
    );
    await undo();
    await evaluate(`${STORE()}.select(['x', 'a'])`);
    await perform(`{ type: 'command', name: 'matchSize' }`);
    const matched = await nodeOf('a');
    check(
      'Match size gives the others the first selected node’s size',
      matched?.w === 160 && matched.h === 80,
      JSON.stringify(matched)
    );
    await undo();
    await perform(
      `{ type: 'command', name: 'setWaypoints', args: { id: 'ab', waypoints: [{ x: 200, y: 160 }] } }`
    );
    await evaluate(`${STORE()}.select(['ab'])`);
    await key('R', 'KeyR', 82, ALT | SHIFT);
    check(
      'Alt+Shift+R clears the bends of the selected line',
      (await current()).edges.find(e => e.id === 'ab')?.waypoints === undefined
    );
    await load();
    await evaluate(`${STORE()}.select(['a'])`);
    const stepsAtResize = await steps();
    // Ctrl with an arrow, Alt+Shift on a Mac, where Cmd with one never
    // reaches the page.
    const GROW = process.platform === 'darwin' ? ALT | SHIFT : CTRL;
    for (let i = 0; i < 3; i++) await key('ArrowRight', 'ArrowRight', 39, GROW);
    await key('ArrowDown', 'ArrowDown', 40, GROW);
    await Bun.sleep(900);
    const keyed = await nodeOf('a');
    check(
      'Ctrl with an arrow (Alt+Shift on a Mac) grows the node by a unit a press, one undo step for the run',
      keyed?.w === 123 &&
        keyed.h === 61 &&
        (await steps()) === stepsAtResize + 1,
      `${JSON.stringify(keyed)}, ${(await steps()) - stepsAtResize} steps`
    );
    await undo();
    await evaluate(`${STORE()}.select(['a', 'ab', 'F'])`);
    await perform(`{ type: 'selectNodes' }`);
    const onlyNodes = (await selected()).join(' ');
    await perform(`{ type: 'selectEdges' }`);
    const onlyLines = (await selected()).join(' ');
    check(
      'select only nodes and only lines keep that kind of what is selected',
      onlyNodes === 'a c d' && onlyLines === 'cd',
      `${onlyNodes} | ${onlyLines}`
    );
    // Paste in place: page-made events, so no clipboard is touched.
    const inPlace = await evaluate<{ x: number; y: number }[]>(`(() => {
      ${STORE()}.select(['a']);
      const svg = document.querySelector('.edit-canvas svg');
      const data = new DataTransfer();
      const event = type =>
        new ClipboardEvent(type, { clipboardData: data, bubbles: true, cancelable: true });
      svg.dispatchEvent(event('copy'));
      const mod = /Mac/.test(navigator.platform) ? { metaKey: true } : { ctrlKey: true };
      svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'V', code: 'KeyV', shiftKey: true, bubbles: true, ...mod }));
      svg.dispatchEvent(event('paste'));
      svg.dispatchEvent(event('paste'));
      return ${STORE()}.getState().doc.nodes.slice(${HANDS.nodes.length}).map(n => ({ x: n.x, y: n.y }));
    })()`);
    check(
      'Shift+Mod+V pastes at the copied element’s own place, and a plain paste after it steps away',
      inPlace.length === 2 &&
        inPlace[0]?.x === 0 &&
        inPlace[0].y === 0 &&
        inPlace[1]?.x !== 0,
      JSON.stringify(inPlace)
    );
    await load();

    // A frame's body: a click selects the frame, a drag still draws the
    // rectangle, hover shows the frame, a double click is the canvas's.
    await evaluate(`${STORE()}.clearSelection()`);
    const inBody = await body();
    await mouse('mouseMoved', inBody);
    await settle();
    const hovered = await evaluate<string | null>(
      `${ED()}.getOverlay().hover?.id ?? null`
    );
    await click(inBody);
    const byBody = (await selected()).join();
    await shotPair('hands-frame-by-body');
    await click(inBody);
    const stillF = (await selected()).join();
    await evaluate(`${STORE()}.select(['a'])`);
    await click(inBody, SHIFT);
    const added = (await selected()).join(' ');
    await click(inBody, SHIFT);
    const takenOut = (await selected()).join(' ');
    await unhold(inBody);
    check(
      'a click on a frame’s body selects the frame, keeps it, and Shift adds or takes it out',
      hovered === 'F' &&
        byBody === 'F' &&
        stillF === 'F' &&
        added === 'a F' &&
        takenOut === 'a',
      `hover ${hovered}; ${byBody}, ${stillF}, ${added}, ${takenOut}`
    );
    const cBox = (await geometry()).nodes.find(n => n.id === 'c') as Rect;
    // From the body below c, round c, out past the frame's corner.
    await drag(inBody, await at({ x: cBox.x - 40, y: cBox.y - 60 }), 10);
    check(
      'a drag from a frame’s body draws the selection rectangle and boxes its member',
      (await selected()).join() === 'c' && (await doc()) === start,
      (await selected()).join()
    );
    await evaluate(`${STORE()}.clearSelection()`);
    await mouse('mouseMoved', inBody);
    for (const clickCount of [1, 2])
      for (const type of ['mousePressed', 'mouseReleased'] as const)
        await mouse(type, inBody, 0, false, { clickCount });
    await settle();
    check(
      'a double click on a frame’s body opens no field and selects the frame, as a click does',
      (await evaluate<unknown>(`${ED()}.getOverlay().field`)) === null &&
        (await selected()).join() === 'F'
    );
    // By finger: a tap takes the frame, a long press then a drag draws
    // the rectangle from inside it.
    let fingerId = 100;
    const finger = async (kind: 'start' | 'move' | 'end', points: Point[]) => {
      const fingers: Finger[] = points.map((p, i) => ({
        x: p.x,
        y: p.y,
        id: fingerId + i,
      }));
      if (browser.touch) await browser.touch(kind, fingers);
      else await evaluate(pageTouch(kind, fingers));
    };
    await evaluate(`${STORE()}.clearSelection()`);
    fingerId += 2;
    await finger('start', [inBody]);
    await finger('end', []);
    await settle();
    const tapped = (await selected()).join();
    await Bun.sleep(400);
    fingerId += 2;
    const fromIn = inBody;
    const toIn = await at({ x: cBox.x - 40, y: cBox.y - 60 });
    await finger('start', [fromIn]);
    await Bun.sleep(650);
    for (let i = 1; i <= 10; i++) {
      await finger('move', [
        {
          x: fromIn.x + ((toIn.x - fromIn.x) * i) / 10,
          y: fromIn.y + ((toIn.y - fromIn.y) * i) / 10,
        },
      ]);
      await Bun.sleep(16);
    }
    await finger('end', []);
    await settle();
    check(
      'by finger, a tap on a frame’s body selects it, and a long press there starts the rectangle',
      tapped === 'F' && (await selected()).join() === 'c',
      `${tapped} then ${(await selected()).join()}`
    );
    await mouse('mouseMoved', inBody);
    await settle();

    // Read-only: the body still selects, and nothing is copied.
    await load();
    await evaluate(`${STORE()}.setPolicy({ readOnly: true })`);
    await evaluate(`${STORE()}.clearSelection()`);
    await click(inBody);
    const roBody = (await selected()).join();
    await drag(a0, { x: a0.x, y: a0.y + 120 }, 8, { modifiers: ALT });
    await unhold(a0);
    check(
      'read-only, a frame’s body still selects it, and Alt and drag copies nothing',
      roBody === 'F' && (await doc()) === start
    );
    await evaluate(`${STORE()}.setPolicy({})`);
    await load();

    // Found by hand.
    // A frame of its own size that holds a node, made larger by a handle,
    // keeps that size after the next drawing.
    await evaluate(`${STORE()}.select(['G'])`);
    await settle();
    const gse = await handle('se');
    if (gse) {
      const p = await at(gse);
      await drag(p, { x: p.x + 80, y: p.y + 60 }, 10, { modifiers: EXACT });
      await unhold(p);
      const grown = (await current()).groups?.find(g => g.id === 'G');
      await evaluate(`${STORE()}.select(['g'])`);
      await key('ArrowLeft', 'ArrowLeft', 37);
      await Bun.sleep(900);
      await until(`${ED()}.getStatus() === 'ok'`);
      const after = (await geometry()).groups.find(g => g.id === 'G');
      check(
        'a frame with bounds that holds a node grows by its handles and keeps that size after the next drawing',
        grown?.w === 380 &&
          grown.h === 320 &&
          after?.w === 380 &&
          after.h === 320,
        `${JSON.stringify(grown)} then ${JSON.stringify(after)}`
      );
    } else check('handles on a frame with bounds of its own', false);
    await evaluate(`${STORE()}.select(['F'])`);
    await settle();
    check(
      'a frame fitted round what it holds has no handles: frames of a fixed size are later work',
      (await handle('se')) === null
    );
    await load();
    // A typed 0, 1, + or − with one node selected opens its text: the
    // zoom has its control.
    const typed: string[] = [];
    for (const [k, code, vk] of [
      ['1', 'Digit1', 49],
      ['0', 'Digit0', 48],
      ['+', 'Equal', 187],
      ['-', 'Minus', 189],
    ] as const) {
      await evaluate(`${STORE()}.select(['a'])`);
      const zoomBefore = await evaluate<number>(`${ED()}.viewport.get().zoom`);
      await key(k, code, vk, k === '+' ? SHIFT : 0);
      const field = await evaluate<boolean>(
        `${ED()}.getOverlay().field !== null`
      );
      const zoomAfter = await evaluate<number>(`${ED()}.viewport.get().zoom`);
      if (!field || zoomAfter !== zoomBefore)
        typed.push(`${k}: field ${field}, zoom ${zoomBefore} -> ${zoomAfter}`);
      await key('Escape', 'Escape', 27);
    }
    check(
      'a typed 0, 1, + or − with one node selected opens its text and leaves the zoom alone',
      typed.length === 0,
      typed.join('; ')
    );
    // Duplicating one selected line gives a second line between the same
    // nodes.
    await evaluate(`${STORE()}.select(['ab'])`);
    await key('d', 'KeyD', 68, EXACT);
    await until(`${ED()}.getStatus() === 'ok'`);
    await settle();
    const lines = (await current()).edges.filter(
      e => e.from === 'a' && e.to === 'b'
    );
    const paths = (await geometry()).edges.filter(e =>
      lines.some(l => l.id === e.id)
    );
    console.log(
      `     a duplicated line: ${lines.length} lines from a to b, drawn ${paths.length === 2 && JSON.stringify(paths[0]?.points) === JSON.stringify(paths[1]?.points) ? 'on the same route' : 'on routes of their own'}`
    );
    check(
      'Duplicate on one selected line gives a second line between the same nodes',
      lines.length === 2
    );
    await load();
    // Undo brings back the lines deleted with a node, in one step.
    await evaluate(`${STORE()}.select(['a'])`);
    await key('Delete', 'Delete', 46);
    const gone = (await current()).edges.length;
    await key('z', 'KeyZ', 90, EXACT);
    await until(`${ED()}.getStatus() === 'ok'`);
    check(
      'deleting a node takes its lines, and one undo brings both back',
      gone === 1 && (await doc()) === start,
      `${gone} lines left`
    );
    check(
      'no errors on the page',
      errors.length === errorsBefore,
      errors.slice(errorsBefore).join(' | ')
    );
  }

  // Resizing several together: one box of eight handles round what is
  // selected, a corner drag scaling places and sizes, the modifiers, the
  // least size, Escape, one undo step and a finger.
  console.log('\nresizing several together');
  {
    await browser.goto(`${ORIGIN}/edit.html`);
    await ready();
    const errorsBefore = errors.length;
    /* Four nodes in a square, a frame fitted round a fifth, and a node
       further off that stays; the box round the five selected runs from
       p's top left corner to the frame's bottom right. */
    const MANY: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      groups: [{ id: 'F', label: 'Frame' }],
      nodes: [
        { id: 'p', label: 'Plan', x: 0, y: 0, w: 120, h: 60 },
        { id: 'q', label: 'Build', x: 200, y: 0, w: 120, h: 60 },
        { id: 'r', label: 'Test', x: 0, y: 140, w: 120, h: 60 },
        { id: 's', label: 'Ship', x: 200, y: 140, w: 120, h: 60 },
        { id: 'u', label: 'Inside', x: 420, y: 70, w: 120, h: 60, group: 'F' },
        { id: 'far', label: 'Far', x: 900, y: 0, w: 120, h: 60 },
      ],
      edges: [
        { id: 'pq', from: 'p', to: 'q' },
        { id: 'rs', from: 'r', to: 's' },
        { id: 'qu', from: 'q', to: 'u' },
        { id: 'sfar', from: 's', to: 'far' },
      ],
    };
    const SELECTED = ['p', 'q', 'r', 's', 'F'];
    const load = async () => {
      await evaluate(`${STORE()}.load(${JSON.stringify(MANY)})`);
      await until(
        `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry()?.nodes.length === ${MANY.nodes.length}`
      );
      await evaluate(`${ED()}.viewport.set({ x: 160, y: 200, zoom: 1 })`);
      await evaluate(`${STORE()}.select(${JSON.stringify(SELECTED)})`);
      await settle();
    };
    await load();
    const start = await doc();
    const current = async () => JSON.parse(await doc()) as DiagramDoc;
    const nodeOf = async (id: string) =>
      (await current()).nodes.find(n => n.id === id);
    const steps = () =>
      evaluate<number>(`${STORE()}.getState().history.undo.length`);
    const box = () =>
      evaluate<Rect | null>(
        `(() => { const b = ${ED()}.getOverlay().resizeBox; return b ? { x: b.x, y: b.y, w: b.w, h: b.h } : null; })()`
      );
    const handle = async (h: string) => {
      const p = await evaluate<Point | null>(
        `(() => { const x = ${ED()}.getOverlay().handles.find(m => m.handle === '${h}'); return x ? { x: x.x, y: x.y } : null; })()`
      );
      return p ? toScreen(p) : null;
    };
    const zoomNow = () => evaluate<number>(`${ED()}.viewport.get().zoom`);
    /** Undoes, and waits for the picture to show the document. */
    const undo = async () => {
      await evaluate(`${STORE()}.undo()`);
      await until(
        `${ED()}.getStatus() === 'ok' && ${STORE()}.getState().doc.nodes.every(n => { const b = ${ED()}.getGeometry().nodes.find(g => g.id === n.id); return b && b.x === n.x && b.y === n.y && b.w === n.w && b.h === n.h; })`
      );
      await settle();
    };
    const unhold = async (p: Point) => {
      await mouse('mouseMoved', p, 0);
      await settle();
    };
    async function pictureBoth(name: string): Promise<void> {
      if (!pictures) return;
      await settle();
      await Bun.write(
        join(pictures, `${name}-light.${ENGINE}.png`),
        await browser.screenshot()
      );
      await evaluate(
        "document.documentElement.classList.add('dark'); document.documentElement.classList.remove('light')"
      );
      await settle();
      await Bun.write(
        join(pictures, `${name}-dark.${ENGINE}.png`),
        await browser.screenshot()
      );
      await evaluate(
        "document.documentElement.classList.remove('dark'); document.documentElement.classList.add('light')"
      );
      await settle();
    }

    const b0 = await box();
    const drawn = await evaluate<{
      handles: number;
      boxes: number;
      outlines: number;
    }>(
      `({ handles: document.querySelectorAll('.drawsmith-handles rect').length, boxes: document.querySelectorAll('.drawsmith-resize-box').length, outlines: ${ED()}.getOverlay().selection.length })`
    );
    check(
      'several selected show one box of eight handles round them, and each keeps its own outline',
      !!b0 &&
        b0.x === 0 &&
        b0.y === 0 &&
        drawn.handles === 8 &&
        drawn.boxes === 1 &&
        drawn.outlines === SELECTED.length,
      `${JSON.stringify(b0)}; ${JSON.stringify(drawn)}`
    );
    await pictureBoth('resize-many-1-before');
    const seCursor = await handle('se');
    if (seCursor) await mouse('mouseMoved', seCursor);
    await settle();
    check(
      'its corner handle shows the resize cursor',
      (await evaluate<string>(
        "getComputedStyle(document.querySelector('.edit-canvas svg')).cursor"
      )) === 'nwse-resize'
    );

    // A corner drag half as far again as the box: everything half as
    // large again, about the opposite corner.
    const se = await handle('se');
    if (se && b0) {
      const z = await zoomNow();
      const stepsBefore = await steps();
      const to = { x: se.x + (b0.w / 2) * z, y: se.y + (b0.h / 2) * z };
      await drag(se, to, 12, { modifiers: EXACT });
      await unhold(to);
      const d = await current();
      const at = (id: string) => d.nodes.find(n => n.id === id);
      const near = (a: number | undefined, b: number) =>
        a !== undefined && Math.abs(a - b) <= 1;
      const p = at('p');
      const q = at('q');
      const s = at('s');
      const u = at('u');
      check(
        'a corner drag scales places and sizes together about the opposite corner',
        p?.x === 0 &&
          p.y === 0 &&
          near(p.w, 180) &&
          near(p.h, 90) &&
          near(q?.x, 300) &&
          near(s?.x, 300) &&
          near(s?.y, 210) &&
          near(u?.x, 630) &&
          near(u?.w, 180),
        JSON.stringify([p, q, s, u].map(n => n && [n.x, n.y, n.w, n.h]))
      );
      check(
        'the node outside the box stays, and the frame is fitted round its member again',
        JSON.stringify(at('far')) ===
          JSON.stringify(MANY.nodes.find(n => n.id === 'far')) &&
          JSON.stringify(d.groups) === JSON.stringify(MANY.groups),
        JSON.stringify(d.groups)
      );
      const g = await geometry();
      const fb = g.groups.find(f => f.id === 'F');
      const ub = g.nodes.find(n => n.id === 'u');
      check(
        'the lines follow and the frame holds what it holds',
        holds(fb, ub) && endsOnOutline(g, d, 'q').off.length === 0
      );
      const step = await evaluate<{ command?: string; ids?: string[] }>(
        `(() => { const s = ${STORE()}.getState().history.undo[0].name; return { command: s.command, ids: s.ids && [...s.ids] }; })()`
      );
      check(
        'the drop is one undo step named for the elements it resized',
        (await steps()) === stepsBefore + 1 &&
          step.command === 'resizeSelection' &&
          step.ids?.length === SELECTED.length,
        JSON.stringify(step)
      );
      await pictureBoth('resize-many-2-after');
      await undo();
      check('undo puts the document back', (await doc()) === start);
    } else check('a corner handle round several', false);

    // Shift keeps the box's proportions; Alt sizes from its centre.
    const e = await handle('e');
    if (e && b0) {
      const z = await zoomNow();
      await drag(e, { x: e.x + (b0.w / 2) * z, y: e.y }, 10, {
        modifiers: SHIFT,
      });
      await unhold(e);
      const p = await nodeOf('p');
      check(
        'Shift on a side handle keeps the proportions, growing the other way about the middle',
        p !== undefined &&
          Math.abs((p.w ?? 0) - 180) <= 1 &&
          Math.abs((p.h ?? 0) - 90) <= 1 &&
          (p.y ?? 0) < 0,
        JSON.stringify(p)
      );
      await undo();
      const e2 = await handle('e');
      if (e2) {
        await drag(e2, { x: e2.x + 60 * z, y: e2.y }, 10, {
          modifiers: ALT,
        });
        await unhold(e2);
        const pa = await nodeOf('p');
        const right = (await current()).nodes.find(n => n.id === 's');
        check(
          'Alt sizes from the centre of the box, and copies nothing',
          pa?.x !== undefined &&
            pa.x < 0 &&
            Math.abs(pa.x + 60) <= 1 &&
            pa.y === 0 &&
            pa.h === 60 &&
            (await current()).nodes.length === MANY.nodes.length &&
            Math.abs((right?.x ?? 0) - (-60 + (200 * (b0.w + 120)) / b0.w)) <=
              1,
          JSON.stringify(pa)
        );
        await undo();
      }
    } else check('a side handle round several', false);

    // The moving edge snaps to what stays, with guides; Cmd or Ctrl puts
    // it exactly.
    const e3 = await handle('e');
    if (e3) {
      const z = await zoomNow();
      // Toward far's left edge at 900, the box's right edge comes within
      // the snapping reach of it.
      const b = (await box()) as Rect;
      const reach = { x: e3.x + (900 - 3 - (b.x + b.w)) * z, y: e3.y };
      await drag(e3, reach, 10, { hold: true });
      const guides = await evaluate<number>(
        `${ED()}.getOverlay().guides.length`
      );
      await mouse('mouseReleased', reach);
      await settle();
      const snapped = await nodeOf('u');
      await undo();
      const e4 = (await handle('e')) as Point;
      await drag(e4, reach, 10, { modifiers: EXACT, hold: true });
      const exactGuides = await evaluate<number>(
        `${ED()}.getOverlay().guides.length`
      );
      await mouse('mouseReleased', reach, EXACT);
      await settle();
      await unhold(reach);
      const exact = await nodeOf('u');
      check(
        'the moving edge snaps to a box that stays, with a guide, and with Cmd or Ctrl goes exactly where it is put',
        guides > 0 &&
          exactGuides === 0 &&
          JSON.stringify(snapped) !== JSON.stringify(exact),
        `${guides} guides then ${exactGuides}; ${JSON.stringify(snapped)} then ${JSON.stringify(exact)}`
      );
      await undo();
    }

    // Never below a part's least size: the whole box stops.
    const nw = await handle('nw');
    const se2 = await handle('se');
    if (se2 && nw) {
      const far = { x: nw.x - 40, y: nw.y - 40 };
      await drag(se2, far, 14, { modifiers: EXACT });
      await unhold(far);
      const d = await current();
      const sizes = ['p', 'q', 'r', 's'].map(id => {
        const n = d.nodes.find(m => m.id === id);
        return { w: n?.w ?? 0, h: n?.h ?? 0 };
      });
      const scene = await evaluate<string>(
        `JSON.stringify(${ED()}.getScene().items.filter(i => i.part === 'node'))`
      );
      const ws = sizes.map(z => z.w);
      check(
        'shrunk past nothing, the box stops at the first least size and the arrangement keeps its shape',
        Math.max(...ws) - Math.min(...ws) <= 1 &&
          ws.every(w => w > 1 && w < 120) &&
          !scene.includes('…'),
        JSON.stringify(sizes)
      );
      await undo();
    }

    // Escape puts everything back.
    const se3 = await handle('se');
    if (se3) {
      await drag(se3, { x: se3.x + 120, y: se3.y + 80 }, 10, { hold: true });
      const mid = await doc();
      await key('Escape', 'Escape', 27);
      await mouse('mouseReleased', { x: se3.x + 120, y: se3.y + 80 });
      await settle();
      check(
        'Escape mid-drag puts everything back',
        mid !== start && (await doc()) === start
      );
    }

    // By finger: the handle is hit off its middle, outward from the box.
    let fingerId = 300;
    const finger = async (kind: 'start' | 'move' | 'end', points: Point[]) => {
      const fingers: Finger[] = points.map((p, i) => ({
        x: p.x,
        y: p.y,
        id: fingerId + i,
      }));
      if (browser.touch) await browser.touch(kind, fingers);
      else await evaluate(pageTouch(kind, fingers));
    };
    const se4 = await handle('se');
    if (se4) {
      const stepsBefore = await steps();
      const from = { x: se4.x + 12, y: se4.y + 12 };
      fingerId += 2;
      await finger('start', [from]);
      for (let i = 1; i <= 10; i++) {
        await finger('move', [{ x: from.x + 12 * i, y: from.y + 6 * i }]);
        await Bun.sleep(16);
      }
      await finger('end', []);
      await settle();
      const p = await nodeOf('p');
      check(
        'a finger on a corner handle scales them together, as one undo step',
        (p?.w ?? 0) > 120 && (await steps()) === stepsBefore + 1,
        JSON.stringify(p)
      );
      await undo();
      await mouse('mouseMoved', { x: 1300, y: 860 });
    }

    // From far away: the same box, the same size on screen; a box too thin
    // for its handles moves when pressed inside.
    await evaluate(`${ED()}.viewport.set({ x: 400, y: 300, zoom: 0.25 })`);
    await settle();
    const farHandles = await evaluate<number>(
      "document.querySelectorAll('.drawsmith-handles rect').length"
    );
    const side = await evaluate<number>(
      "document.querySelector('.drawsmith-handles rect').getBoundingClientRect().width"
    );
    // Larger while the last press was a finger's.
    const expected = (await evaluate<boolean>(`${ED()}.getOverlay().touch`))
      ? 12
      : 8;
    check(
      'at a far zoom the box keeps its eight handles, the same size on screen',
      farHandles === 8 && Math.abs(side - expected) < 1.5,
      `${farHandles} handles, ${side.toFixed(1)} px`
    );
    await pictureBoth('resize-many-3-far');
    // A row of two at a tenth: 32 by 6 pixels on screen.
    await evaluate(`${STORE()}.select(['p', 'q'])`);
    await evaluate(`${ED()}.viewport.set({ x: 600, y: 400, zoom: 0.1 })`);
    await settle();
    const names = await evaluate<string[]>(
      `${ED()}.getOverlay().handles.map(h => h.handle)`
    );
    const pMid = await centerOf('p');
    await drag(pMid, { x: pMid.x + 20, y: pMid.y + 10 }, 6, {
      modifiers: EXACT,
    });
    await unhold(pMid);
    const moved = await nodeOf('p');
    check(
      'a box too thin on screen for its handles moves when pressed inside, and leaves out the handles that would overlap',
      moved?.w === 120 &&
        (moved.x ?? 0) > 0 &&
        !names.includes('e') &&
        !names.includes('w'),
      `${JSON.stringify(moved)}; ${names.join(' ')}`
    );
    check(
      'no errors on the page',
      errors.length === errorsBefore,
      errors.slice(errorsBefore).join(' | ')
    );
  }

  // What a person may do: each switch, and read-only, as the store holds
  // them. Each keeps its gesture and keys from starting; selecting and the
  // view keep working, and the status region says nothing that did not
  // happen.
  console.log('\nwhat a person may do');
  {
    await browser.goto(`${ORIGIN}/edit.html`);
    check('the editor draws the sample for the switches', await ready());
    await evaluate('document.fonts.ready.then(() => true)');
    await settle();
    const errorsBefore = errors.length;
    const status = () =>
      evaluate<string>(
        "document.querySelector('.drawsmith-canvas [role=status]').textContent"
      );
    const policy = (json: string) =>
      evaluate(`${STORE()}.setPolicy(${json})`).then(settle);
    const focusCanvas = () =>
      evaluate("document.querySelector('.edit-canvas svg').focus()");
    const g = await geometry();
    const [first, second] = g.nodes;
    if (!first || !second) throw new Error('too few nodes');
    /** The right connection point of node `id` on screen. */
    async function rightOf(id: string): Promise<Point> {
      const b = (await geometry()).nodes.find(n => n.id === id) as Rect;
      const zoom = await evaluate<number>(`${ED()}.viewport.get().zoom`);
      return toScreen({ x: b.x + b.w + 20 / zoom, y: b.y + b.h / 2 });
    }
    const drawnHandles = () =>
      evaluate<number>(
        "document.querySelectorAll('.drawsmith-handles rect').length"
      );
    const drawnPoints = () =>
      evaluate<number>(
        "document.querySelectorAll('.drawsmith-connect circle').length"
      );
    const fieldOpen = () =>
      evaluate<boolean>("!!document.querySelector('.drawsmith-text-field')");
    /** Selects `id` by a click, so the status region says it. */
    async function pick(id: string): Promise<string> {
      await click(await centerOf(id));
      await focusCanvas();
      await settle();
      return status();
    }

    // Resize off: a selected node shows no handles.
    await policy('{ abilities: { resize: false } }');
    await pick(first.id);
    check(
      'with resize off a selected node shows no resize handles',
      (await drawnHandles()) === 0 &&
        (await evaluate<number>(`${ED()}.getOverlay().handles.length`)) === 0
    );
    await policy('{}');
    await evaluate(`${STORE()}.select([])`);
    await pick(first.id);
    check(
      'and turned back on in place they are drawn again',
      (await drawnHandles()) === 8
    );

    // Connect off: no points, and a drag from where one was adds no edge.
    await pick(first.id);
    const pointsOn = await drawnPoints();
    await policy('{ abilities: { connect: false } }');
    await pick(first.id);
    const edges = (JSON.parse(await doc()) as DiagramDoc).edges.length;
    const pointsShown = await drawnPoints();
    await drag(await rightOf(first.id), await centerOf(second.id), 10);
    check(
      'with connect off no connection points are drawn and a drag draws no edge',
      pointsOn > 0 &&
        pointsShown === 0 &&
        (JSON.parse(await doc()) as DiagramDoc).edges.length === edges,
      `${pointsOn} points on, ${pointsShown} off`
    );

    // Move off: a drag only selects; arrows move nothing.
    await policy('{ abilities: { move: false } }');
    await evaluate(`${STORE()}.select([])`);
    const before = await doc();
    const from = await centerOf(second.id);
    await drag(from, { x: from.x + 120, y: from.y + 60 }, 10);
    const afterDrag = await state();
    await focusCanvas();
    await key('ArrowRight', 'ArrowRight', 39);
    await key('ArrowDown', 'ArrowDown', 40, SHIFT);
    await Bun.sleep(700);
    check(
      'with move off a drag only selects, and the arrows move nothing',
      (await doc()) === before &&
        afterDrag.selection.join() === second.id &&
        !afterDrag.canUndo,
      JSON.stringify(afterDrag)
    );

    // Edit text off: no field by double click, Enter or typing.
    await policy('{ abilities: { editText: false } }');
    const said = await pick(first.id);
    await mouse('mousePressed', await centerOf(first.id), 0, false, {
      clickCount: 2,
    });
    await mouse('mouseReleased', await centerOf(first.id), 0, false, {
      clickCount: 2,
    });
    await settle();
    const byDouble = await fieldOpen();
    await focusCanvas();
    await key('Enter', 'Enter', 13);
    await key('x', 'KeyX', 88, 0, { text: 'x' });
    check(
      'with editText off no text field opens, by double click, Enter or typing',
      !byDouble && !(await fieldOpen()) && (await doc()) === before
    );

    // Delete off: Delete and Backspace leave the selection where it is.
    await policy('{ abilities: { delete: false } }');
    const selected = await pick(first.id);
    await key('Delete', 'Delete', 46);
    await key('Backspace', 'Backspace', 8);
    check(
      'with delete off Delete and Backspace change nothing',
      (await doc()) === before && (await state()).selection.join() === first.id
    );
    check(
      'and the status region says only the selection',
      (await status()) === selected && said === selected,
      `${await status()} / ${selected}`
    );

    // Read-only: everything above, paste and undo too, while selecting
    // and the view still answer.
    await focusCanvas();
    await evaluate(`${STORE()}.setPolicy({})`);
    await evaluate(`${STORE()}.select(['${second.id}'])`);
    await key('ArrowRight', 'ArrowRight', 39);
    await Bun.sleep(700);
    await key('Escape', 'Escape', 27);
    const edited = await doc();
    await policy('{ readOnly: true }');
    await pick(first.id);
    const ro = {
      handles: await drawnHandles(),
      points: await drawnPoints(),
      canUndo: (await state()).canUndo,
    };
    const at = await centerOf(second.id);
    await drag(at, { x: at.x + 100, y: at.y + 50 }, 10);
    const roSelection = (await state()).selection.join();
    await focusCanvas();
    for (const [k, code, vk] of [
      ['Delete', 'Delete', 46],
      ['ArrowLeft', 'ArrowLeft', 37],
      ['Enter', 'Enter', 13],
      ['x', 'KeyX', 88],
    ] as const)
      await key(k, code, vk, 0, k === 'x' ? { text: 'x' } : {});
    const apple = await evaluate<boolean>(
      '/Mac|iPhone|iPad/.test(navigator.platform)'
    );
    await key('z', 'KeyZ', 90, apple ? META : CTRL);
    await key('d', 'KeyD', 68, apple ? META : CTRL);
    await evaluate(`(() => {
      const svg = document.querySelector('.edit-canvas svg');
      const data = new DataTransfer();
      data.setData('text/plain', JSON.stringify({ version: 1, nodes: [{ id: 'pasted', label: 'Pasted', x: 0, y: 0 }], edges: [] }));
      svg.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
      const mermaid = new DataTransfer();
      mermaid.setData('text/plain', 'flowchart LR\\n  R1 --> R2');
      svg.dispatchEvent(new ClipboardEvent('paste', { clipboardData: mermaid, bubbles: true, cancelable: true }));
    })()`);
    await Bun.sleep(500);
    check(
      'read-only draws no handles or points and keeps undo off',
      ro.handles === 0 && ro.points === 0 && !ro.canUndo,
      JSON.stringify(ro)
    );
    check(
      'and no drag, key, undo, duplicate or paste changes the document',
      (await doc()) === edited && !(await fieldOpen())
    );
    check('while a press still selects', roSelection === second.id);
    await evaluate(`${STORE()}.selectAll()`);
    const view = await evaluate<{ x: number; y: number }>(
      `(() => { const v = ${ED()}.viewport.get(); return { x: v.x, y: v.y }; })()`
    );
    await mouse('mouseMoved', at);
    for (let i = 0; i < 5; i++) {
      await browser.wheel(at, 0, 40);
      await Bun.sleep(16);
    }
    await settle();
    const moved = await evaluate<{ x: number; y: number }>(
      `(() => { const v = ${ED()}.viewport.get(); return { x: v.x, y: v.y }; })()`
    );
    check(
      'and selecting everything and panning still work',
      (await state()).selection.length > 2 &&
        (moved.x !== view.x || moved.y !== view.y),
      `${JSON.stringify(view)} -> ${JSON.stringify(moved)}`
    );
    const words = await status();
    check(
      'and the status region says nothing was done',
      !/deleted|moved|pasted|added|connected|undone/i.test(words),
      words
    );
    await shot('abilities-read-only');
    await policy('{}');
    check(
      'and turned off in place the editor edits again',
      (await state()).canUndo
    );
    check(
      'no console errors from the switches',
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
    );
  }

  // Text a person places, the pan tool, Space, the tools' keys against
  // typing, and a double click on empty canvas a host answers. T and a
  // click place a text element with its field open, typing and Escape
  // leave it, and an empty one goes again with no undo step; H and a drag
  // over a node pans and selects nothing; Space and a drag does the same
  // from the select tool; V gives the pointer back, and over one selected
  // node a letter types instead.
  console.log('\ntext and the tools');
  {
    const TOOLS_DOC: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      groups: [{ id: 'tf', label: 'Billing' }],
      nodes: [
        { id: 'ta', label: 'Orders', x: 0, y: 0 },
        { id: 'tb', label: 'Invoices', x: 260, y: 0 },
        { id: 'tc', label: 'Ledger', x: 520, y: 220, group: 'tf' },
      ],
      edges: [{ id: 'tab', from: 'ta', to: 'tb', label: 'bills' }],
    };
    await browser.goto(`${ORIGIN}/edit.html`);
    check('the editor draws the sample for the tools', await ready());
    await evaluate('document.fonts.ready.then(() => true)');
    await evaluate(`${STORE()}.load(${JSON.stringify(TOOLS_DOC)})`);
    await until(`${ED()}.getGeometry()?.nodes.some(n => n.id === 'tc')`);
    await evaluate(`${ED()}.viewport.fit()`);
    await settle();
    await Bun.sleep(400);
    const errorsBefore = errors.length;
    const focusCanvas = () =>
      evaluate("document.querySelector('.edit-canvas svg').focus()");
    const fieldOpen = () =>
      evaluate<boolean>("!!document.querySelector('.drawsmith-text-field')");
    const tool = () => evaluate<string>(`${ED()}.getTool()`);
    const nodes = async () => (JSON.parse(await doc()) as DiagramDoc).nodes;
    const steps = () =>
      evaluate<number>(`${STORE()}.getState().history.undo.length`);
    const view = () =>
      evaluate<{ x: number; y: number }>(
        `(() => { const v = ${ED()}.viewport.get(); return { x: v.x, y: v.y }; })()`
      );
    // Open canvas below the nodes, left of the frame, inside the view.
    const open = await toScreen({ x: 40, y: 170 });
    const press = (k: string, code: string, vk: number) =>
      key(k, code, vk, 0, { text: k });

    await evaluate(`${STORE()}.select([])`);
    await focusCanvas();
    await press('t', 'KeyT', 84);
    const toolT = await tool();
    const before = await steps();
    await click(open);
    await until(`!!document.querySelector('.drawsmith-text-field')`);
    const field = await evaluate<{ x: number; y: number; h: number }>(
      `(() => { const r = document.querySelector('.drawsmith-text-field').getBoundingClientRect(); return { x: r.left, y: r.top, h: r.height }; })()`
    );
    await browser.insertText('Quarterly review');
    await key('Escape', 'Escape', 27);
    await until(
      `${STORE()}.getState().doc.nodes.some(n => n.label === 'Quarterly review')`
    );
    await settle();
    const placed = (await nodes()).find(n => n.label === 'Quarterly review');
    check(
      'T and a click on empty canvas open a field where the pointer is',
      toolT === 'text' &&
        Math.abs(field.x - open.x) <= 8 &&
        Math.abs(field.y + field.h / 2 - open.y) <= 8,
      `${JSON.stringify(field)} at ${JSON.stringify(open)}`
    );
    check(
      'typing and Escape leave a text element, as one undo step, and the tool goes back to select',
      placed?.shape === 'text' &&
        (await steps()) === before + 1 &&
        (await tool()) === 'select' &&
        !(await fieldOpen()),
      JSON.stringify(placed)
    );
    check(
      'it is drawn as words with no outline',
      await evaluate<boolean>(
        `(() => { const g = document.querySelector('.edit-canvas [data-drawsmith-id="${placed?.id}"]'); return !!g && g.textContent.includes('Quarterly review') && [...g.querySelectorAll('path')].every(p => p.getAttribute('fill') === 'none' || p.getAttribute('stroke') === 'none'); })()`
      )
    );
    await shotPair('text-element');

    // An empty one goes again, leaving no step.
    const count = (await nodes()).length;
    const stepsEmpty = await steps();
    // The new text element is selected, and T over it would type: clear
    // the selection first.
    await evaluate(`${STORE()}.select([])`);
    await focusCanvas();
    await press('t', 'KeyT', 84);
    await click(await toScreen({ x: 40, y: 250 }));
    await until(`!!document.querySelector('.drawsmith-text-field')`);
    await key('Escape', 'Escape', 27);
    await settle();
    check(
      'a text element left empty is removed, leaving no undo step',
      (await nodes()).length === count &&
        (await steps()) === stepsEmpty &&
        !(await evaluate<boolean>(`${STORE()}.getState().canRedo`))
    );

    // H and a drag over a node pans and selects nothing.
    await focusCanvas();
    await press('h', 'KeyH', 72);
    const toolH = await tool();
    const cursor = await evaluate<string>(
      "getComputedStyle(document.querySelector('.edit-canvas svg')).cursor"
    );
    const docBefore = await doc();
    const viewBefore = await view();
    const over = await centerOf('ta');
    await drag(over, { x: over.x + 120, y: over.y + 80 }, 10);
    const viewAfter = await view();
    check(
      'H and a drag over a node pan the view and select nothing',
      toolH === 'pan' &&
        cursor.includes('grab') &&
        viewAfter.x !== viewBefore.x &&
        (await state()).selection.length === 0 &&
        (await doc()) === docBefore,
      `${toolH} ${cursor} ${JSON.stringify(viewBefore)} -> ${JSON.stringify(viewAfter)}`
    );
    await focusCanvas();
    await key('Escape', 'Escape', 27);
    check(
      'Escape gives the pointer back to select',
      (await tool()) === 'select'
    );

    // Space held and a drag, with a node selected: a pan, no space typed.
    await evaluate(`${STORE()}.select(['tb'])`);
    await focusCanvas();
    const spaceKey: Key = { key: ' ', code: 'Space', keyCode: 32 };
    const viewSpace = await view();
    await browser.key('down', spaceKey, 0, { text: ' ' });
    const from = await centerOf('ta');
    await drag(from, { x: from.x - 90, y: from.y + 60 }, 10);
    await browser.key('up', spaceKey, 0);
    await settle();
    check(
      'Space and a drag pan the view, move nothing and type no space',
      (await view()).x !== viewSpace.x &&
        (await doc()) === docBefore &&
        !(await fieldOpen()),
      JSON.stringify(await view())
    );

    // The tool keys, and typing over one selected node.
    await evaluate(`${STORE()}.select([])`);
    await focusCanvas();
    await press('l', 'KeyL', 76);
    const toolL = await tool();
    await press('r', 'KeyR', 82);
    const armed = await evaluate<string | undefined>(
      `${ED()}.place.get()?.shape`
    );
    await press('v', 'KeyV', 86);
    check(
      'L chooses connect, R arms a rectangle and V gives the pointer back',
      toolL === 'connect' && armed === 'rect' && (await tool()) === 'select',
      `${toolL} ${armed}`
    );
    await evaluate(`${STORE()}.select(['ta'])`);
    await focusCanvas();
    await press('v', 'KeyV', 86);
    const typed = await evaluate<string>(
      "document.querySelector('.drawsmith-text-field')?.value ?? ''"
    );
    check(
      'with one node selected a tool letter types into it',
      (await tool()) === 'select' && typed === 'v',
      typed
    );
    await key('Escape', 'Escape', 27);
    await settle();

    // A double click with a listener: a host places a node there.
    await evaluate(`(() => {
      window.__doubles = [];
      window.__offDouble = ${ED()}.onDoubleClick(r => {
        window.__doubles.push({ at: r.at, frame: r.frame ?? null });
        ${ED()}.place.add({ shape: 'ellipse' }, { at: r.at, field: true });
      });
    })()`);
    const stepsDouble = await steps();
    const dbl = await toScreen({ x: 250, y: 180 });
    await mouse('mouseMoved', dbl);
    for (const n of [1, 2])
      for (const type of ['mousePressed', 'mouseReleased'] as const)
        await mouse(type, dbl, 0, false, { clickCount: n });
    await until(`!!document.querySelector('.drawsmith-text-field')`);
    await browser.insertText('Ship');
    await key('Enter', 'Enter', 13, 0, { text: '\r' });
    await until(
      `${STORE()}.getState().doc.nodes.some(n => n.label === 'Ship')`
    );
    await settle();
    const ship = (await nodes()).find(n => n.label === 'Ship');
    const shipBox = (await geometry()).nodes.find(n => n.id === ship?.id);
    check(
      'a double click with a listener places its node there with the field open, as one step',
      ship?.shape === 'ellipse' &&
        !!shipBox &&
        Math.abs(shipBox.x + shipBox.w / 2 - 250) <= 2 &&
        Math.abs(shipBox.y + shipBox.h / 2 - 180) <= 2 &&
        (await steps()) === stepsDouble + 1 &&
        (await evaluate<number>('window.__doubles.length')) === 1,
      JSON.stringify(shipBox)
    );
    await evaluate('window.__offDouble()');
    const without = await doc();
    const dbl2 = await toScreen({ x: 250, y: 260 });
    await mouse('mouseMoved', dbl2);
    for (const n of [1, 2])
      for (const type of ['mousePressed', 'mouseReleased'] as const)
        await mouse(type, dbl2, 0, false, { clickCount: n });
    await settle();
    check(
      'and with nobody listening a double click on empty canvas changes nothing',
      (await doc()) === without && !(await fieldOpen())
    );
    // A diagram with a title and a caption as text elements, to look at
    // in light and dark.
    await evaluate(
      `${STORE()}.load(${JSON.stringify({
        ...TOOLS_DOC,
        nodes: [
          ...TOOLS_DOC.nodes,
          {
            id: 'title',
            shape: 'text',
            label: 'Billing, end to end',
            x: 0,
            y: -90,
            style: { fontSize: 22, fontWeight: 700 },
          },
          {
            id: 'caption',
            shape: 'text',
            label:
              'Orders become invoices once a day; the ledger keeps every one of them.',
            x: 0,
            y: 110,
            w: 220,
          },
        ],
      })})`
    );
    await until(`${ED()}.getGeometry()?.nodes.some(n => n.id === 'caption')`);
    await evaluate(`${ED()}.viewport.fit()`);
    await Bun.sleep(400);
    await shotBoth('text-title-caption');
    check(
      'no console errors from text and the tools',
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
    );
  }

  // Mind maps by keyboard and by drag: an empty map built three levels
  // deep with the keyboard alone (type, Tab, type, Tab, type, Enter,
  // Enter, type), a topic dragged under another as one undo step, a
  // branch folded and unfolded with Space, and Escape then Tab leaving
  // the canvas.
  console.log('\nmind maps');
  {
    const errorsBefore = errors.length;
    await evaluate(
      `${STORE()}.load({ version: 1, kind: 'mindmap', nodes: [], edges: [] })`
    );
    await until(`${ED()}.getStatus() === 'ok'`);
    await settle();
    const svgFocus = () =>
      evaluate("document.querySelector('.edit-canvas svg').focus()");
    const fieldUp = () =>
      until("!!document.querySelector('.drawsmith-text-field')");
    const fieldDown = () =>
      until("!document.querySelector('.drawsmith-text-field')");
    const mapDoc = async () => JSON.parse(await doc()) as DiagramDoc;
    const idOf = (d: DiagramDoc, label: string) =>
      d.nodes.find(n => n.label === label)?.id ?? '';
    const childrenOf = (d: DiagramDoc, id: string) =>
      d.edges
        .filter(e => e.from === id)
        .map(e => d.nodes.find(n => n.id === e.to)?.label ?? '');
    const said = () =>
      evaluate<string>(
        "document.querySelector('.edit-canvas [role=status]')?.textContent ?? ''"
      );
    await evaluate('(document.activeElement)?.blur?.()');
    await svgFocus();
    await settle();
    check(
      'a mind map says once how its keys go when it takes the keyboard',
      /Escape, then Tab/.test(await said()),
      await said()
    );
    await key('P', 'KeyP', 80, 0, { text: 'P' });
    await fieldUp();
    await browser.insertText('lan');
    await key('Tab', 'Tab', 9);
    await until(
      `${STORE()}.getState().doc.nodes.length === 2 && !!document.querySelector('.drawsmith-text-field')`
    );
    await browser.insertText('Build');
    await key('Tab', 'Tab', 9);
    await until(
      `${STORE()}.getState().doc.nodes.length === 3 && !!document.querySelector('.drawsmith-text-field')`
    );
    await browser.insertText('Tests');
    await key('Enter', 'Enter', 13, 0, { text: '\r' });
    await fieldDown();
    await key('Enter', 'Enter', 13, 0, { text: '\r' });
    await until(
      `${STORE()}.getState().doc.nodes.length === 4 && !!document.querySelector('.drawsmith-text-field')`
    );
    await browser.insertText('Docs');
    await key('Enter', 'Enter', 13, 0, { text: '\r' });
    await fieldDown();
    await until(
      `${STORE()}.getState().doc.nodes.some(n => n.label === 'Docs') && ${ED()}.getGeometry().nodes.length === 4`
    );
    await evaluate(`${ED()}.viewport.fit()`);
    await Bun.sleep(300);
    const built = await mapDoc();
    const plan = idOf(built, 'Plan');
    const build = idOf(built, 'Build');
    check(
      'type, Tab, type, Tab, type, Enter, Enter, type builds a three-level map',
      childrenOf(built, plan).join() === 'Build' &&
        childrenOf(built, build).join() === 'Tests,Docs',
      JSON.stringify(built.edges)
    );
    await shotPair('mindmap-built');
    await shot('mindmap-built');

    // Drag Docs onto Plan, the root.
    const stepsBefore = (await evaluate<number>(
      `${STORE()}.getState().history.undo.length`
    )) as number;
    const docs = idOf(built, 'Docs');
    const from = await centerOf(docs);
    const to = await centerOf(plan);
    let outlined = false;
    await drag(from, to, 12, {
      hold: true,
      each: async () => {
        outlined ||= await evaluate<boolean>(
          "!!document.querySelector('.drawsmith-drop') && !!document.querySelector('.drawsmith-insert')"
        );
      },
    });
    await shotPair('mindmap-dragging');
    await mouse('mouseReleased', to);
    await until(
      `${STORE()}.getState().doc.edges.some(e => e.from === '${plan}' && e.to === '${docs}')`
    );
    const moved = await mapDoc();
    check(
      'dragging a topic onto another outlines it and shows where it lands',
      outlined
    );
    check(
      'and the drop moves it under that topic, as one undo step',
      childrenOf(moved, plan).join() === 'Build,Docs' &&
        (await evaluate<number>(
          `${STORE()}.getState().history.undo.length`
        )) ===
          stepsBefore + 1,
      JSON.stringify(moved.edges)
    );
    await evaluate(`${STORE()}.undo()`);
    check(
      'and undo puts it back',
      childrenOf(await mapDoc(), build).join() === 'Tests,Docs'
    );

    // Fold Build with Space, then unfold it.
    await until(`${ED()}.getGeometry().nodes.length === 4`);
    await click(await centerOf(build));
    await key(' ', 'Space', 32, 0, { text: ' ' });
    await until(`${ED()}.getGeometry().nodes.length === 2`);
    const folded = await mapDoc();
    const count = await evaluate<string>(
      `[...document.querySelectorAll('.edit-canvas [data-drawsmith-id="${build}"] text')].map(t => t.textContent).join('|')`
    );
    check(
      'Space folds a branch: what it holds is not drawn and its count is',
      folded.nodes.find(n => n.id === build)?.collapsed === true &&
        count === 'Build|2',
      count
    );
    await shotPair('mindmap-folded');
    await key(' ', 'Space', 32, 0, { text: ' ' });
    await until(`${ED()}.getGeometry().nodes.length === 4`);
    check(
      'and Space again unfolds it',
      (await mapDoc()).nodes.find(n => n.id === build)?.collapsed === undefined
    );

    // Escape, then Tab, leaves the canvas.
    await svgFocus();
    await key('Escape', 'Escape', 27);
    const nodes = (await mapDoc()).nodes.length;
    await key('Tab', 'Tab', 9);
    const left = await evaluate<boolean>(
      "document.activeElement !== document.querySelector('.edit-canvas svg')"
    );
    check(
      'Escape then Tab leaves the canvas and adds nothing',
      left && (await mapDoc()).nodes.length === nodes
    );
    check(
      'no console errors in the mind map',
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
    );
  }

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
  rmSync(DIST, { recursive: true, force: true });
}

console.log(`\nscreenshots: ${shots}`);
console.log(`${ENGINE_NAME[ENGINE]}: ${checks.summary()}`);
console.log(checks.failures() ? `${checks.failures()} failed` : 'all passed');
process.exit(checks.failures() ? 1 : 0);
