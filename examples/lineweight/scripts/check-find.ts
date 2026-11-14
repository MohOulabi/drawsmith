// Builds the gallery, serves it, and holds finding and zooming to the
// selection in the complete editor on its editor page. Finding: Mod+F from
// the canvas, from the inspector and with the lists column collapsed
// moves focus to the element list's find field (the column opened, and
// shut again when the find ends); typing narrows the list to the matches
// and the groups round them, with the count beside the field, said in a
// status region, and the matched words marked; Enter and Shift+Enter
// select the next and previous match with the canvas following and focus
// kept in the field; Escape empties it and gives focus back; Arabic is
// matched without its hamza and short vowels; nothing found says so; axe
// is clean while finding; a read-only editor finds and changes nothing;
// and the browser keeps Mod+F when the editor does not have focus and
// when a host unbinds it. Zooming to the selection: by Shift+2, from the
// context menu, the zoom control's menu and the palette, each with its
// key shown, off with nothing selected, gliding, filling the view when
// asked again, and a jump under reduced motion. Pictures of the filter
// with matches, nothing found, Arabic and dark go to --pictures.
//
//   bun scripts/check-find.ts                      (from examples/lineweight)
//   bun scripts/check-find.ts --pictures /some/folder
//   bun scripts/check-find.ts --engine webkit

import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  CTRL,
  type Driver,
  ENGINE_NAME,
  engineArgument,
  type Key,
  META,
  missing,
  openBrowser,
  SHIFT,
  serveFolder,
} from '../../react-vite/scripts/browser.ts';
import {
  createChecks,
  startWatchdog,
} from '../../react-vite/scripts/checks.ts';
import { buildExample } from '../../react-vite/scripts/chrome.ts';
import { editorPage, SESSION, STORE } from './editor-page.ts';
import { focus, js, KEYS, KNOWN_IN_WEBKIT, press } from './page-checks.ts';

const HERE = join(import.meta.dir, '..');
const WIDTH = 1440;
const HEIGHT = 900;
const F: Key = { key: 'f', code: 'KeyF', keyCode: 70 };
/** Shift with the key printed 2, as US English types it. */
const AT: Key = { key: '@', code: 'Digit2', keyCode: 50 };

