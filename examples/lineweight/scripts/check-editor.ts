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
// switch that turns one into the other; a kanban board read from Mermaid
// with a card reordered, a card moved to another column, a card and a
// column added, and the board written back in its new order; the
// template dialog opened from an empty canvas, the bar and the palette,
// every default template drawn with no warning, one used on an empty
// canvas as one undo step, put in place of the sample or beside it, a
// sequence diagram and a mind map beside it as regions edited in place, a
// host's own list and none,
// the keys mirrored in Arabic and axe clean in both modes; the templates
// under More shapes, found by name, added beside by key and by pointer,
// dropped where they are let go, a sequence diagram and a mind map added
// beside as regions, the row that opens the dialog, and none for a host
// that gives none; and nothing moving under reduced motion. Pictures of the four states go to the folder given with
// --pictures (or a temporary one).
//
//   bun scripts/check-editor.ts                      (from examples/lineweight)
//   bun scripts/check-editor.ts --pictures /some/folder
//   bun scripts/check-editor.ts --engine webkit

import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { axeViolations, describeViolation } from '@drawsmith/checks/axe';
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
} from '@drawsmith/checks/browser';
import { createChecks, startWatchdog } from '@drawsmith/checks/checks';
import {
  buildExample,
  needOf,
  WAIT_MS,
  waitInPage,
} from '@drawsmith/checks/chrome';
import { argument } from '@drawsmith/checks/command-line';
import { pageTouch } from '@drawsmith/checks/events';
import {
  contrastProblems,
  focus as focusIn,
  js,
  KEYS,
  KNOWN_IN_WEBKIT,
  press as pressIn,
  regionOfFocus as regionIn,
  ringOfFocused,
  TAB_WALK,
} from '@drawsmith/checks/page-checks';
import type { DiagramDoc } from '@drawsmith/core';
import { fromMermaid } from '@drawsmith/core/mermaid';
import { toMermaid } from '@drawsmith/core/mermaid/write';
import { DEFAULT_LABELS } from '@drawsmith/react/edit';
import {
  DEFAULT_TEMPLATES,
  DEFAULT_TEMPLATES_AR,
} from '@drawsmith/registry/src/components/editor/default-templates.ts';
import { EDITOR_AR } from '@drawsmith/registry/src/components/editor/engine-labels-ar.ts';
import { EDITOR_LABELS } from '@drawsmith/registry/src/components/editor/labels.tsx';
import { EDITOR_LABELS_AR } from '@drawsmith/registry/src/components/editor/labels-ar.ts';

const HERE = join(import.meta.dir, '..');
const WIDTH = 1440;
const HEIGHT = 900;
const F6: Key = { key: 'F6', code: 'F6', keyCode: 117 };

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
const need = needOf(until);
console.log(`${ENGINE_NAME[ENGINE]}: ${browser.version}`);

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
  await need(
    `document.querySelectorAll(${js(NODES)}).length > ${before.length}`,
    3000
  );
  const now = await nodeIds();
  return now.find(id => !before.includes(id));
}

