// Builds the example, serves it, and drives the page with the UI kit
// (kit.html) in a real, headless browser through the driver in browser.ts
// (Chrome by default, Playwright's WebKit build with `--engine webkit`),
// with real pointer and key events: a toolbar button runs its command and undo
// puts it back; the palette places a node by a click and by a drag; the
// zoom menu sets 100%; a right click opens the context menu at the
// pointer and Shift+F10 beside the selection, and Escape gives focus back
// to the canvas; the page in Arabic is mirrored and shows no English from
// either dictionary; axe finds nothing in light and dark, both ways; and
// nothing is logged as an error.
//
// Chrome is found at CHROME_PATH or the standard paths; without the engine
// asked for the check skips and says so. Screenshots go to the folder given
// with --shots (or a temporary one), to be looked at by a person.
//
//   bun scripts/check-kit.ts            (from examples/react-vite)
//   bun scripts/check-kit.ts --engine webkit
//   bun scripts/check-kit.ts --shots /some/folder

import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defaultShapeRegistry, type Point } from '@drawsmith/core';
import { DEFAULT_LABELS } from '@drawsmith/react/edit';
import { DEFAULT_UI_LABELS } from '@drawsmith/react/ui';
import {
  ALT,
  type Driver,
  ENGINE_NAME,
  engineArgument,
  type Key,
  type KeyOptions,
  missing,
  openBrowser,
  SHIFT,
  serveFolder,
} from './browser.ts';
import { createChecks, startWatchdog } from './checks.ts';
import { buildExample, waitInPage } from './chrome.ts';
import { safariComposition } from './events.ts';

const HERE = join(import.meta.dir, '..');

