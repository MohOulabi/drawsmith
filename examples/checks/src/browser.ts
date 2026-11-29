// One small interface between the example's browser checks and the browser
// they drive, with two engines behind it: Chrome over the DevTools protocol,
// and WebKit, Safari's engine, as Playwright builds it for testing, driven
// headless through `playwright-core`. That WebKit is not Safari: it is the
// same engine in a test build without Safari's own windows, settings or
// trackpad, so what it shows is the engine's layout, scripting and events.
//
// A check names the engine with `--engine chrome` (the default) or
// `--engine webkit`. Where an engine cannot make an input (a trackpad pinch,
// several fingers, an input method's composition, Chrome's own metrics), the
// driver leaves that method out and the check either makes the same DOM
// events in the page or says it was not driven.

import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { Cdp, findChrome } from './chrome.ts';

export type Engine = 'chrome' | 'webkit';

export interface Point {
  x: number;
  y: number;
}

/** A key as the DevTools protocol takes it: `key` is what the page reads
 *  as `event.key`, `code` the physical key, `keyCode` the Windows code. */
export interface Key {
  key: string;
  code: string;
  keyCode: number;
}

/** Modifier bits, as the DevTools protocol counts them. */
export const ALT = 1;
export const CTRL = 2;
export const META = 4;
export const SHIFT = 8;

export interface MouseOptions {
  /** A move with the button held. */
  pressed?: boolean;
  clickCount?: number;
  button?: 'left' | 'right';
  modifiers?: number;
}

/** What a key down does beyond the key itself. */
export interface KeyOptions {
  /** The text the key types into what has focus. Chrome types only what
   *  it is given; Playwright's WebKit keyboard types a printable key's own
   *  text whatever is given, and none while Ctrl, Alt or Cmd is held. */
  text?: string;
  /** The editing commands a Mac runs for the key (`undo`, `paste`), as
   *  Chrome takes them. Playwright's WebKit keyboard runs its own table of
   *  Mac shortcuts instead and ignores these. */
  commands?: string[];
}

/** One finger, in client pixels; `id` tells fingers apart. */
export interface Finger extends Point {
  id: number;
}

export interface Screen {
  width: number;
  height: number;
  /** Device pixels per CSS pixel. */
  scale: number;
  mobile: boolean;
}

/** What a check does to the page and reads from it. */
export interface Driver {
  readonly engine: Engine;
  /** The browser's name and version, for the log. */
  readonly version: string;
  /** Errors the page threw, and console errors and warnings, in order. */
  readonly errors: string[];
  /** Runs `source` in every page loaded from now on, before its own. */
  addInitScript(source: string): Promise<void>;
  /** Starts loading `url` and returns once it is on its way. */
  goto(url: string): Promise<void>;
  reload(): Promise<void>;
  /** The value of an expression in the page, a promise awaited, by value.
   *  Throws when the page throws. */
  evaluate<T>(expression: string): Promise<T>;
  /** A mouse moved, pressed or let go. A right press the page leaves
   *  alone opens no menu of the browser's: it is kept shut and reported
   *  among `errors`, so a check never leaves a menu up that would take
   *  the presses after it. */
  mouse(
    type: 'move' | 'down' | 'up',
    at: Point,
    options?: MouseOptions
  ): Promise<void>;
  /** A wheel turned or a trackpad swiped over `at`, in pixels. */
  wheel(at: Point, dx: number, dy: number, modifiers?: number): Promise<void>;
  key(
    type: 'down' | 'up',
    key: Key,
    modifiers?: number,
    options?: KeyOptions
  ): Promise<void>;
  /** Text typed into what has focus, as one input. */
  insertText(text: string): Promise<void>;
  /** Chooses files in the file input `selector` finds, as a person does
   *  in the browser's own file dialog, which never opens: the input gets
   *  the files at `paths` and says so with its `change` event. */
  chooseFiles(selector: string, paths: readonly string[]): Promise<void>;
  /** A trackpad pinch about `at`, where the engine can make one. */
  pinch?(at: Point, scale: number): Promise<void>;
  /** Fingers put down, moved or lifted, where the engine can make several
   *  (Playwright's WebKit only taps). `fingers` are those still down after
   *  the event; an `end` with none lifts them all. The page sees a touch
   *  screen from the first call. */
  touch?(type: 'start' | 'move' | 'end', fingers: Finger[]): Promise<void>;
  /** Stops reporting a touch screen to the page. */
  stopTouch?(): Promise<void>;
  /** An input method's composition, unconfirmed, with the caret at its
   *  end, where the engine can make one. */
  compose?(text: string): Promise<void>;
  /** Lets the page read and write the clipboard through
   *  `navigator.clipboard`, where the browser keeps a clipboard of its own
   *  apart from the system's: Chrome, headless. Playwright's WebKit on a
   *  Mac uses the system pasteboard, so a check that copied there would
   *  overwrite what the person running it had copied: it has no such
   *  method, and a key that copies, cuts or pastes is refused. */
  grantClipboard?(): Promise<void>;
  /** The time the page's main thread has spent running tasks so far, in
   *  seconds, where the engine counts it (Chrome's `TaskDuration`). */
  taskDuration?(): Promise<number>;
  /** Sends one DevTools protocol command, where the engine speaks it
   *  (Chrome), for a measurement such as a slowed processor. */
  send?(method: string, params?: Record<string, unknown>): Promise<unknown>;
  /** A PNG of the page as shown, or of a part of it. A part is taken at
   *  `scale` times the page's CSS pixels (2 by default) where the engine
   *  allows; WebKit takes it at the page's own pixels. */
  screenshot(
    clip?: {
      x: number;
      y: number;
      width: number;
      height: number;
    },
    scale?: number
  ): Promise<Uint8Array>;
  /** Media features the page reads; `null` puts one back. */
  emulateMedia(media: {
    colorScheme?: 'light' | 'dark' | null;
    reducedMotion?: 'reduce' | 'no-preference' | null;
  }): Promise<void>;
  /** The size of the page's window, or `null` for the size it opened at.
   *  WebKit takes only the size: its scale and mobile mode are fixed when
   *  the page opens. */
  setScreen(screen: Screen | null): Promise<void>;
  close(): Promise<void>;
}

