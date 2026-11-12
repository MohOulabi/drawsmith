// Builds the example, serves it, and drives the page with the UI kit
// (kit.html) in a real, headless Chrome over the DevTools protocol, with
// real pointer and key events: a toolbar button runs its command and undo
// puts it back; the palette places a node by a click and by a drag; the
// zoom menu sets 100%; a right click opens the context menu at the
// pointer and Shift+F10 beside the selection, and Escape gives focus back
// to the canvas; the page in Arabic is mirrored and shows no English from
// either dictionary; axe finds nothing in light and dark, both ways; and
// nothing is logged as an error.
//
// Chrome is found at CHROME_PATH or the standard paths; without it the
// check skips and says so. Screenshots go to the folder given with
// --shots (or a temporary one), to be looked at by a person.
//
//   bun scripts/check-kit.ts            (from examples/react-vite)
//   bun scripts/check-kit.ts --shots /some/folder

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
import { defaultShapeRegistry, type Point } from '@drawsmith/core';
import { DEFAULT_LABELS } from '@drawsmith/react/edit';
import { DEFAULT_UI_LABELS } from '@drawsmith/react/ui';
import { Cdp, findChrome } from './chrome.ts';

const HERE = join(import.meta.dir, '..');

function argument(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const chromePath = findChrome();
if (!chromePath) {
  console.log('Chrome not found (set CHROME_PATH): kit check SKIPPED');
  process.exit(0);
}

const shots =
  argument('shots') ?? mkdtempSync(join(tmpdir(), 'drawsmith-kit-shots-'));
mkdirSync(shots, { recursive: true });

/** Every English string either dictionary gives, worked out for a few
 *  counts where a string is a function. */
function englishWords(): string[] {
  const out = new Set<string>();
  const take = (v: unknown, args: unknown[][]) => {
    if (typeof v === 'string') out.add(v);
    else if (typeof v === 'function')
      for (const a of args) {
        const r = (v as (...x: unknown[]) => unknown)(...a);
        if (typeof r === 'string') out.add(r);
      }
    else if (v && typeof v === 'object')
      for (const x of Object.values(v)) take(x, args);
  };
  const counts = [0, 1, 2, 3, 11, 100];
  take(DEFAULT_UI_LABELS, [
    ...counts.map(n => [n]),
    [DEFAULT_UI_LABELS.percent(1)],
  ]);
  for (const [k, v] of Object.entries(DEFAULT_LABELS)) {
    if (k === 'shape') continue;
    take(v, [[{ nodes: 1, edges: 0, groups: 0 }], ['x']]);
  }
  for (const name of defaultShapeRegistry.names())
    out.add(DEFAULT_LABELS.shape(name));
  // Numbers alone are not English.
  return [...out].filter(w => /[A-Za-z]{2}/.test(w));
}
const ENGLISH = englishWords();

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

const SHIFT = 8;

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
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
  await cdp.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: 'light' }],
  });
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1400,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });
  // The menu's copy writes through the asynchronous clipboard.
  await cdp
    .send('Browser.grantPermissions', {
      origin: ORIGIN,
      permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'],
    })
    .catch(() => {});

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

  const ED = 'window.kitPage.canvas.current.getEditor()';
  const STORE = 'window.kitPage.store';
  const nodes = () =>
    evaluate<{ id: string; shape?: string }[]>(
      `${STORE}.getState().doc.nodes.map(n => ({ id: n.id, shape: n.shape }))`
    );
  const ready = () =>
    until(
      `!!window.kitPage?.canvas.current?.getEditor() && ${ED}.getStatus() === 'ready' && !!${ED}.getGeometry()`
    );
  /** The client box of the first element `selector` finds. */
  const boxOf = (selector: string) =>
    evaluate<Box | null>(
      `(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`
    );
  const middle = (b: Box): Point => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
  async function centreOf(id: string): Promise<Point> {
    return evaluate<Point>(
      `(() => { const b = ${ED}.getGeometry().nodes.find(n => n.id === ${JSON.stringify(id)}); const p = ${ED}.viewport.toClient(b.x + b.w / 2, b.y + b.h / 2); return { x: p.x, y: p.y }; })()`
    );
  }
  /** A point on the canvas well clear of everything drawn. */
  async function emptyPoint(): Promise<Point> {
    return evaluate<Point>(`(() => {
      const ed = ${ED};
      const g = ed.getGeometry();
      const boxes = [...g.nodes, ...(g.groups ?? [])].map(b => {
        const a = ed.viewport.toClient(b.x, b.y);
        const z = ed.viewport.get().zoom;
        return { x: a.x - 24, y: a.y - 24, w: b.w * z + 48, h: b.h * z + 48 };
      });
      const r = document.querySelector('.kit-canvas').getBoundingClientRect();
      for (let y = r.top + 40; y < r.bottom - 80; y += 20)
        for (let x = r.left + 40; x < r.right - 260; x += 20)
          if (!boxes.some(b => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h))
            return { x, y };
      return { x: r.left + 40, y: r.bottom - 100 };
    })()`);
  }

  const mouse = (
    type: 'mousePressed' | 'mouseMoved' | 'mouseReleased',
    at: Point,
    options: { modifiers?: number; pressed?: boolean; button?: string } = {}
  ) =>
    cdp.send('Input.dispatchMouseEvent', {
      type,
      x: at.x,
      y: at.y,
      modifiers: options.modifiers ?? 0,
      button:
        type === 'mouseMoved' && !options.pressed
          ? 'none'
          : (options.button ?? 'left'),
      buttons:
        options.pressed || type === 'mousePressed'
          ? options.button === 'right'
            ? 2
            : 1
          : 0,
      clickCount: type === 'mouseMoved' ? 0 : 1,
      pointerType: 'mouse',
    });

  async function click(at: Point, button = 'left'): Promise<void> {
    await mouse('mouseMoved', at);
    await mouse('mousePressed', at, { button });
    await mouse('mouseReleased', at, { button });
    await settle();
  }

  async function drag(from: Point, to: Point, steps = 12): Promise<void> {
    await mouse('mouseMoved', from);
    await mouse('mousePressed', from);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      await mouse(
        'mouseMoved',
        { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t },
        { pressed: true }
      );
      await Bun.sleep(16);
    }
    await mouse('mouseReleased', to);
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

  const button = (name: string) =>
    `[...document.querySelectorAll('.ds-ui-toolbar button')].find(b => (b.getAttribute('aria-label') ?? b.textContent) === ${JSON.stringify(name)})`;
  async function pressButton(name: string): Promise<void> {
    const b = await evaluate<Box | null>(
      `(() => { const b = ${button(name)}; if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`
    );
    if (!b) throw new Error(`no button ${name}`);
    await click(middle(b));
  }
  const focusIsCanvas = () =>
    evaluate<boolean>(
      "document.activeElement === document.querySelector('.kit-canvas svg')"
    );

  await cdp.send('Page.navigate', { url: `${ORIGIN}/kit.html` });
  check('the kit page draws its sample', await ready());
  await settle();
  await shot('01-kit-light');

  // The toolbar: a button runs its command, and undo puts it back.
  const before = (await nodes()).length;
  const first = (await nodes())[0]?.id ?? '';
  await click(await centreOf(first));
  check(
    'a click on a node selects it',
    (await evaluate<string[]>(`[...${STORE}.getState().selection]`))[0] ===
      first
  );
  const dupDisabledBefore = await evaluate<boolean>(
    `${button('Duplicate')}.getAttribute('aria-disabled') === 'true'`
  );
  await pressButton('Duplicate');
  check(
    'the toolbar’s Duplicate is enabled with a node selected and adds a copy',
    !dupDisabledBefore && (await nodes()).length === before + 1,
    `${before} -> ${(await nodes()).length}`
  );
  await pressButton('Undo');
  check(
    'and its Undo takes the copy away again',
    (await nodes()).length === before
  );
  check(
    'the toolbar is one tab stop',
    await evaluate<boolean>(
      "[...document.querySelectorAll('.kit-toolbar [data-ds-ui-item]')].filter(b => b.tabIndex === 0).length === 1"
    )
  );

  // The palette: a click arms a shape and a click on the canvas places it.
  const option = (name: string) => `.ds-ui-palette-item[data-shape="${name}"]`;
  const diamond = await boxOf(option('diamond'));
  if (!diamond) throw new Error('no diamond in the palette');
  await click(middle(diamond));
  check(
    'a click on a shape arms it',
    await until(
      `document.querySelector('${option('diamond')}').getAttribute('aria-selected') === 'true'`
    )
  );
  const spot = await emptyPoint();
  await click(spot);
  const afterClick = await nodes();
  check(
    'and a click on the canvas places it',
    afterClick.length === before + 1 && afterClick.at(-1)?.shape === 'diamond',
    `${before} -> ${afterClick.length}, ${afterClick.at(-1)?.shape}`
  );
  const cylinder = await boxOf(option('cylinder'));
  if (!cylinder) throw new Error('no cylinder in the palette');
  const spot2 = await emptyPoint();
  await drag(middle(cylinder), spot2);
  const afterDrag = await nodes();
  check(
    'a shape dragged onto the canvas is placed where it is let go',
    afterDrag.length === afterClick.length + 1 &&
      afterDrag.at(-1)?.shape === 'cylinder',
    `${afterClick.length} -> ${afterDrag.length}`
  );
  await evaluate(`${STORE}.undo(); ${STORE}.undo();`);
  await settle();

  // The zoom menu.
  await evaluate(`${ED}.viewport.zoomTo(0.6)`);
  await until(`Math.abs(${ED}.viewport.get().zoom - 0.6) < 0.01`);
  const level = await boxOf('.ds-ui-zoom-level');
  if (!level) throw new Error('no zoom button');
  await click(middle(level));
  const hundred = await evaluate<Box | null>(
    `(() => { const i = [...document.querySelectorAll('[role="menuitemradio"]')].find(i => i.textContent.trim() === '100%'); if (!i) return null; const r = i.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`
  );
  check('the zoom button opens its menu', hundred !== null);
  if (hundred) await click(middle(hundred));
  check(
    'and 100% in it sets the zoom to 100%',
    await until(
      `Math.abs(${ED}.viewport.get().zoom - 1) < 0.001 && document.querySelector('.ds-ui-zoom-level').textContent === '100%'`
    )
  );
  await evaluate(`${ED}.viewport.fit()`);
  await settle();
  await Bun.sleep(400);

  // The context menu, at the pointer.
  const pointer = await centreOf(first);
  await mouse('mouseMoved', pointer);
  await mouse('mousePressed', pointer, { button: 'right' });
  await mouse('mouseReleased', pointer, { button: 'right' });
  await settle();
  const menu = await boxOf('.ds-ui-menu');
  check(
    'a right click opens the context menu at the pointer',
    menu !== null &&
      Math.abs(menu.x - pointer.x) <= 1 &&
      Math.abs(menu.y - pointer.y) <= 1,
    menu ? `menu at ${menu.x},${menu.y}, pointer ${pointer.x},${pointer.y}` : ''
  );
  check(
    'with focus on its first item',
    await evaluate<boolean>(
      "document.activeElement?.getAttribute('role') === 'menuitem' && document.querySelector('.ds-ui-menu').contains(document.activeElement)"
    )
  );
  await shot('04-menu-pointer');
  await key('Escape', 'Escape', 27);
  check(
    'Escape closes it and gives focus back to the canvas',
    (await boxOf('.ds-ui-menu')) === null && (await focusIsCanvas())
  );

  // The context menu from the keyboard, beside the selection.
  await key('F10', 'F10', 121, SHIFT);
  const keyed = await boxOf('.ds-ui-menu');
  const anchor = await evaluate<Box | null>(
    `(() => { const r = ${ED}.getContextMenu()?.anchor; return r ? { x: r.x, y: r.y, w: r.w, h: r.h } : null; })()`
  );
  const apart =
    keyed !== null &&
    anchor !== null &&
    (keyed.x >= anchor.x + anchor.w ||
      keyed.x + keyed.w <= anchor.x ||
      keyed.y >= anchor.y + anchor.h ||
      keyed.y + keyed.h <= anchor.y);
  check(
    'Shift+F10 opens it beside the selection, not over it',
    apart,
    keyed && anchor
      ? `menu ${JSON.stringify(keyed)}, selection ${JSON.stringify(anchor)}`
      : 'no menu'
  );
  await shot('05-menu-keyboard');
  await key('Escape', 'Escape', 27);
  check(
    'and Escape gives focus back to the canvas',
    (await boxOf('.ds-ui-menu')) === null && (await focusIsCanvas())
  );

  // Copy and cut from the menu reach the system clipboard, and a paste
  // on the canvas reads them back.
  async function chooseInMenu(label: string): Promise<void> {
    const item = await evaluate<Box | null>(
      `(() => { const i = [...document.querySelectorAll('.ds-ui-menuitem')].find(i => i.querySelector('.ds-ui-menuitem-label')?.textContent === ${JSON.stringify(label)}); if (!i) return null; const r = i.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`
    );
    if (!item) throw new Error(`no menu item ${label}`);
    await click(middle(item));
  }
  const clipboardText = () =>
    evaluate<string>('navigator.clipboard.readText().catch(e => String(e))');
  async function pasteOnCanvas(): Promise<void> {
    await evaluate("document.querySelector('.kit-canvas svg').focus()");
    const mod = process.platform === 'darwin' ? 4 : 2;
    await cdp.send('Input.dispatchKeyEvent', {
      type: 'rawKeyDown',
      key: 'v',
      code: 'KeyV',
      windowsVirtualKeyCode: 86,
      modifiers: mod,
      commands: ['paste'],
    });
    await cdp.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: 'v',
      code: 'KeyV',
      windowsVirtualKeyCode: 86,
      modifiers: mod,
    });
    await settle();
  }
  const count = (await nodes()).length;
  await click(await centreOf(first));
  await key('F10', 'F10', 121, SHIFT);
  await chooseInMenu('Copy');
  const copied = await clipboardText();
  check(
    'Copy in the menu writes the selection to the clipboard',
    copied.includes('"drawsmith":"fragment"') && copied.includes(first),
    copied.slice(0, 60)
  );
  await pasteOnCanvas();
  check(
    'and a paste on the canvas adds it',
    await until(`${STORE}.getState().doc.nodes.length === ${count + 1}`),
    `${count} -> ${(await nodes()).length}`
  );
  await evaluate(`${STORE}.undo()`);
  await settle();
  await click(await centreOf(first));
  await key('F10', 'F10', 121, SHIFT);
  await chooseInMenu('Cut');
  check(
    'Cut in the menu takes the selection out once the clipboard has it',
    await until(`${STORE}.getState().doc.nodes.length === ${count - 1}`),
    `${count} -> ${(await nodes()).length}`
  );
  check('with focus back on the canvas', await focusIsCanvas());
  await evaluate(`${STORE}.undo()`);
  await settle();

  // axe, light and dark, left to right.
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
  async function theme(mode: 'light' | 'dark'): Promise<void> {
    await evaluate(
      `document.documentElement.classList.toggle('dark', ${mode === 'dark'}); document.documentElement.classList.toggle('light', ${mode === 'light'})`
    );
    await settle();
  }
  await axe('light, left to right');
  await key('F10', 'F10', 121, SHIFT);
  await axe('light, left to right, with the menu open');
  await key('Escape', 'Escape', 27);
  await theme('dark');
  await shot('02-kit-dark');
  await axe('dark, left to right');
  await theme('light');

  // Arabic.
  const language = await boxOf('.kit-language');
  if (!language) throw new Error('no language switch');
  await click(middle(language));
  check(
    'the switch sets the page right to left, in Arabic',
    await until(
      "document.documentElement.dir === 'rtl' && document.documentElement.lang === 'ar'"
    )
  );
  const palette = await boxOf('.kit-palette');
  const stage = await boxOf('.kit-stage');
  const zoom = await boxOf('.kit-zoom');
  check(
    'the palette moves to the right and the zoom controls to the left',
    palette !== null &&
      stage !== null &&
      zoom !== null &&
      palette.x > stage.x + stage.w / 2 &&
      zoom.x < stage.x + stage.w / 2,
    `palette at ${palette?.x}, stage ${stage?.x} to ${(stage?.x ?? 0) + (stage?.w ?? 0)}, zoom at ${zoom?.x}`
  );
  const toolbarFirst = await evaluate<number>(
    "document.querySelector('.kit-toolbar [data-ds-ui-item]').getBoundingClientRect().left"
  );
  const toolbarLast = await evaluate<number>(
    "[...document.querySelectorAll('.kit-toolbar [data-ds-ui-item]')].at(-1).getBoundingClientRect().left"
  );
  check(
    'the toolbar reads from the right',
    toolbarFirst > toolbarLast,
    `${toolbarFirst} then ${toolbarLast}`
  );

  // Every word the kit and the editor show or name, with both menus open.
  // The selection is said again, in Arabic, as it changes.
  // The node furthest right, so the menu has room on its left.
  const far = await evaluate<string>(
    `${ED}.getGeometry().nodes.reduce((a, b) => (b.x > a.x ? b : a)).id`
  );
  await click(await emptyPoint());
  await click(await centreOf(far));
  await key('F10', 'F10', 121, SHIFT);
  const menuAr = await boxOf('.ds-ui-menu');
  const anchorAr = await evaluate<Box | null>(
    `(() => { const r = ${ED}.getContextMenu()?.anchor; return r ? { x: r.x, y: r.y, w: r.w, h: r.h } : null; })()`
  );
  check(
    'right to left, the keyboard menu opens after the selection, on its left',
    menuAr !== null && anchorAr !== null && menuAr.x + menuAr.w <= anchorAr.x,
    `menu ${JSON.stringify(menuAr)}, selection ${JSON.stringify(anchorAr)}`
  );
  await shot('03-kit-arabic-menu');
  const shown = () =>
    evaluate<string[]>(`(() => {
      const out = [];
      for (const el of document.querySelectorAll('body *')) {
        if (el.closest('[aria-hidden="true"]')) continue;
        for (const a of ['aria-label', 'placeholder', 'title', 'aria-roledescription']) {
          const v = el.getAttribute(a);
          if (v) out.push(v.trim());
        }
        for (const n of el.childNodes)
          if (n.nodeType === 3 && n.textContent.trim()) out.push(n.textContent.trim());
      }
      return out;
    })()`);
  const english = (words: string[]) =>
    words.filter(w => ENGLISH.some(e => w === e || w.includes(e)));
  let seenWords = await shown();
  await key('Escape', 'Escape', 27);
  const levelAr = await boxOf('.ds-ui-zoom-level');
  if (levelAr) await click(middle(levelAr));
  seenWords = [...seenWords, ...(await shown())];
  await key('Escape', 'Escape', 27);
  const search = await boxOf('.ds-ui-search-field');
  if (search) await click(middle(search));
  for (const ch of 'zzz') await cdp.send('Input.insertText', { text: ch });
  await settle();
  seenWords = [...seenWords, ...(await shown())];
  check(
    'in Arabic, no English from either dictionary is shown or named',
    english(seenWords).length === 0 && seenWords.length > 40,
    `${seenWords.length} strings; English: ${english(seenWords).slice(0, 8).join(' | ')}`
  );
  check(
    'and an empty search says so in Arabic',
    seenWords.includes('لا توجد أشكال مطابقة')
  );
  await evaluate(
    `(() => { const f = document.querySelector('.ds-ui-search-field'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(f, ''); f.dispatchEvent(new Event('input', { bubbles: true })); })()`
  );
  await settle();
  await shot('03-kit-arabic-light');
  await axe('light, right to left');
  await theme('dark');
  await shot('03-kit-arabic-dark');
  await axe('dark, right to left');
  await theme('light');

  check(
    'no console errors',
    errors.length === 0,
    errors.slice(0, 5).join(' | ')
  );

  // The inspector and the layers panel.
  {
    const errorsBefore = errors.length;
    const side = '.kit-side';
    const svg = '.kit-canvas svg';
    const js = (v: unknown) => JSON.stringify(v);
    const doc = <T>(expr: string) =>
      evaluate<T>(
        `(() => { const d = ${STORE}.getState().doc; return ${expr}; })()`
      );
    const nodeOf = (id: string) =>
      `${STORE}.getState().doc.nodes.find(n => n.id === ${js(id)})`;
    const drawn = (id: string) =>
      `document.querySelector(${js(`${svg} [data-kind="node"][data-id="${id}"]`)})`;
    /** The client box of an element found by a script expression. */
    const boxBy = (expr: string) =>
      evaluate<Box | null>(
        `(() => { const e = ${expr}; if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`
      );
    const field = (role: string, name: string) =>
      `[...document.querySelectorAll(${js(`${side} [id]`)})].find(e => e.matches(${js(role)}) && document.querySelector('label[for="' + CSS.escape(e.id) + '"]')?.textContent === ${js(name)})`;
    const inGroup = (group: string, name: string) =>
      `[...document.querySelectorAll(${js(`${side} [role="group"]`)})].find(g => document.getElementById(g.getAttribute('aria-labelledby'))?.textContent.startsWith(${js(group)}))?.querySelector('[aria-label=' + ${js(js(name))} + ']')`;
    async function press(expr: string, what: string): Promise<void> {
      const b = await boxBy(expr);
      if (!b) throw new Error(`not found: ${what}`);
      await click(middle(b));
    }
    async function type(expr: string, text: string): Promise<void> {
      await evaluate(`(() => { const e = ${expr}; e.focus(); e.select(); })()`);
      await cdp.send('Input.insertText', { text });
      await key('Enter', 'Enter', 13);
    }
    const row = (name: string) =>
      `[...document.querySelectorAll('${side} [role="treeitem"]')].find(r => r.getAttribute('aria-label') === ${js(name)})`;
    const paintOrder = () =>
      evaluate<string[]>(
        `[...document.querySelectorAll(${js(`${svg} [data-kind="node"]`)})].map(g => g.dataset.id)`
      );

    // In English, light, on the architecture sample, as the page opens.
    if (await evaluate<boolean>("document.documentElement.lang === 'ar'")) {
      const lang = await boxOf('.kit-language');
      if (lang) await click(middle(lang));
      await until("document.documentElement.lang === 'en'");
    }
    await theme('light');
    await evaluate(`${ED}.viewport.fit()`);
    await settle();
    const [a, b] = await doc<string[]>(
      'd.nodes.filter(n => !n.hidden && n.label).slice(0, 2).map(n => n.id)'
    );
    if (!a || !b) throw new Error('no nodes to inspect');
    const labelA = await doc<string>(`${nodeOf(a)}.label`);

    // A click selects a node, and the inspector shows its label.
    await click(await centreOf(a));
    const labelField = field('textarea', 'Label');
    check(
      'selecting a node shows its label in the inspector',
      await until(`${labelField}?.value === ${js(labelA)}`)
    );
    await type(labelField, 'Renamed here');
    check(
      'changing the label changes the drawn text',
      await until(`${drawn(a)}?.textContent.includes('Renamed here')`),
      await evaluate<string>(`${nodeOf(a)}.label`)
    );
    await evaluate(`${STORE}.undo()`);
    check(
      'and one undo puts the label back',
      await until(
        `${nodeOf(a)}.label === ${js(labelA)} && ${drawn(a)}?.textContent.includes(${js(labelA)})`
      )
    );

    // A swatch sets a palette key, and the picture follows.
    await click(await centreOf(a));
    await press(inGroup('Fill', 'Violet'), 'the violet swatch');
    check(
      'a swatch sets the node’s fill and the picture',
      await until(
        `${nodeOf(a)}.style?.fill === 'violet' && [...${drawn(a)}.querySelectorAll('[fill]')].some(e => e.getAttribute('fill').includes('--ds-violet'))`
      )
    );
    await shot('06-inspector-light');

    // The page's own picker in the slot sets any colour.
    await evaluate(
      `(() => { const p = document.querySelector('${side} .kit-picker'); p.value = '#d03050'; p.dispatchEvent(new Event('change', { bubbles: true })); })()`
    );
    check(
      'the page’s colour picker in the slot sets it too',
      await until(
        `${nodeOf(a)}.style?.fill === '#d03050' && [...${drawn(a)}.querySelectorAll('[fill]')].some(e => /d03050/i.test(e.getAttribute('fill')))`
      )
    );

    // Two nodes of different fills read as mixed.
    await evaluate(`${STORE}.select(${js([a, b])})`);
    await settle();
    check(
      'two nodes with different fills show the fill as mixed',
      await evaluate<boolean>(
        `!!${inGroup('Fill', 'Violet')}?.closest('[data-mixed]') && ![...${inGroup('Fill', 'Violet')}.parentElement.children].some(s => s.getAttribute('aria-pressed') === 'true')`
      )
    );

    // A number field resizes the node.
    await evaluate(`${STORE}.select(${js([a])})`);
    await settle();
    const wide = await evaluate<number>(
      `${ED}.getGeometry().nodes.find(n => n.id === ${js(a)}).w`
    );
    await type(field('input', 'Width'), String(Math.round(wide) + 40));
    check(
      'the width field resizes the node',
      await until(
        `Math.abs(${ED}.getGeometry().nodes.find(n => n.id === ${js(a)}).w - ${Math.round(wide) + 40}) < 1`
      ),
      `${wide} -> ${await evaluate<number>(`${ED}.getGeometry().nodes.find(n => n.id === ${js(a)}).w`)}`
    );
    await evaluate(`${STORE}.undo(); ${STORE}.undo(); ${STORE}.undo();`);
    await settle();

    // Hiding a row hides the element.
    await evaluate(`${STORE}.select(${js([a])})`);
    await settle();
    await press(
      `${row(labelA)}?.querySelector('[aria-label="Hide"]')`,
      'the row’s hide button'
    );
    check(
      'the hide button on a row hides the element',
      await until(`${nodeOf(a)}.hidden === true && !${drawn(a)}`)
    );
    await evaluate(`${STORE}.undo()`);
    await until(`!!${drawn(a)}`);

    // Renaming from the tree changes the label and the drawn text.
    const rowBox = await boxBy(row(labelA));
    if (!rowBox) throw new Error('no row to rename');
    await mouse('mouseMoved', middle(rowBox));
    for (const clickCount of [1, 2]) {
      await cdp.send('Input.dispatchMouseEvent', {
        type: 'mousePressed',
        x: middle(rowBox).x,
        y: middle(rowBox).y,
        button: 'left',
        buttons: 1,
        clickCount,
      });
      await cdp.send('Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        x: middle(rowBox).x,
        y: middle(rowBox).y,
        button: 'left',
        buttons: 0,
        clickCount,
      });
    }
    await settle();
    const renameField = `document.querySelector('${side} .ds-ui-layer-rename')`;
    check(
      'a double click on a row opens its name to edit',
      await until(`!!${renameField}`)
    );
    await type(renameField, 'From the tree');
    check(
      'renaming in the tree changes the label and the drawn text',
      await until(
        `${nodeOf(a)}.label === 'From the tree' && ${drawn(a)}?.textContent.includes('From the tree') && !!${row('From the tree')}`
      )
    );
    await evaluate(`${STORE}.undo()`);
    await settle();

    // Alt with an arrow moves the row's element in paint order.
    const before = await paintOrder();
    await evaluate(`${STORE}.select(${js([a])})`);
    await settle();
    await evaluate(`document.querySelector('${side} [role="tree"]').focus()`);
    const ALT = 1;
    await key('ArrowUp', 'ArrowUp', 38, ALT);
    const docOrder = await doc<string[]>('d.nodes.map(n => n.id)');
    const atA = docOrder.indexOf(a);
    check(
      'Alt with Up in the tree brings the element forward one place',
      (await until(
        `(() => { const o = [...document.querySelectorAll(${js(`${svg} [data-kind="node"]`)})].map(g => g.dataset.id); return o.indexOf(${js(a)}) > ${before.indexOf(a)}; })()`
      )) && atA > before.indexOf(a),
      `${before.indexOf(a)} -> ${(await paintOrder()).indexOf(a)}`
    );
    await evaluate(`${STORE}.undo()`);
    await settle();

    // axe, both themes, with a node in the inspector.
    async function axeSide(when: string): Promise<void> {
      const found = await evaluate<
        { id: string; nodes: number; targets: string }[]
      >(
        "axe.run(document, { resultTypes: ['violations'] }).then(r => r.violations.map(v => ({ id: v.id, nodes: v.nodes.length, targets: v.nodes.slice(0, 3).map(n => n.target.join(' ') + ': ' + ((n.any[0] || n.all[0] || {}).message || '')).join(' | ') })))"
      );
      check(
        `axe: no violations with the inspector and layers, ${when}`,
        found.length === 0,
        found.map(v => `${v.id} x${v.nodes} [${v.targets}]`).join('; ')
      );
    }
    await evaluate(`${STORE}.select(${js([a])})`);
    await settle();
    await axeSide('light, left to right');
    await theme('dark');
    await shot('06-inspector-dark');
    await axeSide('dark, left to right');
    await theme('light');

    // In Arabic: no English from the kit's words in either panel.
    const lang = await boxOf('.kit-language');
    if (lang) await click(middle(lang));
    await until("document.documentElement.lang === 'ar'");
    await evaluate(`${STORE}.select(${js([a])})`);
    await settle();
    const kitWords = new Set<string>();
    for (const v of Object.values(DEFAULT_UI_LABELS)) {
      if (typeof v === 'string') kitWords.add(v);
    }
    for (const [name, values] of [
      ['colourName', ['teal', 'violet', 'sky']],
      ['fontName', ['sans', 'serif', 'mono', 'rounded']],
      ['routingName', ['straight', 'orthogonal', 'curved']],
      ['headName', ['none', 'solid', 'open', 'dot', 'bar']],
      ['directionName', ['TB', 'LR']],
      ['alignName', ['left', 'bottom']],
    ] as const)
      for (const value of values)
        kitWords.add((DEFAULT_UI_LABELS[name] as (k: string) => string)(value));
    for (const w of [400, 700]) kitWords.add(DEFAULT_UI_LABELS.weightName(w));
    const latin = [...kitWords].filter(w => /[A-Za-z]{2}/.test(w));
    const sideWords = async () =>
      evaluate<string[]>(`(() => {
        const out = [];
        for (const el of document.querySelectorAll('${side} *')) {
          for (const a of ['aria-label', 'placeholder', 'title']) {
            const v = el.getAttribute(a);
            if (v) out.push(v.trim());
          }
          if (el.closest('[aria-hidden="true"]')) continue;
          for (const n of el.childNodes)
            if (n.nodeType === 3 && n.textContent.trim()) out.push(n.textContent.trim());
        }
        return out;
      })()`);
    let arabic = await sideWords();
    await evaluate(`${STORE}.select(${js([a, b])})`);
    await settle();
    arabic = [...arabic, ...(await sideWords())];
    await evaluate(`${STORE}.select([])`);
    await settle();
    arabic = [...arabic, ...(await sideWords())];
    const leaks = arabic.filter(w => latin.some(e => w === e || w.includes(e)));
    check(
      'in Arabic, the inspector and the layers panel show no English of the kit’s',
      leaks.length === 0 && arabic.length > 30,
      `${arabic.length} strings; English: ${leaks.slice(0, 8).join(' | ')}`
    );
    await evaluate(`${STORE}.select(${js([a])})`);
    await settle();
    await shot('06-inspector-arabic');
    await axeSide('light, right to left');
    await theme('dark');
    await shot('06-inspector-arabic-dark');
    await axeSide('dark, right to left');
    await theme('light');

    check(
      'no console errors from the inspector and the layers panel',
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
    );
  }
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