function argument(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const ENGINE = engineArgument();
const absent = await missing(ENGINE);
if (absent) {
  console.log(`${absent}: find check SKIPPED`);
  process.exit(0);
}

const pictures =
  argument('pictures') ?? mkdtempSync(join(tmpdir(), 'lineweight-find-'));
mkdirSync(pictures, { recursive: true });

const DIST = buildExample(HERE);
const server = serveFolder(DIST);
const browser: Driver = await openBrowser(ENGINE, {
  width: WIDTH,
  height: HEIGHT,
});
const stopWatchdog = startWatchdog('lineweight find check', async () => {
  await browser.close();
  server.stop();
});
const checks = createChecks(ENGINE, KNOWN_IN_WEBKIT);
const { check } = checks;
console.log(`${ENGINE_NAME[ENGINE]}: ${browser.version}`);

const AXE = await Bun.file(
  createRequire(join(HERE, 'package.json')).resolve('axe-core/axe.min.js')
).text();

const page = editorPage(browser, server.origin);
const { evaluate, until, exists, click, centreOf } = page;
const key = (k: Key, modifiers = 0) => press(browser, k, modifiers);

const mac = await evaluate<boolean>(
  "navigator.platform.startsWith('Mac') || /Mac OS X/.test(navigator.userAgent)"
);
const MOD = mac ? META : CTRL;

const FIELD = '[data-slot=element-search]';
const ROW = '[data-slot=element-row]';
const LISTS = '[data-editor-region=lists]';

/** Loads a page and starts noting, at the window, whether each Mod+F that
 *  reached it was kept from the browser. */
async function load(query: string): Promise<boolean> {
  const ok = await page.load(query);
  await evaluate(`(() => {
    window.__find = [];
    window.addEventListener('keydown', e => {
      if (e.key.toLowerCase() === 'f' && (e.metaKey || e.ctrlKey))
        window.__find.push(e.defaultPrevented);
    });
    return true;
  })()`);
  return ok;
}

/** Whether the last Mod+F that reached the window was kept from the
 *  browser. */
const lastFindKept = (): Promise<boolean | null> =>
  evaluate<boolean | null>('window.__find.at(-1) ?? null');

const inField = (): Promise<boolean> =>
  evaluate<boolean>(`document.activeElement?.matches(${js(FIELD)}) ?? false`);

const onCanvas = (): Promise<boolean> =>
  evaluate<boolean>(
    "!!document.activeElement?.closest('[data-editor-region=canvas]')"
  );

/** What the list shows while finding. */
interface Shown {
  value: string;
  count: string;
  status: string;
  matched: string[];
  rows: string[];
  marks: string[];
}

function shown(): Promise<Shown> {
  return evaluate<Shown>(`(() => {
    const field = document.querySelector(${js(FIELD)});
    const list = field.closest('[data-slot=element-list]');
    return {
      value: field.value,
      count: list.querySelector('[data-slot=element-search-count]')?.textContent ?? '',
      status: list.querySelector('[role=status]')?.textContent ?? '',
      matched: [...list.querySelectorAll('${ROW}[data-match]')].map(r => r.dataset.id),
      rows: [...list.querySelectorAll('${ROW}')].map(r => r.dataset.id),
      marks: [...list.querySelectorAll('[data-slot=element-match]')].map(m => m.textContent),
    };
  })()`);
}

const selection = (): Promise<string[]> =>
  evaluate<string[]>(`${STORE}.getState().selection`);

/** Whether a node's box is wholly in the canvas's view. */
const inView = (id: string): Promise<boolean> =>
  evaluate<boolean>(`(() => {
    const s = ${SESSION};
    const b = s.getGeometry().nodes.find(n => n.id === ${js(id)});
    const r = s.viewport.visibleRect();
    return !!b && b.x >= r.x && b.y >= r.y && b.x + b.w <= r.x + r.w && b.y + b.h <= r.y + r.h;
  })()`);

/** Whether a node is in the middle of the canvas's view. */
const centred = (id: string): Promise<boolean> =>
  evaluate<boolean>(`(() => {
    const s = ${SESSION};
    const b = s.getGeometry().nodes.find(n => n.id === ${js(id)});
    const r = s.viewport.visibleRect();
    return !!b && Math.abs(b.x + b.w / 2 - (r.x + r.w / 2)) < 1 && Math.abs(b.y + b.h / 2 - (r.y + r.h / 2)) < 1;
  })()`);

/** Moves the view far from the drawing, so whatever is found must be
 *  brought into view. */
const lookAway = (): Promise<unknown> =>
  evaluate(`${SESSION}.viewport.set({ x: 4000, y: 4000, zoom: 1 })`);

const view = (): Promise<{ x: number; y: number; zoom: number }> =>
  evaluate(`${SESSION}.viewport.get()`);

async function typeFind(text: string): Promise<void> {
  await browser.insertText(text);
  await Bun.sleep(120);
}

async function axe(): Promise<string[]> {
  await browser.evaluate(AXE);
  return evaluate<string[]>(
    "axe.run(document, { resultTypes: ['violations'] }).then(r => r.violations.map(v => v.id + ' x' + v.nodes.length + ': ' + v.nodes.slice(0, 3).map(n => n.target.join(' ')).join(' | ')))"
  );
}

async function picture(name: string): Promise<void> {
  await Bun.sleep(250);
  writeFileSync(join(pictures, `${name}.png`), await browser.screenshot());
}

/** Waits for the view to stop: every glide is over within 400 ms. */
async function settled(): Promise<void> {
  await Bun.sleep(450);
}

try {
  console.log('\n-- finding from the canvas');
  check('the editor page loads', await load(''));
  await evaluate(`${SESSION}.focus()`);
  await key(F, MOD);
  check(
    'Mod+F on the canvas moves focus to the find field and keeps the key from the browser',
    (await inField()) && (await lastFindKept()) === true,
    `in the field ${await inField()}, kept ${await lastFindKept()}`
  );

  await typeFind('pa');
  const pa = await shown();
  check(
    'typing narrows the list to the matches, with the frames round them, counts them and marks what matched',
    pa.matched.join() === 'paid,pick' &&
      pa.rows.join() === 'paid,fulfilment,pick' &&
      pa.count === '2' &&
      pa.status === '2 elements found' &&
      pa.marks.join() === 'Pa,pa',
    JSON.stringify(pa)
  );
  await picture('find-matches');
  const violations = await axe();
  check(
    'axe finds nothing while finding',
    violations.length === 0,
    violations.join('; ')
  );

  await lookAway();
  await key(KEYS.Enter);
  const firstSelected = await selection();
  // Read on the way: the canvas glides there, it does not jump.
  const onTheWay = await inView('paid');
  await settled();
  const firstShown = await shown();
  check(
    'Enter selects the first match and the canvas glides to it, focus kept in the field',
    firstSelected.join() === 'paid' &&
      !onTheWay &&
      (await inView('paid')) &&
      (await inField()) &&
      firstShown.count === '1 of 2' &&
      firstShown.status.startsWith('1 of 2'),
    JSON.stringify({ firstSelected, onTheWay, firstShown })
  );
  await key(KEYS.Enter);
  await settled();
  const second = await selection();
  await key(KEYS.Enter);
  await settled();
  const wrapped = await selection();
  await key(KEYS.Enter, SHIFT);
  await settled();
  const back = await selection();
  check(
    'Enter steps to the next match and round again, Shift+Enter to the one before, the canvas following',
    second.join() === 'pick' &&
      wrapped.join() === 'paid' &&
      back.join() === 'pick' &&
      (await inView('pick')) &&
      (await inField()),
    JSON.stringify({ second, wrapped, back })
  );

  await typeFind('zz');
  const none = await shown();
  check(
    'nothing found says so, with no rows',
    none.rows.length === 0 &&
      (await exists('[data-slot=element-no-match]')) &&
      none.status === 'No elements found',
    JSON.stringify(none)
  );
  await picture('find-nothing');
  const emptyViolations = await axe();
  check(
    'axe finds nothing when nothing is found',
    emptyViolations.length === 0,
    emptyViolations.join('; ')
  );

  await key(KEYS.Escape);
  const after = await shown();
  check(
    'Escape empties the field, shows every row again and gives focus back to the canvas',
    after.value === '' && after.rows.length >= 10 && (await onCanvas()),
    JSON.stringify({ value: after.value, rows: after.rows.length })
  );

  console.log('\n-- finding from the inspector and a collapsed column');
  await page.select('ship');
  await focus(browser, '[data-slot=inspector] [data-field=label]');
  await key(F, MOD);
  const fromInspector = await inField();
  await key(KEYS.Escape);
  const backToInspector = await evaluate<boolean>(
    "document.activeElement?.matches('[data-slot=inspector] [data-field=label]') ?? false"
  );
  check(
    'Mod+F in an inspector field moves focus to the find field, and Escape gives it back there',
    fromInspector && backToInspector && (await lastFindKept()) === true,
    JSON.stringify({ fromInspector, backToInspector })
  );

  await click(await centreOf('[data-toggle=lists]'));
  const shut = await evaluate<string>(
    `document.querySelector('${LISTS}').dataset.state`
  );
  await evaluate(`${SESSION}.focus()`);
  await key(F, MOD);
  await until(`document.activeElement?.matches(${js(FIELD)}) ?? false`, 2000);
  const opened = await evaluate<string>(
    `document.querySelector('${LISTS}').dataset.state`
  );
  const focusedThere = await inField();
  await typeFind('cart');
  const cart = await shown();
  await key(KEYS.Escape);
  await Bun.sleep(150);
  const shutAgain = await evaluate<string>(
    `document.querySelector('${LISTS}').dataset.state`
  );
  check(
    'with the lists column collapsed, Mod+F opens it for the find and Escape shuts it again, focus back on the canvas',
    shut === 'closed' &&
      opened === 'open' &&
      focusedThere &&
      cart.matched.join() === 'cart' &&
      shutAgain === 'closed' &&
      (await onCanvas()),
    JSON.stringify({ shut, opened, focusedThere, cart, shutAgain })
  );
  await click(await centreOf('[data-toggle=lists]'));

  console.log('\n-- what the browser keeps');
  await evaluate('document.activeElement?.blur(); document.body.focus()');
  await key(F, MOD);
  check(
    'Mod+F with no focus in the editor is left to the browser',
    (await lastFindKept()) === false && !(await inField()),
    String(await lastFindKept())
  );
  check('the editor page loads with Mod+F unbound', await load('?nofind'));
  await evaluate(`${SESSION}.focus()`);
  await key(F, MOD);
  const canvasLeft = (await lastFindKept()) === false && !(await inField());
  await focus(browser, FIELD);
  await key(F, MOD);
  check(
    'with the binding removed by the host, Mod+F is the browser’s on the canvas and in the list',
    canvasLeft && (await lastFindKept()) === false,
    String(await lastFindKept())
  );

  console.log('\n-- Arabic, dark and read-only');
  check('the Arabic editor page loads', await load('?lang=ar'));
  await evaluate(`${SESSION}.focus()`);
  await key(F, MOD);
  // Typed with no hamza: إلغاء الحجز is found.
  await typeFind('الغاء');
  const ar = await shown();
  check(
    'Arabic is found without its hamza, counted and said in Arabic',
    ar.matched.join() === 'release' &&
      ['1', '١'].includes(ar.count) &&
      ar.status.includes('عنصر واحد') &&
      ar.marks.join() === 'إلغاء',
    JSON.stringify(ar)
  );
  await picture('find-arabic');
  const arViolations = await axe();
  check(
    'axe finds nothing while finding in Arabic',
    arViolations.length === 0,
    arViolations.join('; ')
  );

  check('the dark editor page loads', await load('?theme=dark'));
  await evaluate(`${SESSION}.focus()`);
  await key(F, MOD);
  await typeFind('ship');
  await picture('find-dark');
  const darkViolations = await axe();
  check(
    'axe finds nothing while finding in the dark theme',
    darkViolations.length === 0,
    darkViolations.join('; ')
  );

  check('the read-only editor page loads', await load('?readonly'));
  const version = await evaluate<number>(`${STORE}.getState().version`);
  await evaluate(`${SESSION}.focus()`);
  await key(F, MOD);
  await typeFind('ship');
  await lookAway();
  await key(KEYS.Enter);
  await settled();
  const readOnly = {
    selected: (await selection()).join(),
    shown: await inView('ship'),
    same: (await evaluate<number>(`${STORE}.getState().version`)) === version,
    steps: await evaluate<number>(`${STORE}.getState().history.undo.length`),
  };
  check(
    'a read-only editor finds and selects, and changes nothing',
    readOnly.selected === 'ship' &&
      readOnly.shown &&
      readOnly.same &&
      readOnly.steps === 0,
    JSON.stringify(readOnly)
  );

  console.log('\n-- zooming to the selection');
  check('the editor page loads', await load(''));
  // Nothing selected: off everywhere, and the key does nothing.
  await click(await centreOf('[data-slot=zoom-readout]'));
  await until('!!document.querySelector("[data-slot=dropdown-menu-content]")');
  const offInMenu = await evaluate<boolean>(
    `document.querySelector('[data-slot=dropdown-menu-content] [data-action=fit-selection]')?.hasAttribute('data-disabled') ?? false`
  );
  await key(KEYS.Escape);
  await evaluate(`${SESSION}.focus()`);
  const still = await view();
  await key(AT, SHIFT);
  await settled();
  check(
    'with nothing selected, zoom to selection is off in the zoom menu and its key does nothing',
    offInMenu && JSON.stringify(await view()) === JSON.stringify(still),
    JSON.stringify({ offInMenu })
  );

  // By key: a glide to no more than 100%, then closer when asked again.
  await page.select('ship');
  await lookAway();
  await evaluate(`${SESSION}.focus()`);
  await key(AT, SHIFT);
  const keyOnTheWay = await inView('ship');
  await settled();
  const once = await view();
  await key(AT, SHIFT);
  await settled();
  const twice = await view();
  check(
    'Shift+2 glides to the selection at no more than 100%, and asked again comes closer',
    !keyOnTheWay &&
      (await inView('ship')) &&
      once.zoom <= 1 &&
      twice.zoom > once.zoom &&
      twice.zoom <= 4,
    JSON.stringify({ keyOnTheWay, once, twice })
  );

  // From the context menu, the zoom control's menu and the palette, each
  // showing the key.
  const shortcut = mac ? '⇧2' : 'Shift+2';
  // The menu asked for over the node, in view at a small zoom.
  await evaluate(`${SESSION}.viewport.set({ x: 40, y: 40, zoom: 0.4 })`);
  await Bun.sleep(100);
  await page.rightClick(await page.nodeCentre('ship'));
  await until('!!document.querySelector("[data-slot=context-menu-content]")');
  const menuRow = await evaluate<{
    text: string;
    keys: string | null;
  }>(`(() => {
    const row = document.querySelector('[data-slot=context-menu-content] [data-action=fit-selection]');
    return { text: row?.textContent ?? '', keys: row?.getAttribute('aria-keyshortcuts') ?? null };
  })()`);
  await click(
    await centreOf(
      '[data-slot=context-menu-content] [data-action=fit-selection]'
    )
  );
  await settled();
  const fromMenu = await centred('ship');

  await lookAway();
  await click(await centreOf('[data-slot=zoom-readout]'));
  await until('!!document.querySelector("[data-slot=dropdown-menu-content]")');
  const zoomRow = await evaluate<string>(
    `document.querySelector('[data-slot=dropdown-menu-content] [data-action=fit-selection]')?.textContent ?? ''`
  );
  await click(
    await centreOf(
      '[data-slot=dropdown-menu-content] [data-action=fit-selection]'
    )
  );
  await settled();
  const fromZoom = await centred('ship');

  await lookAway();
  await evaluate(`${SESSION}.focus()`);
  await key(KEYS.K, MOD);
  await until('!!document.querySelector("[data-slot=command-input]")');
  await browser.insertText('zoom to sel');
  await Bun.sleep(150);
  const paletteRow = await evaluate<string>(
    `document.querySelector('[data-slot=command-item][data-id="view:fit-selection"]')?.textContent ?? ''`
  );
  await key(KEYS.Enter);
  await settled();
  const fromPalette = await centred('ship');
  check(
    'zoom to selection from the context menu, the zoom menu and the palette, each with its key shown',
    menuRow.text === `Zoom to selection${shortcut}` &&
      menuRow.keys === 'Shift+2' &&
      fromMenu &&
      zoomRow === `Zoom to selection${shortcut}` &&
      fromZoom &&
      paletteRow.includes('Zoom to selection') &&
      paletteRow.includes(shortcut) &&
      fromPalette,
    JSON.stringify({
      menuRow,
      fromMenu,
      zoomRow,
      fromZoom,
      paletteRow,
      fromPalette,
    })
  );

  // Under reduced motion it is there at once.
  await browser.emulateMedia({ reducedMotion: 'reduce' });
  await lookAway();
  await evaluate(`${SESSION}.focus()`);
  await key(AT, SHIFT);
  const atOnce = await inView('ship');
  await browser.emulateMedia({ reducedMotion: null });
  check('under reduced motion, zoom to selection jumps', atOnce);

  check(
    'no console errors or warnings',
    browser.errors.length === 0,
    browser.errors.slice(0, 3).join(' | ')
  );
} catch (error) {
  checks.fail();
  console.log(`FAIL the check stopped: ${String(error)}`);
} finally {
  stopWatchdog();
  await browser.close();
  server.stop();
}

console.log(`\n${checks.summary()}`);
process.exit(checks.failures() > 0 ? 1 : 0);