export interface OpenOptions {
  width: number;
  height: number;
  /** Evaluate as if from a user gesture (Chrome only; WebKit's evaluate
   *  has no such switch). */
  userGesture?: boolean;
}

/** The engine named on the command line, Chrome unless `--engine webkit`. */
export function engineArgument(): Engine {
  const i = process.argv.indexOf('--engine');
  const name = i >= 0 ? process.argv[i + 1] : 'chrome';
  if (name !== 'chrome' && name !== 'webkit')
    throw new Error(`unknown engine ${name}: chrome or webkit`);
  return name;
}

/** The engine's name as a person reads it. */
export const ENGINE_NAME: Record<Engine, string> = {
  chrome: 'Chrome',
  webkit: 'WebKit',
};

/**
 * Why the engine cannot be opened here, as one line that says how to get
 * it, or null when it can. Checked before anything is built.
 */
export async function missing(engine: Engine): Promise<string | null> {
  if (engine === 'chrome')
    return findChrome() ? null : 'Chrome not found (set CHROME_PATH)';
  try {
    const { webkit } = await import('playwright-core');
    if (existsSync(webkit.executablePath())) return null;
  } catch {
    // No playwright-core installed: the same advice applies.
  }
  return "Playwright's WebKit build not found (from examples/checks, `bunx playwright-core install webkit` fetches the build this playwright-core expects)";
}

export async function openBrowser(
  engine: Engine,
  options: OpenOptions
): Promise<Driver> {
  const driver = await (engine === 'chrome'
    ? openChrome(options)
    : openWebKit(options));
  await driver.addInitScript(MENU_GUARD);
  const press = driver.mouse.bind(driver);
  driver.mouse = async (type, at, o = {}) => {
    await press(type, at, o);
    if (type === 'move' || o.button !== 'right') return;
    let unhandled = 0;
    try {
      unhandled = await driver.evaluate<number>(
        'window.__drawsmithUnhandledMenus?.splice(0).length ?? 0'
      );
    } catch {
      // A page on its way out has no menu to keep shut.
    }
    if (unhandled > 0)
      driver.errors.push(
        `a right click at ${Math.round(at.x)}, ${Math.round(at.y)} was handled by nothing on the page; the browser's own menu was kept shut`
      );
  };
  return driver;
}