function argument(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const ENGINE = engineArgument();
const absent = await missing(ENGINE);
if (absent) {
  console.log(`${absent}: kit check SKIPPED`);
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

// Pictures for comparing the engines by eye, named `<name>.<engine>.png`.
const pictures = argument('pictures');
if (pictures) mkdirSync(pictures, { recursive: true });

const DIST = buildExample(HERE);
const server = serveFolder(DIST);
const ORIGIN = server.origin;

const checks = createChecks(ENGINE);
const { check } = checks;

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

let driver: Driver | undefined;
const stopWatchdog = startWatchdog('check-kit.ts', async () => {
  await driver?.close();
  server.stop();
  rmSync(DIST, { recursive: true, force: true });
});
try {
  driver = await openBrowser(ENGINE, {
    width: 1400,
    height: 900,
    userGesture: true,
  });
  const browser = driver;
  console.log(browser.version);

  const errors = browser.errors;
  await browser.emulateMedia({ colorScheme: 'light' });
  await browser.setScreen({
    width: 1400,
    height: 900,
    scale: 1,
    mobile: false,
  });
  // The menu's copy writes through the asynchronous clipboard.
  await browser.grantClipboard?.();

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

  const ED = 'window.kitPage.canvas.current.getSession()';
  const STORE = 'window.kitPage.store';
  const nodes = () =>
    evaluate<{ id: string; shape?: string }[]>(
      `${STORE}.getState().doc.nodes.map(n => ({ id: n.id, shape: n.shape }))`
    );
  const ready = () =>
    until(
      `!!window.kitPage?.canvas.current?.getSession() && ${ED}.getStatus() === 'ok' && !!${ED}.getGeometry()`
    );
  /** The client box of the first element `selector` finds. */
  const boxOf = (selector: string) =>
    evaluate<Box | null>(
      `(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`
    );
  const middle = (b: Box): Point => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
  async function centerOf(id: string): Promise<Point> {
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
      const r = document.querySelector('.drawsmith-ui-editor-stage .drawsmith-canvas').getBoundingClientRect();
      for (let y = r.top + 40; y < r.bottom - 80; y += 20)
        for (let x = r.left + 40; x < r.right - 260; x += 20)
          if (!boxes.some(b => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h))
            return { x, y };
      return { x: r.left + 40, y: r.bottom - 100 };
    })()`);
  }

  const MOUSE = {
    mouseMoved: 'move',
    mousePressed: 'down',
    mouseReleased: 'up',
  } as const;
  const mouse = (
    type: 'mousePressed' | 'mouseMoved' | 'mouseReleased',
    at: Point,
    options: {
      modifiers?: number;
      pressed?: boolean;
      button?: 'left' | 'right';
      clickCount?: number;
    } = {}
  ) => browser.mouse(MOUSE[type], at, options);

  async function click(
    at: Point,
    button: 'left' | 'right' = 'left'
  ): Promise<void> {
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
    modifiers = 0,
    options: KeyOptions = {}
  ): Promise<void> {
    const pressed: Key = { key: k, code, keyCode: vk };
    await browser.key('down', pressed, modifiers, options);
    await browser.key('up', pressed, modifiers);
    await settle();
  }

  const button = (name: string) =>
    `[...document.querySelectorAll('.drawsmith-ui-toolbar button')].find(b => (b.getAttribute('aria-label') ?? b.textContent) === ${JSON.stringify(name)})`;
  async function pressButton(name: string): Promise<void> {
    const b = await evaluate<Box | null>(
      `(() => { const b = ${button(name)}; if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`
    );
    if (!b) throw new Error(`no button ${name}`);
    await click(middle(b));
  }
  const focusIsCanvas = () =>
    evaluate<boolean>(
      "document.activeElement === document.querySelector('.drawsmith-ui-editor-stage svg.drawsmith-diagram')"
    );

  await browser.goto(`${ORIGIN}/kit.html`);
  check('the kit page draws its sample', await ready());
  await settle();
  await shot('01-kit-light');

  // The toolbar: a button runs its command, and undo puts it back.
  const before = (await nodes()).length;
  const first = (await nodes())[0]?.id ?? '';
  await click(await centerOf(first));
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
      "[...document.querySelectorAll('.drawsmith-ui-editor-bar [data-drawsmith-ui-item]')].filter(b => b.tabIndex === 0).length === 1"
    )
  );

  // The palette: a click arms a shape and a click on the canvas places it.
  const option = (name: string) =>
    `.drawsmith-ui-palette-item[data-shape="${name}"]`;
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
  const level = await boxOf('.drawsmith-ui-zoom-level');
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
      `Math.abs(${ED}.viewport.get().zoom - 1) < 0.001 && document.querySelector('.drawsmith-ui-zoom-level').textContent === '100%'`
    )
  );
  await evaluate(`${ED}.viewport.fit()`);
  await settle();
  await Bun.sleep(400);

  // The context menu, at the pointer.
  const pointer = await centerOf(first);
  await mouse('mouseMoved', pointer);
  await mouse('mousePressed', pointer, { button: 'right' });
  await mouse('mouseReleased', pointer, { button: 'right' });
  await settle();
  const menu = await boxOf('.drawsmith-ui-menu');
  // Below the pointer, or above it when there is no room below.
  check(
    'a right click opens the context menu at the pointer',
    menu !== null &&
      Math.abs(menu.x - pointer.x) <= 1 &&
      (Math.abs(menu.y - pointer.y) <= 1 ||
        Math.abs(menu.y + menu.h - pointer.y) <= 1),
    menu ? `menu at ${menu.x},${menu.y}, pointer ${pointer.x},${pointer.y}` : ''
  );
  check(
    'with focus on its first item',
    await evaluate<boolean>(
      "document.activeElement?.getAttribute('role') === 'menuitem' && document.querySelector('.drawsmith-ui-menu').contains(document.activeElement)"
    )
  );
  await shot('04-menu-pointer');
  await shotPair('kit-context-menu');
  await key('Escape', 'Escape', 27);
  check(
    'Escape closes it and gives focus back to the canvas',
    (await boxOf('.drawsmith-ui-menu')) === null && (await focusIsCanvas())
  );

  // The context menu from the keyboard, beside the selection.
  await key('F10', 'F10', 121, SHIFT);
  const keyed = await boxOf('.drawsmith-ui-menu');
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
    (await boxOf('.drawsmith-ui-menu')) === null && (await focusIsCanvas())
  );

  // Copy and cut from the menu reach the system clipboard, and a paste
  // on the canvas reads them back.
  async function chooseInMenu(label: string): Promise<void> {
    // The menu is drawn a moment after the key or the press that asks for
    // it, so its item is waited for and not read at once.
    await until(
      `[...document.querySelectorAll('.drawsmith-ui-menuitem-label')].some(l => l.textContent === ${JSON.stringify(label)})`
    );
    const item = await evaluate<Box | null>(
      `(() => { const i = [...document.querySelectorAll('.drawsmith-ui-menuitem')].find(i => i.querySelector('.drawsmith-ui-menuitem-label')?.textContent === ${JSON.stringify(label)}); if (!i) return null; const r = i.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`
    );
    if (!item) {
      const seen = await evaluate<string>(
        `JSON.stringify({ items: [...document.querySelectorAll('.drawsmith-ui-menuitem-label')].map(l => l.textContent), menu: !!document.querySelector('.drawsmith-ui-menu'), selection: ${STORE}.getState().selection, focus: document.activeElement?.tagName + '.' + (document.activeElement?.getAttribute('class') ?? '') })`
      );
      throw new Error(`no menu item ${label}: ${seen}`);
    }
    await click(middle(item));
  }
  const clipboardText = () =>
    evaluate<string>('navigator.clipboard.readText().catch(e => String(e))');
  async function pasteOnCanvas(): Promise<void> {
    await evaluate(
      "document.querySelector('.drawsmith-ui-editor-stage svg.drawsmith-diagram').focus()"
    );
    const mod = process.platform === 'darwin' ? 4 : 2;
    await key('v', 'KeyV', 86, mod, { commands: ['paste'] });
  }
  if (browser.grantClipboard) {
    const count = (await nodes()).length;
    await click(await centerOf(first));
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
    await click(await centerOf(first));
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
  } else
    for (const name of [
      'Copy in the menu writes the selection to the clipboard',
      'and a paste on the canvas adds it',
      'Cut in the menu takes the selection out once the clipboard has it',
      'with focus back on the canvas',
    ])
      checks.notDriven(
        name,
        "Playwright's WebKit on a Mac shares the system pasteboard, which a check must not overwrite"
      );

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
  const palette = await boxOf('.drawsmith-ui-editor-start');
  const stage = await boxOf('.drawsmith-ui-editor-stage');
  const zoom = await boxOf('.drawsmith-ui-editor-corner .drawsmith-ui-zoom');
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
    "document.querySelector('.drawsmith-ui-editor-bar [data-drawsmith-ui-item]').getBoundingClientRect().left"
  );
  const toolbarLast = await evaluate<number>(
    "[...document.querySelectorAll('.drawsmith-ui-editor-bar [data-drawsmith-ui-item]')].at(-1).getBoundingClientRect().left"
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
  await click(await centerOf(far));
  await key('F10', 'F10', 121, SHIFT);
  const menuAr = await boxOf('.drawsmith-ui-menu');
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
  const levelAr = await boxOf('.drawsmith-ui-zoom-level');
  if (levelAr) await click(middle(levelAr));
  seenWords = [...seenWords, ...(await shown())];
  await key('Escape', 'Escape', 27);
  const search = await boxOf('.drawsmith-ui-search-field');
  if (search) await click(middle(search));
  for (const ch of 'zzz') await browser.insertText(ch);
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
    `(() => { const f = document.querySelector('.drawsmith-ui-search-field'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(f, ''); f.dispatchEvent(new Event('input', { bubbles: true })); })()`
  );
  await settle();
  await shot('03-kit-arabic-light');
  await axe('light, right to left');
  await theme('dark');
  await shot('03-kit-arabic-dark');
  await axe('dark, right to left');
  await theme('light');

  // The inspector and the layers panel.
  {
    const errorsBefore = errors.length;
    const side = '.drawsmith-ui-editor-end';
    const svg = '.drawsmith-ui-editor-stage svg.drawsmith-diagram';
    const js = (v: unknown) => JSON.stringify(v);
    const doc = <T>(expr: string) =>
      evaluate<T>(
        `(() => { const d = ${STORE}.getState().doc; return ${expr}; })()`
      );
    const nodeOf = (id: string) =>
      `${STORE}.getState().doc.nodes.find(n => n.id === ${js(id)})`;
    const drawn = (id: string) =>
      `document.querySelector(${js(`${svg} [data-drawsmith-kind="node"][data-drawsmith-id="${id}"]`)})`;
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
      await browser.insertText(text);
      await key('Enter', 'Enter', 13);
    }
    const row = (name: string) =>
      `[...document.querySelectorAll('${side} [role="treeitem"]')].find(r => r.getAttribute('aria-label') === ${js(name)})`;
    const paintOrder = () =>
      evaluate<string[]>(
        `[...document.querySelectorAll(${js(`${svg} [data-drawsmith-kind="node"]`)})].map(g => g.dataset.drawsmithId)`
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
    await click(await centerOf(a));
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
    // Safari's order of composition events, made by the page: the Enter
    // that confirms the text arrives after the composition has ended.
    await evaluate(
      `(() => { const e = ${labelField}; e.focus(); e.select(); })()`
    );
    await evaluate(safariComposition('名前'));
    await settle();
    check(
      "in Safari's order of composition events, the Enter that confirms text in the inspector's label does not set it",
      (await evaluate<string>(`${nodeOf(a)}.label`)) === labelA &&
        (await evaluate<boolean>(
          `document.activeElement === ${labelField} && ${labelField}.value === '名前'`
        )),
      js(await evaluate(`${nodeOf(a)}.label`))
    );
    await key('Escape', 'Escape', 27);
    check(
      'and Escape then puts the field back',
      await until(`${labelField}?.value === ${js(labelA)}`)
    );

    // A swatch sets a palette key, and the picture follows.
    await click(await centerOf(a));
    await press(inGroup('Fill', 'Violet'), 'the violet swatch');
    check(
      'a swatch sets the node’s fill and the picture',
      await until(
        `${nodeOf(a)}.style?.fill === 'violet' && [...${drawn(a)}.querySelectorAll('[fill]')].some(e => e.getAttribute('fill').includes('--drawsmith-violet'))`
      )
    );
    await shot('06-inspector-light');
    await shotPair('kit-inspector');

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
      await mouse('mousePressed', middle(rowBox), { clickCount });
      await mouse('mouseReleased', middle(rowBox), { clickCount });
    }
    await settle();
    const renameField = `document.querySelector('${side} .drawsmith-ui-layer-rename')`;
    check(
      'a double click on a row opens its name to edit',
      await until(`!!${renameField}`)
    );
    await evaluate(
      `(() => { const e = ${renameField}; e.focus(); e.select(); })()`
    );
    await evaluate(safariComposition('名前'));
    await settle();
    check(
      "in Safari's order of composition events, the Enter that confirms text in a layer's name does not finish the rename",
      await evaluate<boolean>(
        `!!${renameField} && ${renameField}.value === '名前' && ${nodeOf(a)}.label === ${js(labelA)}`
      ),
      js(await evaluate(`${nodeOf(a)}.label`))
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
    await key('ArrowUp', 'ArrowUp', 38, ALT);
    const docOrder = await doc<string[]>('d.nodes.map(n => n.id)');
    const atA = docOrder.indexOf(a);
    check(
      'Alt with Up in the tree brings the element forward one place',
      (await until(
        `(() => { const o = [...document.querySelectorAll(${js(`${svg} [data-drawsmith-kind="node"]`)})].map(g => g.dataset.drawsmithId); return o.indexOf(${js(a)}) > ${before.indexOf(a)}; })()`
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
      ['colorName', ['teal', 'violet', 'sky']],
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

  // The editor as one component.
  {
    const errorsBefore = errors.length;
    const js = (v: unknown) => JSON.stringify(v);
    const ROOT = '.drawsmith-ui-editor';
    const regions = () =>
      evaluate<string[]>(
        `[...document.querySelectorAll('${ROOT} [data-drawsmith-region]')].filter(r => !r.closest('[hidden]')).map(r => r.dataset.drawsmithRegion)`
      );
    const regionOfFocus = () =>
      evaluate<string | null>(
        "document.activeElement?.closest('[data-drawsmith-region]')?.dataset.drawsmithRegion ?? null"
      );
    const toggle = (side: 'start' | 'end') =>
      `${ROOT} .drawsmith-ui-editor-toggle[data-side="${side}"]`;
    const shownSide = (side: 'start' | 'end') =>
      evaluate<boolean>(
        `!document.querySelector('${ROOT} .drawsmith-ui-editor-${side}').hidden`
      );
    /** Presses what `selector` finds, and waits for any fade it starts
     *  to end, so axe reads the colours as they settle. */
    const pressAt = async (selector: string) => {
      const b = await boxOf(selector);
      if (!b) throw new Error(`nothing at ${selector}`);
      await click(middle(b));
      await until(
        "document.getAnimations().every(a => a.playState !== 'running')",
        2000
      );
    };
    const setLanguage = async (lang: 'en' | 'ar') => {
      if (
        await evaluate<boolean>(`document.documentElement.lang !== ${js(lang)}`)
      ) {
        await pressAt('.kit-language');
        await until(`document.documentElement.lang === ${js(lang)}`);
      }
      await settle();
    };
    const resize = async (width: number, height: number) => {
      await browser.setScreen({ width, height, scale: 1, mobile: false });
      await settle();
      await Bun.sleep(100);
    };

    await setLanguage('en');
    await theme('light');
    await evaluate(`${STORE}.clearSelection(); ${ED}.viewport.fit()`);
    await settle();

    // Every region, with the minimap, the zoom and the bar's buttons.
    const present = await regions();
    check(
      'the editor lays out every region from one element',
      js(present) ===
        js(['toolbar', 'palette', 'canvas', 'inspector', 'layers']) &&
        (await evaluate<boolean>(
          `['.drawsmith-ui-minimap', '.drawsmith-ui-zoom', '.drawsmith-ui-editor-commands', '.drawsmith-ui-editor-import', '.drawsmith-ui-editor-export'].every(s => document.querySelector('${ROOT} ' + s))`
        )),
      present.join(', ')
    );
    check(
      'it fills the page below the bar and no more',
      await evaluate<boolean>(
        `(() => { const r = document.querySelector('${ROOT}').getBoundingClientRect(); return Math.abs(r.bottom - innerHeight) <= 1 && Math.abs(r.width - innerWidth) <= 1; })()`
      )
    );
    await shot('07-editor-wide');

    // The side panel collapses, and the canvas takes its room.
    const wideStage = await boxOf(`${ROOT} .drawsmith-ui-editor-stage`);
    await pressAt(toggle('end'));
    const narrowerSide = await boxOf(`${ROOT} .drawsmith-ui-editor-stage`);
    check(
      'the inspector and layers collapse from their button',
      !(await shownSide('end')) &&
        (narrowerSide?.w ?? 0) > (wideStage?.w ?? 0) + 200 &&
        (await evaluate<boolean>(
          `document.querySelector(${js(toggle('end'))}).getAttribute('aria-expanded') === 'false'`
        )),
      `${wideStage?.w} -> ${narrowerSide?.w}`
    );
    await pressAt(toggle('end'));
    check(
      'and open again',
      (await shownSide('end')) &&
        Math.abs(
          ((await boxOf(`${ROOT} .drawsmith-ui-editor-stage`))?.w ?? 0) -
            (wideStage?.w ?? 0)
        ) <= 1
    );

    // F6 goes round the regions from the canvas, and Shift+F6 back.
    await evaluate(`${ED}.focus()`);
    const round: (string | null)[] = [];
    for (let i = 0; i < 5; i++) {
      await key('F6', 'F6', 117);
      round.push(await regionOfFocus());
    }
    check(
      'F6 moves focus through every region in turn',
      js(round) ===
        js(['inspector', 'layers', 'toolbar', 'palette', 'canvas']) &&
        (await focusIsCanvas()),
      round.join(' > ')
    );
    await key('F6', 'F6', 117, SHIFT);
    const back = await regionOfFocus();
    await key('Escape', 'Escape', 27);
    check(
      'Shift+F6 goes back, and Escape from a panel returns to the canvas',
      back === 'palette' && (await focusIsCanvas()),
      `${back}`
    );

    // An edge with no label reads as its two ends in the layers.
    const edge = await evaluate<{ id: string; name: string } | null>(`(() => {
      const d = ${STORE}.getState().doc;
      const name = id => { const e = d.nodes.find(n => n.id === id) ?? (d.groups ?? []).find(g => g.id === id); return e ? (e.name ?? e.label ?? e.id) : null; };
      const e = d.edges.find(e => !e.label && !e.name && name(e.from) && name(e.to));
      return e ? { id: e.id, name: name(e.from) + ' to ' + name(e.to) } : null;
    })()`);
    if (edge) {
      await evaluate(`${STORE}.select(${js([edge.id])})`);
      check(
        'an unlabelled edge’s row reads as its two ends',
        await until(
          `[...document.querySelectorAll('${ROOT} [role="treeitem"]')].some(r => r.getAttribute('aria-label') === ${js(edge.name)})`
        ),
        edge.name
      );
    } else check('the sample has an unlabelled edge', false);

    // A size left at its default shows the theme's as a placeholder.
    const plain = await evaluate<string | null>(
      `${STORE}.getState().doc.nodes.find(n => !n.hidden && !n.compartments && n.style?.fontSize === undefined)?.id ?? null`
    );
    await evaluate(`${STORE}.select(${js([plain])})`);
    const sizeField = `[...document.querySelectorAll('${ROOT} .drawsmith-ui-editor-end input[type="number"]')].find(e => document.querySelector('label[for="' + CSS.escape(e.id) + '"]')?.textContent === 'Text size')`;
    check(
      'the text size field shows the theme’s default while unset',
      await until(
        `${sizeField}?.value === '' && ${sizeField}?.placeholder === '15'`
      ),
      await evaluate<string>(`String(${sizeField}?.placeholder)`)
    );
    await evaluate(`${STORE}.clearSelection()`);
    await settle();

    await axe('the editor, wide, light, left to right');
    await theme('dark');
    await shot('07-editor-dark');
    await axe('the editor, wide, dark, left to right');
    await theme('light');

    // Arabic mirrors the whole layout.
    await setLanguage('ar');
    const start = await boxOf(`${ROOT} .drawsmith-ui-editor-start`);
    const end = await boxOf(`${ROOT} .drawsmith-ui-editor-end`);
    const stage = await boxOf(`${ROOT} .drawsmith-ui-editor-stage`);
    const corner = await boxOf(`${ROOT} .drawsmith-ui-editor-corner`);
    const startButton = await boxOf(toggle('start'));
    const endButton = await boxOf(toggle('end'));
    check(
      'in Arabic the shapes are on the right, the panels on the left, the corner and the bar mirrored',
      !!start &&
        !!end &&
        !!stage &&
        !!corner &&
        !!startButton &&
        !!endButton &&
        start.x >= stage.x + stage.w - 1 &&
        end.x + end.w <= stage.x + 1 &&
        corner.x < stage.x + stage.w / 2 &&
        startButton.x > endButton.x,
      js({ start, end, stage, corner })
    );
    await shot('07-editor-arabic');
    await shotPair('kit-arabic');
    await axe('the editor, wide, light, right to left');
    await theme('dark');
    await axe('the editor, wide, dark, right to left');
    await theme('light');

    // A narrow box puts the panels over the canvas, closed until asked.
    await setLanguage('en');
    await resize(360, 760);
    const box = await boxOf(ROOT);
    check(
      'at 360 pixels the editor is narrow and the panels are closed',
      (await evaluate<boolean>(
        `document.querySelector('${ROOT}').hasAttribute('data-narrow')`
      )) &&
        !(await shownSide('start')) &&
        !(await shownSide('end')) &&
        Math.abs((box?.w ?? 0) - 360) <= 1,
      js(box)
    );
    await pressAt(toggle('start'));
    const over = await boxOf(`${ROOT} .drawsmith-ui-editor-start`);
    const under = await boxOf(`${ROOT} .drawsmith-ui-editor-stage`);
    check(
      'the shapes open over the canvas from the bar, with focus in them',
      (await shownSide('start')) &&
        !!over &&
        !!under &&
        over.x >= under.x - 1 &&
        over.y >= under.y - 1 &&
        over.x + over.w <= under.x + under.w + 1 &&
        (await regionOfFocus()) === 'palette',
      js({ over, under })
    );
    await shot('07-editor-narrow');
    await shotPair('kit-narrow');
    await axe('the editor, narrow, light, left to right, with the shapes open');
    await key('Escape', 'Escape', 27);
    check(
      'Escape closes them and returns to the canvas',
      !(await shownSide('start')) && (await focusIsCanvas())
    );
    await pressAt(toggle('end'));
    const panel = await boxOf(`${ROOT} .drawsmith-ui-editor-end`);
    check(
      'the inspector and layers open over the canvas, on the far side',
      (await shownSide('end')) &&
        !!panel &&
        !!under &&
        Math.abs(panel.x + panel.w - (under.x + under.w)) <= 1
    );
    await axe('the editor, narrow, light, left to right, with the panels open');
    await theme('dark');
    await axe('the editor, narrow, dark, left to right, with the panels open');
    await theme('light');
    await click({ x: (under?.x ?? 0) + 20, y: (under?.y ?? 0) + 40 });
    check('a press on the canvas closes them', !(await shownSide('end')));
    await setLanguage('ar');
    await pressAt(toggle('start'));
    const overAr = await boxOf(`${ROOT} .drawsmith-ui-editor-start`);
    const underAr = await boxOf(`${ROOT} .drawsmith-ui-editor-stage`);
    check(
      'narrow in Arabic, the shapes open from the right',
      !!overAr &&
        !!underAr &&
        Math.abs(overAr.x + overAr.w - (underAr.x + underAr.w)) <= 1
    );
    await shot('07-editor-narrow-arabic');
    await axe('the editor, narrow, light, right to left, with the shapes open');
    await theme('dark');
    await axe('the editor, narrow, dark, right to left, with the shapes open');
    await theme('light');
    await key('Escape', 'Escape', 27);
    await setLanguage('en');
    await resize(1400, 900);
    await evaluate(`${ED}.viewport.fit()`);
    await settle();

    check(
      'no console errors from the editor as one component',
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
    );
  }

  // Tidying, the grid and styles from the kit.
  {
    const errorsBefore = errors.length;
    const js = (v: unknown) => JSON.stringify(v);
    const MOD = process.platform === 'darwin' ? 4 : 2;
    const side = '.drawsmith-ui-editor-end';
    const svg = '.drawsmith-ui-editor-stage svg.drawsmith-diagram';
    const nodeOf = (id: string) =>
      `${STORE}.getState().doc.nodes.find(n => n.id === ${js(id)})`;
    /** Where the document puts each node. */
    const places = () =>
      evaluate<string>(
        `JSON.stringify(${STORE}.getState().doc.nodes.map(n => [n.id, n.x, n.y]))`
      );
    /** What the canvas draws: every node's box and every edge's line. */
    const picture = () =>
      evaluate<string>(
        `(() => { const g = ${ED}.getGeometry(); return JSON.stringify([g.nodes.map(n => [n.id, n.x, n.y, n.w, n.h]), g.edges.map(e => [e.id, e.points])]); })()`
      );
    /** The picture shows the document's places. */
    const drawnAsKept = () =>
      until(
        `(() => { const g = ${ED}.getGeometry(); return ${STORE}.getState().doc.nodes.every(n => { const b = g.nodes.find(x => x.id === n.id); return !b || (b.x === n.x && b.y === n.y); }); })()`
      );
    const version = () => evaluate<number>(`${STORE}.getState().version`);
    const field = (role: string, name: string) =>
      `[...document.querySelectorAll(${js(`${side} [id]`)})].find(e => e.matches(${js(role)}) && document.querySelector('label[for="' + CSS.escape(e.id) + '"]')?.textContent === ${js(name)})`;
    const optionLabels = () =>
      evaluate<string[]>(
        `[...document.querySelectorAll('.drawsmith-ui-command-item .drawsmith-ui-command-label')].map(e => e.textContent)`
      );
    async function openPalette(): Promise<void> {
      await evaluate(`document.querySelector(${js(svg)}).focus()`);
      await key('k', 'KeyK', 75, MOD);
      await until(
        "document.querySelector('dialog.drawsmith-ui-command-palette')?.open === true"
      );
    }
    async function runInPalette(text: string): Promise<string> {
      await openPalette();
      await browser.insertText(text);
      await settle();
      const firstOption = (await optionLabels())[0] ?? '';
      await key('Enter', 'Enter', 13);
      return firstOption;
    }
    /** Nudges two nodes a few units out of line, as a hand dragging them
     *  about would, so a tidy has something to straighten. */
    async function muddle(ids: string[]): Promise<void> {
      await evaluate(`(() => {
        const s = ${STORE};
        const ops = ${js(ids)}.map((id, i) => {
          const n = s.getState().doc.nodes.find(x => x.id === id);
          return { op: 'update', id, set: { x: (n.x ?? 0) + 5 - i * 9, y: (n.y ?? 0) + 6 - i * 11 } };
        });
        s.apply(ops, { source: 'user' });
      })()`);
      await drawnAsKept();
      await settle();
    }

    // A fresh page, in English and light, with the inspector shown.
    await browser.goto(`${ORIGIN}/kit.html`);
    check('the kit page draws its sample for tidying', await ready());
    await evaluate(`(0, eval)(${js(AXE)})`);
    if (await evaluate<boolean>("document.documentElement.lang === 'ar'")) {
      const lang = await boxOf('.kit-language');
      if (lang) await click(middle(lang));
      await until("document.documentElement.lang === 'en'");
    }
    await theme('light');
    if (
      await evaluate<boolean>(`!!document.querySelector(${js(side)})?.hidden`)
    ) {
      const open = await boxOf('.drawsmith-ui-editor-toggle[data-side="end"]');
      if (open) await click(middle(open));
    }
    await evaluate(`${STORE}.clearSelection(); ${ED}.viewport.fit()`);
    await settle();
    const [a, b] = await evaluate<string[]>(
      `${STORE}.getState().doc.nodes.filter(n => !n.hidden && !n.locked && n.label).slice(0, 2).map(n => n.id)`
    );
    if (!a || !b) throw new Error('no nodes to tidy');

    // The toolbar's Tidy up straightens the diagram where it is, at once
    // and never busy, and one undo gives back the picture from before.
    await muddle([a, b]);
    await evaluate(`${ED}.viewport.fit()`);
    await settle();
    await shot('16-tidy-before');
    const placesBefore = await places();
    const pictureBefore = await picture();
    const versionBefore = await version();
    await evaluate(`(() => {
      const b = ${button('Tidy up')};
      window.__tidyBusy = [];
      new MutationObserver(() => window.__tidyBusy.push(b.getAttribute('aria-busy') === 'true' && b.hasAttribute('data-busy') && b.getAttribute('aria-disabled') === 'true')).observe(b, { attributes: true });
    })()`);
    await pressButton('Tidy up');
    check(
      'the toolbar’s Tidy up straightens the diagram',
      (await until(`${STORE}.getState().version > ${versionBefore}`)) &&
        (await places()) !== placesBefore,
      `version ${versionBefore} -> ${await version()}`
    );
    check(
      'at once, never showing itself busy',
      !(await evaluate<boolean>('window.__tidyBusy.includes(true)')) &&
        !(await evaluate<boolean>(`${ED}.isBusy()`)),
      await evaluate<string>('JSON.stringify(window.__tidyBusy)')
    );
    await drawnAsKept();
    await evaluate(`${ED}.viewport.fit()`);
    await settle();
    await Bun.sleep(500);
    await shot('17-tidy-after');
    await evaluate(`${STORE}.undo()`);
    check(
      'one undo gives back the picture from before the tidy',
      (await until(
        `JSON.stringify(${STORE}.getState().doc.nodes.map(n => [n.id, n.x, n.y])) === ${js(placesBefore)}`
      )) &&
        (await until(
          `(() => { const g = ${ED}.getGeometry(); return JSON.stringify([g.nodes.map(n => [n.id, n.x, n.y, n.w, n.h]), g.edges.map(e => [e.id, e.points])]); })() === ${js(pictureBefore)}`
        )),
      (await picture()) === pictureBefore ? '' : 'the picture differs'
    );

    // The palette's Tidy up does the same.
    const versionPalette = await version();
    const chosen = await runInPalette('Tidy up');
    check(
      'the palette’s Tidy up straightens the diagram too',
      chosen === 'Tidy up' &&
        (await until(`${STORE}.getState().version > ${versionPalette}`)) &&
        (await places()) !== placesBefore,
      `first option ${chosen}`
    );
    await drawnAsKept();
    await evaluate(`${STORE}.undo()`);
    check(
      'and one undo gives that picture back too',
      (await until(
        `JSON.stringify(${STORE}.getState().doc.nodes.map(n => [n.id, n.x, n.y])) === ${js(placesBefore)}`
      )) &&
        (await until(
          `(() => { const g = ${ED}.getGeometry(); return JSON.stringify([g.nodes.map(n => [n.id, n.x, n.y, n.w, n.h]), g.edges.map(e => [e.id, e.points])]); })() === ${js(pictureBefore)}`
        ))
    );

    // Auto layout is in the palette, laying the diagram out afresh while
    // the canvas shows itself busy, and in the canvas's menu with the four
    // directions.
    const versionAuto = await version();
    const autoChosen = await runInPalette('Auto layout');
    check(
      'the palette’s Auto layout lays the diagram out afresh',
      autoChosen === 'Auto layout' &&
        (await until(
          `!${ED}.isBusy() && ${STORE}.getState().version > ${versionAuto}`
        )),
      `first option ${autoChosen}`
    );
    await drawnAsKept();
    await evaluate(`${STORE}.undo()`);
    await drawnAsKept();
    await click(await emptyPoint());
    await key('F10', 'F10', 121, SHIFT);
    const menuLabels = await evaluate<string[]>(
      `[...document.querySelectorAll('.drawsmith-ui-menuitem .drawsmith-ui-menuitem-label')].map(e => e.textContent)`
    );
    check(
      'the canvas’s menu offers Tidy up, and Auto layout in each direction',
      [
        'Tidy up',
        'Auto layout',
        'Auto layout from top to bottom',
        'Auto layout from bottom to top',
        'Auto layout from left to right',
        'Auto layout from right to left',
      ].every(l => menuLabels.includes(l)),
      menuLabels.join(' | ')
    );
    await shot('17b-auto-layout-menu');
    const versionMenu = await version();
    const flowBefore = await evaluate<string>(
      `${STORE}.getState().doc.direction ?? 'TB'`
    );
    const flowTo = flowBefore === 'LR' ? 'TB' : 'LR';
    await chooseInMenu(
      flowTo === 'LR'
        ? 'Auto layout from left to right'
        : 'Auto layout from top to bottom'
    );
    check(
      'and its Auto layout in a direction lays the diagram out that way',
      await until(
        `!${ED}.isBusy() && ${STORE}.getState().version > ${versionMenu} && (${STORE}.getState().doc.direction ?? 'TB') === ${js(flowTo)}`
      )
    );
    await drawnAsKept();
    await evaluate(`${STORE}.undo()`);
    await drawnAsKept();

    // The align entries of the palette still move nodes, with the boxes
    // the canvas draws.
    await evaluate(`${STORE}.select(${js([a, b])})`);
    await settle();
    const xs = () => evaluate<number[]>(`[${nodeOf(a)}.x, ${nodeOf(b)}.x]`);
    const [ax, bx] = await xs();
    const alignChosen = await runInPalette('Align left edges');
    const [ax2, bx2] = await xs();
    check(
      'the palette’s Align left edges lines up the selected nodes',
      alignChosen === 'Align left edges' &&
        ax !== bx &&
        ax2 === bx2 &&
        ax2 === Math.min(ax ?? 0, bx ?? 0),
      `${alignChosen}: ${ax}, ${bx} -> ${ax2}, ${bx2}`
    );
    await evaluate(`${STORE}.undo(); ${STORE}.clearSelection()`);
    await drawnAsKept();

    // The palette lists each move of the selection by key with its keys,
    // and Select next from nothing selects the first element.
    await openPalette();
    const walks = await evaluate<[string, string][]>(
      `[...document.querySelectorAll('.drawsmith-ui-command-item')].map(e => [e.querySelector('.drawsmith-ui-command-label')?.textContent ?? '', e.querySelector('.drawsmith-ui-command-keys')?.textContent ?? ''])`
    );
    const walkTitles = [
      'Select next',
      'Select previous',
      'Add next to selection',
      'Add previous to selection',
      'Select to the left',
      'Select to the right',
      'Select above',
      'Select below',
      'Select inside',
      'Select outside',
      'Follow edge',
    ];
    const missingWalks = walkTitles.filter(
      t => !walks.some(([label, keys]) => label === t && keys !== '')
    );
    check(
      'the command palette lists every move of the selection with its keys',
      missingWalks.length === 0,
      missingWalks.join(', ')
    );
    await key('Escape', 'Escape', 27);
    await evaluate(`${STORE}.clearSelection()`);
    const nextChosen = await runInPalette('Select next');
    check(
      'and its Select next selects the first element from nothing',
      nextChosen === 'Select next' &&
        (await until(`${STORE}.getState().selection.length === 1`)),
      `${nextChosen}: ${await evaluate<string>(`${STORE}.getState().selection.join(' ')`)}`
    );
    await evaluate(`${STORE}.clearSelection()`);

    // The inspector shows the grid, and its size changes the spacing.
    const gridSelect = field('select', 'Grid');
    check(
      'with nothing selected the inspector offers the grid, off',
      await until(`${gridSelect}?.value === 'none'`)
    );
    await evaluate(
      `(() => { const s = ${gridSelect}; s.value = 'dots'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`
    );
    const pattern = `document.querySelector(${js(`${svg} .drawsmith-grid pattern`)})`;
    check(
      'choosing dots shows the grid on the canvas',
      await until(
        `${STORE}.getState().doc.meta?.editor?.grid === 'dots' && document.querySelector(${js(svg)}).dataset.grid === 'dots' && ${pattern}?.getAttribute('width') === '10'`
      )
    );
    const sizeField = field('input', 'Grid size');
    await evaluate(
      `(() => { const e = ${sizeField}; e.focus(); e.select(); })()`
    );
    await browser.insertText('40');
    await key('Enter', 'Enter', 13);
    check(
      'and its size field changes the spacing',
      await until(
        `${STORE}.getState().doc.meta?.editor?.gridSize === 40 && ${pattern}?.getAttribute('width') === '40' && ${pattern}?.getAttribute('height') === '40'`
      ),
      await evaluate<string>(`${pattern}?.getAttribute('width') ?? 'none'`)
    );
    await evaluate(
      `(() => { const s = ${gridSelect}; s.value = 'lines'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`
    );
    check(
      'and lines draw it as lines',
      await until(
        `document.querySelector(${js(svg)}).dataset.grid === 'lines' && !!document.querySelector(${js(`${svg} .drawsmith-grid pattern path`)})`
      )
    );
    await shot('18-grid-lines');

    // A menu asked for by key stays open when a modifier is pressed while
    // it is open, and when it is asked for while a walk is still gliding
    // the view.
    const menuOpen = `!!document.querySelector('.drawsmith-ui-menu')`;
    await click(await centerOf(a));
    await until(`${STORE}.getState().selection.join() === ${js(a)}`);
    await key('F10', 'F10', 121, SHIFT);
    await until(menuOpen);
    await key('Shift', 'ShiftLeft', 16, SHIFT);
    await key('Alt', 'AltLeft', 18, ALT);
    await Bun.sleep(400);
    check(
      'Shift and Alt pressed while a menu asked for by key is open leave it open',
      await evaluate<boolean>(menuOpen)
    );
    await key('Escape', 'Escape', 27);
    await until(`!${menuOpen}`);
    const center = await evaluate<Point>(
      `(() => { const b = ${ED}.getGeometry().nodes.find(n => n.id === ${js(a)}); return { x: b.x + b.w / 2, y: b.y + b.h / 2 }; })()`
    );
    await evaluate(
      `(() => { const r = document.querySelector(${js(svg)}).getBoundingClientRect(); ${ED}.viewport.set({ x: r.width / 2 - ${center.x} * 8, y: r.height / 2 - ${center.y} * 8, zoom: 8 }); })()`
    );
    await evaluate(`document.querySelector(${js(svg)}).focus()`);
    await settle();
    const seenBefore = await evaluate<{
      x: number;
      y: number;
      w: number;
      h: number;
    }>(`${ED}.viewport.visibleRect()`);
    let walkedTo: string[] = [];
    for (const [k, code, vk] of [
      ['ArrowRight', 'ArrowRight', 39],
      ['ArrowDown', 'ArrowDown', 40],
      ['ArrowLeft', 'ArrowLeft', 37],
      ['ArrowUp', 'ArrowUp', 38],
    ] as const) {
      await browser.key('down', { key: k, code, keyCode: vk }, ALT);
      await browser.key('up', { key: k, code, keyCode: vk }, ALT);
      walkedTo = await evaluate<string[]>(`${STORE}.getState().selection`);
      if (walkedTo.join() !== a) break;
    }
    // At once, while the view glides to what the walk reached.
    await browser.key('down', { key: 'F10', code: 'F10', keyCode: 121 }, SHIFT);
    await browser.key('up', { key: 'F10', code: 'F10', keyCode: 121 }, SHIFT);
    await Bun.sleep(400);
    // What the walk reached was partly out of view, so the view set off
    // towards it.
    const reached = await evaluate<Box | null>(
      `(() => { const g = ${ED}.getGeometry(); const b = [...g.nodes, ...g.groups].find(n => n.id === ${js(walkedTo[0] ?? '')}); return b ? { x: b.x, y: b.y, w: b.w, h: b.h } : null; })()`
    );
    const glided =
      !!reached &&
      (reached.x < seenBefore.x ||
        reached.y < seenBefore.y ||
        reached.x + reached.w > seenBefore.x + seenBefore.w ||
        reached.y + reached.h > seenBefore.y + seenBefore.h);
    check(
      'and a menu asked for while a walk glides the view stays open',
      glided && (await evaluate<boolean>(menuOpen)),
      `walked to ${walkedTo.join(' ')}, ${glided ? 'out of view' : 'in view'}`
    );
    await key('Escape', 'Escape', 27);
    await evaluate(`${STORE}.clearSelection(); ${ED}.viewport.fit()`);
    await settle();

    // Copy style and Paste style from the context menu carry a fill.
    await evaluate(
      `${STORE}.apply([{ op: 'update', id: ${js(a)}, set: { style: { fill: 'violet' } } }])`
    );
    await click(await centerOf(a));
    // The menu a key asks for is the selection's, so the click has to have
    // selected the node first.
    await until(`${STORE}.getState().selection.join() === ${js(a)}`);
    await key('F10', 'F10', 121, SHIFT);
    await chooseInMenu('Copy style');
    // Fitted, the selected node's connection point below it lies a few
    // pixels from the middle of the next node, and an engine that takes
    // the pointer at whole pixels (WebKit) lands on it and starts an edge.
    await evaluate(`${STORE}.clearSelection()`);
    await click(await centerOf(b));
    await key('F10', 'F10', 121, SHIFT);
    await chooseInMenu('Paste style');
    const drawnB = `document.querySelector(${js(`${svg} [data-drawsmith-kind="node"][data-drawsmith-id="${b}"]`)})`;
    check(
      'Copy style and Paste style in the context menu carry a fill to another node',
      await until(
        `${nodeOf(b)}.style?.fill === 'violet' && [...${drawnB}.querySelectorAll('[fill]')].some(e => e.getAttribute('fill').includes('--drawsmith-violet'))`
      ),
      js(await evaluate(`${nodeOf(b)}.style ?? null`))
    );
    await shot('19-style-pasted');

    // axe, light and dark, with the grid fields in the inspector.
    await evaluate(`${STORE}.clearSelection()`);
    await settle();
    await axe('light, with the grid shown and its fields in the inspector');
    await theme('dark');
    await shot('20-grid-dark');
    await axe('dark, with the grid shown and its fields in the inspector');
    await theme('light');

    // In Arabic: no English for what was added, in the toolbar, the
    // inspector, the palette and the menu.
    const lang = await boxOf('.kit-language');
    if (lang) await click(middle(lang));
    await until("document.documentElement.lang === 'ar'");
    await settle();
    const added = [
      DEFAULT_LABELS.commands.tidy,
      DEFAULT_LABELS.commands.tidySelection,
      DEFAULT_LABELS.commands.autoLayout,
      DEFAULT_LABELS.commands.autoLayoutSelection,
      DEFAULT_LABELS.commands.toggleGrid,
      DEFAULT_LABELS.actions.selectConnected,
      DEFAULT_LABELS.actions.selectReachable,
      DEFAULT_LABELS.actions.copyStyle,
      DEFAULT_LABELS.actions.pasteStyle,
      DEFAULT_UI_LABELS.autoLayoutDown,
      DEFAULT_UI_LABELS.autoLayoutUp,
      DEFAULT_UI_LABELS.autoLayoutRight,
      DEFAULT_UI_LABELS.autoLayoutLeft,
      DEFAULT_UI_LABELS.grid,
      DEFAULT_UI_LABELS.gridSize,
      ...['none', 'dots', 'lines'].map(g => DEFAULT_UI_LABELS.gridName(g)),
    ];
    const optionsText = `[...document.querySelectorAll('${side} option')].map(o => o.textContent)`;
    let words = [
      ...(await shown()),
      ...(await evaluate<string[]>(optionsText)),
    ];
    await click(await centerOf(a));
    await key('F10', 'F10', 121, SHIFT);
    words = [...words, ...(await shown())];
    await key('Escape', 'Escape', 27);
    await click(await emptyPoint());
    await key('F10', 'F10', 121, SHIFT);
    words = [...words, ...(await shown())];
    await key('Escape', 'Escape', 27);
    await openPalette();
    words = [...words, ...(await shown())];
    await shot('21-tidy-arabic-palette');
    await key('Escape', 'Escape', 27);
    const leaks = words.filter(w => added.includes(w));
    check(
      'in Arabic, none of the new words show in English',
      leaks.length === 0 &&
        words.includes('تخطيط تلقائي') &&
        words.includes('ترتيب') &&
        words.includes('حجم الشبكة') &&
        words.includes('نسخ التنسيق'),
      `${words.length} strings; English: ${leaks.slice(0, 8).join(' | ')}`
    );
    await shot('22-tidy-arabic');
    await axe('light, right to left, with the grid fields in the inspector');
    await theme('dark');
    await axe('dark, right to left, with the grid fields in the inspector');
    await theme('light');
    await click(
      middle((await boxOf('.kit-language')) ?? { x: 0, y: 0, w: 0, h: 0 })
    );
    await until("document.documentElement.lang === 'en'");

    check(
      'no console errors from tidying, the grid and styles',
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
    );
  }

  // Exporting a PNG.
  {
    const errorsBefore = errors.length;
    const js = (v: unknown) => JSON.stringify(v);
    const svgSel = '.drawsmith-ui-editor-stage svg.drawsmith-diagram';
    /** Room the format leaves round a selection, in diagram units. */
    const MARGIN = 24;
    /* The canvas and an image drawn into a canvas set glyph edges with a
       slightly different contrast, so text drawn light on dark looks a
       shade heavier in the PNG. What is held: on average the drawn
       pixels are within MEAN of the screenshot a channel, and at most
       SHARE percent of them differ by more than CHANNEL, which a shape
       or a glyph out of place would. */
    const MEAN = 6;
    const CHANNEL = 128;
    const SHARE = 0.5;

    await browser.goto(`${ORIGIN}/kit.html`);
    check('the kit page draws its sample for a PNG', await ready());
    if (await evaluate<boolean>("document.documentElement.lang === 'ar'")) {
      const lang = await boxOf('.kit-language');
      if (lang) await click(middle(lang));
      await until("document.documentElement.lang === 'en'");
    }
    // The checkout flow, which has no frames behind its nodes.
    await evaluate(
      `(() => { const s = document.querySelector('.kit-sample select'); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(s, 'checkout'); s.dispatchEvent(new Event('change', { bubbles: true })); })()`
    );
    await until(
      `${ED}.getStatus() === 'ok' && (${ED}.getGeometry()?.groups.length ?? 1) === 0`
    );
    await theme('dark');
    await settle();

    // Two nodes with an edge between them, selected.
    const pair = await evaluate<{ from: string; to: string; edge: string }>(
      `(() => { const d = ${STORE}.getState().doc; const e = d.edges.find(e => e.from !== e.to && d.nodes.some(n => n.id === e.from && n.label) && d.nodes.some(n => n.id === e.to && n.label)); return { from: e.from, to: e.to, edge: e.id }; })()`
    );
    await evaluate(`${STORE}.select(${js([pair.from, pair.to])})`);
    await settle();

    /** The box round what the canvas draws for the selection: the two
     *  nodes and the edge between them, in diagram units. */
    const drawnBox = await evaluate<Box>(`(() => {
      const ids = ${js([pair.from, pair.to, pair.edge])};
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const g of document.querySelectorAll(${js(`${svgSel} [data-drawsmith-id]`)})) {
        if (!ids.includes(g.getAttribute('data-drawsmith-id'))) continue;
        const b = g.getBBox();
        x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y);
        x1 = Math.max(x1, b.x + b.width); y1 = Math.max(y1, b.y + b.height);
      }
      return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    })()`);

    // The export dialog's PNG, at 2x, dark and transparent, caught as it
    // is downloaded.
    await evaluate(`(() => {
      window.kitPng = null;
      const make = URL.createObjectURL;
      URL.createObjectURL = function (b) {
        if (b instanceof Blob && b.type === 'image/png') window.kitPng = b;
        return make.call(URL, b);
      };
    })()`);
    const exportButton = await boxOf('.drawsmith-ui-editor-export');
    if (exportButton) await click(middle(exportButton));
    await until(
      "!!document.querySelector('dialog[open] .drawsmith-ui-choice')"
    );
    const pngChoice = await evaluate<Box | null>(
      `(() => { const l = [...document.querySelectorAll('dialog[open] .drawsmith-ui-choice')].find(l => l.textContent.trim() === 'PNG picture'); if (!l) return null; const r = l.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`
    );
    check('the export dialog offers a PNG', pngChoice !== null);
    if (pngChoice) await click(middle(pngChoice));
    await until(
      'document.querySelector(\'dialog[open] input[value="png"]\')?.checked === true'
    );
    const download = 'dialog[open] .drawsmith-ui-dialog-primary';
    const ready2 = await until(
      `!document.querySelector(${js(download)})?.disabled`,
      30_000
    );
    if (ready2) {
      const b = await boxOf(download);
      if (b) await click(middle(b));
    }
    const caught = await until('window.kitPng !== null', 30_000);
    check('Download gives a PNG file', caught);
    // The faces inside the image load with the first PNG; a second drawn
    // from the same dialog finds them loaded. The two are the same only if
    // the first waited for them (Safari draws no text until then).
    if (caught && ready2) {
      await evaluate(
        'window.kitPngFirst = window.kitPng; window.kitPng = null'
      );
      const b = await boxOf(download);
      if (b) await click(middle(b));
      const again = await until('window.kitPng !== null', 30_000);
      const same = again
        ? await evaluate<boolean>(`(async () => {
            const [a, b] = await Promise.all([window.kitPngFirst, window.kitPng].map(p => p.arrayBuffer().then(x => new Uint8Array(x))));
            return a.length === b.length && a.every((v, i) => v === b[i]);
          })()`)
        : false;
      check(
        'a second PNG from the dialog is the same, byte for byte, as the first: the first was drawn with its faces loaded',
        same
      );
    }
    await key('Escape', 'Escape', 27);
    await until("!document.querySelector('dialog[open]')");

    // The PNG decoded in the page.
    const png = await evaluate<{
      w: number;
      h: number;
      corner: number[];
    }>(`(async () => {
      const bitmap = await createImageBitmap(window.kitPng);
      const c = new OffscreenCanvas(bitmap.width, bitmap.height);
      const g = c.getContext('2d');
      g.drawImage(bitmap, 0, 0);
      window.kitPngPixels = g.getImageData(0, 0, bitmap.width, bitmap.height);
      return { w: bitmap.width, h: bitmap.height, corner: [...g.getImageData(0, 0, 1, 1).data] };
    })()`);
    /* The format rounds the box out to whole units after adding the
       margin; the canvas's box leaves out strokes, so a unit either way
       on each side is allowed. */
    const wantW = 2 * (drawnBox.w + 2 * MARGIN);
    const wantH = 2 * (drawnBox.h + 2 * MARGIN);
    check(
      'the PNG is twice the size of the selection with its margin',
      Math.abs(png.w - wantW) <= 4 && Math.abs(png.h - wantH) <= 4,
      `${png.w} by ${png.h}, the selection with its margin at 2x ${wantW.toFixed(1)} by ${wantH.toFixed(1)}`
    );
    check(
      'its corner is transparent',
      png.corner[3] === 0,
      `rgba ${png.corner.join(', ')}`
    );

    // The same region of the canvas, drawn at twice the pixels with
    // nothing selected or hovered, the box's corner on a whole pixel.
    const view = await evaluate<{
      x: number;
      y: number;
      w: number;
      h: number;
    }>(`(() => {
      const ed = ${ED};
      const g = ed.getGeometry();
      const ids = ${js([pair.from, pair.to])};
      const boxes = g.nodes.filter(n => ids.includes(n.id));
      const pts = g.edges.find(e => e.id === ${js(pair.edge)})?.points ?? [];
      const xs = [...boxes.flatMap(b => [b.x, b.x + b.w]), ...pts.map(p => p.x)];
      const ys = [...boxes.flatMap(b => [b.y, b.y + b.h]), ...pts.map(p => p.y)];
      const x = Math.floor(Math.min(...xs) - ${MARGIN});
      const y = Math.floor(Math.min(...ys) - ${MARGIN});
      return { x, y, w: Math.ceil(Math.max(...xs) + ${MARGIN}) - x, h: Math.ceil(Math.max(...ys) + ${MARGIN}) - y };
    })()`);
    /* The PNG's own box, from its size. Its corner is where the format
       put it, which may be a unit away from this one where an arrowhead
       or a curve reaches past the boxes, so a region two units larger
       each way is taken and the PNG is laid where it fits best. */
    const SLACK = 2;
    const box = {
      x: view.x - SLACK,
      y: view.y - SLACK,
      w: png.w / 2 + 2 * SLACK,
      h: png.h / 2 + 2 * SLACK,
    };
    await evaluate(`${STORE}.clearSelection()`);
    await mouse('mouseMoved', { x: 2, y: 2 });
    // Twice the pixels: Chrome draws the page at a device scale of 2. A
    // WebKit page keeps the scale it opened with, so there the canvas is
    // zoomed to 2 instead, which draws the same picture at the same size.
    const zoom = browser.engine === 'chrome' ? 1 : 2;
    if (zoom === 1)
      await browser.setScreen({
        width: 1400,
        height: 900,
        scale: 2,
        mobile: false,
      });
    await settle();
    const stage = await boxOf('.drawsmith-ui-editor-stage .drawsmith-canvas');
    if (!stage) throw new Error('no canvas');
    await evaluate(`(() => {
      const ed = ${ED};
      ed.viewport.set({ x: 0, y: 0, zoom: ${zoom} });
      const at = ed.viewport.toClient(${box.x}, ${box.y});
      const want = { x: Math.round(${stage.x + stage.w / 2 - (box.w * zoom) / 2}), y: Math.round(${stage.y + stage.h / 2 - (box.h * zoom) / 2}) };
      ed.viewport.panBy(want.x - at.x, want.y - at.y);
    })()`);
    await settle();
    await Bun.sleep(300);
    await settle();
    const at = await evaluate<Point>(
      `(() => { const p = ${ED}.viewport.toClient(${box.x}, ${box.y}); return { x: p.x, y: p.y }; })()`
    );
    const canvasShot = await browser.screenshot(
      { x: at.x, y: at.y, width: box.w * zoom, height: box.h * zoom },
      1
    );
    const shotData = Buffer.from(canvasShot).toString('base64');
    await Bun.write(join(shots, '23-png-canvas.png'), canvasShot);
    await browser.setScreen({
      width: 1400,
      height: 900,
      scale: 1,
      mobile: false,
    });
    await evaluate(
      `window.kitPng.arrayBuffer().then(b => { window.kitPngBytes = new Uint8Array(b); })`
    );
    const pngBase64 = await evaluate<string>(
      `(() => { let s = ''; const b = window.kitPngBytes; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); })()`
    );
    await Bun.write(
      join(shots, '24-png-export.png'),
      Buffer.from(pngBase64, 'base64')
    );
    if (pictures)
      await Bun.write(
        join(pictures, `exported.${ENGINE}.png`),
        Buffer.from(pngBase64, 'base64')
      );

    // Every pixel the PNG draws, over the canvas's own background, against
    // the screenshot, with the PNG laid where it fits best. Where the PNG
    // draws nothing the canvas may show what was not selected.
    const compared = await evaluate<{
      w: number;
      h: number;
      differ: number;
      at: string;
      drawn: number;
      mean: number;
    }>(`(async () => {
      const bytes = Uint8Array.from(atob(${js(shotData)}), c => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const c = new OffscreenCanvas(bitmap.width, bitmap.height);
      const g = c.getContext('2d');
      g.drawImage(bitmap, 0, 0);
      const shot = g.getImageData(0, 0, bitmap.width, bitmap.height);
      const png = window.kitPngPixels;
      const bg = shot.data.subarray(0, 3);
      const count = (ox, oy) => {
        let differ = 0;
        let drawn = 0;
        let sum = 0;
        for (let y = 0; y < png.height; y++)
          for (let x = 0; x < png.width; x++) {
            const i = (y * png.width + x) * 4;
            const a = png.data[i + 3] / 255;
            if (a === 0) continue;
            drawn++;
            const j = ((y + oy) * shot.width + x + ox) * 4;
            let most = 0;
            for (let k = 0; k < 3; k++)
              most = Math.max(most, Math.abs(png.data[i + k] * a + bg[k] * (1 - a) - shot.data[j + k]));
            sum += most;
            if (most > ${CHANNEL}) differ++;
          }
        return { differ, drawn, mean: sum / Math.max(1, drawn) };
      };
      let best = { differ: Infinity, drawn: 0, mean: 0, ox: 0, oy: 0 };
      for (let oy = 0; oy <= ${4 * SLACK}; oy += 2)
        for (let ox = 0; ox <= ${4 * SLACK}; ox += 2) {
          if (ox + png.width > shot.width || oy + png.height > shot.height) continue;
          const r = count(ox, oy);
          if (r.mean + r.differ < best.mean + best.differ) best = { ...r, ox, oy };
        }
      return { w: shot.width, h: shot.height, differ: best.differ, drawn: best.drawn, mean: best.mean, at: (best.ox / 2 - ${SLACK}) + ', ' + (best.oy / 2 - ${SLACK}) };
    })()`);
    const share = (100 * compared.differ) / Math.max(1, compared.drawn);
    check(
      `the PNG matches the canvas: drawn pixels within ${MEAN}/255 on average, ${SHARE}% or fewer off by more than ${CHANNEL}/255`,
      compared.w === png.w + 4 * SLACK &&
        compared.h === png.h + 4 * SLACK &&
        compared.drawn > 0 &&
        compared.mean <= MEAN &&
        share <= SHARE,
      `mean ${compared.mean.toFixed(2)}/255; ${compared.differ} of ${compared.drawn} pixels off (${share.toFixed(3)}%), laid ${compared.at} units from the boxes' corner`
    );
    await theme('light');
    check(
      'no console errors from exporting a PNG',
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
    );
  }

  // The minimap, the command palette, and import and export.
  {
    const MOD = process.platform === 'darwin' ? 4 : 2;
    const palette =
      "document.querySelector('dialog.drawsmith-ui-command-palette')";
    const openDialog = (name: string) =>
      `[...document.querySelectorAll('dialog')].find(d => d.open && d.querySelector('h2')?.textContent === ${JSON.stringify(name)})`;
    const selection = () =>
      evaluate<string[]>(`[...${STORE}.getState().selection].sort()`);
    /** Everything Select all selects, worked out by the store itself. */
    const everything = () =>
      evaluate<string[]>(
        `(() => { const s = ${STORE}; const was = [...s.getState().selection]; s.selectAll(); const all = [...s.getState().selection].sort(); s.select(was); return all; })()`
      );
    const pressIn = async (selector: string) => {
      const b = await boxOf(selector);
      if (!b) throw new Error(`nothing at ${selector}`);
      await click(middle(b));
    };
    const typeText = async (text: string) => {
      await browser.insertText(text);
      await settle();
    };
    const optionLabels = () =>
      evaluate<string[]>(
        `[...document.querySelectorAll('.drawsmith-ui-command-item .drawsmith-ui-command-label')].map(e => e.textContent)`
      );
    const field = (selector: string) =>
      evaluate<string>(
        `document.querySelector(${JSON.stringify(selector)})?.value ?? ''`
      );
    const chooseFormat = async (label: string) => {
      const b = await evaluate<Box | null>(
        `(() => { const l = [...document.querySelectorAll('.drawsmith-ui-choice')].find(l => l.textContent.trim() === ${JSON.stringify(label)}); if (!l) return null; const r = l.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`
      );
      if (!b) throw new Error(`no format ${label}`);
      await click(middle(b));
      await until(
        "(document.querySelector('dialog[open] .drawsmith-ui-dialog-text')?.value ?? '') !== ''"
      );
    };
    const frameAt = () =>
      evaluate<string>(
        "document.querySelector('.drawsmith-ui-minimap-frame')?.style.transform ?? ''"
      );
    /** axe once fades have finished, so it reads the colours at rest. */
    const axeAtRest = async (when: string) => {
      await Bun.sleep(300);
      await axe(when);
    };
    /** Opens the page afresh, with axe loaded into it again. */
    const load = async (url: string): Promise<boolean> => {
      await browser.goto(url);
      const drawn = await ready();
      await evaluate(`(0, eval)(${JSON.stringify(AXE)})`);
      await settle();
      return drawn;
    };
    const middleOfView = () =>
      evaluate<Point>(
        `(() => { const r = ${ED}.viewport.visibleRect(); return { x: r.x + r.w / 2, y: r.y + r.h / 2 }; })()`
      );

    check(
      'the kit page draws its sample again',
      await load(`${ORIGIN}/kit.html`)
    );
    await shot('06-minimap-light');

    // The command palette: Cmd or Ctrl+K on the canvas.
    await evaluate(
      `${STORE}.clearSelection(); document.querySelector('.drawsmith-ui-editor-stage svg.drawsmith-diagram').focus()`
    );
    await key('k', 'KeyK', 75, MOD);
    check(
      'Cmd or Ctrl+K on the canvas opens the command palette, with focus in its field',
      await until(
        `${palette}?.open === true && document.activeElement?.getAttribute('role') === 'combobox'`
      )
    );
    const allOptions = (await optionLabels()).length;
    await shot('07-palette-light');
    await shotPair('command-palette');
    await axeAtRest('light, left to right, with the command palette open');
    await typeText('select all');
    const filtered = await optionLabels();
    check(
      'typing filters the list, the best match first',
      filtered.length < allOptions && filtered[0] === 'Select all',
      `${allOptions} -> ${filtered.length}: ${filtered.slice(0, 3).join(', ')}`
    );
    await key('Enter', 'Enter', 13);
    check(
      'Enter runs it and closes the palette, with focus back on the canvas',
      JSON.stringify(await selection()) ===
        JSON.stringify(await everything()) &&
        (await selection()).length > 0 &&
        (await evaluate<boolean>(`${palette}?.open === false`)) &&
        (await focusIsCanvas())
    );
    await pressIn('.drawsmith-ui-editor-commands');
    check(
      'the page’s own button opens it too',
      await until(`${palette}?.open === true`)
    );
    await key('Escape', 'Escape', 27);
    check(
      'and Escape closes it, giving focus back to the canvas',
      (await evaluate<boolean>(`${palette}?.open === false`)) &&
        (await focusIsCanvas())
    );
    // An input method that writes Latin letters (Pinyin, say) confirms
    // them with Enter; in Safari's order that Enter arrives after the
    // composition has ended, and must not run a command.
    await evaluate(
      "document.querySelector('.drawsmith-ui-editor-stage svg.drawsmith-diagram').focus()"
    );
    await key('k', 'KeyK', 75, MOD);
    await until(`${palette}?.open === true`);
    const versionBefore = await evaluate<number>(`${STORE}.getState().version`);
    await evaluate(safariComposition('select'));
    await settle();
    check(
      "in Safari's order of composition events, the Enter that confirms text in the command palette runs nothing",
      (await evaluate<boolean>(
        `${palette}?.open === true && document.activeElement?.value === 'select'`
      )) &&
        (await evaluate<number>(`${STORE}.getState().version`)) ===
          versionBefore,
      JSON.stringify(
        await evaluate(
          `({ open: ${palette}?.open, value: document.activeElement?.value })`
        )
      )
    );
    await key('Escape', 'Escape', 27);
    await until(`${palette}?.open === false`);

    // Select all from the menu on empty canvas.
    await evaluate(`${STORE}.clearSelection()`);
    const empty = await emptyPoint();
    await click(empty, 'right');
    await chooseInMenu('Select all');
    check(
      'Select all in the empty-canvas menu selects everything',
      JSON.stringify(await selection()) ===
        JSON.stringify(await everything()) && (await selection()).length > 0
    );
    await evaluate(`${STORE}.clearSelection()`);

    // The minimap.
    await until(
      "document.querySelector('.drawsmith-ui-minimap-frame')?.style.visibility === ''"
    );
    const frameBefore = await frameAt();
    await evaluate(`${ED}.viewport.panBy(-160, -90)`);
    await settle();
    const frameAfter = await frameAt();
    check(
      'the minimap’s outline moves when the canvas pans',
      frameBefore !== '' && frameAfter !== frameBefore,
      `${frameBefore} -> ${frameAfter}`
    );
    const map = await boxOf('.drawsmith-ui-minimap-view');
    const viewBefore = await middleOfView();
    if (map) await click({ x: map.x + 20, y: map.y + map.h - 20 });
    const viewAfter = await middleOfView();
    check(
      'a press on the minimap moves the view there',
      map !== null &&
        Math.hypot(viewAfter.x - viewBefore.x, viewAfter.y - viewBefore.y) > 40,
      `${JSON.stringify(viewBefore)} -> ${JSON.stringify(viewAfter)}`
    );
    await evaluate(`${ED}.viewport.fit()`);
    await settle();

    // Export: three formats, and the Mermaid imports back.
    const { fromMermaid } = await import('@drawsmith/core/mermaid');
    await pressIn('.drawsmith-ui-editor-export');
    check(
      'the export dialog opens',
      await until(`!!${openDialog('Export the diagram')}`)
    );
    const json = await field('dialog[open] .drawsmith-ui-dialog-text');
    const docIds = await evaluate<string[]>(
      `${STORE}.getState().doc.nodes.map(n => n.id).sort()`
    );
    let jsonIds: string[] = [];
    try {
      jsonIds = (JSON.parse(json) as { nodes: { id: string }[] }).nodes
        .map(n => n.id)
        .sort();
    } catch {}
    check(
      'it gives the document as JSON',
      JSON.stringify(jsonIds) === JSON.stringify(docIds) && docIds.length > 0
    );
    await shot('08-export-light');
    await axeAtRest('light, left to right, with the export dialog open');
    await chooseFormat('Mermaid text');
    const mermaid = await field('dialog[open] .drawsmith-ui-dialog-text');
    const back = fromMermaid(mermaid);
    const edgeCount = await evaluate<number>(
      `${STORE}.getState().doc.edges.length`
    );
    check(
      'as Mermaid that imports back to the same nodes and edges',
      back.status === 'ok' &&
        JSON.stringify(back.doc.nodes.map(n => n.id).sort()) ===
          JSON.stringify(docIds) &&
        back.doc.edges.length === edgeCount,
      back.status === 'ok'
        ? `${back.doc.nodes.length} nodes, ${back.doc.edges.length} edges`
        : back.status
    );
    await chooseFormat('SVG picture');
    const svg = await field('dialog[open] .drawsmith-ui-dialog-text');
    check(
      'and as an SVG file',
      svg.startsWith('<svg') && svg.includes('<style>'),
      svg.slice(0, 40)
    );
    await shot('09-export-svg');
    await key('Escape', 'Escape', 27);
    check(
      'Escape closes it',
      await until(`!${openDialog('Export the diagram')}`)
    );
    // Focus inside each dialog while open and back where it was after.
    const js = (v: unknown) => JSON.stringify(v);
    for (const [opener, title] of [
      ['.drawsmith-ui-editor-export', 'Export the diagram'],
      ['.drawsmith-ui-editor-import', 'Import a diagram'],
    ] as const) {
      const what = title.split(' ')[0]?.toLowerCase();
      await evaluate(
        "document.querySelector('.drawsmith-ui-editor-stage svg.drawsmith-diagram').focus()"
      );
      await pressIn(opener);
      await until(`!!${openDialog(title)}`);
      const inside = await evaluate<boolean>(
        `${openDialog(title)}?.contains(document.activeElement) === true`
      );
      await key('Escape', 'Escape', 27);
      await until(`!${openDialog(title)}`);
      const back = await evaluate<string>(
        `(() => { const a = document.activeElement; if (a === document.querySelector(${js(opener)})) return 'button'; if (a === document.querySelector('.drawsmith-ui-editor-stage svg.drawsmith-diagram')) return 'canvas'; return a?.tagName ?? 'none'; })()`
      );
      check(
        `opened by a click, the ${what} dialog has focus inside it, and Escape gives focus back to its button or the canvas`,
        inside && (back === 'button' || back === 'canvas'),
        `inside ${inside}, back on ${back}`
      );
      await evaluate(`document.querySelector(${js(opener)}).focus()`);
      // With its text, so the browser activates the button.
      await key('Enter', 'Enter', 13, 0, { text: '\r' });
      await until(`!!${openDialog(title)}`);
      const insideByKey = await evaluate<boolean>(
        `${openDialog(title)}?.contains(document.activeElement) === true`
      );
      await key('Escape', 'Escape', 27);
      await until(`!${openDialog(title)}`);
      check(
        `opened from the keyboard, the ${what} dialog has focus inside it, and Escape gives focus back to its button`,
        insideByKey &&
          (await evaluate<boolean>(
            `document.activeElement === document.querySelector(${js(opener)})`
          )),
        `inside ${insideByKey}`
      );
    }

    // Import beside the diagram, and one undo.
    const countBefore = (await nodes()).length;
    await pressIn('.drawsmith-ui-editor-import');
    check(
      'the import dialog opens',
      await until(`!!${openDialog('Import a diagram')}`)
    );
    await pressIn('dialog[open] .drawsmith-ui-dialog-text');
    await typeText(
      'flowchart LR\n  kitA[Alpha] --> kitB[Beta]\n  kitB --> kitC[Gamma]\n'
    );
    check(
      'it says what it found',
      await until(
        "document.querySelector('dialog[open] .drawsmith-ui-dialog-summary')?.textContent === 'Mermaid, flowchart: 3 nodes and 2 edges.'"
      )
    );
    await shot('10-import-light');
    await axeAtRest('light, left to right, with the import dialog open');
    const beside = await evaluate<Box | null>(
      `(() => { const b = [...document.querySelectorAll('dialog[open] button')].find(b => b.textContent === 'Add beside it'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`
    );
    if (beside) await click(middle(beside));
    check(
      'Add beside it adds the three nodes',
      await until(
        `${STORE}.getState().doc.nodes.length === ${countBefore + 3} && !${openDialog('Import a diagram')}`,
        30_000
      ),
      `${countBefore} -> ${(await nodes()).length}`
    );
    const clear = await until(
      `(() => { const g = ${ED}.getGeometry(); if (!g) return false; const fresh = new Set(['kitA', 'kitB', 'kitC']); const added = g.nodes.filter(n => fresh.has(n.id)); if (added.length !== 3) return false; const old = g.nodes.filter(n => !fresh.has(n.id)); return added.every(a => old.every(o => a.x + a.w <= o.x || o.x + o.w <= a.x || a.y + a.h <= o.y || o.y + o.h <= a.y)); })()`
    );
    check('clear of everything that was there', clear);
    await evaluate(`${STORE}.undo()`);
    await settle();
    check(
      'and one undo takes them away',
      (await nodes()).length === countBefore &&
        !(await nodes()).some(n => n.id === 'kitA')
    );

    // Dark, with the palette open.
    await theme('dark');
    await evaluate(
      "document.querySelector('.drawsmith-ui-editor-stage svg.drawsmith-diagram').focus()"
    );
    await key('k', 'KeyK', 75, MOD);
    await until(`${palette}?.open === true`);
    await shot('11-palette-dark');
    await axeAtRest('dark, left to right, with the command palette open');
    await key('Escape', 'Escape', 27);
    await pressIn('.drawsmith-ui-editor-export');
    await until(`!!${openDialog('Export the diagram')}`);
    await shot('12-export-dark');
    await axeAtRest('dark, left to right, with the export dialog open');
    await key('Escape', 'Escape', 27);
    await pressIn('.drawsmith-ui-editor-import');
    await until(`!!${openDialog('Import a diagram')}`);
    await axeAtRest('dark, left to right, with the import dialog open');
    await key('Escape', 'Escape', 27);
    await theme('light');

    // Arabic: no English from these parts, and axe with each dialog open.
    check('the page opens in Arabic', await load(`${ORIGIN}/kit.html?lang=ar`));
    let arabicWords = await shown();
    await evaluate(
      "document.querySelector('.drawsmith-ui-editor-stage svg.drawsmith-diagram').focus()"
    );
    await key('k', 'KeyK', 75, MOD);
    await until(`${palette}?.open === true`);
    await typeText('محاذاة');
    arabicWords = [...arabicWords, ...(await shown())];
    await shot('13-palette-arabic');
    await axeAtRest('light, right to left, with the command palette open');
    await key('Escape', 'Escape', 27);
    await pressIn('.drawsmith-ui-editor-export');
    await until("!!document.querySelector('dialog.drawsmith-ui-export[open]')");
    arabicWords = [...arabicWords, ...(await shown())];
    await shot('14-export-arabic');
    await axeAtRest('light, right to left, with the export dialog open');
    await key('Escape', 'Escape', 27);
    await pressIn('.drawsmith-ui-editor-import');
    await until("!!document.querySelector('dialog.drawsmith-ui-import[open]')");
    await pressIn('dialog[open] .drawsmith-ui-dialog-text');
    await typeText('flowchart LR\n  a1[ألف] --> b1[باء]\n');
    await until(
      "(document.querySelector('dialog[open] .drawsmith-ui-dialog-summary')?.textContent ?? '') !== ''"
    );
    arabicWords = [...arabicWords, ...(await shown())];
    await shot('15-import-arabic');
    await theme('dark');
    await axeAtRest('dark, right to left, with the import dialog open');
    await theme('light');
    await key('Escape', 'Escape', 27);
    check(
      'in Arabic, the palette, minimap, import and export show no English',
      english(arabicWords).length === 0,
      english(arabicWords).slice(0, 8).join(' | ')
    );

    // What the minimap costs at 2,000 nodes: each redraw, and each frame
    // while the canvas is panned with it open and with it closed.
    await load(`${ORIGIN}/kit.html`);
    await evaluate(
      `(() => { const s = document.querySelector('.kit-sample select'); const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set; set.call(s, 'large'); s.dispatchEvent(new Event('change', { bubbles: true })); })()`
    );
    const large = await until(
      `${STORE}.getState().doc.nodes.length >= 2000 && ${ED}.getStatus() === 'ok' && (${ED}.getGeometry()?.nodes.length ?? 0) >= 2000`,
      120_000
    );
    check('the 2,000-node sample is drawn', large);
    await Bun.sleep(500);
    await evaluate(`(() => {
      const draws = [];
      window.kitMinimapDraws = draws;
      const clear = CanvasRenderingContext2D.prototype.clearRect;
      CanvasRenderingContext2D.prototype.clearRect = function (...a) {
        const t0 = performance.now();
        queueMicrotask(() => draws.push(performance.now() - t0));
        return clear.apply(this, a);
      };
    })()`);
    for (let i = 0; i < 6; i++) {
      await theme(i % 2 ? 'light' : 'dark');
      await settle();
    }
    await theme('light');
    const draws = await evaluate<number[]>('window.kitMinimapDraws.slice()');
    const sorted = [...draws].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)] ?? Number.NaN;
    const worst = sorted.at(-1) ?? Number.NaN;
    console.log(
      `     minimap redraw at 2,000 nodes: median ${median.toFixed(2)} ms, worst ${worst.toFixed(2)} ms over ${draws.length}`
    );
    check(
      'a minimap redraw at 2,000 nodes takes under 8 ms',
      draws.length >= 3 && median < 8,
      `${draws.length} redraws`,
      { timing: draws.length >= 3 }
    );
    async function panCost(): Promise<{ task: number; draws: number }> {
      const metric = async () => (await browser.taskDuration?.()) ?? Number.NaN;
      const drawsBefore = await evaluate<number>(
        'window.kitMinimapDraws.length'
      );
      const t0 = await metric();
      await evaluate(`new Promise(resolve => {
        let n = 0;
        const step = () => {
          ${ED}.viewport.panBy(n % 60 < 30 ? -6 : 6, 2 * (n % 2 ? 1 : -1));
          if (++n < 120) requestAnimationFrame(step); else requestAnimationFrame(() => resolve());
        };
        requestAnimationFrame(step);
      })`);
      const t1 = await metric();
      const drawsAfter = await evaluate<number>(
        'window.kitMinimapDraws.length'
      );
      return {
        task: ((t1 - t0) * 1000) / 120,
        draws: drawsAfter - drawsBefore,
      };
    }
    const withMap = await panCost();
    await pressIn('.drawsmith-ui-minimap-toggle');
    const without = await panCost();
    await pressIn('.drawsmith-ui-minimap-toggle');
    console.log(
      browser.taskDuration
        ? `     each frame while panning at 2,000 nodes: ${withMap.task.toFixed(2)} ms of work with the minimap, ${without.task.toFixed(2)} ms without`
        : '     the work of each frame while panning is not counted: only Chrome gives its task time'
    );
    check(
      'panning at 2,000 nodes never redraws the minimap',
      withMap.draws === 0,
      `${withMap.draws} redraws`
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
