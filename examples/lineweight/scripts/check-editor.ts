// Builds the gallery, serves it, and drives its editor page (the registry's
// editor shell round a sample flowchart) in headless Chrome: in each of the
// four states (Galley and Lampblack, English and Arabic) no console errors,
// axe clean, contrast, and a ring in the hand on every tab stop; then, in
// English and in Arabic, every part by pointer and by key: the tools, a
// shape armed and placed, dragged in and added by keyboard with the node
// equal in outline to its preview, undo and redo, align from the bar, the
// zoom control and its menu, the context menu on a node, an edge and empty
// canvas by right click and by Shift+F10 with focus given back, the command
// palette by Mod+K (what cannot run listed last and never run), F6 round
// the regions, the arrow keys mirrored, and the
// side columns over the canvas in a narrow editor; a group and a frame in
// the inspector and the context menu, each with its own words and the
// switch that turns one into the other; and nothing moving under
// reduced motion. Pictures of the four states go to the folder given with
// --pictures (or a temporary one).
//
//   bun scripts/check-editor.ts                      (from examples/lineweight)
//   bun scripts/check-editor.ts --pictures /some/folder
//   bun scripts/check-editor.ts --engine webkit

import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ALT,
  CTRL,
  type Driver,
  ENGINE_NAME,
  engineArgument,
  type Finger,
  type Key,
  META,
  missing,
  openBrowser,
  type Point,
  SHIFT,
  serveFolder,
} from '../../react-vite/scripts/browser.ts';
import {
  createChecks,
  startWatchdog,
} from '../../react-vite/scripts/checks.ts';
import {
  buildExample,
  WAIT_MS,
  waitInPage,
} from '../../react-vite/scripts/chrome.ts';
import { pageTouch } from '../../react-vite/scripts/events.ts';
import {
  contrastProblems,
  focus as focusIn,
  js,
  KEYS,
  KNOWN_IN_WEBKIT,
  press as pressIn,
  ringOfFocused,
  TAB_WALK,
} from './page-checks.ts';

const HERE = join(import.meta.dir, '..');
const WIDTH = 1440;
const HEIGHT = 900;
const F6: Key = { key: 'F6', code: 'F6', keyCode: 117 };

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

const pictures =
  argument('pictures') ?? mkdtempSync(join(tmpdir(), 'lineweight-editor-'));
mkdirSync(pictures, { recursive: true });

const DIST = buildExample(HERE);
const server = serveFolder(DIST);
const browser: Driver = await openBrowser(ENGINE, {
  width: WIDTH,
  height: HEIGHT,
});
const stopWatchdog = startWatchdog('lineweight editor check', async () => {
  await browser.close();
  server.stop();
});
const checks = createChecks(ENGINE, KNOWN_IN_WEBKIT);
const { check } = checks;
const until = waitInPage(e => browser.evaluate(e));
console.log(`${ENGINE_NAME[ENGINE]}: ${browser.version}`);

const AXE = await Bun.file(
  createRequire(join(HERE, 'package.json')).resolve('axe-core/axe.min.js')
).text();

const press = (key: Key, modifiers = 0): Promise<void> =>
  pressIn(browser, key, modifiers);
const focus = (selector: string): Promise<void> => focusIn(browser, selector);
const evaluate = <T>(source: string): Promise<T> => browser.evaluate<T>(source);

const NODES = '.drawsmith-diagram [data-drawsmith-kind=node]';
const MENU = '[data-slot=context-menu-content]';
const STORE = 'window.lineweightEditor.store';
const DIALOG = '[data-slot=dialog-content]';