/**
 * Keeps the browser's own context menu shut wherever the page left a right
 * click alone, and notes each one for the driver to report. Playwright's
 * WebKit on a Mac shows that menu natively, and it takes every mouse press
 * after it until it is dismissed, which nothing a check sends can do
 * reliably; Chrome headless shows none, but a right click nothing handles
 * is a mistake in a check there too. It listens on the window as the
 * event bubbles, after every listener on the page's elements; a listener
 * the page adds to the window later runs after it and sees the event
 * already prevented, but the driver reports the click among the page's
 * errors, so a check that relied on that fails all the same.
 */
const MENU_GUARD = `(() => {
  window.__drawsmithUnhandledMenus = [];
  window.addEventListener('contextmenu', e => {
    if (!e.isTrusted || e.defaultPrevented) return;
    e.preventDefault();
    window.__drawsmithUnhandledMenus.push(e.clientX + ',' + e.clientY);
  });
})()`;

// Chrome, over the DevTools protocol.

async function openChrome(options: OpenOptions): Promise<Driver> {
  const path = findChrome();
  if (!path) throw new Error('Chrome not found');
  const profile = mkdtempSync(join(tmpdir(), 'drawsmith-chrome-'));
  const chrome = Bun.spawn(
    [
      path,
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--hide-scrollbars',
      `--window-size=${options.width},${options.height}`,
      'about:blank',
    ],
    { stdout: 'ignore', stderr: 'ignore' }
  );
  const stop = async () => {
    chrome.kill();
    await chrome.exited;
    rmSync(profile, { recursive: true, force: true });
  };
  try {
    let port = 0;
    const file = join(profile, 'DevToolsActivePort');
    for (let i = 0; i < 100 && !port; i++) {
      if (existsSync(file))
        port = Number(readFileSync(file, 'utf8').split('\n')[0]) || 0;
      if (!port) await Bun.sleep(100);
    }
    if (!port) throw new Error('Chrome did not open its DevTools port');
    const targets = (await (
      await fetch(`http://127.0.0.1:${port}/json/list`)
    ).json()) as { type: string; webSocketDebuggerUrl: string }[];
    const target = targets.find(t => t.type === 'page');
    if (!target) throw new Error('no page target');
    const cdp = await Cdp.open(target.webSocketDebuggerUrl);
    const version = (
      (await cdp.send('Browser.getVersion')) as { product: string }
    ).product;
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
    let touching = false;
    let metrics = false;
    return {
      engine: 'chrome',
      version,
      errors,
      async addInitScript(source) {
        await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source });
      },
      send(method, params) {
        return cdp.send(method, params);
      },
      async goto(url) {
        await cdp.send('Page.navigate', { url });
      },
      async reload() {
        await cdp.send('Page.reload');
      },
      async evaluate<T>(expression: string): Promise<T> {
        const r = (await cdp.send('Runtime.evaluate', {
          expression,
          awaitPromise: true,
          returnByValue: true,
          ...(options.userGesture ? { userGesture: true } : {}),
        })) as { result: { value: T }; exceptionDetails?: unknown };
        if (r.exceptionDetails)
          throw new Error(`page error: ${JSON.stringify(r.exceptionDetails)}`);
        return r.result.value;
      },
      async mouse(type, at, o = {}) {
        const pressedType = {
          move: 'mouseMoved',
          down: 'mousePressed',
          up: 'mouseReleased',
        }[type];
        const button = o.button ?? 'left';
        await cdp.send('Input.dispatchMouseEvent', {
          type: pressedType,
          x: at.x,
          y: at.y,
          ...(o.modifiers ? { modifiers: o.modifiers } : {}),
          button: type === 'move' && !o.pressed ? 'none' : button,
          buttons:
            o.pressed || type === 'down' ? (button === 'right' ? 2 : 1) : 0,
          clickCount: type === 'move' ? 0 : (o.clickCount ?? 1),
          pointerType: 'mouse',
        });
      },
      async wheel(at, dx, dy, modifiers) {
        await cdp.send('Input.dispatchMouseEvent', {
          type: 'mouseWheel',
          x: at.x,
          y: at.y,
          deltaX: dx,
          deltaY: dy,
          ...(modifiers ? { modifiers } : {}),
        });
      },
      async key(type, k, modifiers, o = {}) {
        const typed = type === 'down' && o.text !== undefined;
        await cdp.send('Input.dispatchKeyEvent', {
          type: type === 'up' ? 'keyUp' : typed ? 'keyDown' : 'rawKeyDown',
          key: k.key,
          code: k.code,
          windowsVirtualKeyCode: k.keyCode,
          ...(modifiers ? { modifiers } : {}),
          ...(typed ? { text: o.text } : {}),
          ...(type === 'down' && o.commands ? { commands: o.commands } : {}),
        });
      },
      async insertText(text) {
        await cdp.send('Input.insertText', { text });
      },
      async chooseFiles(selector, paths) {
        const found = (await cdp.send('Runtime.evaluate', {
          expression: `document.querySelector(${JSON.stringify(selector)})`,
        })) as { result: { objectId?: string } };
        if (!found.result.objectId)
          throw new Error(`no file input matches ${selector}`);
        await cdp.send('DOM.setFileInputFiles', {
          files: [...paths],
          objectId: found.result.objectId,
        });
      },
      async touch(type, fingers) {
        if (!touching) {
          await cdp.send('Emulation.setTouchEmulationEnabled', {
            enabled: true,
            maxTouchPoints: 5,
          });
          touching = true;
        }
        await cdp.send('Input.dispatchTouchEvent', {
          type: { start: 'touchStart', move: 'touchMove', end: 'touchEnd' }[
            type
          ],
          touchPoints: fingers.map(f => ({ x: f.x, y: f.y, id: f.id })),
        });
      },
      async stopTouch() {
        if (!touching) return;
        await cdp.send('Emulation.setTouchEmulationEnabled', {
          enabled: false,
        });
        touching = false;
      },
      async compose(text) {
        await cdp.send('Input.imeSetComposition', {
          text,
          selectionStart: text.length,
          selectionEnd: text.length,
        });
      },
      async grantClipboard() {
        await cdp
          .send('Browser.grantPermissions', {
            permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'],
          })
          .catch(() => {});
      },
      async taskDuration() {
        if (!metrics) {
          await cdp.send('Performance.enable');
          metrics = true;
        }
        const m = (await cdp.send('Performance.getMetrics')) as {
          metrics: { name: string; value: number }[];
        };
        return m.metrics.find(x => x.name === 'TaskDuration')?.value ?? 0;
      },
      async pinch(at, scale) {
        await cdp.send('Input.synthesizePinchGesture', {
          x: at.x,
          y: at.y,
          scaleFactor: scale,
          gestureSourceType: 'mouse',
        });
      },
      async screenshot(clip, scale = 2) {
        const r = (await cdp.send('Page.captureScreenshot', {
          format: 'png',
          ...(clip ? { clip: { ...clip, scale } } : {}),
        })) as { data: string };
        return Buffer.from(r.data, 'base64');
      },
      async emulateMedia(media) {
        const features: { name: string; value: string }[] = [];
        if (media.colorScheme !== undefined)
          features.push({
            name: 'prefers-color-scheme',
            value: media.colorScheme ?? '',
          });
        if (media.reducedMotion !== undefined)
          features.push({
            name: 'prefers-reduced-motion',
            value: media.reducedMotion ?? '',
          });
        await cdp.send('Emulation.setEmulatedMedia', { features });
      },
      async setScreen(screen) {
        if (!screen) {
          await cdp.send('Emulation.clearDeviceMetricsOverride');
          return;
        }
        await cdp.send('Emulation.setDeviceMetricsOverride', {
          width: screen.width,
          height: screen.height,
          deviceScaleFactor: screen.scale,
          mobile: screen.mobile,
        });
      },
      async close() {
        cdp.close();
        await stop();
      },
    };
  } catch (error) {
    await stop();
    throw error;
  }
}

