// The editing page under test (edit.html), as every file of the editing
// check reaches it: the browser, the page's store and session through what
// edit.tsx leaves on window, pressing, dragging, keys and pictures, and the
// frame timing the bars are held with. `startEditCheck` builds the example
// once, serves it and opens the browser; `runAlone` runs one file of the
// check by itself.

import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  CTRL,
  type Driver,
  ENGINE_NAME,
  type Engine,
  engineArgument,
  type Key,
  type KeyOptions,
  META,
  missing,
  openBrowser,
  serveFolder,
} from '@drawsmith/checks/browser';
import {
  type Checks,
  createChecks,
  startWatchdog,
} from '@drawsmith/checks/checks';
import { buildExample, needOf, waitInPage } from '@drawsmith/checks/chrome';
import { argument } from '@drawsmith/checks/command-line';
import { createPace, FRAME_START, percentile } from '@drawsmith/checks/timing';
import type { DiagramDoc, Geometry, Point, Rect } from '@drawsmith/core';
import { VIEWER_KNOWN_IN_WEBKIT } from '../known-in-webkit.ts';

const HERE = join(import.meta.dir, '..', '..');

// The page under test, reached through what edit.tsx leaves on window:
// the session and the store of canvas `i`.
const ED = (i = 0): string => `window.editPage.canvases[${i}].getSession()`;
const STORE = (i = 0): string => `window.editPage.stores[${i}]`;

/** What one run of the editing check is: the engine, where pictures go,
 *  the example's origin and the checks it reports through. */
interface EditRun {
  readonly ENGINE: Engine;
  readonly shots: string;
  readonly pictures: string | undefined;
  readonly ORIGIN: string;
  readonly checks: Checks;
}

/** The page's helpers over an open browser. */
async function editPage(driver: Driver, run: EditRun) {
  const { ENGINE, shots, pictures, ORIGIN, checks } = run;
  const { check } = checks;
  const browser = driver;
  const errors = browser.errors;

  /** Cmd on a Mac, Ctrl elsewhere: a drag held with it goes exactly where
   *  the pointer takes it, with no snapping, no grid and no change of
   *  frame. */
  const EXACT = process.platform === 'darwin' ? META : CTRL;

  const evaluate = <T>(expression: string): Promise<T> =>
    browser.evaluate<T>(expression);

  const settle = () =>
    evaluate(
      'new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))'
    );

  const until = waitInPage(evaluate);

  const need = needOf(until);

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

  return {
    browser,
    errors,
    evaluate,
    settle,
    until,
    need,
    shot,
    shotPair,
    ED,
    STORE,
    doc,
    state,
    geometry,
    ready,
    toScreen,
    centerOf,
    MOUSE,
    mouse,
    click,
    drag,
    shotBoth,
    key,
    lineEnd,
    chooseSample,
    endsOnOutline,
    frameOf,
    holds,
    pace,
    startTiming,
    stopTiming,
    timeDrag,
    timeWork,
    frameTimes,
    nearest,
    emptyPoint,
    ENGINE,
    shots,
    pictures,
    EXACT,
    ORIGIN,
    HERE,
    check,
    checks,
  };
}

/** The editing page and what reaches it, as each file of the check gets
 *  it. */
export type EditPage = Awaited<ReturnType<typeof editPage>>;

/** One file of the editing check. */
export type EditPart = (page: EditPage) => Promise<void>;

/** A started check: the page, and `finish`, which holds that the page
 *  logged no errors in all that ran, stops everything, prints the count
 *  and exits. */
export interface EditCheck {
  readonly page: EditPage;
  finish(): Promise<never>;
}

/**
 * Builds the example once, serves it and opens the browser the command
 * line names (`--engine webkit` for Playwright's WebKit build), with
 * pictures in `--shots` or a folder of its own and, with `--pictures`,
 * pictures to set beside the other engine's. Exits at once, passing, when
 * the engine is not installed.
 */
export async function startEditCheck(script: string): Promise<EditCheck> {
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

  const DIST = buildExample(HERE);
  const server = serveFolder(DIST);
  const checks = createChecks(ENGINE, VIEWER_KNOWN_IN_WEBKIT);
  let driver: Driver | undefined;
  const stop = async () => {
    await driver?.close();
    server.stop();
    rmSync(DIST, { recursive: true, force: true });
  };
  const stopWatchdog = startWatchdog(script, stop);
  driver = await openBrowser(ENGINE, { width: 1400, height: 900 });
  console.log(driver.version);
  await driver.addInitScript(FRAME_START);
  // The page follows the reader's setting; start in light.
  await driver.emulateMedia({ colorScheme: 'light' });
  await driver.setScreen({
    width: 1400,
    height: 900,
    scale: 1,
    mobile: false,
  });
  const page = await editPage(driver, {
    ENGINE,
    shots,
    pictures,
    ORIGIN: server.origin,
    checks,
  });
  return {
    page,
    async finish() {
      const { errors } = page;
      checks.check(
        'no console errors',
        errors.length === 0,
        errors.slice(0, 5).join(' | ')
      );
      stopWatchdog();
      await stop();
      console.log(`\nscreenshots: ${shots}`);
      console.log(`${ENGINE_NAME[ENGINE]}: ${checks.summary()}`);
      console.log(
        checks.failures() ? `${checks.failures()} failed` : 'all passed'
      );
      process.exit(checks.failures() ? 1 : 0);
    },
  };
}

/** Runs `part` and records anything it throws, a wait that gave up among
 *  them, as one failure that ends that part. */
export async function runPart(
  page: EditPage,
  name: string,
  part: EditPart
): Promise<void> {
  try {
    await part(page);
  } catch (error) {
    page.checks.fail();
    console.log(`FAIL ${name} stopped: ${String(error)}`);
  }
}

/** Runs one file of the editing check by itself, on a freshly loaded
 *  page. */
export async function runAlone(part: EditPart): Promise<never> {
  const name = (process.argv[1] ?? 'part').split('/').pop() ?? 'part';
  const { page, finish } = await startEditCheck(name);
  await page.browser.goto(`${page.ORIGIN}/edit.html`);
  page.check('the editor is drawn', await page.ready());
  await page.evaluate('document.fonts.ready.then(() => true)');
  await page.settle();
  await runPart(page, name, part);
  return finish();
}