/** The middle of what `selector` finds, in client pixels. */
function centreOf(selector: string): Promise<Point> {
  return evaluate<Point>(`(() => {
    const e = document.querySelector(${js(selector)});
    e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const r = e.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
}

/** The box a node's outline is drawn in, in client pixels. */
function nodeBox(
  id: string
): Promise<{ left: number; right: number; top: number; bottom: number }> {
  return evaluate(`(() => {
    const r = document.querySelector(${js(`${NODES}[data-drawsmith-id="${id}"] .drawsmith-shape`)}).getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
  })()`);
}

async function nodeCentre(id: string): Promise<Point> {
  const b = await nodeBox(id);
  return { x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2 };
}

/** Where a node's outline starts, in canvas units, from its transform. */
function nodeX(id: string): Promise<number> {
  return evaluate<number>(`(() => {
    const g = document.querySelector(${js(`${NODES}[data-drawsmith-id="${id}"] .drawsmith-shape`)});
    return Number(/translate\\(([-\\d.]+)/.exec(g.getAttribute('transform'))[1]);
  })()`);
}

/** A point on the longest edge's line, away from its ends and from the
 *  connection points a node near the pointer shows, in client pixels. */
function edgePoint(): Promise<Point> {
  return evaluate<Point>(`(() => {
    const paths = [...document.querySelectorAll('.drawsmith-diagram [data-drawsmith-kind=edge] path')];
    const path = paths.sort((a, b) => b.getTotalLength() - a.getTotalLength())[0];
    const p = path.getPointAtLength(path.getTotalLength() * 0.5);
    const m = path.getScreenCTM();
    return { x: p.x * m.a + p.y * m.c + m.e, y: p.x * m.b + p.y * m.d + m.f };
  })()`);
}

/** A point on the canvas with nothing drawn and nothing floating there. */
function emptyPoint(): Promise<Point> {
  return evaluate<Point>(`(() => {
    const r = document.querySelector('[data-editor-region=canvas]').getBoundingClientRect();
    for (let fy = 0.12; fy < 0.9; fy += 0.07)
      for (let fx = 0.1; fx < 0.9; fx += 0.07) {
        const x = r.left + r.width * fx, y = r.top + r.height * fy;
        const el = document.elementFromPoint(x, y);
        if (el && el.closest('.drawsmith-canvas') && !el.closest('[data-drawsmith-kind]')) {
          let clear = true;
          for (let dx = -40; dx <= 40 && clear; dx += 20)
            for (let dy = -40; dy <= 40 && clear; dy += 20) {
              const near = document.elementFromPoint(x + dx, y + dy);
              if (!near || !near.closest('.drawsmith-canvas') || near.closest('[data-drawsmith-kind]')) clear = false;
            }
          if (clear) return { x, y };
        }
      }
    throw new Error('no empty point on the canvas');
  })()`);
}

async function click(at: Point, modifiers = 0): Promise<void> {
  await browser.mouse('move', at, { modifiers });
  await browser.mouse('down', at, { clickCount: 1, modifiers });
  await browser.mouse('up', at, { clickCount: 1, modifiers });
  await Bun.sleep(60);
}

async function rightClick(at: Point): Promise<void> {
  await browser.mouse('move', at);
  await browser.mouse('down', at, { button: 'right', clickCount: 1 });
  await browser.mouse('up', at, { button: 'right', clickCount: 1 });
  await Bun.sleep(80);
}

async function drag(from: Point, to: Point): Promise<void> {
  await browser.mouse('move', from);
  await browser.mouse('down', from, { clickCount: 1 });
  for (let i = 1; i <= 12; i++) {
    const t = i / 12;
    await browser.mouse(
      'move',
      { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t },
      { pressed: true }
    );
    await Bun.sleep(16);
  }
  await browser.mouse('up', to, { clickCount: 1 });
  await Bun.sleep(80);
}

const nodeIds = (): Promise<string[]> =>
  evaluate<string[]>(
    `[...document.querySelectorAll(${js(NODES)})].map(n => n.dataset.drawsmithId)`
  );

/** The node added since `before`, once it is drawn. */
async function added(before: string[]): Promise<string | undefined> {
  await until(
    `document.querySelectorAll(${js(NODES)}).length > ${before.length}`,
    3000
  );
  const now = await nodeIds();
  return now.find(id => !before.includes(id));
}

/** The region focus is in: toolbar, rail, lists, canvas or panels. */
const regionOfFocus = (): Promise<string> =>
  evaluate<string>(
    "document.activeElement?.closest('[data-editor-region]')?.dataset.editorRegion ?? (document.activeElement?.tagName ?? 'none')"
  );

const canvasFocused = (): Promise<boolean> =>
  evaluate<boolean>(
    "document.activeElement?.classList.contains('drawsmith-diagram') ?? false"
  );

const pressed = (selector: string): Promise<string | null> =>
  evaluate<string | null>(
    `document.querySelector(${js(selector)})?.getAttribute('aria-pressed') ?? null`
  );

const disabled = (selector: string): Promise<boolean> =>
  evaluate<boolean>(
    `document.querySelector(${js(selector)})?.getAttribute('aria-disabled') === 'true'`
  );

async function load(query: string): Promise<boolean> {
  browser.errors.length = 0;
  await browser.goto(`${server.origin}/editor.html${query}`);
  const ready = await until(
    `document.readyState === 'complete' && document.querySelectorAll(${js(NODES)}).length >= 7`,
    WAIT_MS
  );
  await browser.evaluate('document.fonts.ready.then(() => true)');
  await Bun.sleep(500);
  return ready;
}

/** Closes whatever floats and gives the canvas focus with nothing
 *  selected. */
async function settle(): Promise<void> {
  for (let i = 0; i < 3; i++) {
    if (!(await exists(`${MENU}, ${DIALOG}, [data-slot=popover-content]`)))
      break;
    await press(KEYS.Escape);
    await Bun.sleep(150);
  }
  await click(await emptyPoint());
  await press(KEYS.Escape);
}

const exists = (selector: string): Promise<boolean> =>
  evaluate<boolean>(`!!document.querySelector(${js(selector)})`);

const STATES = [
  { name: 'light', query: '', rtl: false },
  { name: 'dark', query: '?theme=dark', rtl: false },
  { name: 'ar', query: '?lang=ar', rtl: true },
  { name: 'dark-ar', query: '?theme=dark&lang=ar', rtl: true },
];

const mac = await evaluate<boolean>(
  "navigator.platform.startsWith('Mac') || /Mac OS X/.test(navigator.userAgent)"
);
const MOD = mac ? META : CTRL;

try {
  for (const state of STATES) {
    console.log(`\n-- ${state.name}`);
    await browser.setScreen({
      width: WIDTH,
      height: HEIGHT,
      scale: 1,
      mobile: false,
    });
    check(
      `${state.name}: the page loads and the canvas draws the sample`,
      await load(state.query)
    );
    const root = await evaluate<{ theme: string; dir: string }>(
      "({ theme: document.documentElement.dataset.theme, dir: document.querySelector('[data-slot=editor]').dir })"
    );
    check(
      `${state.name}: the editor is in its theme and direction`,
      root.theme === (state.name.startsWith('dark') ? 'dark' : 'light') &&
        root.dir === (state.rtl ? 'rtl' : 'ltr'),
      JSON.stringify(root)
    );
    writeFileSync(
      join(pictures, `editor-${state.name}.png`),
      await browser.screenshot()
    );

    await browser.evaluate(AXE);
    const violations = await evaluate<
      { id: string; nodes: number; help: string; targets: string }[]
    >(
      "axe.run(document, { resultTypes: ['violations'] }).then(r => r.violations.map(v => ({ id: v.id, nodes: v.nodes.length, help: v.help, targets: v.nodes.slice(0, 3).map(n => n.target.join(' ')).join(' | ') })))"
    );
    check(
      `${state.name}: axe finds no violations`,
      violations.length === 0,
      violations
        .map(v => `${v.id} x${v.nodes} (${v.help}): ${v.targets}`)
        .join('; ')
    );
    const contrast = await contrastProblems(browser);
    check(
      `${state.name}: text at 4.5 to 1 (large 3 to 1), control borders at 3 to 1`,
      contrast.length === 0,
      contrast.slice(0, 6).join('; ')
    );

    // Every stop Tab reaches has a ring in the hand.
    await browser.evaluate(
      "(() => { const s = document.createElement('span'); s.tabIndex = -1; document.body.prepend(s); s.focus(); s.addEventListener('blur', () => s.remove()); })()"
    );
    const rings: string[] = [];
    const seen = new Set<string>();
    let stops = 0;
    for (let i = 0; i < 60; i++) {
      await press(KEYS.Tab, TAB_WALK[ENGINE]);
      const at = await evaluate<string>(
        "(() => { const e = document.activeElement; if (!e || e === document.body) return ''; const r = e.getBoundingClientRect(); return e.tagName + (e.id || '') + ':' + Math.round(r.left) + ',' + Math.round(r.top); })()"
      );
      if (!at || seen.has(at)) break;
      seen.add(at);
      stops++;
      const ring = await ringOfFocused(browser);
      if (!ring.inDiagram && !ring.ok) rings.push(`${ring.name} (${ring.why})`);
    }
    check(
      `${state.name}: every one of ${stops} tab stops has a hand-coloured ring at 3 to 1`,
      stops >= 6 && rings.length === 0,
      rings.slice(0, 6).join('; ')
    );
    check(
      `${state.name}: no console errors or warnings`,
      browser.errors.length === 0,
      browser.errors.slice(0, 3).join(' | ')
    );
  }

  // With no slot filled, the shell is still a whole editor.
  console.log('\n-- no slot filled');
  await browser.setScreen({
    width: WIDTH,
    height: HEIGHT,
    scale: 1,
    mobile: false,
  });
  const bareLoaded = await load('?bare');
  await browser.evaluate(AXE);
  const bareAxe = await evaluate<string[]>(
    "axe.run(document, { resultTypes: ['violations'] }).then(r => r.violations.map(v => v.id))"
  );
  const bareParts = await evaluate<{ toggles: number; columns: number }>(
    "({ toggles: document.querySelectorAll('[data-toggle=lists], [data-toggle=panels], [data-toggle=text]').length, columns: document.querySelectorAll('[data-editor-region=lists], [data-editor-region=panels]').length })"
  );
  await click(await emptyPoint());
  await press(KEYS.K, MOD);
  const barePalette = await until(
    "document.activeElement?.getAttribute('data-slot') === 'command-input'",
    3000
  );
  await press(KEYS.Escape);
  writeFileSync(join(pictures, 'editor-bare.png'), await browser.screenshot());
  check(
    'with no slot filled the shell draws the bar, the rail and the canvas, with no column or toggle, and works',
    bareLoaded &&
      bareAxe.length === 0 &&
      bareParts.toggles === 0 &&
      bareParts.columns === 0 &&
      barePalette &&
      browser.errors.length === 0,
    JSON.stringify({
      bareAxe,
      bareParts,
      barePalette,
      errors: browser.errors.slice(0, 2),
    })
  );

  // With `placeOnDoubleClick` off, a double click on empty canvas adds
  // nothing and opens nothing.
  console.log('\n-- a double click with placing off, and starting text');
  await load('?nodouble');
  {
    const before = await nodeIds();
    const spot = await emptyPoint();
    await browser.mouse('move', spot);
    for (const clickCount of [1, 2]) {
      await browser.mouse('down', spot, { clickCount });
      await browser.mouse('up', spot, { clickCount });
    }
    await Bun.sleep(400);
    check(
      'with placeOnDoubleClick off a double click on empty canvas adds nothing',
      (await nodeIds()).length === before.length &&
        !(await exists('.drawsmith-text-field'))
    );
  }
  // With `placeOnDoubleClick` 'text', a double click starts text.
  await load('?doubletext');
  {
    const before = await nodeIds();
    const spot = await emptyPoint();
    await browser.mouse('move', spot);
    for (const clickCount of [1, 2]) {
      await browser.mouse('down', spot, { clickCount });
      await browser.mouse('up', spot, { clickCount });
    }
    const opened = await until(
      "!!document.querySelector('.drawsmith-text-field')",
      3000
    );
    await browser.insertText('Started');
    await press(KEYS.Enter);
    const id = await added(before);
    check(
      "with placeOnDoubleClick 'text' a double click on empty canvas starts a text element",
      opened &&
        (await evaluate<string | undefined>(
          `${STORE}.getState().doc.nodes.find(n => n.id === ${js(id ?? '')})?.shape`
        )) === 'text'
    );
  }

  // Safari does not focus a button on a click. Made so here in both
  // engines, by keeping every press from focusing a button: a dialog or
  // menu opened by a press, and closed by a press or by Escape, still
  // leaves focus where keys reach the editor, never on the page itself.
  console.log('\n-- buttons that take no focus on a press');
  await load('');
  await evaluate(
    "document.addEventListener('mousedown', e => { if (e.target.closest('button, [role=radio], [role=menuitem], [role=option]')) e.preventDefault(); }, true)"
  );
  const lost: string[] = [];
  for (const [name, opener, closer] of [
    ['export', '[data-action=export]', `${DIALOG} [data-slot=dialog-close]`],
    ['import', '[data-action=import]', `${DIALOG} [data-slot=dialog-close]`],
    ['the command palette', '[data-action=commands]', ''],
    ['more shapes', '[data-action=more-shapes]', ''],
    ['the zoom menu', '[data-slot=zoom-readout]', ''],
  ] as const) {
    for (const how of ['press', 'Escape'] as const) {
      await evaluate('document.activeElement?.blur()');
      await click(await centreOf(opener));
      const opened = await until(
        "!!document.querySelector('[data-slot=dialog-content], [data-slot=popover-content], [data-slot=dropdown-menu-content]')",
        3000
      );
      if (how === 'Escape' || !closer) await press(KEYS.Escape);
      else await click(await centreOf(closer));
      await until(
        "!document.querySelector('[data-slot=dialog-content], [data-slot=popover-content], [data-slot=dropdown-menu-content]')",
        3000
      );
      await Bun.sleep(300);
      const at = await evaluate<string>(
        "(() => { const e = document.activeElement; return !e || e === document.body ? 'nowhere' : e.closest('[data-slot=editor]') ? 'editor' : 'elsewhere'; })()"
      );
      if (!opened || at !== 'editor')
        lost.push(`${name} by ${how}: opened ${opened}, focus ${at}`);
      if (!closer) break;
    }
  }
  check(
    'with buttons that take no focus on a press, every dialog, popover and menu closed by a press or Escape leaves focus in the editor',
    lost.length === 0,
    lost.join('; ')
  );

  for (const state of [STATES[0], STATES[3]] as const) {
    if (!state) continue;
    const tag = state.name;
    const next = state.rtl ? KEYS.ArrowLeft : KEYS.ArrowRight;
    const back = state.rtl ? KEYS.ArrowRight : KEYS.ArrowLeft;
    console.log(`\n-- driven, ${tag}`);
    await load(state.query);

    // The tools, by pointer.
    await click(await centreOf('[data-tool=connect]'));
    const connectOn = await pressed('[data-tool=connect]');
    await click(await centreOf('[data-tool=select]'));
    check(
      `${tag}: a tool is chosen by pointer and shown pressed`,
      connectOn === 'true' && (await pressed('[data-tool=select]')) === 'true',
      `connect ${connectOn}`
    );

    // The tools, by key: one tab stop, Up and Down through the rail.
    await focus('[data-tool=select]');
    for (let i = 0; i < 20; i++) {
      if (
        await evaluate<boolean>(
          "document.activeElement?.dataset.tool === 'connect'"
        )
      )
        break;
      await press(KEYS.ArrowDown);
    }
    await press(KEYS.Enter);
    const connectByKey = await pressed('[data-tool=connect]');
    await press(KEYS.ArrowDown);
    await press(KEYS.Space);
    const manyByKey = await pressed('[data-tool=connectMany]');
    await focus('[data-tool=select]');
    await press(KEYS.Enter);
    check(
      `${tag}: each tool is chosen by key in the rail`,
      connectByKey === 'true' &&
        manyByKey === 'true' &&
        (await pressed('[data-tool=select]')) === 'true',
      `connect ${connectByKey}, many ${manyByKey}`
    );

    // Arm a shape, place it, and the node is its preview.
    let before = await nodeIds();
    await click(await centreOf('[role=toolbar] [data-shape=rect]'));
    const armed = await pressed('[role=toolbar] [data-shape=rect]');
    await click(await emptyPoint());
    const placed = await added(before);
    const outline = await evaluate<{ preview: string; node: string }>(`({
      preview: document.querySelector('[role=toolbar] [data-shape=rect] [data-slot=shape-preview] path')?.getAttribute('d'),
      node: document.querySelector(${js(`${NODES}[data-drawsmith-id="${placed}"] .drawsmith-shape path`)})?.getAttribute('d'),
    })`);
    check(
      `${tag}: a shape is armed (shown pressed), placed by a click, and the node is its preview in outline`,
      armed === 'true' &&
        placed !== undefined &&
        outline.preview === outline.node &&
        (await pressed('[role=toolbar] [data-shape=rect]')) === 'false',
      `armed ${armed}, placed ${placed}, ${outline.preview} / ${outline.node}`
    );

    // Escape lets go of an armed shape.
    await click(await centreOf('[role=toolbar] [data-shape=round]'));
    const roundArmed = await pressed('[role=toolbar] [data-shape=round]');
    await press(KEYS.Escape);
    check(
      `${tag}: Escape lets go of an armed shape`,
      roundArmed === 'true' &&
        (await pressed('[role=toolbar] [data-shape=round]')) === 'false',
      `armed ${roundArmed}, focus ${await regionOfFocus()}`
    );

    // The pan and text tools in the rail, by pointer and by key, each
    // with its key in its tooltip and as aria-keyshortcuts.
    const keysOf = await evaluate<Record<string, string | null>>(`(() => {
      const of = s => document.querySelector(s)?.getAttribute('aria-keyshortcuts') ?? null;
      return {
        select: of('[data-tool=select]'),
        pan: of('[data-tool=pan]'),
        text: of('[data-tool=text]'),
        connect: of('[data-tool=connect]'),
        rect: of('[role=toolbar] [data-shape=rect]'),
        ellipse: of('[role=toolbar] [data-shape=ellipse]'),
        diamond: of('[role=toolbar] [data-shape=diamond]'),
      };
    })()`);
    check(
      `${tag}: the rail's tools and shapes carry their keys`,
      keysOf.select === 'V' &&
        keysOf.pan === 'H' &&
        keysOf.text === 'T' &&
        keysOf.connect === 'L' &&
        keysOf.rect === 'R' &&
        keysOf.ellipse === 'O' &&
        keysOf.diamond === 'D',
      JSON.stringify(keysOf)
    );
    // The pointer comes in from off the rail, a few steps at a time, so
    // each engine sees it enter the button.
    const textTool = await centreOf('[data-tool=text]');
    for (const dx of [160, 80, 20, 0]) {
      await browser.mouse('move', {
        x: textTool.x + (state.rtl ? -dx : dx),
        y: textTool.y,
      });
      await Bun.sleep(40);
    }
    const tip = await until(
      "!!document.querySelector('[data-slot=tooltip-content] [data-slot=kbd]')",
      3000
    );
    const tipText = await evaluate<string>(
      "document.querySelector('[data-slot=tooltip-content]')?.textContent ?? ''"
    );
    writeFileSync(
      join(pictures, `editor-text-tool-${tag}.png`),
      await browser.screenshot()
    );
    check(
      `${tag}: the text tool's tooltip names it and its key`,
      tip &&
        tipText.includes(state.rtl ? 'نص' : 'Text') &&
        tipText.includes('T'),
      tipText
    );
    await click(await centreOf('[data-tool=pan]'));
    const panOn = await pressed('[data-tool=pan]');
    await press(KEYS.Escape);
    await click(await centreOf('[data-tool=text]'));
    const textOn = await pressed('[data-tool=text]');
    before = await nodeIds();
    await click(await emptyPoint());
    const opened = await until(
      "!!document.querySelector('.drawsmith-text-field')",
      3000
    );
    await browser.insertText(state.rtl ? 'عنوان' : 'Title');
    await press(KEYS.Escape);
    const textNode = await added(before);
    const textShape = await evaluate<string | undefined>(
      `${STORE}.getState().doc.nodes.find(n => n.id === ${js(textNode ?? '')})?.shape`
    );
    check(
      `${tag}: the pan and text tools are chosen by pointer, and the text tool places text with its field open`,
      panOn === 'true' &&
        textOn === 'true' &&
        opened &&
        textShape === 'text' &&
        (await pressed('[data-tool=select]')) === 'true',
      `pan ${panOn}, text ${textOn}, opened ${opened}, ${textShape}`
    );
    await settle();
    await press({ key: 't', code: 'KeyT', keyCode: 84 });
    const textByKey = await pressed('[data-tool=text]');
    await press({ key: 'h', code: 'KeyH', keyCode: 72 });
    const panByKey = await pressed('[data-tool=pan]');
    await press({ key: 'v', code: 'KeyV', keyCode: 86 });
    check(
      `${tag}: T, H and V on the canvas choose the text, pan and select tools`,
      textByKey === 'true' &&
        panByKey === 'true' &&
        (await pressed('[data-tool=select]')) === 'true',
      `text ${textByKey}, pan ${panByKey}`
    );

    // A double click on empty canvas places the shape last added, here
    // the text element just placed with the text tool, with its field
    // open, as one undo step.
    await settle();
    before = await nodeIds();
    const undoBefore = await evaluate<number>(
      `${STORE}.getState().history.undo.length`
    );
    const spot = await emptyPoint();
    await browser.mouse('move', spot);
    for (const clickCount of [1, 2]) {
      await browser.mouse('down', spot, { clickCount });
      await browser.mouse('up', spot, { clickCount });
    }
    const doubleOpened = await until(
      "!!document.querySelector('.drawsmith-text-field')",
      3000
    );
    await browser.insertText(state.rtl ? 'التالي' : 'Next');
    await press(KEYS.Enter);
    const doubled = await added(before);
    const doubledNode = await evaluate<{ shape?: string; label?: string }>(
      `${STORE}.getState().doc.nodes.find(n => n.id === ${js(doubled ?? '')}) ?? {}`
    );
    check(
      `${tag}: a double click on empty canvas places the last shape, text after the text tool, with its field open, as one step`,
      doubleOpened &&
        doubledNode.shape === 'text' &&
        doubledNode.label === (state.rtl ? 'التالي' : 'Next') &&
        (await evaluate<number>(`${STORE}.getState().history.undo.length`)) ===
          undoBefore + 1,
      JSON.stringify(doubledNode)
    );
    writeFileSync(
      join(pictures, `editor-double-click-${tag}.png`),
      await browser.screenshot()
    );
    await settle();

    // The text tool dragged in from the rail, as the shapes are: a text
    // element where it is let go, with its field open; left empty it goes
    // again with no step; the drag does not arm the tool.
    before = await nodeIds();
    const stepsDrag = await evaluate<number>(
      `${STORE}.getState().history.undo.length`
    );
    await drag(await centreOf('[data-tool=text]'), await emptyPoint());
    const dragField = await until(
      "!!document.querySelector('.drawsmith-text-field')",
      3000
    );
    await press(KEYS.Escape);
    await until(
      `document.querySelectorAll(${js(NODES)}).length === ${before.length}`,
      3000
    );
    const emptyGone =
      (await nodeIds()).length === before.length &&
      (await evaluate<number>(`${STORE}.getState().history.undo.length`)) ===
        stepsDrag;
    await drag(await centreOf('[data-tool=text]'), await emptyPoint());
    await until("!!document.querySelector('.drawsmith-text-field')", 3000);
    await browser.insertText(state.rtl ? 'ملاحظة' : 'Note');
    await press(KEYS.Enter);
    const dropped = await added(before);
    const droppedNode = await evaluate<{ shape?: string; label?: string }>(
      `${STORE}.getState().doc.nodes.find(n => n.id === ${js(dropped ?? '')}) ?? {}`
    );
    check(
      `${tag}: the text tool dragged in from the rail places text with its field open, an empty one going again with no step`,
      dragField &&
        emptyGone &&
        droppedNode.shape === 'text' &&
        droppedNode.label === (state.rtl ? 'ملاحظة' : 'Note') &&
        (await evaluate<number>(`${STORE}.getState().history.undo.length`)) ===
          stepsDrag + 1 &&
        (await pressed('[data-tool=text]')) === 'false',
      JSON.stringify({ dragField, emptyGone, droppedNode })
    );
    await settle();
    await click(await centreOf('[data-tool=text]'));
    check(
      `${tag}: a click on the text tool still arms it`,
      (await pressed('[data-tool=text]')) === 'true'
    );
    await press(KEYS.Escape);
    await settle();

    // Dragged in.
    before = await nodeIds();
    await drag(
      await centreOf('[role=toolbar] [data-shape=diamond]'),
      await emptyPoint()
    );
    const dragged = await added(before);
    check(
      `${tag}: a shape dragged in from the rail is placed where it is let go`,
      dragged !== undefined &&
        (await exists(
          `${NODES}[data-drawsmith-id="${dragged}"] [data-drawsmith-shape=diamond]`
        )),
      `added ${dragged}`
    );

    // Added by keyboard, in the middle of the view, with the canvas
    // focused so typing names it.
    before = await nodeIds();
    await focus('[role=toolbar] [data-shape=ellipse]');
    await press(KEYS.Enter);
    const keyed = await added(before);
    check(
      `${tag}: Enter on a shape adds one and gives the canvas focus`,
      keyed !== undefined && (await canvasFocused()),
      `added ${keyed}, focus ${await regionOfFocus()}`
    );

    // Every shape, from the popover, searched and added by keyboard.
    before = await nodeIds();
    await focus('[data-action=more-shapes]');
    await press(KEYS.Enter);
    const popover = await until(
      "document.activeElement?.dataset.slot === 'shape-search'",
      3000
    );
    const listed = await evaluate<number>(
      "document.querySelectorAll('[data-slot=popover-content] [role=option]').length"
    );
    await browser.insertText('cloud');
    await until(
      "document.querySelectorAll('[data-slot=popover-content] [role=option]').length === 1",
      3000
    );
    await press(KEYS.Enter);
    const cloud = await added(before);
    await until("!document.querySelector('[data-slot=popover-content]')", 3000);
    check(
      `${tag}: More shapes lists every shape, finds one by name and adds it by Enter`,
      popover &&
        listed > 40 &&
        cloud !== undefined &&
        (await exists(
          `${NODES}[data-drawsmith-id="${cloud}"] [data-drawsmith-shape=cloud]`
        )) &&
        !(await exists('[data-slot=popover-content]')),
      `open ${popover}, listed ${listed}, added ${cloud}`
    );
    await focus('[data-action=more-shapes]');
    await press(KEYS.Enter);
    await until(
      "document.activeElement?.dataset.slot === 'shape-search'",
      3000
    );
    await press(KEYS.Escape);
    await until("!document.querySelector('[data-slot=popover-content]')", 3000);
    check(
      `${tag}: Escape closes More shapes and gives focus back to its button`,
      await until(
        "document.activeElement?.dataset.action === 'more-shapes'",
        2000
      )
    );

    // Undo and redo, from the bar.
    const count = (await nodeIds()).length;
    await click(await centreOf('[data-action=undo]'));
    const afterUndo = (await nodeIds()).length;
    await click(await centreOf('[data-action=redo]'));
    await until(
      `document.querySelectorAll(${js(NODES)}).length === ${count}`,
      2000
    );
    check(
      `${tag}: undo and redo from the bar take a step back and forward`,
      afterUndo === count - 1 && (await nodeIds()).length === count,
      `${count} > ${afterUndo} > ${(await nodeIds()).length}`
    );

    // Align two nodes from the bar: disabled with one, enabled with two.
    await settle();
    await click(await nodeCentre('cart'));
    const alignOne = await disabled('[data-command=align-left]');
    await click(await nodeCentre('release'), SHIFT);
    const alignTwo = await disabled('[data-command=align-left]');
    await click(await centreOf('[data-command=align-left]'));
    await Bun.sleep(300);
    const [cartX, releaseX] = [await nodeX('cart'), await nodeX('release')];
    check(
      `${tag}: align is disabled for one node, enabled for two, and lines them up from the bar`,
      alignOne && !alignTwo && cartX === releaseX,
      `one ${alignOne}, two ${alignTwo}, x ${cartX} / ${releaseX}`
    );
    await click(await centreOf('[data-action=undo]'));

    // The zoom control: in, the menu, a preset, and the menu by key.
    const readout = '[data-slot=zoom-readout]';
    const zoomBefore = await evaluate<string>(
      `document.querySelector(${js(readout)}).textContent`
    );
    await click(
      await centreOf('[data-slot=zoom-control] button:nth-of-type(3)')
    );
    const zoomIn = await evaluate<string>(
      `document.querySelector(${js(readout)}).textContent`
    );
    await click(await centreOf(readout));
    await until(
      '!!document.querySelector("[data-slot=dropdown-menu-content]")',
      3000
    );
    await click(
      await centreOf('[data-slot=dropdown-menu-radio-item]:nth-of-type(3)')
    );
    await until(
      '!document.querySelector("[data-slot=dropdown-menu-content]")',
      3000
    );
    await until(
      `/100/.test(document.querySelector(${js(readout)}).textContent)`,
      2000
    );
    const zoomActual = await evaluate<string>(
      `document.querySelector(${js(readout)}).textContent`
    );
    await focus(readout);
    await press(KEYS.Enter);
    const zoomMenu = await until(
      "!!document.activeElement?.closest('[data-slot=dropdown-menu-content]')",
      3000
    );
    await press(KEYS.Escape);
    check(
      `${tag}: the zoom control zooms in, sets a zoom from its menu, and its menu opens by key and gives focus back`,
      zoomIn !== zoomBefore &&
        /100/.test(zoomActual) &&
        zoomMenu &&
        (await until(
          "document.activeElement?.dataset.slot === 'zoom-readout'",
          2000
        )),
      `${zoomBefore} > ${zoomIn} > ${zoomActual}, menu ${zoomMenu}`
    );
    // Panning does not touch the zoom control.
    const changes = await evaluate<number>(`(() => {
      window.__zoomChanges = 0;
      const ob = new MutationObserver(m => { window.__zoomChanges += m.length; });
      ob.observe(document.querySelector('[data-slot=zoom-readout]'), { subtree: true, childList: true, characterData: true });
      window.__zoomObserver = ob;
      return 0;
    })()`);
    const at = await emptyPoint();
    for (let i = 0; i < 10; i++) await browser.wheel(at, 0, 30);
    await Bun.sleep(300);
    const panned = await evaluate<number>(
      '(() => { window.__zoomObserver.disconnect(); return window.__zoomChanges; })()'
    );
    // Fit again, so what follows finds the sample where it was.
    await click(
      await centreOf('[data-slot=zoom-control] button:nth-of-type(4)')
    );
    await Bun.sleep(300);
    check(
      `${tag}: panning leaves the zoom control alone`,
      changes === 0 && panned === 0,
      `${panned} changes`
    );

    // The context menu, by right click and by Shift+F10, on a node, an
    // edge and empty canvas, with focus given back to the canvas.
    await settle();
    const subjects: string[] = [];
    for (const [what, where] of [
      ['node', () => nodeCentre('checkout')],
      ['edge', edgePoint],
      ['canvas', emptyPoint],
    ] as const) {
      await rightClick(await where());
      const open = await until(`!!document.querySelector(${js(MENU)})`, 3000);
      const subject = await evaluate<string>(
        `document.querySelector(${js(MENU)})?.dataset.subject ?? ''`
      );
      const inside = await until(
        `!!document.activeElement?.closest(${js(MENU)})`,
        2000
      );
      if (what === 'node') {
        await press(KEYS.ArrowDown);
        await picture(`editor-${tag}-menu`);
      }
      await press(KEYS.Escape);
      await until(`!document.querySelector(${js(MENU)})`, 3000);
      const back = await until(
        "document.activeElement?.classList.contains('drawsmith-diagram')",
        2000
      );
      check(
        `${tag}: a right click on ${what} opens its menu, focus inside, Escape gives it back to the canvas`,
        open && subject === (what === 'node' ? 'many' : what) && inside && back,
        `open ${open}, subject ${subject}, inside ${inside}, back ${back}`
      );
      subjects.push(subject);
    }
    for (const [what, select] of [
      ['node', async () => click(await nodeCentre('checkout'))],
      ['edge', async () => click(await edgePoint())],
      ['canvas', async () => settle()],
    ] as const) {
      await select();
      await press(KEYS.F10, SHIFT);
      const open = await until(`!!document.querySelector(${js(MENU)})`, 3000);
      const placed = await evaluate<{
        subject: string;
        left: number;
        right: number;
      }>(`(() => {
        const m = document.querySelector(${js(MENU)});
        const r = m.getBoundingClientRect();
        return { subject: m.dataset.subject, left: r.left, right: r.right };
      })()`);
      let beside = true;
      if (what === 'node') {
        const box = await nodeBox('checkout');
        beside = state.rtl
          ? placed.right <= box.left + 1
          : placed.left >= box.right - 1;
        // Shift and Alt pressed alone while it is open leave it open.
        await press({ key: 'Shift', code: 'ShiftLeft', keyCode: 16 }, SHIFT);
        await press({ key: 'Alt', code: 'AltLeft', keyCode: 18 }, ALT);
        await Bun.sleep(300);
        beside &&= await exists(MENU);
      }
      await press(KEYS.Escape);
      await until(`!document.querySelector(${js(MENU)})`, 3000);
      const back = await until(
        "document.activeElement?.classList.contains('drawsmith-diagram')",
        2000
      );
      check(
        `${tag}: Shift+F10 with ${what} ${what === 'canvas' ? 'in view' : 'selected'} opens its menu${what === 'node' ? ' beside it, open through Shift and Alt pressed alone' : ''}, and Escape gives focus back`,
        open &&
          placed.subject === (what === 'node' ? 'many' : what) &&
          beside &&
          back,
        `open ${open}, ${JSON.stringify(placed)}, back ${back}`
      );
    }

    // Colour from the menu's submenu of pigments.
    await settle();
    await rightClick(await nodeCentre('cart'));
    await until(`!!document.querySelector(${js(MENU)})`, 3000);
    await click(await centreOf('[data-action=colour]'));
    await until(
      '!!document.querySelector("[data-slot=context-menu-sub-content]")',
      3000
    );
    const subSide = await evaluate<string>(
      'document.querySelector("[data-slot=context-menu-sub-content]").dataset.side'
    );
    await click(await centreOf('[data-pigment=rose]'));
    await until(`!document.querySelector(${js(MENU)})`, 3000);
    const stroke = await evaluate<string>(
      `document.querySelector(${js(`${NODES}[data-drawsmith-id="cart"] .drawsmith-shape path`)}).getAttribute('stroke')`
    );
    check(
      `${tag}: the colour submenu opens ${state.rtl ? 'left' : 'right'} and colours the node in the pigment`,
      stroke === 'var(--drawsmith-rose)' &&
        subSide === (state.rtl ? 'left' : 'right'),
      `stroke ${stroke}, side ${subSide}`
    );
    await click(await centreOf('[data-action=undo]'));

    // The command palette by Mod+K: a command found and run.
    await settle();
    await click(await nodeCentre('cart'));
    await click(await nodeCentre('release'), SHIFT);
    await press(KEYS.K, MOD);
    const paletteOpen = await until(
      "document.activeElement?.getAttribute('data-slot') === 'command-input'",
      3000
    );
    const query = state.rtl ? 'محاذاة' : 'align';
    await browser.insertText(query);
    const found = await until(
      `(() => { const i = document.querySelector('[data-slot=command-item][data-selected=true]'); return !!i && i.textContent.toLowerCase().includes(${js(query)}) && !!i.querySelector('mark'); })()`,
      3000
    );
    await picture(`editor-${tag}-palette`);
    await press(KEYS.Enter);
    await until(`!document.querySelector(${js(DIALOG)})`, 3000);
    await Bun.sleep(300);
    const lined = (await nodeX('cart')) === (await nodeX('release'));
    check(
      `${tag}: the palette opens by ${mac ? 'Cmd' : 'Ctrl'}+K, finds a command with its letters marked, runs it, and gives focus back`,
      paletteOpen && found && lined && (await canvasFocused()),
      `open ${paletteOpen}, found ${found}, ran ${lined}, focus ${await regionOfFocus()}`
    );
    await click(await centreOf('[data-action=undo]'));
    await click(await centreOf('[data-action=commands]'));
    await until(
      "document.activeElement?.getAttribute('data-slot') === 'command-input'",
      3000
    );
    await press(KEYS.Escape);
    await until(`!document.querySelector(${js(DIALOG)})`, 3000);
    check(
      `${tag}: the palette opened from its button closes by Escape back to it`,
      await until("document.activeElement?.dataset.action === 'commands'", 2000)
    );

    // With nothing selected, what cannot run now is listed after what can
    // in each group, and choosing it does nothing.
    await settle();
    await press(KEYS.K, MOD);
    await until(
      "document.activeElement?.getAttribute('data-slot') === 'command-input'",
      3000
    );
    const order = await evaluate<{
      groups: number;
      mixed: number;
      out: string;
    }>(
      `(() => {
        let mixed = 0, out = '';
        const groups = [...document.querySelectorAll('[data-slot=command-group]')];
        for (const g of groups) {
          const off = [...g.querySelectorAll('[data-slot=command-item]')].map(i => i.getAttribute('data-disabled') === 'true');
          if (off.includes(true) && off.includes(false)) mixed++;
          const first = off.indexOf(true);
          if (first >= 0 && off.slice(first).includes(false)) out += (g.querySelector('[cmdk-group-heading]')?.textContent ?? '?') + ' ';
        }
        return { groups: groups.length, mixed, out };
      })()`
    );
    // Every move of the selection by key is listed, with its keys.
    const walks = await evaluate<string[]>(
      `['selectNext', 'selectPrevious', 'extendNext', 'extendPrevious', 'selectLeft', 'selectRight', 'selectUp', 'selectDown', 'selectInside', 'selectOutside', 'followEdge'].filter(a => !document.querySelector('[data-slot=command-item][data-id="action:' + a + '"] [data-slot=command-shortcut]'))`
    );
    const deleteLabel = await evaluate<string>(
      "(() => { const i = document.querySelector('[data-slot=command-item][data-id=\"command:deleteElements\"]'); return i ? i.textContent.replace(i.querySelector('[data-slot=command-shortcut]')?.textContent ?? '', '') : ''; })()"
    );
    const versionBefore = await evaluate<number>(`${STORE}.getState().version`);
    await click(
      await centreOf(
        '[data-slot=command-item][data-id="command:deleteElements"]'
      )
    );
    const openAfterPress = await exists(DIALOG);
    await focus('[data-slot=command-input]');
    await browser.insertText(deleteLabel);
    await Bun.sleep(150);
    const onlyOff = await evaluate<boolean>(
      "(items => items.length > 0 && items.every(i => i.getAttribute('data-disabled') === 'true'))([...document.querySelectorAll('[data-slot=command-item]')])"
    );
    await press(KEYS.Enter);
    await Bun.sleep(300);
    const stillOpen = await exists(DIALOG);
    const versionAfter = await evaluate<number>(`${STORE}.getState().version`);
    await press(KEYS.Escape);
    await until(`!document.querySelector(${js(DIALOG)})`, 3000);
    check(
      `${tag}: the palette lists each move of the selection with its keys, and what cannot run last in each group, where a press or Enter on it runs nothing`,
      walks.length === 0 &&
        order.groups > 3 &&
        order.mixed > 0 &&
        order.out === '' &&
        deleteLabel !== '' &&
        openAfterPress &&
        onlyOff &&
        stillOpen &&
        versionAfter === versionBefore,
      JSON.stringify({
        ...order,
        deleteLabel,
        openAfterPress,
        onlyOff,
        stillOpen,
      })
    );

    // F6 round the regions, and Shift+F6 back.
    await settle();
    const round: string[] = [];
    for (let i = 0; i < 5; i++) {
      await press(F6);
      round.push(await regionOfFocus());
    }
    await press(F6, SHIFT);
    const backOne = await regionOfFocus();
    check(
      `${tag}: F6 goes round the regions and Shift+F6 goes back`,
      round.join() === 'panels,toolbar,rail,lists,canvas' &&
        backOne === 'lists',
      `${round.join(' > ')}, back ${backOne}`
    );

    // The arrow keys follow the page's direction in the bars.
    for (const [name, first, second] of [
      ['document bar', '[data-action=undo]', 'redo'],
      [
        'zoom control',
        '[data-slot=zoom-control] button:nth-of-type(1)',
        'zoom-readout',
      ],
    ] as const) {
      await focus(first);
      await press(back);
      const wrong = await evaluate<string>(
        "document.activeElement?.dataset.action ?? document.activeElement?.dataset.slot ?? ''"
      );
      await focus(first);
      await press(next);
      const right = await evaluate<string>(
        "document.activeElement?.dataset.action ?? document.activeElement?.dataset.slot ?? ''"
      );
      check(
        `${tag}: in the ${name}, ${next.key} moves on as read and ${back.key} does not`,
        right === second && wrong !== second,
        `next ${right}, back ${wrong}`
      );
    }

    // The text view switch.
    await click(await centreOf('[data-toggle=text]'));
    const text = await evaluate<string>(
      "document.querySelector('[data-editor-region=canvas] pre')?.textContent ?? ''"
    );
    await click(await centreOf('[data-toggle=text]'));
    check(
      `${tag}: the text switch shows the diagram as Mermaid and back`,
      text.startsWith('flowchart') &&
        !(await exists('[data-editor-region=canvas] pre')),
      text.split('\n')[0]
    );

    // A narrow editor opens its side columns over the canvas.
    await browser.setScreen({
      width: 640,
      height: 800,
      scale: 1,
      mobile: false,
    });
    const narrow = await until(
      '!!document.querySelector("[data-slot=editor-frame][data-narrow]")',
      3000
    );
    const hiddenAtFirst = await evaluate<boolean>(
      "document.querySelector('[data-editor-region=lists]').hidden && document.querySelector('[data-editor-region=panels]').hidden"
    );
    await click(await centreOf('[data-toggle=panels]'));
    const over = await evaluate<{
      shown: boolean;
      position: string;
      overlaps: boolean;
    }>(`(() => {
      const p = document.querySelector('[data-editor-region=panels]');
      const c = document.querySelector('[data-editor-region=canvas]').getBoundingClientRect();
      const r = p.getBoundingClientRect();
      return { shown: !p.hidden, position: getComputedStyle(p).position, overlaps: r.left < c.right && r.right > c.left };
    })()`);
    await picture(`editor-${tag}-narrow`);
    await press(KEYS.Escape);
    const closedByEscape = await evaluate<boolean>(
      "document.querySelector('[data-editor-region=panels]').hidden"
    );
    const focusAfter = await canvasFocused();
    await click(await centreOf('[data-toggle=lists]'));
    const listsOpen = await evaluate<boolean>(
      "!document.querySelector('[data-editor-region=lists]').hidden"
    );
    const canvasBox = await evaluate<Point>(`(() => {
      const c = document.querySelector('[data-editor-region=canvas]').getBoundingClientRect();
      return { x: ${state.rtl ? 'c.left + 40' : 'c.right - 40'}, y: c.top + c.height * 0.3 };
    })()`);
    await click(canvasBox);
    const closedByPress = await evaluate<boolean>(
      "document.querySelector('[data-editor-region=lists]').hidden"
    );
    check(
      `${tag}: in a narrow editor the columns are hidden, open over the canvas, and close on Escape and on a press on the canvas`,
      narrow &&
        hiddenAtFirst &&
        over.shown &&
        over.position === 'absolute' &&
        over.overlaps &&
        closedByEscape &&
        focusAfter &&
        listsOpen &&
        closedByPress,
      JSON.stringify({
        narrow,
        hiddenAtFirst,
        over,
        closedByEscape,
        focusAfter,
        listsOpen,
        closedByPress,
      })
    );
    await browser.setScreen({
      width: WIDTH,
      height: HEIGHT,
      scale: 1,
      mobile: false,
    });
    await Bun.sleep(200);
    check(
      `${tag}: no console errors or warnings while driven`,
      browser.errors.length === 0,
      browser.errors.slice(0, 3).join(' | ')
    );
  }

  // A group and a frame in the inspector and the context menu: each with
  // its own words, the field that names it (a group's name, a frame's
  // title), and the choice of Group or Frame that turns one into the
  // other as one undo step and says so in the status region; in English
  // and Arabic, light and dark, axe clean.
  for (const state of [STATES[0], STATES[1], STATES[2]] as const) {
    if (!state) continue;
    const tag = state.name;
    const ar = state.rtl;
    console.log(`\n-- groups and frames, ${tag}`);
    await load(state.query);
    await evaluate(
      `${STORE}.select(['storefront', 'paid']); window.lineweightEditor.session().perform({ type: 'command', name: 'group' })`
    );
    await until(
      `${STORE}.getState().doc.groups.some(g => g.frame === false) && !!document.querySelector('[data-section=frame][data-kind=group]')`,
      3000
    );
    const made = await evaluate<string>(
      `${STORE}.getState().doc.groups.find(g => g.frame === false).id`
    );
    const read = () =>
      evaluate<{
        line: string;
        fields: string[];
        nameLabel: string;
        titleLabel: string;
        toggle: string;
        pressed: string | null;
        notes: string[];
        kind: string;
      }>(`(() => {
        const q = s => document.querySelector(s);
        const label = s => q(s)?.closest('[data-slot=inspector-field]')?.querySelector('label')?.textContent ?? '';
        return {
          line: q('[data-slot=inspector-heading] p')?.textContent ?? '',
          fields: [...document.querySelectorAll('[data-slot=inspector] [data-field]')].map(e => e.dataset.field),
          nameLabel: label('[data-slot=inspector] [data-field=name]'),
          titleLabel: label('[data-slot=inspector] [data-field=label]'),
          toggle: q('[data-slot=inspector] [data-field=frame] > span')?.textContent ?? '',
          pressed: q('[data-slot=inspector] [data-field=frame] [data-state=on]')?.dataset.value ?? null,
          notes: [...document.querySelectorAll('[data-slot=inspector] [data-field=frame] [data-value]')].map(e => e.dataset.value + ':' + e.textContent),
          kind: q('[data-section=frame]')?.dataset.kind ?? '',
        };
      })()`);
    const g1 = await read();
    check(
      `${tag}: a group's inspector names it a group, with a name field and Group chosen of Group or Frame, each with its note`,
      g1.line === (ar ? 'مجموعة' : 'Group') &&
        g1.nameLabel === (ar ? 'الاسم' : 'Name') &&
        !g1.fields.includes('label') &&
        g1.toggle === (ar ? 'مجموعة أو إطار' : 'Group or frame') &&
        g1.pressed === 'group' &&
        g1.notes.join('|') ===
          (ar
            ? 'group:المجموعةغير مرسومة؛ تتحرك عناصرها وتُحدَّد معًا.|frame:الإطارمرسوم بحدّ وتعبئة وعنوان.'
            : 'group:GroupNot drawn; its members move and select as one.|frame:FrameDrawn, with a border, a fill and a title.') &&
        g1.kind === 'group',
      JSON.stringify(g1)
    );
    await picture(`inspector-group-${tag}`);
    // Naming it does not draw it.
    await focus('[data-slot=inspector] input[data-field=name]');
    await browser.insertText(ar ? 'الطلب' : 'Order');
    await press(KEYS.Enter);
    await Bun.sleep(150);
    const named = await evaluate<{
      name?: string;
      label?: string;
      frame?: boolean;
    }>(`${STORE}.getState().doc.groups.find(g => g.id === ${js(made)})`);
    check(
      `${tag}: a name typed for a group is its name, never a drawn title`,
      named.name === (ar ? 'الطلب' : 'Order') &&
        named.label === undefined &&
        named.frame === false &&
        !(await exists(
          `.drawsmith-diagram [data-drawsmith-kind=group][data-drawsmith-id=${js(made)}]`
        )),
      JSON.stringify(named)
    );
    const steps = await evaluate<number>(
      `${STORE}.getState().history.undo.length`
    );
    await click(
      await centreOf(
        '[data-slot=inspector] [data-field=frame] [data-value=frame]'
      )
    );
    await until(
      `!!document.querySelector('[data-section=frame][data-kind=frame]')`,
      3000
    );
    const f1 = await read();
    const saidFrame = await evaluate<string>(
      'window.lineweightEditor.session().getAnnouncement()'
    );
    const after = await evaluate<{ frame?: boolean; steps: number }>(`(() => {
      const s = ${STORE}.getState();
      const g = s.doc.groups.find(g => g.id === ${js(made)});
      return { frame: g.frame, steps: s.history.undo.length };
    })()`);
    check(
      `${tag}: the switch draws it as a frame as one undo step, and the inspector shows a frame's title`,
      after.frame === undefined &&
        after.steps === steps + 1 &&
        f1.line === (ar ? 'إطار' : 'Frame') &&
        f1.titleLabel === (ar ? 'العنوان' : 'Title') &&
        !f1.fields.includes('name') &&
        !f1.fields.includes('shape') &&
        f1.pressed === 'frame' &&
        f1.fields.includes('collapsed'),
      JSON.stringify({ f1, after })
    );
    check(
      `${tag}: and the status region says it is now a frame`,
      saidFrame === (ar ? 'صارت إطارًا' : 'Now a frame'),
      saidFrame
    );
    await picture(`inspector-frame-${tag}`);
    await browser.evaluate(AXE);
    const violations = await evaluate<string[]>(
      "axe.run(document.querySelector('[data-slot=inspector]'), { resultTypes: ['violations'] }).then(r => r.violations.map(v => v.id + ' x' + v.nodes.length))"
    );
    check(
      `${tag}: axe finds nothing in the inspector for a frame`,
      violations.length === 0,
      violations.join(', ')
    );

    // The context menu offers what a frame can become, then a group. A
    // right click on a frame's member picks the member, so the frame is
    // selected and the menu asked for by key.
    await evaluate(
      `${STORE}.select([${js(made)}]); window.lineweightEditor.session().focus()`
    );
    await press(KEYS.F10, SHIFT);
    await until(`!!document.querySelector(${js(MENU)})`, 3000);
    const rows = () =>
      evaluate<string[]>(
        `[...document.querySelectorAll(${js(`${MENU} [role=menuitem]`)})].map(e => (e.dataset.command ?? e.dataset.action ?? '') + ':' + e.textContent.trim())`
      );
    const frameRows = await rows();
    await picture(`menu-frame-${tag}`);
    await press(KEYS.Escape);
    check(
      `${tag}: the menu for a frame offers its contents, turning it into a group and ungrouping`,
      frameRows.some(r => r.startsWith('selectContents:')) &&
        frameRows.some(
          r =>
            r ===
            `setFrame:${ar ? 'تحويل إلى مجموعة بلا إطار' : 'Turn into group without frame'}`
        ) &&
        !frameRows.some(r =>
          r.startsWith(`setFrame:${ar ? 'تحويل إلى إطار' : 'Turn into frame'}`)
        ) &&
        frameRows.some(r => r.startsWith('ungroup:')) &&
        frameRows.some(r => r.startsWith('setCollapsed:')),
      frameRows.join(' | ')
    );
    await evaluate(`${STORE}.select([${js(made)}])`);
    await evaluate(
      `window.lineweightEditor.session().perform({ type: 'command', name: 'setFrame', args: { frame: false } })`
    );
    await until(
      `!!document.querySelector('[data-section=frame][data-kind=group]')`,
      3000
    );
    const saidGroup = await evaluate<string>(
      'window.lineweightEditor.session().getAnnouncement()'
    );
    check(
      `${tag}: turned back, the status region says why nothing is drawn round it`,
      saidGroup ===
        (ar
          ? 'صارت مجموعة: لا يُرسم حولها شيء'
          : 'Now a group: nothing is drawn round it'),
      saidGroup
    );
    await rightClick(await nodeCentre('paid'));
    await until(`!!document.querySelector(${js(MENU)})`, 3000);
    const groupRows = await rows();
    await press(KEYS.Escape);
    check(
      `${tag}: and for a group, turning it into a frame`,
      groupRows.some(
        r => r === `setFrame:${ar ? 'تحويل إلى إطار' : 'Turn into frame'}`
      ) &&
        !groupRows.some(r =>
          r.startsWith(
            `setFrame:${ar ? 'تحويل إلى مجموعة' : 'Turn into group'}`
          )
        ),
      groupRows.join(' | ')
    );
    check(
      `${tag}: no console errors or warnings from groups and frames`,
      browser.errors.length === 0,
      browser.errors.slice(0, 3).join(' | ')
    );
  }

  // Read-only: the switch and the name are shown and changed by nothing.
  {
    console.log('\n-- groups and frames, read-only');
    await browser.goto(`${server.origin}/editor.html?readonly`);
    await until(`document.querySelectorAll(${js(NODES)}).length >= 7`, WAIT_MS);
    await Bun.sleep(400);
    await evaluate(`${STORE}.select(['storefront'])`);
    await until(`!!document.querySelector('[data-section=frame]')`, 3000);
    const off = await evaluate<{ toggle: boolean; title: boolean }>(`({
      toggle: [...document.querySelectorAll('[data-slot=inspector] [data-field=frame] button')].every(b => b.matches(':disabled')),
      title: document.querySelector('[data-slot=inspector] [data-field=label]').matches(':disabled'),
    })`);
    check(
      'read-only: the choice of Group or Frame and the title are turned off',
      off.toggle && off.title,
      JSON.stringify(off)
    );
  }

  // A frame's body: a click and a tap select the frame, a drag from it
  // still draws the rectangle; a line's menu; and draw.io's keys, off
  // unless the page asks for them.
  // The ends of a line in the inspector: each end's side chosen from a
  // list by pointer and by key, its place typed and stepped by arrow keys
  // (a run of keys one undo step), emptied to give it back, and the bends
  // set by hand counted with Clear bends; light, dark and Arabic, axe
  // clean.
  for (const state of [STATES[0], STATES[1], STATES[2]] as const) {
    if (!state) continue;
    const tag = state.name;
    const ar = state.rtl;
    console.log(`\n-- a line's ends in the inspector, ${tag}`);
    await load(state.query);
    const line = 'link:1';
    const edgeOf = <T>(path: string): Promise<T> =>
      evaluate<T>(
        `${STORE}.getState().doc.edges.find(e => e.id === ${js(line)})?.${path}`
      );
    const steps = (): Promise<number> =>
      evaluate<number>(`${STORE}.getState().history.undo.length`);
    const ends = '[data-slot=inspector] [data-section=ends]';
    const endField = (name: string): string => `${ends} [data-field="${name}"]`;
    await evaluate(`${STORE}.select([${js(line)}])`);
    check(
      `${tag}: a selected line's inspector has a side for each end and no place while they are automatic`,
      (await until(
        `!!document.querySelector(${js(endField('fromPort'))})`,
        3000
      )) &&
        (await exists(endField('toPort'))) &&
        !(await exists(endField('fromAt'))) &&
        !(await exists(endField('bends')))
    );
    // By pointer: the start's side.
    const before = await steps();
    await click(await centreOf(`${endField('fromPort')} button`));
    await until("!!document.querySelector('[data-slot=select-item]')", 3000);
    const items = await evaluate<string[]>(
      "[...document.querySelectorAll('[data-slot=select-item]')].map(i => i.textContent.trim())"
    );
    const right = ar ? 'الأيمن' : 'Right';
    await click(
      await evaluate<Point>(`(() => {
        const item = [...document.querySelectorAll('[data-slot=select-item]')].find(i => i.textContent.trim() === ${js(right)});
        const r = item.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      })()`)
    );
    await until(`!!document.querySelector(${js(endField('fromAt'))})`, 3000);
    check(
      `${tag}: the side list offers Automatic and the four sides, and choosing one is one undo step`,
      items.length === 5 &&
        (await edgeOf<string>('fromPort')) === 'right' &&
        (await steps()) === before + 1,
      items.join(', ')
    );
    // The place, typed, then stepped by arrow keys as one undo step, once
    // the list has closed and given focus back to its button.
    await until("!document.querySelector('[data-slot=select-content]')", 3000);
    await Bun.sleep(300);
    await focus(endField('fromAt'));
    await evaluate(
      `document.querySelector(${js(endField('fromAt'))}).select()`
    );
    await browser.insertText('30');
    await press(KEYS.Enter);
    await Bun.sleep(120);
    const typed = await edgeOf<number>('fromAt');
    const afterTyped = await steps();
    await press(KEYS.ArrowUp);
    await press(KEYS.ArrowUp);
    await Bun.sleep(120);
    check(
      `${tag}: a place typed in percent is the end's place, and a run of arrow keys is one more undo step`,
      typed === 0.3 &&
        (await edgeOf<number>('fromAt')) === 0.32 &&
        (await steps()) === afterTyped + 1,
      `${typed} then ${await edgeOf<number>('fromAt')}`
    );
    const handle = await evaluate<string | null>(
      "document.querySelector('[data-drawsmith-end=from]')?.dataset.drawsmithEndSetting ?? null"
    );
    check(
      `${tag}: and the end's handle on the canvas shows it fixed`,
      handle === 'fixed',
      String(handle)
    );
    // Emptied, the place goes and the side stays.
    await evaluate(
      `document.querySelector(${js(endField('fromAt'))}).select()`
    );
    await press({ key: 'Backspace', code: 'Backspace', keyCode: 8 });
    await press(KEYS.Enter);
    await Bun.sleep(120);
    check(
      `${tag}: an emptied place gives it back and keeps the side`,
      (await edgeOf<number | undefined>('fromAt')) === undefined &&
        (await edgeOf<string>('fromPort')) === 'right'
    );
    // By key: the end's side, from the list opened and walked by arrows.
    await focus(`${endField('toPort')} button`);
    await press(KEYS.Enter);
    await until("!!document.querySelector('[data-slot=select-item]')", 3000);
    await press(KEYS.ArrowDown);
    await press(KEYS.Enter);
    await Bun.sleep(150);
    const byKey = await edgeOf<string | undefined>('toPort');
    check(
      `${tag}: the end's side is chosen by key too`,
      typeof byKey === 'string' && byKey.length > 0,
      String(byKey)
    );
    // Bends set by hand: counted, and Clear bends gives them back.
    await evaluate(
      `${STORE}.apply([{ op: 'update', id: ${js(line)}, set: { waypoints: [{ x: 0, y: 0 }, { x: 40, y: 0 }] } }])`
    );
    await until(`!!document.querySelector(${js(endField('bends'))})`, 3000);
    const count = await evaluate<string>(
      `document.querySelector(${js(endField('bends'))}).textContent`
    );
    await picture(`inspector-ends-${tag}`);
    await browser.evaluate(AXE);
    const violations = await evaluate<string[]>(
      "axe.run(document.querySelector('[data-slot=inspector]'), { resultTypes: ['violations'] }).then(r => r.violations.map(v => v.id + ' x' + v.nodes.length))"
    );
    check(
      `${tag}: axe finds nothing in the inspector for a line's ends`,
      violations.length === 0,
      violations.join(', ')
    );
    const beforeClear = await steps();
    await click(
      await centreOf(`${endField('bends')} [data-command=clearWaypoints]`)
    );
    await Bun.sleep(150);
    check(
      `${tag}: the bends row counts them, and Clear bends gives them back as one undo step`,
      count.includes(ar ? 'انحناءتان' : '2 bends') &&
        (await edgeOf<unknown>('waypoints')) === undefined &&
        (await steps()) === beforeClear + 1 &&
        !(await exists(endField('bends'))),
      count
    );
    check(
      `${tag}: no console errors while the ends are set`,
      browser.errors.length === 0,
      browser.errors.slice(0, 3).join(' | ')
    );
  }

  {
    console.log("\n-- frames by their body, a line's menu, draw.io keys");
    await load('');
    const errorsBefore = browser.errors.length;
    // The sample's Storefront frame, which holds two nodes.
    const frame = 'storefront';
    await evaluate(`${STORE}.clearSelection()`);
    // A point of the frame's body, clear of its border, members and lines.
    const body = await evaluate<Point | null>(`(() => {
      const s = window.lineweightEditor.session();
      const g = s.getGeometry();
      const f = g.groups.find(b => b.id === ${js(frame)});
      const z = s.viewport.get().zoom;
      const near = (p, a, b) => {
        const dx = b.x - a.x, dy = b.y - a.y;
        const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
        return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy) * z < 12;
      };
      const pad = 9 / z;
      // From the bottom up, so the point is below the members.
      for (let y = f.y + f.h - pad; y > f.y + 30 / z; y -= 2 / z)
        for (let x = f.x + pad; x < f.x + f.w - pad; x += 2 / z) {
          const p = { x, y };
          if (g.nodes.some(n => x > n.x - pad && x < n.x + n.w + pad && y > n.y - pad && y < n.y + n.h + pad)) continue;
          if (g.edges.some(e => e.points.some((q, i) => i > 0 && near(p, e.points[i - 1], q)))) continue;
          const c = s.viewport.toClient(x, y);
          return { x: c.x, y: c.y };
        }
      return null;
    })()`);
    if (!body) check("a point in the frame's body", false);
    else {
      await click(body);
      const byClick = await evaluate<string[]>(`${STORE}.getState().selection`);
      await picture('frame-by-body-light');
      check(
        "a click on a frame's body selects the frame",
        byClick.join() === frame,
        byClick.join()
      );
      await evaluate(`${STORE}.clearSelection()`);
      let id = 500;
      const touch = async (kind: 'start' | 'end', points: Point[]) => {
        const fingers: Finger[] = points.map((p, i) => ({ ...p, id: id + i }));
        if (browser.touch) await browser.touch(kind, fingers);
        else await evaluate(pageTouch(kind, fingers));
      };
      await touch('start', [body]);
      await touch('end', []);
      await Bun.sleep(120);
      id += 2;
      const byFinger = await evaluate<string[]>(
        `${STORE}.getState().selection`
      );
      check(
        "a tap on a frame's body selects the frame",
        byFinger.join() === frame,
        byFinger.join()
      );
      await Bun.sleep(400);
      // A rectangle from the frame's body round a member it is not under,
      // out past that member.
      const aim = await evaluate<{ id: string; past: Point } | null>(`(() => {
        const s = window.lineweightEditor.session();
        const at = s.viewport.toCanvas(${body.x}, ${body.y});
        const z = s.viewport.get().zoom;
        const ids = ${STORE}.getState().doc.nodes.filter(n => n.group === ${js(frame)}).map(n => n.id);
        const n = s.getGeometry().nodes.find(n => ids.includes(n.id) && (at.x < n.x || at.x > n.x + n.w));
        if (!n) return null;
        const x = at.x < n.x ? n.x + n.w + 6 / z : n.x - 6 / z;
        const p = s.viewport.toClient(x, n.y - 6 / z);
        return { id: n.id, past: { x: p.x, y: p.y } };
      })()`);
      const past = aim?.past ?? body;
      await drag(body, past);
      const boxed = await evaluate<string[]>(`${STORE}.getState().selection`);
      check(
        'a drag that starts inside a frame still draws the selection rectangle',
        !!aim && boxed.includes(aim.id) && !boxed.includes(frame),
        `${JSON.stringify(aim)} from ${JSON.stringify(body)}: ${boxed.join()}`
      );
    }

    // A line's menu reverses it, among the rest.
    const line = await evaluate<string>(`${STORE}.getState().doc.edges[0].id`);
    await evaluate(
      `${STORE}.select([${js(line)}]); window.lineweightEditor.session().focus()`
    );
    await press(KEYS.F10, SHIFT);
    await until(`!!document.querySelector(${js(MENU)})`, 3000);
    const lineRows = await evaluate<string[]>(
      `[...document.querySelectorAll(${js(`${MENU} [role=menuitem]`)})].map(e => e.dataset.command ?? e.dataset.action ?? '')`
    );
    await press(KEYS.Escape);
    check(
      "a line's menu offers reversing it, duplicating it, its order and its lock",
      [
        'reverseEdge',
        'duplicate',
        'bringForward',
        'sendBackward',
        'setLocked',
      ].every(r => lineRows.includes(r)),
      lineRows.join(' ')
    );

    // draw.io's keys: off by default, on with ?drawio.
    const grid = () =>
      evaluate<string | null>(
        `${STORE}.getState().doc.meta?.editor?.grid ?? null`
      );
    const G: Key = { key: 'G', code: 'KeyG', keyCode: 71 };
    await evaluate(
      `${STORE}.select(['storefront']); window.lineweightEditor.session().focus()`
    );
    const gridBefore = await grid();
    await press(G, SHIFT | MOD);
    const offByDefault = (await grid()) === gridBefore;
    await load('?drawio');
    await evaluate(
      `${STORE}.select(['storefront']); window.lineweightEditor.session().focus()`
    );
    const before = await grid();
    await press(G, SHIFT | MOD);
    const turned = await grid();
    check(
      "draw.io's keys are off by default, and on with ?drawio Shift+Mod+G shows the grid",
      offByDefault && before !== turned,
      `${gridBefore} kept: ${offByDefault}; ${before} -> ${turned}`
    );
    await browser.evaluate(AXE);
    const violations = await evaluate<string[]>(
      "axe.run(document.querySelector('[data-slot=editor]'), { resultTypes: ['violations'] }).then(r => r.violations.map(v => v.id + ' x' + v.nodes.length))"
    );
    check(
      'axe finds nothing in the editor with draw.io keys on',
      violations.length === 0,
      violations.join(', ')
    );
    check(
      'no console errors or warnings from frames by body and draw.io keys',
      browser.errors.length === errorsBefore,
      browser.errors.slice(errorsBefore, errorsBefore + 3).join(' | ')
    );
  }

  // Building a flow: a click on a connection point makes a connected copy
  // with its field open, and its own point makes the next; a line dropped
  // on empty canvas opens the picker at the drop point, a shape picked by
  // keys is made there, connected, and Escape makes nothing; the picker's
  // words, direction and axe in light, dark and Arabic; a finger.
  for (const state of STATES.slice(0, 3)) {
    console.log(`\n-- building a flow, ${state.name}`);
    await load(state.query);
    const errorsBefore = browser.errors.length;
    const S = 'window.lineweightEditor.session()';
    const PICKER = '[data-slot=node-picker]';
    const FLOW = {
      version: 1,
      kind: 'flowchart',
      nodes: [{ id: 'fa', label: 'Order', x: 0, y: 0 }],
      edges: [],
    };
    await evaluate(`${STORE}.load(${JSON.stringify(FLOW)})`);
    await until(
      `${S}.getGeometry()?.nodes.length === 1 && ${S}.getGeometry().nodes[0].id === 'fa'`,
      5000
    );
    await evaluate(`(() => {
      const r = document.querySelector('.drawsmith-canvas svg, svg.drawsmith-diagram').getBoundingClientRect();
      ${S}.viewport.set({ x: r.width * 0.3, y: r.height * 0.35, zoom: 1 });
    })()`);
    await Bun.sleep(200);
    const steps = () =>
      evaluate<number>(`${STORE}.getState().history.undo.length`);
    const flow = () =>
      evaluate<{
        nodes: { id: string; label?: string; shape?: string }[];
        edges: { from: string; to: string; fromPort?: string }[];
      }>(`${STORE}.getState().doc`);
    const field = () =>
      evaluate<string | null>(`${S}.getOverlay().field?.id ?? null`);
    /** Hovers node `id` and its point on `side`; where it is on screen. */
    async function pointOf(id: string, side: string): Promise<Point> {
      const c = await evaluate<Point>(`(() => {
        const s = ${S};
        const b = s.getGeometry().nodes.find(n => n.id === ${js(id)});
        const p = s.viewport.toClient(b.x + b.w / 2, b.y + b.h / 2);
        return { x: p.x, y: p.y };
      })()`);
      await browser.mouse('move', c);
      await Bun.sleep(120);
      const p = await evaluate<Point | null>(`(() => {
        const s = ${S};
        const p = s.getOverlay().connect?.ports.find(p => p.id === ${js(id)} && p.port === ${js(side)});
        if (!p) return null;
        const q = s.viewport.toClient(p.x, p.y);
        return { x: q.x, y: q.y };
      })()`);
      if (!p) throw new Error(`no ${side} point on ${id}`);
      await browser.mouse('move', p);
      await Bun.sleep(120);
      return p;
    }
    const ids = async () => (await flow()).nodes.map(n => n.id);
    async function fieldOfNew(before: string[]): Promise<string> {
      await until(
        `(() => { const f = ${S}.getOverlay().field; return !!f && !${JSON.stringify(before)}.includes(f.id); })()`,
        5000
      );
      return (await field()) ?? '';
    }

    let last = 'fa';
    if (state.name === 'light') {
      const s0 = await steps();
      const ids0 = await ids();
      await click(await pointOf('fa', 'right'));
      const second = await fieldOfNew(ids0);
      await browser.insertText('Pack');
      await press(KEYS.Enter);
      await until(
        `${STORE}.getState().doc.nodes.some(n => n.label === 'Pack')`,
        3000
      );
      const ids1 = await ids();
      await click(await pointOf(second, 'right'));
      const third = await fieldOfNew(ids1);
      await browser.insertText('Ship');
      await press(KEYS.Enter);
      await until(
        `${STORE}.getState().doc.nodes.some(n => n.label === 'Ship')`,
        3000
      );
      const d = await flow();
      check(
        'a click on a point, a name, and a click on the new point make a flow of three nodes and two lines, each one step',
        d.nodes.length === 3 &&
          d.edges.map(e => `${e.from}>${e.to}`).join() ===
            `fa>${second},${second}>${third}` &&
          (await steps()) - s0 === 4,
        JSON.stringify(d)
      );
      await picture('flow-three-clicks-light');
      last = third;
    }

    // A line dropped on empty canvas: the picker at the drop point.
    const before = await ids();
    const from = await pointOf(last, 'bottom');
    const drop = { x: from.x + 40, y: from.y + 200 };
    await drag(from, drop);
    const opened = await until(`!!document.querySelector(${js(PICKER)})`, 3000);
    const shown = await evaluate<{
      options: string[];
      focused: string;
      label: string;
      dir: string;
      near: boolean;
    }>(`(() => {
      const p = document.querySelector(${js(PICKER)});
      const r = p.getBoundingClientRect();
      return {
        options: [...p.querySelectorAll('[data-slot=node-picker-option]')].map(o => o.dataset.choice),
        focused: document.activeElement?.dataset?.choice ?? '',
        label: p.getAttribute('aria-label') ?? '',
        dir: getComputedStyle(p).direction,
        near: Math.abs((${state.rtl} ? r.right : r.left) - ${drop.x}) < 60 && Math.abs(r.top - ${drop.y}) < 60,
      };
    })()`);
    check(
      `${state.name}: a line dropped on empty canvas opens the picker at the drop point, the source's shape first and focused`,
      opened &&
        shown.options.length >= 5 &&
        shown.options[0] === 'rect' &&
        shown.focused === 'rect' &&
        shown.near &&
        shown.label === (state.rtl ? 'إضافة عقدة هنا' : 'Add a node here') &&
        shown.dir === (state.rtl ? 'rtl' : 'ltr'),
      JSON.stringify(shown)
    );
    await picture(`node-picker-${state.name}`);
    await browser.evaluate(AXE);
    const violations = await evaluate<string[]>(
      `axe.run(document.querySelector(${js(PICKER)}), { resultTypes: ['violations'] }).then(r => r.violations.map(v => v.id + ' x' + v.nodes.length))`
    );
    check(
      `${state.name}: axe finds nothing in the picker`,
      violations.length === 0,
      violations.join(', ')
    );
    // The next shape by keys, mirrored in Arabic, and Enter.
    await press(state.rtl ? KEYS.ArrowLeft : KEYS.ArrowRight);
    const chosen = await evaluate<string>(
      "document.activeElement?.dataset?.choice ?? ''"
    );
    await press(KEYS.Enter);
    const made = await fieldOfNew(before);
    const after = await flow();
    check(
      `${state.name}: the shape picked by keys is made there, connected, with its field open`,
      chosen === shown.options[1] &&
        after.nodes.find(n => n.id === made)?.shape === chosen &&
        after.edges.some(
          e => e.from === last && e.to === made && e.fromPort === 'bottom'
        ) &&
        !(await exists(PICKER)),
      `${chosen} ${made} ${JSON.stringify(after.edges)}`
    );
    await press(KEYS.Escape);
    // Escape at the picker makes nothing and gives the canvas the keys.
    const kept = JSON.stringify(await flow());
    const again = await pointOf(last, 'right');
    await drag(again, {
      x: again.x + (state.rtl ? -220 : 220),
      y: again.y + 30,
    });
    const reopened = await until(
      `!!document.querySelector(${js(PICKER)})`,
      3000
    );
    await press(KEYS.Escape);
    await Bun.sleep(150);
    check(
      `${state.name}: Escape at the picker makes nothing, and the canvas has the keys again`,
      reopened &&
        JSON.stringify(await flow()) === kept &&
        !(await exists(PICKER)) &&
        (await canvasFocused())
    );
    if (state.name === 'light') {
      // A press elsewhere closes it too.
      const third = await pointOf(last, 'right');
      await drag(third, { x: third.x + 220, y: third.y + 30 });
      const shownAgain = await until(
        `!!document.querySelector(${js(PICKER)})`,
        3000
      );
      await click(await emptyPoint());
      check(
        'a press elsewhere closes the picker with nothing made',
        shownAgain &&
          JSON.stringify(await flow()) === kept &&
          !(await exists(PICKER))
      );
      // A finger taps the selected node's point.
      await evaluate(`${STORE}.select([${js(last)}])`);
      await Bun.sleep(120);
      const tap = await evaluate<Point | null>(`(() => {
        const s = ${S};
        const p = s.getOverlay().connect?.ports.find(p => p.id === ${js(last)} && p.port === 'left');
        if (!p) return null;
        const q = s.viewport.toClient(p.x, p.y);
        return { x: q.x, y: q.y };
      })()`);
      const n0 = (await flow()).nodes.length;
      if (tap) {
        const finger: Finger[] = [{ ...tap, id: 900 }];
        if (browser.touch) {
          await browser.touch('start', finger);
          await browser.touch('end', []);
        } else {
          await evaluate(pageTouch('start', finger));
          await evaluate(pageTouch('end', []));
        }
        await Bun.sleep(200);
      }
      check(
        'a tap on a connection point makes the connected copy',
        !!tap && (await flow()).nodes.length === n0 + 1
      );
    }
    check(
      `${state.name}: no console errors while building a flow`,
      browser.errors.length === errorsBefore,
      browser.errors.slice(errorsBefore, errorsBefore + 3).join(' | ')
    );
  }

  // A mind map's topic: its context menu offers adding a child and a
  // sibling, moving it in the tree and folding its branch, and the
  // palette finds them with their keys; in English and Arabic, axe clean.
  for (const state of [STATES[0], STATES[2]] as const) {
    if (!state) continue;
    const tag = state.name;
    console.log(`\n-- a mind map's topic, ${tag}`);
    await load(state.query);
    await evaluate(
      `${STORE}.load({ version: 1, kind: 'mindmap', nodes: [{ id: 'r', label: 'Plan' }, { id: 'a', label: 'Build' }, { id: 'a1', label: 'Tests' }, { id: 'a2', label: 'Docs' }, { id: 'b', label: 'Ship' }], edges: [{ id: 'ra', from: 'r', to: 'a' }, { id: 'aa1', from: 'a', to: 'a1' }, { id: 'aa2', from: 'a', to: 'a2' }, { id: 'rb', from: 'r', to: 'b' }] })`
    );
    await until(
      `document.querySelectorAll(${js(NODES)}).length === 5`,
      WAIT_MS
    );
    await Bun.sleep(400);
    await rightClick(await nodeCentre('a1'));
    await until(`!!document.querySelector(${js(MENU)})`, 3000);
    const rows = await evaluate<string[]>(
      `[...document.querySelectorAll(${js(`${MENU} [data-command]`)})].filter(r => ['addChild', 'addSibling', 'indent', 'outdent', 'moveSibling', 'setCollapsed'].includes(r.dataset.command)).map(r => r.dataset.command + ':' + r.textContent.trim())`
    );
    const words = rows.join(' | ');
    const arabic = /[\u0600-\u06ff]/;
    check(
      `${tag}: a topic's menu offers adding, moving and folding in its own words`,
      rows.length === 7 &&
        rows.every(r => (state.rtl ? arabic : /^[\w:]+:[A-Z]/).test(r)),
      words
    );
    await browser.evaluate(AXE);
    const menuAxe = await evaluate<string[]>(
      `axe.run(document.querySelector(${js(MENU)}), { resultTypes: ['violations'] }).then(r => r.violations.map(v => v.id + ' x' + v.nodes.length))`
    );
    check(
      `${tag}: axe finds nothing in a topic's menu`,
      menuAxe.length === 0,
      menuAxe.join(', ')
    );
    await picture(`editor-${tag}-mindmap-menu`);
    // Add a child from the menu: the new topic's text opens.
    await click(await centreOf(`${MENU} [data-command=addChild]`));
    const opened = await until(
      "!!document.querySelector('.drawsmith-text-field')",
      3000
    );
    const added = await evaluate<boolean>(
      `${STORE}.getState().doc.edges.some(e => e.from === 'a1')`
    );
    check(
      `${tag}: Add child from the menu adds one and opens its text`,
      opened && added
    );
    await press(KEYS.Escape);
    await Bun.sleep(200);
    // The palette lists the same commands, with Tab for adding a child.
    await click(await nodeCentre('b'));
    await press(KEYS.K, MOD);
    await until(
      "document.activeElement?.getAttribute('data-slot') === 'command-input'",
      3000
    );
    const listed = await evaluate<{ ids: string[]; tab: string }>(
      `(() => { const ids = ['addChild', 'addSibling', 'indent', 'outdent', 'setCollapsed'].filter(n => document.querySelector('[data-slot=command-item][data-id="command:' + n + '"]')); const t = document.querySelector('[data-slot=command-item][data-id="command:addChild"] [data-slot=command-shortcut]'); return { ids, tab: t ? t.textContent : '' }; })()`
    );
    // Rows fade in: axe reads their colours once they have.
    await Bun.sleep(400);
    const paletteAxe = await evaluate<string[]>(
      `axe.run(document.querySelector(${js(DIALOG)}), { resultTypes: ['violations'] }).then(r => r.violations.map(v => v.id + ' x' + v.nodes.length))`
    );
    await picture(`editor-${tag}-mindmap-palette`);
    await press(KEYS.Escape);
    await until(`!document.querySelector(${js(DIALOG)})`, 3000);
    check(
      `${tag}: the palette lists the tree commands, Add child with Tab`,
      listed.ids.length === 5 && /Tab|⇥/.test(listed.tab),
      JSON.stringify(listed)
    );
    check(
      `${tag}: axe finds nothing in the palette`,
      paletteAxe.length === 0,
      paletteAxe.join(', ')
    );
  }

  // Motion: what floats fades in, except under reduced motion, where
  // nothing changes over time.
  for (const reduce of [false, true]) {
    await browser.emulateMedia({
      reducedMotion: reduce ? 'reduce' : 'no-preference',
    });
    await load('');
    await rightClick(await nodeCentre('cart'));
    const opened = await until(`!!document.querySelector(${js(MENU)})`, 3000);
    const running = await evaluate<number>(
      "document.getAnimations().filter(a => a.playState === 'running' && a.effect && a.effect.getComputedTiming().duration > 0).length"
    );
    const transition = await evaluate<string>(
      "getComputedStyle(document.querySelector('[data-action=undo]')).transitionDuration"
    );
    await press(KEYS.Escape);
    if (reduce)
      check(
        'reduced motion: the menu opens with nothing animated and controls change state at once',
        opened && running === 0 && /^0s(, 0s)*$/.test(transition),
        opened ? `${running} running, ${transition}` : 'no menu opened'
      );
    else
      check(
        'without reduced motion the menu fades in, so the check above has something to stop',
        running > 0,
        `${running} running`
      );
  }
  await browser.emulateMedia({ reducedMotion: null });
} catch (error) {
  checks.fail();
  console.log(`FAIL the check stopped: ${String(error)}`);
} finally {
  stopWatchdog();
  await browser.close();
  server.stop();
}

/** A picture of the window as it is now. */
async function picture(name: string): Promise<void> {
  await Bun.sleep(250);
  writeFileSync(join(pictures, `${name}.png`), await browser.screenshot());
}

console.log(`\n${checks.summary()}`);
console.log(`Pictures: ${pictures}`);
process.exit(checks.failures() > 0 ? 1 : 0);