// WebKit, through playwright-core.

/** Playwright's names for the modifier bits, in the order they are held. */
const MODIFIER_KEYS: [number, string][] = [
  [ALT, 'Alt'],
  [CTRL, 'Control'],
  [META, 'Meta'],
  [SHIFT, 'Shift'],
];

async function openWebKit(options: OpenOptions): Promise<Driver> {
  const { webkit } = await import('playwright-core');
  const browser = await webkit.launch({ headless: true });
  try {
    const context = await browser.newContext({
      viewport: { width: options.width, height: options.height },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(String(error)));
    page.on('console', message => {
      const type = message.type();
      if (type === 'error' || type === 'warning')
        errors.push(`console.${type}: ${message.text()}`);
    });
    // The media features set so far: Playwright's call sets them together.
    const media: {
      colorScheme?: 'light' | 'dark' | null;
      reducedMotion?: 'reduce' | 'no-preference' | null;
    } = {};
    let held = 0;
    /** Holds exactly the modifiers given, pressing and letting go of keys. */
    const hold = async (modifiers = 0) => {
      for (const [bit, name] of MODIFIER_KEYS) {
        if (modifiers & bit && !(held & bit)) await page.keyboard.down(name);
        if (!(modifiers & bit) && held & bit) await page.keyboard.up(name);
      }
      held = modifiers;
    };
    let pointer = { x: -1, y: -1 };
    const moveTo = async (at: Point) => {
      if (at.x === pointer.x && at.y === pointer.y) return;
      await page.mouse.move(at.x, at.y);
      pointer = { ...at };
    };
    return {
      engine: 'webkit',
      version: `WebKit ${browser.version()} (Playwright's test build of Safari's engine, headless)`,
      errors,
      async addInitScript(source) {
        await context.addInitScript(source);
      },
      async goto(url) {
        await page.goto(url, { waitUntil: 'commit' });
      },
      async reload() {
        await page.reload({ waitUntil: 'commit' });
      },
      async evaluate<T>(expression: string): Promise<T> {
        return (await page.evaluate(expression)) as T;
      },
      // A modifier given with the pointer stays held until an input
      // without it: in Chrome it rides on each event and no key is
      // pressed, and letting go between moves would tell the page the key
      // went up mid-drag.
      async mouse(type, at, o = {}) {
        await hold(o.modifiers);
        await moveTo(at);
        const button = o.button ?? 'left';
        const clickCount = o.clickCount ?? 1;
        if (type === 'down') await page.mouse.down({ button, clickCount });
        if (type === 'up') await page.mouse.up({ button, clickCount });
      },
      async wheel(at, dx, dy, modifiers) {
        await hold(modifiers);
        await moveTo(at);
        await page.mouse.wheel(dx, dy);
      },
      async key(type, k, modifiers = 0) {
        // Playwright runs a Mac's copy, cut and paste for Cmd alone with C,
        // X and V, which reach the system pasteboard.
        if (modifiers === META && /^[cxv]$/i.test(k.key))
          throw new Error(
            `Cmd+${k.key.toUpperCase()} in WebKit would use the system clipboard`
          );
        await hold(modifiers);
        if (type === 'down') await page.keyboard.down(k.key);
        else await page.keyboard.up(k.key);
        await hold(0);
      },
      async insertText(text) {
        await page.keyboard.insertText(text);
      },
      async chooseFiles(selector, paths) {
        await page.setInputFiles(selector, [...paths]);
      },
      async screenshot(clip) {
        return await page.screenshot(clip ? { clip } : {});
      },
      async emulateMedia(next) {
        Object.assign(media, next);
        await page.emulateMedia(media);
      },
      async setScreen(screen) {
        await page.setViewportSize(
          screen
            ? { width: screen.width, height: screen.height }
            : { width: options.width, height: options.height }
        );
      },
      async close() {
        await browser.close();
      },
    };
  } catch (error) {
    await browser.close();
    throw error;
  }
}

// Serving the built example.

const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
};

export interface Served {
  origin: string;
  /** Holds every font file back by this many ms; 0 serves them at once. */
  delayFonts(ms: number): void;
  stop(): void;
}

/** Serves a built folder on a port of its own. */
export function serveFolder(dist: string): Served {
  let fontDelay = 0;
  const server = Bun.serve({
    port: 0,
    async fetch(request) {
      const path = new URL(request.url).pathname;
      const file = join(dist, path === '/' ? 'index.html' : path);
      if (!file.startsWith(dist) || !existsSync(file))
        return new Response('not found', { status: 404 });
      if (fontDelay && extname(file) === '.woff2') await Bun.sleep(fontDelay);
      return new Response(Bun.file(file), {
        headers: {
          'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
        },
      });
    },
  });
  return {
    origin: `http://127.0.0.1:${server.port}`,
    delayFonts(ms) {
      fontDelay = ms;
    },
    stop() {
      server.stop(true);
    },
  };
}
