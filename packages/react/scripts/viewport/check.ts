// Drives the viewport demo in a real, headless Chrome over the DevTools
// protocol with synthetic input: a two-finger swipe is a mouseWheel event
// with deltas, a trackpad pinch is Input.synthesizePinchGesture from a
// mouse source (Chrome turns it into ctrl+wheel, as a real trackpad does),
// and a touch pinch is the same gesture from a touch source.
//
// Chrome is found at CHROME_PATH or the standard paths; without it the check
// skips and says so. Run it with `bun run check:viewport`.

import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildDemo } from './build-demo.ts';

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

interface Pending {
  resolve: (value: Record<string, unknown>) => void;
  reject: (error: Error) => void;
}

/** The smallest DevTools protocol client that does the job. */
class Cdp {
  private id = 0;
  private pending = new Map<number, Pending>();
  private socket: WebSocket;
  private constructor(socket: WebSocket) {
    this.socket = socket;
    socket.addEventListener('message', event => {
      const msg = JSON.parse(String(event.data));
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

interface View {
  x: number;
  y: number;
  zoom: number;
}

interface PageState {
  view: View;
  scrollY: number;
  pageScale: number;
  touchAction: string;
  clicks: string[];
  /** The diagram element's top-left corner in the window. */
  left: number;
  top: number;
  width: number;
  height: number;
}

const chromePath = findChrome();
if (!chromePath) {
  console.log('Chrome not found (set CHROME_PATH): viewport check SKIPPED');
  process.exit(0);
}

const demo = await buildDemo();
const profile = mkdtempSync(join(tmpdir(), 'drawsmith-chrome-'));
const chrome = Bun.spawn(
  [
    chromePath,
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--window-size=1000,800',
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
  console.log(`${version.product}`);
  await cdp.send('Page.enable');

  async function evaluate<T>(expression: string): Promise<T> {
    const r = (await cdp.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    })) as { result: { value: T }; exceptionDetails?: unknown };
    if (r.exceptionDetails) {
      throw new Error(`page error: ${JSON.stringify(r.exceptionDetails)}`);
    }
    return r.result.value;
  }

  /** Waits two frames, so the viewport's notification has run. */
  function settle(): Promise<unknown> {
    return evaluate(
      'new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))'
    );
  }

  async function state(): Promise<PageState> {
    await settle();
    return evaluate<PageState>(`(() => {
      const svg = document.querySelector('svg.diagram');
      const r = svg.getBoundingClientRect();
      return {
        view: viewport.get(),
        scrollY: window.scrollY,
        pageScale: visualViewport ? visualViewport.scale : 1,
        touchAction: document.querySelector('svg.diagram').style.touchAction,
        clicks: clicks.slice(),
        left: r.left + svg.clientLeft, top: r.top + svg.clientTop,
        width: svg.clientWidth, height: svg.clientHeight,
      };
    })()`);
  }

  async function open(query: string): Promise<void> {
    await cdp.send('Page.navigate', { url: `file://${demo}${query}` });
    for (let i = 0; i < 50; i++) {
      await Bun.sleep(50);
      const ready = await evaluate<boolean>(
        "typeof viewport === 'object' && document.readyState === 'complete'"
      );
      if (ready) break;
    }
    await settle();
  }

  function wheelAt(x: number, y: number, deltaX: number, deltaY: number) {
    return cdp.send('Input.dispatchMouseEvent', {
      type: 'mouseWheel',
      x,
      y,
      deltaX,
      deltaY,
    });
  }

  /** A pause longer than the wheel gesture gap, so the next wheel event
   *  starts a new gesture. */
  const newGesture = (): Promise<void> => Bun.sleep(350);

  /** Where content point (cx, cy) is drawn, in window coordinates. */
  function drawnAt(s: PageState, cx: number, cy: number): [number, number] {
    return [
      s.left + cx * s.view.zoom + s.view.x,
      s.top + cy * s.view.zoom + s.view.y,
    ];
  }

  function contentAt(s: PageState, wx: number, wy: number): [number, number] {
    return [
      (wx - s.left - s.view.x) / s.view.zoom,
      (wy - s.top - s.view.y) / s.view.zoom,
    ];
  }

  async function pinch(
    x: number,
    y: number,
    scaleFactor: number,
    source: 'mouse' | 'touch'
  ): Promise<void> {
    await cdp.send('Input.synthesizePinchGesture', {
      x,
      y,
      scaleFactor,
      gestureSourceType: source,
    });
  }

  // Full page.
  console.log('\nfull-page mode');
  await open('?mode=full-page');
  let s = await state();
  check('starts fitted', s.view.zoom > 0 && s.view.zoom <= 1);
  check('touch-action is none', s.touchAction === 'none', s.touchAction);

  await wheelAt(500, 400, 30, 60);
  let s2 = await state();
  check(
    'two-finger swipe pans both axes',
    Math.abs(s2.view.x - (s.view.x - 30)) < 0.5 &&
      Math.abs(s2.view.y - (s.view.y - 60)) < 0.5,
    `dx ${(s2.view.x - s.view.x).toFixed(1)}, dy ${(s2.view.y - s.view.y).toFixed(1)}`
  );

  s = s2;
  const anchor = contentAt(s, 300, 250);
  await pinch(300, 250, 2, 'mouse');
  s2 = await state();
  let [ax, ay] = drawnAt(s2, anchor[0], anchor[1]);
  check(
    'trackpad pinch zooms in about the pointer',
    s2.view.zoom > s.view.zoom * 1.5 &&
      Math.abs(ax - 300) < 2 &&
      Math.abs(ay - 250) < 2,
    `zoom ${s.view.zoom.toFixed(3)} -> ${s2.view.zoom.toFixed(3)}, ` +
      `anchor drift ${(ax - 300).toFixed(2)}, ${(ay - 250).toFixed(2)}`
  );
  check('the page itself did not zoom', s2.pageScale === 1);

  await newGesture();
  s = await state();
  await pinch(600, 300, 0.5, 'mouse');
  s2 = await state();
  check(
    'trackpad pinch zooms out',
    s2.view.zoom < s.view.zoom * 0.75,
    `zoom ${s.view.zoom.toFixed(3)} -> ${s2.view.zoom.toFixed(3)}`
  );

  // Mouse drag pans, a plain click still clicks.
  await newGesture();
  s = await state();
  const [nx, ny] = drawnAt(s, 70, 30); // the centre of node n0-0
  const mouse = (type: string, x: number, y: number, buttons = 1) =>
    cdp.send('Input.dispatchMouseEvent', {
      type,
      x,
      y,
      button: 'left',
      buttons,
      clickCount: 1,
    });
  await mouse('mousePressed', nx, ny);
  await mouse('mouseReleased', nx + 1, ny);
  s2 = await state();
  check(
    'a click on a node is still a click',
    s2.clicks.length === 1 && s2.clicks[0] === 'n0-0' && s2.view.x === s.view.x,
    s2.clicks.join(',')
  );
  await mouse('mousePressed', nx, ny);
  await mouse('mouseMoved', nx + 20, ny + 5);
  await mouse('mouseMoved', nx + 80, ny + 40);
  await mouse('mouseReleased', nx + 80, ny + 40, 0);
  const s3 = await state();
  check(
    'a drag pans and does not click the node',
    Math.abs(s3.view.x - s2.view.x - 80) < 0.5 &&
      Math.abs(s3.view.y - s2.view.y - 40) < 0.5 &&
      s3.clicks.length === 1,
    `moved ${(s3.view.x - s2.view.x).toFixed(1)}, ${(s3.view.y - s2.view.y).toFixed(1)}; clicks ${s3.clicks.length}`
  );

  // Touch pinch, through touch emulation.
  await cdp.send('Emulation.setTouchEmulationEnabled', {
    enabled: true,
    maxTouchPoints: 5,
  });
  await open('?mode=full-page');
  s = await state();
  const touchAnchor = contentAt(s, 500, 400);
  await pinch(500, 400, 2, 'touch');
  s2 = await state();
  [ax, ay] = drawnAt(s2, touchAnchor[0], touchAnchor[1]);
  check(
    'touch pinch zooms about the fingers',
    s2.view.zoom > s.view.zoom * 1.5 &&
      Math.abs(ax - 500) < 3 &&
      Math.abs(ay - 400) < 3 &&
      s2.pageScale === 1,
    `zoom ${s.view.zoom.toFixed(3)} -> ${s2.view.zoom.toFixed(3)}, ` +
      `anchor drift ${(ax - 500).toFixed(2)}, ${(ay - 400).toFixed(2)}, ` +
      `page scale ${s2.pageScale}`
  );
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });

  // Embedded.
  console.log('\nembedded mode');
  await open('');
  await evaluate(
    "document.querySelector('svg.diagram').scrollIntoView({ block: 'center' })"
  );
  s = await state();
  const cx = s.left + s.width / 2;
  const cy = s.top + s.height / 2;
  check(
    'a fitted diagram lets the page scroll with one finger',
    s.touchAction === 'pan-x pan-y',
    s.touchAction
  );

  await wheelAt(cx, cy, 0, 100);
  s2 = await state();
  check(
    'a swipe over a fitted diagram scrolls the page',
    s2.scrollY > s.scrollY + 50 &&
      s2.view.x === s.view.x &&
      s2.view.y === s.view.y,
    `page ${s.scrollY} -> ${s2.scrollY}`
  );

  await evaluate(
    "document.querySelector('svg.diagram').scrollIntoView({ block: 'center' })"
  );
  await newGesture();
  s = await state();
  const eAnchor = contentAt(s, cx + 50, cy - 20);
  await pinch(cx + 50, cy - 20, 3, 'mouse');
  s2 = await state();
  [ax, ay] = drawnAt(s2, eAnchor[0], eAnchor[1]);
  // While the diagram still fits on an axis it is held inside the padded
  // element, so the point under the fingers may drift by up to the padding
  // (24 px) on its way to overflowing; after that it stays put.
  check(
    'a pinch over the diagram zooms it about the pointer, not the page',
    s2.view.zoom > s.view.zoom * 2 &&
      s2.scrollY === s.scrollY &&
      s2.pageScale === 1 &&
      Math.abs(ax - (cx + 50)) < 24 &&
      Math.abs(ay - (cy - 20)) < 24,
    `zoom ${s.view.zoom.toFixed(3)} -> ${s2.view.zoom.toFixed(3)}, ` +
      `anchor drift ${(ax - cx - 50).toFixed(2)}, ${(ay - cy + 20).toFixed(2)}, ` +
      `page ${s.scrollY} -> ${s2.scrollY}, scale ${s2.pageScale}`
  );
  check(
    'a zoomed diagram takes one-finger touches',
    s2.touchAction === 'none',
    s2.touchAction
  );

  await newGesture();
  s = await state();
  await wheelAt(cx, cy, 40, 60);
  s2 = await state();
  check(
    'a swipe over a zoomed diagram pans it, not the page',
    Math.abs(s2.view.x - (s.view.x - 40)) < 0.5 &&
      Math.abs(s2.view.y - (s.view.y - 60)) < 0.5 &&
      s2.scrollY === s.scrollY,
    `dx ${(s2.view.x - s.view.x).toFixed(1)}, dy ${(s2.view.y - s.view.y).toFixed(1)}, page ${s.scrollY} -> ${s2.scrollY}`
  );

  // Once the diagram overflows, a pinch keeps the point exactly still.
  await newGesture();
  s = await state();
  const zAnchor = contentAt(s, cx - 60, cy + 30);
  await pinch(cx - 60, cy + 30, 1.5, 'mouse');
  s2 = await state();
  [ax, ay] = drawnAt(s2, zAnchor[0], zAnchor[1]);
  check(
    'a pinch on a zoomed diagram keeps the point under the pointer',
    s2.view.zoom > s.view.zoom * 1.3 &&
      Math.abs(ax - (cx - 60)) < 1 &&
      Math.abs(ay - (cy + 30)) < 1,
    `anchor drift ${(ax - cx + 60).toFixed(2)}, ${(ay - cy - 30).toFixed(2)}`
  );

  // Scroll to the bottom edge within one gesture: the page must not move.
  for (let i = 0; i < 40; i++) await wheelAt(cx, cy, 0, 120);
  s = await state();
  check(
    'a gesture that reaches the edge stays with the diagram',
    s.scrollY === s2.scrollY,
    `page ${s2.scrollY} -> ${s.scrollY}`
  );

  // A new gesture past the edge belongs to the page.
  await newGesture();
  await wheelAt(cx, cy, 0, 100);
  s2 = await state();
  check(
    'a new swipe at the edge scrolls the page',
    s2.scrollY > s.scrollY + 50 && s2.view.y === s.view.y,
    `page ${s.scrollY} -> ${s2.scrollY}`
  );

  // A page scroll that brings the diagram under the pointer stays the page's.
  await newGesture();
  // Move the zoomed diagram away from its edges, so it could take a swipe
  // downwards if it wrongly grabbed one.
  await evaluate('viewport.panBy(0, 200), window.scrollTo(0, 0)');
  s = await state();
  const pointerY = 400;
  for (let i = 0; i < 30; i++) {
    await wheelAt(500, pointerY, 0, 100);
    await Bun.sleep(16);
  }
  s2 = await state();
  check(
    'a page scroll passing over the diagram is not grabbed',
    s2.view.x === s.view.x &&
      s2.view.y === s.view.y &&
      s2.scrollY > s.scrollY + 1500,
    `page ${s.scrollY} -> ${s2.scrollY}`
  );

  // One finger on a touch screen, in embedded mode.
  console.log('\nembedded mode, touch');
  await cdp.send('Emulation.setTouchEmulationEnabled', {
    enabled: true,
    maxTouchPoints: 5,
  });
  await open('');
  await evaluate(
    "document.querySelector('svg.diagram').scrollIntoView({ block: 'center' })"
  );
  s = await state();
  const tx = s.left + s.width / 2;
  const ty = s.top + s.height / 2;
  const swipe = (yDistance: number) =>
    cdp.send('Input.synthesizeScrollGesture', {
      x: tx,
      y: ty,
      yDistance,
      gestureSourceType: 'touch',
      speed: 800,
      preventFling: true,
    });
  await swipe(-150);
  s2 = await state();
  check(
    'one finger over a fitted diagram scrolls the page',
    s2.scrollY > s.scrollY + 50 &&
      s2.view.x === s.view.x &&
      s2.view.y === s.view.y,
    `page ${s.scrollY} -> ${s2.scrollY}`
  );
  await evaluate(
    "document.querySelector('svg.diagram').scrollIntoView({ block: 'center' })"
  );
  await evaluate('viewport.zoomBy(3)');
  s = await state();
  await swipe(-150);
  s2 = await state();
  check(
    'one finger over a zoomed diagram pans it, not the page',
    s2.view.y < s.view.y - 50 && s2.scrollY === s.scrollY,
    `dy ${(s2.view.y - s.view.y).toFixed(1)}, page ${s.scrollY} -> ${s2.scrollY}`
  );
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });

  cdp.close();
} catch (error) {
  failures++;
  console.error(error);
} finally {
  chrome.kill();
  await chrome.exited;
  rmSync(profile, { recursive: true, force: true });
  rmSync(join(demo, '..'), { recursive: true, force: true });
}

console.log(failures ? `\n${failures} failed` : '\nall passed');
process.exit(failures ? 1 : 0);