const regionOfFocus = (): Promise<string> => regionIn(browser);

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

    const violations = await axeViolations(browser);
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
  const bareAxe = (await axeViolations(browser)).map(describeViolation);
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
      await need(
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
        tipText.includes((state.rtl ? EDITOR_AR : DEFAULT_LABELS).tools.text) &&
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
    await need(
      `document.querySelectorAll(${js(NODES)}).length === ${before.length}`,
      3000
    );
    const emptyGone =
      (await nodeIds()).length === before.length &&
      (await evaluate<number>(`${STORE}.getState().history.undo.length`)) ===
        stepsDrag;
    await drag(await centreOf('[data-tool=text]'), await emptyPoint());
    await need("!!document.querySelector('.drawsmith-text-field')", 3000);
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
    await need(
      "document.querySelectorAll('[data-slot=popover-content] [role=option]').length === 1",
      3000
    );
    await press(KEYS.Enter);
    const cloud = await added(before);
    await need("!document.querySelector('[data-slot=popover-content]')", 3000);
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
    await need("document.activeElement?.dataset.slot === 'shape-search'", 3000);
    await press(KEYS.Escape);
    await need("!document.querySelector('[data-slot=popover-content]')", 3000);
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
    await need(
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
    await need(
      '!!document.querySelector("[data-slot=dropdown-menu-content]")',
      3000
    );
    await click(
      await centreOf('[data-slot=dropdown-menu-radio-item]:nth-of-type(3)')
    );
    await need(
      '!document.querySelector("[data-slot=dropdown-menu-content]")',
      3000
    );
    await need(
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
      await need(`!document.querySelector(${js(MENU)})`, 3000);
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
      await need(`!document.querySelector(${js(MENU)})`, 3000);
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
    await need(`!!document.querySelector(${js(MENU)})`, 3000);
    await click(await centreOf('[data-action=colour]'));
    await need(
      '!!document.querySelector("[data-slot=context-menu-sub-content]")',
      3000
    );
    const subSide = await evaluate<string>(
      'document.querySelector("[data-slot=context-menu-sub-content]").dataset.side'
    );
    await click(await centreOf('[data-pigment=rose]'));
    await need(`!document.querySelector(${js(MENU)})`, 3000);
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
    await need(`!document.querySelector(${js(DIALOG)})`, 3000);
    await Bun.sleep(300);
    const lined = (await nodeX('cart')) === (await nodeX('release'));
    check(
      `${tag}: the palette opens by ${mac ? 'Cmd' : 'Ctrl'}+K, finds a command with its letters marked, runs it, and gives focus back`,
      paletteOpen && found && lined && (await canvasFocused()),
      `open ${paletteOpen}, found ${found}, ran ${lined}, focus ${await regionOfFocus()}`
    );
    await click(await centreOf('[data-action=undo]'));
    await click(await centreOf('[data-action=commands]'));
    await need(
      "document.activeElement?.getAttribute('data-slot') === 'command-input'",
      3000
    );
    await press(KEYS.Escape);
    await need(`!document.querySelector(${js(DIALOG)})`, 3000);
    check(
      `${tag}: the palette opened from its button closes by Escape back to it`,
      await until("document.activeElement?.dataset.action === 'commands'", 2000)
    );

    // With nothing selected, what cannot run now is listed after what can
    // in each group, and choosing it does nothing.
    await settle();
    await press(KEYS.K, MOD);
    await need(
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
    await need(`!document.querySelector(${js(DIALOG)})`, 3000);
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
    const words = ar ? EDITOR_LABELS_AR : EDITOR_LABELS;
    const engine = ar ? EDITOR_AR : DEFAULT_LABELS;
    console.log(`\n-- groups and frames, ${tag}`);
    await load(state.query);
    await evaluate(
      `${STORE}.select(['storefront', 'paid']); window.lineweightEditor.session().perform({ type: 'command', name: 'group' })`
    );
    await need(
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
      g1.line === words.kindLine('group') &&
        g1.nameLabel === words.groupName &&
        !g1.fields.includes('label') &&
        g1.toggle === words.groupOrFrame &&
        g1.pressed === 'group' &&
        g1.notes.join('|') ===
          `group:${words.group}${words.groupNote}|frame:${words.frame}${words.frameNote}` &&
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
    await need(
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
        f1.line === words.kindLine('frame') &&
        f1.titleLabel === words.frameTitle &&
        !f1.fields.includes('name') &&
        !f1.fields.includes('shape') &&
        f1.pressed === 'frame' &&
        f1.fields.includes('collapsed'),
      JSON.stringify({ f1, after })
    );
    check(
      `${tag}: and the status region says it is now a frame`,
      saidFrame === engine.frameChanged(true),
      saidFrame
    );
    await picture(`inspector-frame-${tag}`);
    const violations = (
      await axeViolations(
        browser,
        "document.querySelector('[data-slot=inspector]')"
      )
    ).map(describeViolation);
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
    await need(`!!document.querySelector(${js(MENU)})`, 3000);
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
        frameRows.some(r => r === `setFrame:${words.turnIntoGroup}`) &&
        !frameRows.some(r => r.startsWith(`setFrame:${words.turnIntoFrame}`)) &&
        frameRows.some(r => r.startsWith('ungroup:')) &&
        frameRows.some(r => r.startsWith('setCollapsed:')),
      frameRows.join(' | ')
    );
    await evaluate(`${STORE}.select([${js(made)}])`);
    await evaluate(
      `window.lineweightEditor.session().perform({ type: 'command', name: 'setFrame', args: { frame: false } })`
    );
    await need(
      `!!document.querySelector('[data-section=frame][data-kind=group]')`,
      3000
    );
    const saidGroup = await evaluate<string>(
      'window.lineweightEditor.session().getAnnouncement()'
    );
    check(
      `${tag}: turned back, the status region says why nothing is drawn round it`,
      saidGroup === engine.frameChanged(false),
      saidGroup
    );
    await rightClick(await nodeCentre('paid'));
    await need(`!!document.querySelector(${js(MENU)})`, 3000);
    const groupRows = await rows();
    await press(KEYS.Escape);
    check(
      `${tag}: and for a group, turning it into a frame`,
      groupRows.some(r => r === `setFrame:${words.turnIntoFrame}`) &&
        !groupRows.some(r => r.startsWith(`setFrame:${words.turnIntoGroup}`)),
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
    await need(`document.querySelectorAll(${js(NODES)}).length >= 7`, WAIT_MS);
    await Bun.sleep(400);
    await evaluate(`${STORE}.select(['storefront'])`);
    await need(`!!document.querySelector('[data-section=frame]')`, 3000);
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
    await need("!!document.querySelector('[data-slot=select-item]')", 3000);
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
    await need(`!!document.querySelector(${js(endField('fromAt'))})`, 3000);
    check(
      `${tag}: the side list offers Automatic and the four sides, and choosing one is one undo step`,
      items.length === 5 &&
        (await edgeOf<string>('fromPort')) === 'right' &&
        (await steps()) === before + 1,
      items.join(', ')
    );
    // The place, typed, then stepped by arrow keys as one undo step, once
    // the list has closed and given focus back to its button.
    await need("!document.querySelector('[data-slot=select-content]')", 3000);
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
    await need("!!document.querySelector('[data-slot=select-item]')", 3000);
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
    await need(`!!document.querySelector(${js(endField('bends'))})`, 3000);
    const count = await evaluate<string>(
      `document.querySelector(${js(endField('bends'))}).textContent`
    );
    await picture(`inspector-ends-${tag}`);
    const violations = (
      await axeViolations(
        browser,
        "document.querySelector('[data-slot=inspector]')"
      )
    ).map(describeViolation);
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
      count.includes((ar ? EDITOR_LABELS_AR : EDITOR_LABELS).bendCount(2)) &&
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
      // Selected, the frame's body would move it: the rectangle starts
      // from a frame that is not selected.
      await evaluate(`${STORE}.clearSelection()`);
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
        'a drag that starts inside a frame that is not selected still draws the selection rectangle',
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
    await need(`!!document.querySelector(${js(MENU)})`, 3000);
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
    const violations = (
      await axeViolations(
        browser,
        "document.querySelector('[data-slot=editor]')"
      )
    ).map(describeViolation);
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
    await need(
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
      await need(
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
      await need(
        `${STORE}.getState().doc.nodes.some(n => n.label === 'Pack')`,
        3000
      );
      const ids1 = await ids();
      await click(await pointOf(second, 'right'));
      const third = await fieldOfNew(ids1);
      await browser.insertText('Ship');
      await press(KEYS.Enter);
      await need(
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
        shown.label ===
          (state.rtl ? EDITOR_LABELS_AR : EDITOR_LABELS).nodePicker &&
        shown.dir === (state.rtl ? 'rtl' : 'ltr'),
      JSON.stringify(shown)
    );
    await picture(`node-picker-${state.name}`);
    const violations = (
      await axeViolations(browser, `document.querySelector(${js(PICKER)})`)
    ).map(describeViolation);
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
    await need(`document.querySelectorAll(${js(NODES)}).length === 5`, WAIT_MS);
    await Bun.sleep(400);
    await rightClick(await nodeCentre('a1'));
    await need(`!!document.querySelector(${js(MENU)})`, 3000);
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
    const menuAxe = (
      await axeViolations(browser, `document.querySelector(${js(MENU)})`)
    ).map(describeViolation);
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
    // The topic is chosen through the store and the canvas given the keys:
    // the map is not fitted here, so this topic lies under a column, and a
    // press at its place would land on whatever control the column has
    // there.
    await evaluate(
      `${STORE}.select(['b']); window.lineweightEditor.session().focus()`
    );
    await press(KEYS.K, MOD);
    await need(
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
    await need(`!document.querySelector(${js(DIALOG)})`, 3000);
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

  // A kanban board read from Mermaid is edited as its stacks are: a card
  // dragged to the top of its column, a card dragged into another column,
  // a card added after the selected one, a column added after the
  // selected one, and the board written back as Mermaid in its new order.
  // In English and Arabic.
  for (const state of [STATES[0], STATES[2]] as const) {
    if (!state) continue;
    const tag = state.name;
    console.log(`\n-- a kanban board, ${tag}`);
    const words = state.rtl
      ? [
          'للتنفيذ',
          'كتابة ملاحظات الإصدار مع كل تغيير منذ النسخة الأخيرة',
          'إصلاح الشعار',
          'تخطيط المراجعة',
          'تم',
          'الإطلاق',
        ]
      : [
          'To do',
          'Write the release notes with every change since the last version',
          'Fix the logo',
          'Plan the review',
          'Done',
          'Ship it',
        ];
    const read = fromMermaid(
      `kanban\n  todo[${words[0]}]\n    a[${words[1]}]\n    b[${words[2]}]\n    c[${words[3]}]\n  done[${words[4]}]\n    d[${words[5]}]`
    );
    if (read.status !== 'ok') throw new Error('the board did not read');
    await load(state.query);
    await evaluate(`${STORE}.load(${js(read.doc)})`);
    await need(`document.querySelectorAll(${js(NODES)}).length === 4`, WAIT_MS);
    await Bun.sleep(400);
    // Shown whole in the middle of the view, clear of the side columns.
    await evaluate(
      `${STORE}.select(['todo', 'done']); window.lineweightEditor.session().fitSelection(); ${STORE}.clearSelection()`
    );
    await Bun.sleep(600);
    const doc = () => evaluate<DiagramDoc>(`${STORE}.getState().doc`);
    const steps = () =>
      evaluate<number>(`${STORE}.getState().history.undo.length`);
    /** The cards of a column, in the order the document holds them. */
    const cards = async (column: string): Promise<string[]> =>
      (await doc()).nodes.filter(n => n.group === column).map(n => n.id);
    const stepsBefore = await steps();

    // Reordered: the last card dropped on the top half of the first.
    const first = await nodeBox('a');
    await drag(await nodeCentre('c'), {
      x: (first.left + first.right) / 2,
      y: first.top + 4,
    });
    const reordered = await until(
      `${STORE}.getState().doc.nodes.filter(n => n.group === 'todo').map(n => n.id).join() === 'c,a,b'`,
      3000
    );
    check(
      `${tag}: a card dragged to the top of its column goes first, one undo step`,
      reordered && (await steps()) === stepsBefore + 1,
      (await cards('todo')).join()
    );

    // Moved: a card dropped on the bottom half of the other column's card.
    await Bun.sleep(300);
    const last = await nodeBox('d');
    await drag(await nodeCentre('b'), {
      x: (last.left + last.right) / 2,
      y: last.bottom - 4,
    });
    const moved = await until(
      `${STORE}.getState().doc.nodes.filter(n => n.group === 'done').map(n => n.id).join() === 'd,b'`,
      3000
    );
    const placeless = (await doc()).nodes.every(
      n => n.x === undefined && n.y === undefined
    );
    check(
      `${tag}: a card dragged into another column joins it with no place of its own`,
      moved && placeless && (await steps()) === stepsBefore + 2,
      `${(await cards('todo')).join()} | ${(await cards('done')).join()}`
    );
    await picture(`editor-${tag}-kanban-moved`);

    // Added: a shape from the rail with a card selected goes right after it.
    await evaluate(`${STORE}.select(['a'])`);
    const before = await nodeIds();
    await focus('[role=toolbar] [data-shape=rect]');
    await press(KEYS.Enter);
    const card = await added(before);
    await Bun.sleep(200);
    check(
      `${tag}: a card added with one selected goes after it in its column`,
      card !== undefined && (await cards('todo')).join() === `c,a,${card}`,
      `${card}: ${(await cards('todo')).join()}`
    );
    const made = (await doc()).nodes.find(n => n.id === card);
    const madeBox = await nodeBox(card ?? '');
    const sibling = await nodeBox('a');
    check(
      `${tag}: and it is as wide and as aligned as the card it follows`,
      made?.w === 240 &&
        made.style?.align === 'left' &&
        Math.abs(
          madeBox.right - madeBox.left - (sibling.right - sibling.left)
        ) < 1,
      JSON.stringify(made)
    );

    // A column added after the selected one, by Frame selection.
    const groupsBefore = ((await doc()).groups ?? []).map(g => g.id);
    await evaluate(
      `${STORE}.select(['done']); window.lineweightEditor.session().focus()`
    );
    await Bun.sleep(100);
    await press({ key: 'G', code: 'KeyG', keyCode: 71 }, ALT | MOD);
    await until(
      `(${STORE}.getState().doc.groups ?? []).length === ${groupsBefore.length + 1}`,
      3000
    );
    const groups = (await doc()).groups ?? [];
    const column = groups.at(-1);
    check(
      `${tag}: Frame selection on a column adds an empty column after it`,
      groups.length === groupsBefore.length + 1 &&
        column?.group === 'board' &&
        JSON.stringify(column.layout) === '{"name":"stack"}' &&
        groups.at(-2)?.id === 'done',
      JSON.stringify(column)
    );
    await need(
      `!!document.querySelector('.drawsmith-diagram [data-drawsmith-kind=group][data-drawsmith-id="${column?.id}"]')`,
      3000
    );
    const columnBox = await evaluate<{ w: number; done: number }>(
      `(() => { const g = window.lineweightEditor.session().getGeometry().groups; const w = id => g.find(x => x.id === id)?.w ?? -1; return { w: w(${js(column?.id)}), done: w('done') }; })()`
    );
    check(
      `${tag}: the new column has an empty title and is as wide as the one beside it`,
      column?.label === '' && columnBox.w === columnBox.done,
      `${JSON.stringify(column?.label)} ${JSON.stringify(columnBox)}`
    );
    // The whole board in view, the new column with it.
    await evaluate(
      'window.lineweightEditor.session().viewport.fit({ animate: false })'
    );
    await Bun.sleep(300);
    await picture(`editor-${tag}-kanban-added`);

    // Written back as Mermaid: the columns and cards in their new order.
    const written = toMermaid(await doc());
    const order = written.text
      .split('\n')
      .slice(1)
      .filter(l => l.trim())
      .map(
        l =>
          `${l.startsWith('    ') ? '-' : ''}${/^\s*([^[]*)\[/.exec(l)?.[1] ?? '?'}`
      );
    const expected = [
      'todo',
      '-c',
      '-a',
      `-${card}`,
      'done',
      '-d',
      '-b',
      column?.id ?? '',
    ];
    const again = fromMermaid(written.text);
    /** Each column with its title and its cards, as Mermaid can say them. */
    const columnsOf = (d: DiagramDoc) =>
      (d.groups ?? []).map(g => [
        g.id,
        g.label,
        d.nodes.filter(n => n.group === g.id).map(n => n.id),
      ]);
    check(
      `${tag}: the board is written back as Mermaid in its new order`,
      written.type === 'kanban' &&
        JSON.stringify(order) === JSON.stringify(expected) &&
        again.status === 'ok' &&
        JSON.stringify(columnsOf(again.doc)) ===
          JSON.stringify(columnsOf(await doc())),
      `${JSON.stringify(order)} ${written.warnings.map(w => w.code).join()}`
    );
    // Each step undoes back to the board as read.
    for (let i = 0; i < 4; i++) await evaluate(`${STORE}.undo()`);
    await Bun.sleep(200);
    check(
      `${tag}: undo gives the board back as it was read`,
      JSON.stringify(await doc()) === JSON.stringify(read.doc)
    );
    check(
      `${tag}: no console errors on the board`,
      browser.errors.length === 0,
      browser.errors.slice(0, 3).join(' | ')
    );
  }

  // Templates: the dialog opened three ways, every default template drawn
  // with no warning, used on an empty canvas as one undo step, put in
  // place of the sample or beside it, a sequence diagram and a mind map
  // beside it as regions edited in place, a host's own list, none at all, the keys mirrored in
  // Arabic and axe clean in both modes.
  console.log('\n-- templates');
  const TEMPLATES = '[data-dialog=templates]';
  const docCounts = () =>
    evaluate<{ nodes: number; groups: number; steps: number }>(
      `(() => { const s = ${STORE}.getState(); return { nodes: s.doc.nodes.length, groups: (s.doc.groups ?? []).length, steps: s.history.undo.length }; })()`
    );
  /** Whether the newest undo step is named `label`, in the store and in
   *  the history list. */
  const stepNamed = (label: string) =>
    evaluate<boolean>(
      `(() => { const step = ${STORE}.getState().history.undo[0]; return step?.name.label === ${js(label)} && [...document.querySelectorAll('[data-slot=history-title]')].some(t => t.textContent === ${js(label)}); })()`
    );
  /** Opens the page with nothing drawn, or with the sample. */
  const openTemplates = async (query: string, empty: boolean) => {
    browser.errors.length = 0;
    await browser.goto(`${server.origin}/editor.html${query}`);
    const ready = await until(
      empty
        ? `document.readyState === 'complete' && !!window.lineweightEditor?.session()?.getScene()`
        : `document.readyState === 'complete' && document.querySelectorAll(${js(NODES)}).length >= 7`,
      WAIT_MS
    );
    await evaluate('document.fonts.ready.then(() => true)');
    await Bun.sleep(400);
    return ready;
  };
  /** Waits for the dialog and for every picture in it. */
  const dialogDrawn = async () => {
    await need(`!!document.querySelector(${js(TEMPLATES)})`, 3000);
    return until(
      `[...document.querySelectorAll('[data-slot=template-picture]')].every(p => p.dataset.state === 'ready')`,
      60_000
    );
  };
  const pictures13 = () =>
    evaluate<{ ids: string[]; warned: string[]; empty: string[] }>(`(() => {
      const all = [...document.querySelectorAll('[data-slot=template]')];
      return {
        ids: all.map(t => t.dataset.id),
        warned: all.filter(t => t.querySelector('[data-slot=template-picture]').dataset.warnings !== '0').map(t => t.dataset.id),
        empty: all.filter(t => !t.querySelector('[data-slot=template-picture] svg [data-drawsmith-kind=node]')).map(t => t.dataset.id),
      };
    })()`);
  const closeDialog = async () => {
    await press(KEYS.Escape);
    await need(`!document.querySelector(${js(TEMPLATES)})`, 3000);
  };

  for (const lang of ['en', 'ar'] as const) {
    const rtl = lang === 'ar';
    const tag = rtl ? 'templates, Arabic, dark' : 'templates';
    const query = rtl ? '?sample=empty&theme=dark&lang=ar' : '?sample=empty';
    check(
      `${tag}: the page opens with nothing drawn`,
      await openTemplates(query, true)
    );
    check(
      `${tag}: an empty canvas offers the templates in its middle`,
      await until(
        '!!document.querySelector("[data-slot=empty-canvas] [data-action=empty-templates]")',
        3000
      )
    );
    await picture(`editor-${rtl ? 'dark-ar' : 'light'}-empty`);
    // One: the empty canvas's button.
    await click(await centreOf('[data-action=empty-templates]'));
    const drawn = await dialogDrawn();
    // Focus is on the chosen template as the dialog opens.
    const first = await until(
      "document.activeElement?.dataset.id === 'flowchart'",
      2000
    );
    const firstAt = await evaluate<string>(
      "(() => { const a = document.activeElement; return a ? a.tagName + ' ' + (a.dataset.slot ?? '') + ' ' + (a.dataset.id ?? '') : 'none'; })()"
    );
    const listed = await pictures13();
    await picture(`editor-${rtl ? 'dark-ar' : 'light'}-templates`);
    check(
      `${tag}: the empty canvas opens the dialog, whose thirteen templates each draw a picture with no warning`,
      drawn &&
        listed.ids.length === 13 &&
        listed.warned.length === 0 &&
        listed.empty.length === 0,
      JSON.stringify(listed)
    );
    const names = await evaluate<string[]>(
      `[...document.querySelectorAll('[data-slot=template-name]')].map(n => n.textContent)`
    );
    check(
      `${tag}: the templates are named in the editor's language`,
      names.length === 13 &&
        names.every(n => /\p{Script=Arabic}/u.test(n) === rtl),
      names.join(', ')
    );
    const dialogAxe = (
      await axeViolations(browser, `document.querySelector(${js(DIALOG)})`)
    ).map(describeViolation);
    check(
      `${tag}: axe finds nothing in the dialog`,
      dialogAxe.length === 0,
      dialogAxe.join('; ')
    );
    // The arrow keys move between templates, mirrored in Arabic.
    await focus('[data-slot=template][data-id=flowchart]');
    await press(rtl ? KEYS.ArrowLeft : KEYS.ArrowRight);
    const moved = await until(
      "document.activeElement?.dataset.id === 'kanban' && document.activeElement.dataset.state === 'checked'",
      2000
    );
    check(
      `${tag}: focus starts on the first template and ${rtl ? 'Left' : 'Right'} moves to the next`,
      first && moved,
      `${firstAt}, then ${await evaluate<string>('document.activeElement?.dataset.id ?? ""')}`
    );
    // Enter uses it on the empty canvas: one undo step, named for the
    // template, undone to nothing.
    const before = await docCounts();
    const boardName = await evaluate<string>(
      `document.querySelector('[data-slot=template][data-id=kanban] [data-slot=template-name]')?.textContent ?? ''`
    );
    await press(KEYS.Enter);
    await need(`!document.querySelector(${js(TEMPLATES)})`, 5000);
    await need(`${STORE}.getState().doc.groups?.length === 4`, 10_000);
    const used = await docCounts();
    await need(
      `document.querySelectorAll(${js(NODES)}).length === ${used.nodes}`,
      5000
    );
    await Bun.sleep(600);
    await picture(`editor-${rtl ? 'dark-ar' : 'light'}-kanban-used`);
    const cardGone = !(await exists('[data-slot=empty-canvas]'));
    const startedAs = (
      rtl ? EDITOR_LABELS_AR : EDITOR_LABELS
    ).templateStartedStep(boardName);
    const named = await stepNamed(startedAs);
    await evaluate(`${STORE}.undo()`);
    await Bun.sleep(200);
    const undone = await docCounts();
    check(
      `${tag}: Enter uses the board on the empty canvas as one undo step named for it, and undo empties it again`,
      used.nodes === 4 &&
        named &&
        used.steps === before.steps + 1 &&
        cardGone &&
        undone.nodes === 0 &&
        undone.groups === 0,
      JSON.stringify({ before, used, undone, cardGone, startedAs, named })
    );
    // Two: the bar's button, by key. Escape gives focus back to it.
    await focus('[data-action=templates]');
    await press(KEYS.Enter);
    await dialogDrawn();
    await closeDialog();
    check(
      `${tag}: the bar's button opens the dialog and Escape gives focus back to it`,
      await until(
        "document.activeElement?.dataset.action === 'templates'",
        2000
      )
    );
    // Three: the command palette.
    await focus('.drawsmith-diagram');
    await press(KEYS.K, MOD);
    await need(
      "document.activeElement?.getAttribute('data-slot') === 'command-input'",
      3000
    );
    await browser.insertText(rtl ? 'قالب' : 'template');
    await need(
      '!!document.querySelector("[data-slot=command-item][data-id=templates][data-selected=true]")',
      3000
    );
    await press(KEYS.Enter);
    check(
      `${tag}: the command palette finds the templates and opens the dialog`,
      await dialogDrawn()
    );
    await closeDialog();
    check(
      `${tag}: no console errors or warnings`,
      browser.errors.length === 0,
      browser.errors.slice(0, 3).join(' | ')
    );
  }

  // A canvas with the sample on it: beside and replace.
  check('templates: the sample loads', await openTemplates('', false));
  const sample = await docCounts();
  await click(await centreOf('[data-action=templates]'));
  await dialogDrawn();
  const twoButtons = await evaluate<string[]>(
    `[...document.querySelectorAll(${js(`${DIALOG} [data-action^=template-]`)})].map(b => b.dataset.action)`
  );
  await click(await centreOf('[data-slot=template][data-id=org]'));
  await click(await centreOf('[data-action=template-beside]'));
  await need(`!document.querySelector(${js(TEMPLATES)})`, 5000);
  await need(
    `${STORE}.getState().doc.nodes.length === ${sample.nodes + 6}`,
    10_000
  );
  const beside = await docCounts();
  const selected = await evaluate<number>(
    `${STORE}.getState().selection.length`
  );
  // The keys reach what was added: focus is on the canvas, not on the
  // bar's button that opened the dialog.
  const besideFocused = await until(
    "document.activeElement?.classList.contains('drawsmith-diagram') ?? false",
    2000
  );
  const besideNamed = await stepNamed(
    EDITOR_LABELS.templateAddedStep(
      DEFAULT_TEMPLATES.find(t => t.id === 'org')?.name ?? ''
    )
  );
  await Bun.sleep(600);
  await picture('editor-light-template-beside');
  await evaluate(`${STORE}.undo()`);
  await Bun.sleep(200);
  check(
    'templates: on a full canvas the dialog offers Replace and Add beside, and Add beside adds the org chart as one undo step named for it, selected, with focus on the canvas',
    JSON.stringify(twoButtons) ===
      JSON.stringify(['template-replace', 'template-beside']) &&
      besideNamed &&
      besideFocused &&
      beside.steps === sample.steps + 1 &&
      selected > 0 &&
      (await docCounts()).nodes === sample.nodes,
    JSON.stringify({
      twoButtons,
      sample,
      beside,
      selected,
      besideNamed,
      besideFocused,
    })
  );
  // A sequence diagram and a mind map go beside the sample too: each is
  // one region, added as one undo step, and edited in place.
  const SESSION = 'window.lineweightEditor.session()';
  for (const id of ['sequence', 'mindmap'] as const) {
    const name = DEFAULT_TEMPLATES.find(t => t.id === id)?.name ?? '';
    const rule = id === 'sequence' ? 'sequence' : 'radial';
    const before = await docCounts();
    await click(await centreOf('[data-action=templates]'));
    await dialogDrawn();
    await click(await centreOf(`[data-slot=template][data-id=${id}]`));
    const offered = await evaluate<string[]>(
      `[...document.querySelectorAll(${js(`${DIALOG} [data-action^=template-]`)})].map(b => b.dataset.action)`
    );
    await click(await centreOf('[data-action=template-beside]'));
    await need(`!document.querySelector(${js(TEMPLATES)})`, 5000);
    await need(
      `(${STORE}.getState().doc.groups ?? []).some(g => g.layout?.name === ${js(rule)})`,
      10_000
    );
    await need(`${SESSION}?.getStatus() === 'ok'`, 10_000);
    const added = await docCounts();
    const named = await stepNamed(EDITOR_LABELS.templateAddedStep(name));
    const region = await evaluate<{ id: string; members: string[] }>(`(() => {
      const d = ${STORE}.getState().doc;
      const g = d.groups.find(g => g.layout?.name === ${js(rule)});
      return { id: g.id, members: d.nodes.filter(n => n.group === g.id).map(n => n.id) };
    })()`);
    const flowKept = await evaluate<boolean>(
      `${STORE}.getState().doc.kind !== 'sequence' && ${STORE}.getState().doc.kind !== 'mindmap'`
    );
    await Bun.sleep(400);
    await picture(`editor-light-template-${id}-beside`);
    // It arrives in view with nothing selected, so a first drag on one of
    // its parts moves that part and not the whole diagram.
    const leftSelected = await evaluate<string[]>(
      `[...${STORE}.getState().selection]`
    );
    check(
      `templates: the ${id} template added beside leaves nothing selected`,
      leftSelected.length === 0,
      JSON.stringify(leftSelected)
    );
    // Edited in place: Tab adds a topic to the map, and a lifeline takes
    // a new name.
    const first = region.members[0] ?? '';
    await evaluate(`${STORE}.select([${js(first)}])`);
    await evaluate('window.lineweightEditor.session()?.focus()');
    await press(id === 'mindmap' ? KEYS.Tab : KEYS.Enter);
    await need("!!document.querySelector('.drawsmith-text-field')", 3000);
    await browser.insertText('Renamed');
    await press(KEYS.Enter);
    await need("!document.querySelector('.drawsmith-text-field')", 3000);
    const edited = await evaluate<boolean>(`(() => {
      const d = ${STORE}.getState().doc;
      const n = d.nodes.find(n => n.label === 'Renamed');
      return !!n && n.group === ${js(region.id)} && n.x === undefined;
    })()`);
    await picture(`editor-light-template-${id}-edited`);
    // Back to before the template: the edit may be a step or two.
    await evaluate(
      `(() => { const s = ${STORE}; while (s.getState().history.undo.length > ${before.steps} && s.undo()); })()`
    );
    await Bun.sleep(200);
    const back = await docCounts();
    check(
      `templates: the ${id} template goes beside the sample as one region, one undo step named for it, edited in place, and undo takes it away`,
      JSON.stringify(offered) ===
        JSON.stringify(['template-replace', 'template-beside']) &&
        named &&
        flowKept &&
        added.steps === before.steps + 1 &&
        region.members.length > 0 &&
        edited &&
        back.nodes === before.nodes &&
        back.groups === before.groups,
      JSON.stringify({ offered, before, added, named, region, edited, back })
    );
  }
  await click(await centreOf('[data-action=templates]'));
  await dialogDrawn();
  await click(await centreOf('[data-slot=template][data-id=sequence]'));
  await click(await centreOf('[data-action=template-replace]'));
  await need(`!document.querySelector(${js(TEMPLATES)})`, 5000);
  await need(
    `(${STORE}.getState().doc.groups ?? []).some(g => g.layout?.name === 'sequence')`,
    10_000
  );
  const replaced = await docCounts();
  const replaceNamed = await stepNamed(
    EDITOR_LABELS.templateStartedStep(
      DEFAULT_TEMPLATES.find(t => t.id === 'sequence')?.name ?? ''
    )
  );
  await evaluate(`${STORE}.undo()`);
  await Bun.sleep(200);
  const back = await docCounts();
  check(
    'templates: Replace puts the sequence diagram in place of the sample as one undo step named for it, and undo brings the sample back',
    replaced.nodes === 3 &&
      replaceNamed &&
      replaced.steps === sample.steps + 1 &&
      back.nodes === sample.nodes &&
      back.groups === sample.groups,
    JSON.stringify({ sample, replaced, back, replaceNamed })
  );
  // Beside a mind map, which opens as one region on a free canvas, every
  // template can be added.
  const mindMap = fromMermaid('mindmap\n  root((Root))\n    A\n    B');
  if (mindMap.status !== 'ok') throw new Error('the mind map did not read');
  await evaluate(`${STORE}.load(${js(mindMap.doc)})`);
  await need(
    `(${STORE}.getState().doc.groups ?? []).some(g => g.layout?.name === 'radial')`,
    5000
  );
  await click(await centreOf('[data-action=templates]'));
  await dialogDrawn();
  const besideMap = await evaluate<string[]>(
    `[...document.querySelectorAll(${js(`${DIALOG} [data-action^=template-]`)})].map(b => b.dataset.action)`
  );
  await closeDialog();
  check(
    'templates: on a mind map the dialog offers Replace and Add beside',
    JSON.stringify(besideMap) ===
      JSON.stringify(['template-replace', 'template-beside']),
    JSON.stringify(besideMap)
  );
  check(
    'templates: no console errors on a full canvas',
    browser.errors.length === 0,
    browser.errors.slice(0, 3).join(' | ')
  );

  // A host's own list, and none.
  await openTemplates('?templates=host', false);
  await click(await centreOf('[data-action=templates]'));
  await dialogDrawn();
  const own = await pictures13();
  await closeDialog();
  check(
    "templates: a host's own list is offered in place of the defaults",
    JSON.stringify(own.ids) === JSON.stringify(['pipeline', 'handshake']) &&
      own.warned.length === 0,
    JSON.stringify(own)
  );
  await openTemplates('?templates=none&sample=empty', true);
  await focus('.drawsmith-diagram');
  await press(KEYS.K, MOD);
  await need(
    "document.activeElement?.getAttribute('data-slot') === 'command-input'",
    3000
  );
  await browser.insertText('template');
  await Bun.sleep(300);
  const none = await evaluate<{ bar: boolean; card: boolean; row: boolean }>(`({
    bar: !!document.querySelector('[data-action=templates]'),
    card: !!document.querySelector('[data-slot=empty-canvas]'),
    row: !!document.querySelector('[data-slot=command-item][data-id=templates]'),
  })`);
  await press(KEYS.Escape);
  check(
    'templates: with none given, there is no button, no card on the empty canvas and no palette row',
    !none.bar && !none.card && !none.row,
    JSON.stringify(none)
  );
  await openTemplates('?readonly&sample=empty', true);
  const readOnlyParts = await evaluate<{ card: boolean; off: boolean }>(`({
    card: !!document.querySelector('[data-slot=empty-canvas]'),
    off: document.querySelector('[data-action=templates]')?.getAttribute('aria-disabled') === 'true',
  })`);
  check(
    'templates: a read-only editor shows no card on its empty canvas and turns the button off',
    !readOnlyParts.card && readOnlyParts.off,
    JSON.stringify(readOnlyParts)
  );

  // Templates under More shapes: listed after the shapes with their
  // pictures, found by name, chosen by key and by pointer to be added
  // beside the sample as one undo step named for it and selected, dragged
  // onto the canvas to land where they are let go, a sequence diagram and
  // a mind map added beside as regions edited in place, the row that opens the
  // dialog, an empty canvas taking one as its diagram, none for a host
  // that gives none, and axe clean, in English and in Arabic.
  console.log('\n-- templates under More shapes');
  const PANEL = '[data-slot=popover-content]';
  const TILES = `${PANEL} [data-slot=template-option]`;
  const openPanel = async () => {
    await focus('[data-action=more-shapes]');
    await press(KEYS.Enter);
    await need("document.activeElement?.dataset.slot === 'shape-search'", 3000);
  };
  const closePanel = async () => {
    if (!(await exists(PANEL))) return;
    await press(KEYS.Escape);
    await need(`!document.querySelector(${js(PANEL)})`, 3000);
  };
  /** The ids of what the newest undo step added and the selection. */
  const addedNow = (before: string[]) =>
    evaluate<{ ids: string[]; selected: string[] }>(`(() => {
      const s = ${STORE}.getState();
      const was = new Set(${js(before)});
      return {
        ids: s.doc.nodes.map(n => n.id).filter(id => !was.has(id)),
        selected: [...s.selection],
      };
    })()`);
  const storeNodeIds = () =>
    evaluate<string[]>(`${STORE}.getState().doc.nodes.map(n => n.id)`);
  for (const lang of ['en', 'ar'] as const) {
    const rtl = lang === 'ar';
    const tag = rtl
      ? 'templates under More shapes, Arabic, dark'
      : 'templates under More shapes';
    const words = rtl ? EDITOR_LABELS_AR : EDITOR_LABELS;
    const list = rtl ? DEFAULT_TEMPLATES_AR : DEFAULT_TEMPLATES;
    const nameOf = (id: string) => list.find(t => t.id === id)?.name ?? '';
    check(
      `${tag}: the sample loads`,
      await openTemplates(rtl ? '?theme=dark&lang=ar' : '', false)
    );
    await openPanel();
    await evaluate(
      `document.querySelector(${js(`${PANEL} [data-slot=template-group]`)})?.scrollIntoView({ block: 'start' })`
    );
    const drawn = await until(
      `(() => { const t = [...document.querySelectorAll(${js(TILES)})]; return t.length > 0 && t.every(e => e.querySelector('[data-slot=template-picture][data-state=ready] svg [data-drawsmith-kind=node]')); })()`,
      60_000
    );
    const tiles = await evaluate<{
      ids: string[];
      names: string[];
      all: boolean;
    }>(`({
      ids: [...document.querySelectorAll(${js(TILES)})].map(t => t.dataset.id),
      names: [...document.querySelectorAll(${js(`${TILES} [data-slot=template-option-name]`)})].map(t => t.textContent),
      all: !!document.querySelector(${js(`${PANEL} [data-slot=all-templates]`)}),
    })`);
    await picture(`editor-${rtl ? 'dark-ar' : 'light'}-rail-templates`);
    check(
      `${tag}: the panel lists the thirteen templates after the shapes, each with its picture and its name, and a row for all of them`,
      drawn &&
        JSON.stringify(tiles.ids) === JSON.stringify(list.map(t => t.id)) &&
        JSON.stringify(tiles.names) === JSON.stringify(list.map(t => t.name)) &&
        tiles.all,
      JSON.stringify(tiles)
    );
    const panelAxe = (
      await axeViolations(browser, `document.querySelector(${js(PANEL)})`)
    ).map(describeViolation);
    check(
      `${tag}: axe finds nothing in the panel`,
      panelAxe.length === 0,
      panelAxe.join('; ')
    );

    // A sequence diagram and a mind map are added beside the sample from
    // here too, each as one region in one undo step, and edited in place.
    for (const id of ['sequence', 'mindmap'] as const) {
      const rule = id === 'sequence' ? 'sequence' : 'radial';
      const regionsBefore = await evaluate<number>(
        `(${STORE}.getState().doc.groups ?? []).filter(g => g.layout?.name === ${js(rule)}).length`
      );
      const stepsBefore = (await docCounts()).steps;
      if (!(await exists(PANEL))) await openPanel();
      const tile = await evaluate<{ refused: boolean }>(
        `(() => { const t = document.querySelector(${js(`${TILES}[data-id=${id}]`)}); return { refused: t?.getAttribute('aria-disabled') === 'true' }; })()`
      );
      await click(await centreOf(`${TILES}[data-id=${id}]`));
      await need(
        `(${STORE}.getState().doc.groups ?? []).filter(g => g.layout?.name === ${js(rule)}).length === ${regionsBefore + 1}`,
        10_000
      );
      const named = await stepNamed(words.templateAddedStep(nameOf(id)));
      const steps = (await docCounts()).steps;
      const first = await evaluate<string>(`(() => {
        const d = ${STORE}.getState().doc;
        const g = d.groups.filter(g => g.layout?.name === ${js(rule)}).at(-1);
        return d.nodes.find(n => n.group === g.id)?.id ?? '';
      })()`);
      await need(
        `!!window.lineweightEditor.session()?.getGeometry()?.nodes.some(n => n.id === ${js(first)})`,
        10_000
      );
      await settle();
      await Bun.sleep(400);
      await picture(`editor-${rtl ? 'dark-ar' : 'light'}-rail-${id}-beside`);
      await evaluate(`${STORE}.select([${js(first)}])`);
      await evaluate('window.lineweightEditor.session()?.focus()');
      await press(id === 'mindmap' ? KEYS.Tab : KEYS.Enter);
      await need("!!document.querySelector('.drawsmith-text-field')", 3000);
      await browser.insertText('Renamed');
      await press(KEYS.Enter);
      await need("!document.querySelector('.drawsmith-text-field')", 3000);
      const edited = await evaluate<boolean>(
        `${STORE}.getState().doc.nodes.some(n => n.label === 'Renamed' && n.x === undefined)`
      );
      check(
        `${tag}: the ${id} tile adds it beside the sample as one region in one undo step named for it, edited in place`,
        !tile.refused && named && steps === stepsBefore + 1 && edited,
        JSON.stringify({ tile, named, stepsBefore, steps, edited })
      );
      await evaluate(
        `(() => { const s = ${STORE}; while (s.getState().history.undo.length > ${stepsBefore} && s.undo()); })()`
      );
      await need(
        `${STORE}.getState().history.undo.length === ${stepsBefore}`,
        3000
      );
    }

    // Found by name and chosen by key: added beside as one undo step
    // named for it, with what it added selected.
    await closePanel();
    await openPanel();
    const org = nameOf('org');
    await browser.insertText(org);
    await need(`document.querySelectorAll(${js(TILES)}).length === 1`, 3000);
    const orgOption = await evaluate<string>(
      `document.querySelector(${js(TILES)}).id`
    );
    for (let i = 0; i < 12; i++) {
      if (
        await evaluate<boolean>(
          `document.activeElement?.getAttribute('aria-activedescendant') === ${js(orgOption)}`
        )
      )
        break;
      await press(KEYS.ArrowDown);
    }
    let before = await storeNodeIds();
    const steps = (await docCounts()).steps;
    await press(KEYS.Enter);
    await need(
      `${STORE}.getState().doc.nodes.length === ${before.length + 6}`,
      10_000
    );
    let got = await addedNow(before);
    const keyedNamed = await stepNamed(words.templateAddedStep(org));
    const keyedSteps = (await docCounts()).steps;
    const keyedFocused = await until(
      "document.activeElement?.classList.contains('drawsmith-diagram') ?? false",
      2000
    );
    await Bun.sleep(700);
    await picture(`editor-${rtl ? 'dark-ar' : 'light'}-rail-template-added`);
    check(
      `${tag}: the keys reach the org chart found by name, and Enter adds it beside as one undo step named for it, selected, with focus on the canvas`,
      keyedNamed &&
        keyedFocused &&
        keyedSteps === steps + 1 &&
        got.ids.length === 6 &&
        got.ids.every(id => got.selected.includes(id)) &&
        !(await exists(PANEL)),
      JSON.stringify({ got, keyedNamed, steps, keyedSteps, keyedFocused })
    );
    await evaluate(`${STORE}.undo()`);
    await need(
      `${STORE}.getState().doc.nodes.length === ${before.length}`,
      3000
    );

    // Chosen by pointer.
    await openPanel();
    before = await storeNodeIds();
    await click(await centreOf(`${TILES}[data-id=flowchart]`));
    await need(
      `${STORE}.getState().doc.nodes.length > ${before.length}`,
      10_000
    );
    got = await addedNow(before);
    check(
      `${tag}: a click on the flowchart adds it beside, named for it and selected`,
      (await stepNamed(words.templateAddedStep(nameOf('flowchart')))) &&
        got.ids.length > 0 &&
        got.ids.every(id => got.selected.includes(id)),
      JSON.stringify(got)
    );
    await evaluate(`${STORE}.undo()`);
    await need(
      `${STORE}.getState().doc.nodes.length === ${before.length}`,
      3000
    );

    // Dragged onto the canvas: its top left lands where it is let go.
    await settle();
    const drop = await emptyPoint();
    await openPanel();
    before = await storeNodeIds();
    // By hand rather than with `drag`, for a picture while it is held.
    const grab = await centreOf(`${TILES}[data-id=org]`);
    await browser.mouse('move', grab);
    await browser.mouse('down', grab, { clickCount: 1 });
    for (let i = 1; i <= 12; i++) {
      const t = i / 12;
      await browser.mouse(
        'move',
        {
          x: grab.x + (drop.x - grab.x) * t,
          y: grab.y + (drop.y - grab.y) * t,
        },
        { pressed: true }
      );
      await Bun.sleep(16);
    }
    const ghostShown = await until(
      "!!document.querySelector('[data-slot=template-ghost] [data-slot=template-picture][data-state=ready]')",
      2000
    );
    await picture(`editor-${rtl ? 'dark-ar' : 'light'}-rail-template-dragged`);
    await browser.mouse('up', drop, { clickCount: 1 });
    await need(
      `${STORE}.getState().doc.nodes.length === ${before.length + 6}`,
      10_000
    );
    const landed = await evaluate<{
      at: Point;
      x: number;
      y: number;
      named: boolean;
    }>(`(() => {
      const s = ${STORE}.getState();
      const was = new Set(${js(before)});
      const nodes = s.doc.nodes.filter(n => !was.has(n.id));
      const at = window.lineweightEditor.session().viewport.toCanvas(${drop.x}, ${drop.y});
      return { at, x: Math.min(...nodes.map(n => n.x)), y: Math.min(...nodes.map(n => n.y)), named: s.history.undo[0]?.name.label === ${js(words.templateAddedStep(org))} };
    })()`);
    await Bun.sleep(700);
    await picture(`editor-${rtl ? 'dark-ar' : 'light'}-rail-template-dropped`);
    check(
      `${tag}: the org chart dragged onto the canvas lands with its top left at the pointer, as one step named for it`,
      ghostShown &&
        landed.named &&
        Math.abs(landed.x - landed.at.x) <= 1 &&
        Math.abs(landed.y - landed.at.y) <= 1 &&
        !(await exists('[data-slot=template-ghost]')),
      JSON.stringify(landed)
    );
    await evaluate(`${STORE}.undo()`);

    // The last row opens the dialog, reached by key.
    await openPanel();
    await press(KEYS.ArrowUp);
    await need(
      `document.querySelector(${js(`${PANEL} [data-slot=all-templates]`)})?.getAttribute('aria-selected') === 'true'`,
      2000
    );
    await press(KEYS.Enter);
    check(
      `${tag}: the row at the end, reached by key, opens the template dialog`,
      await dialogDrawn()
    );
    await closeDialog();
    check(
      `${tag}: no console errors or warnings`,
      browser.errors.length === 0,
      browser.errors.slice(0, 3).join(' | ')
    );
  }
  // On an empty canvas a template chosen there becomes the diagram.
  await openTemplates('?sample=empty', true);
  await openPanel();
  await click(await centreOf(`${TILES}[data-id=kanban]`));
  await need(`${STORE}.getState().doc.groups?.length === 4`, 10_000);
  check(
    'templates under More shapes: on an empty canvas the board becomes the diagram, named as the dialog names it',
    await stepNamed(
      EDITOR_LABELS.templateStartedStep(
        DEFAULT_TEMPLATES.find(t => t.id === 'kanban')?.name ?? ''
      )
    )
  );
  await openTemplates('?templates=none', false);
  await openPanel();
  const noTemplates =
    !(await exists(`${PANEL} [data-slot=template-group]`)) &&
    (await exists(`${PANEL} [data-slot=shape-option]`));
  await closePanel();
  check(
    'templates under More shapes: a host that gives no templates sees no Templates part',
    noTemplates
  );

  // A frame round lifelines (Mermaid's `box`): Delete takes its
  // lifelines and their messages, as every frame's does, so the menu
  // shows Ungroup, which keeps them, right beside it.
  {
    await evaluate(
      `${STORE}.load(${js({
        version: 1,
        kind: 'sequence',
        groups: [{ id: 'shop', label: 'Shop' }],
        nodes: [
          { id: 'u', label: 'User', shape: 'lifeline' },
          { id: 'w', label: 'Web', shape: 'lifeline', group: 'shop' },
          { id: 'a', label: 'API', shape: 'lifeline', group: 'shop' },
        ],
        edges: [
          { id: 'm0', from: 'u', to: 'w', variant: 'message', label: 'open' },
          { id: 'm1', from: 'w', to: 'a', variant: 'message', label: 'load' },
        ],
      })})`
    );
    await need(
      `window.lineweightEditor.session()?.getStatus() === 'ok' && (window.lineweightEditor.session()?.getGeometry()?.nodes.length ?? 0) === 3`,
      10_000
    );
    await evaluate(
      `${STORE}.select(['shop']); window.lineweightEditor.session().focus()`
    );
    await press(KEYS.F10, SHIFT);
    await need(`!!document.querySelector(${js(MENU)})`, 3000);
    const boxRows = await evaluate<string[]>(
      `[...document.querySelectorAll(${js(`${MENU} [role=menuitem]`)})].map(e => e.dataset.command ?? e.dataset.action ?? '')`
    );
    await picture('menu-sequence-box');
    await press(KEYS.Escape);
    const at = boxRows.indexOf('deleteElements');
    check(
      'a frame round lifelines: the menu shows Ungroup right before Delete, once',
      at > 0 &&
        boxRows[at - 1] === 'ungroup' &&
        boxRows.filter(r => r === 'ungroup').length === 1,
      boxRows.join(' | ')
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
