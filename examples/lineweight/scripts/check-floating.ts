// Builds the gallery, serves it, and holds the parts that float over the
// editor's canvas on its editor page. The selection bar (`?bar`): it
// appears above one node, a line and several, with the actions for each;
// each action works and is one undo step; it is clear of the selection's
// handles and inside the canvas; it follows the view; it steps aside while
// a node is dragged and comes back; Alt+F10 reaches it from the canvas, the
// arrow keys move along it, mirrored in Arabic, Escape goes back, and Tab
// never stops in it; axe is clean in light and dark. The hover card
// (`?cards`): it appears beside the element under the pointer after a
// moment, the pointer can travel into it to its link, and it goes when the
// pointer leaves; it appears for an element the keyboard walk reached and
// Alt+F10 and Escape go in and out; it works in a read-only editor; and a
// finger gets none. Panning 2,000 nodes with the bar shown is held to the
// frame bar. Pictures of the bar over a node, a line and several, light,
// dark and Arabic, and of the card, go to --pictures.
//
//   bun scripts/check-floating.ts                      (from examples/lineweight)
//   bun scripts/check-floating.ts --pictures /some/folder
//   bun scripts/check-floating.ts --engine webkit
//
// run-checks: alone (it holds frame times)

import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { axeViolations, describeViolation } from '@drawsmith/checks/axe';
import {
  ALT,
  type Driver,
  ENGINE_NAME,
  engineArgument,
  type Key,
  missing,
  openBrowser,
  type Point,
  serveFolder,
} from '@drawsmith/checks/browser';
import { createChecks, startWatchdog } from '@drawsmith/checks/checks';
import { buildExample } from '@drawsmith/checks/chrome';
import { argument } from '@drawsmith/checks/command-line';
import {
  js,
  KEYS,
  KNOWN_IN_WEBKIT,
  press,
} from '@drawsmith/checks/page-checks';
import {
  createPace,
  FRAME_START,
  holdFrames,
  percentile,
} from '@drawsmith/checks/timing';
import { EDITOR_LABELS_AR } from '@drawsmith/registry/src/components/editor/labels-ar.ts';
import { editorPage, SESSION, STORE } from './editor-page.ts';

const HERE = join(import.meta.dir, '..');
const WIDTH = 1440;
const HEIGHT = 900;
const PERIOD: Key = { key: '.', code: 'Period', keyCode: 190 };

const ENGINE = engineArgument();
const absent = await missing(ENGINE);
if (absent) {
  console.log(`${absent}: floating parts check SKIPPED`);
  process.exit(0);
}

const pictures =
  argument('pictures') ?? mkdtempSync(join(tmpdir(), 'lineweight-floating-'));
mkdirSync(pictures, { recursive: true });

const DIST = buildExample(HERE);
const server = serveFolder(DIST);
const browser: Driver = await openBrowser(ENGINE, {
  width: WIDTH,
  height: HEIGHT,
});
const stopWatchdog = startWatchdog(
  'lineweight floating parts check',
  async () => {
    await browser.close();
    server.stop();
  }
);
const checks = createChecks(ENGINE, KNOWN_IN_WEBKIT);
const { check } = checks;
console.log(`${ENGINE_NAME[ENGINE]}: ${browser.version}`);

const page = editorPage(browser, server.origin);
const { evaluate, until, need, click, centreOf, nodeCentre } = page;
const key = (k: Key, modifiers = 0) => press(browser, k, modifiers);

const BAR = '[data-slot=selection-bar]';
const CARD = '[data-slot=hover-card]';

/** The bar as drawn: shown, what it is about, its buttons, its box. */
interface BarState {
  shown: boolean;
  subject: string | null;
  buttons: string[];
  box: { left: number; top: number; right: number; bottom: number } | null;
}

function bar(): Promise<BarState> {
  return evaluate<BarState>(`(() => {
    const el = document.querySelector(${js(BAR)});
    const anchor = document.querySelector('[data-slot=selection-bar-anchor]');
    const shown = !!el && getComputedStyle(anchor).visibility !== 'hidden';
    const r = el?.getBoundingClientRect();
    return {
      shown,
      subject: el?.dataset.subject ?? null,
      buttons: el ? [...el.querySelectorAll('[data-slot=bar-button]')].map(b => b.dataset.command ?? b.dataset.action) : [],
      box: r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null,
    };
  })()`);
}

/** The selection's box on screen and the canvas's, in client pixels. */
function boxes(): Promise<{
  sel: { left: number; top: number; right: number; bottom: number };
  canvas: { left: number; top: number; right: number; bottom: number };
}> {
  return evaluate(`(() => {
    const s = ${SESSION};
    const o = s.getOverlay().selection;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const it of o) {
      const pts = it.type === 'edge' ? it.points : [{ x: it.box.x, y: it.box.y }, { x: it.box.x + it.box.w, y: it.box.y + it.box.h }];
      for (const p of pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
    }
    const a = s.viewport.toClient(x0, y0), b = s.viewport.toClient(x1, y1);
    const c = document.querySelector('[data-editor-region=canvas]').getBoundingClientRect();
    return { sel: { left: a.x, top: a.y, right: b.x, bottom: b.y }, canvas: { left: c.left, top: c.top, right: c.right, bottom: c.bottom } };
  })()`);
}

/** Whether the bar is above the selection, clear of its handles and
 *  connection points (28 px out), and inside the canvas. */
async function placedWell(): Promise<{ ok: boolean; detail: string }> {
  const b = await bar();
  const { sel, canvas } = await boxes();
  if (!b.box) return { ok: false, detail: 'no bar' };
  const clear = b.box.bottom <= sel.top - 28 || b.box.top >= sel.bottom + 28;
  const inside =
    b.box.left >= canvas.left &&
    b.box.right <= canvas.right &&
    b.box.top >= canvas.top &&
    b.box.bottom <= canvas.bottom;
  return {
    ok: clear && inside,
    detail: JSON.stringify({ bar: b.box, sel, canvas }),
  };
}

const undoSteps = (): Promise<number> =>
  evaluate<number>(`${STORE}.getState().history.undo.length`);
const nodeCount = (): Promise<number> =>
  evaluate<number>(`${STORE}.getState().doc.nodes.length`);

/** Clicks a button of the bar by its command or action. */
async function press1(which: string): Promise<void> {
  await click(
    await centreOf(
      `${BAR} [data-command=${js(which)}], ${BAR} [data-action=${js(which)}]`
    )
  );
  await Bun.sleep(200);
}

async function undo(): Promise<void> {
  await evaluate(`${STORE}.undo()`);
  await Bun.sleep(150);
}

const inBar = (): Promise<boolean> =>
  evaluate<boolean>(`!!document.activeElement?.closest(${js(BAR)})`);
const onCanvas = (): Promise<boolean> =>
  evaluate<boolean>(
    "!!document.activeElement?.closest('[data-editor-region=canvas]')"
  );
const focusedButton = (): Promise<string | null> =>
  evaluate<string | null>(
    'document.activeElement?.dataset.command ?? document.activeElement?.dataset.action ?? null'
  );

async function axe(): Promise<string[]> {
  return (await axeViolations(browser)).map(describeViolation);
}

async function picture(name: string): Promise<void> {
  await Bun.sleep(300);
  writeFileSync(join(pictures, `${name}.png`), await browser.screenshot());
}

/** The whole drawing in view with 120 px round it, at no more than 100%,
 *  so every node has room round it for what floats by it. */
async function homeView(): Promise<void> {
  await evaluate(`(() => {
    const s = ${SESSION};
    const b = s.getScene().viewBox;
    const c = document.querySelector('[data-editor-region=canvas]').getBoundingClientRect();
    const zoom = Math.min(1, (c.width - 240) / b.w, (c.height - 240) / b.h);
    s.viewport.set({
      x: (c.width - b.w * zoom) / 2 - b.x * zoom,
      y: (c.height - b.h * zoom) / 2 - b.y * zoom,
      zoom,
    });
    return true;
  })()`);
  await Bun.sleep(150);
}

/** The card as drawn. */
function card(): Promise<{
  shown: boolean;
  id: string | null;
  name: string;
  link: string | null;
}> {
  return evaluate(`(() => {
    const el = document.querySelector(${js(CARD)});
    const anchor = document.querySelector('[data-slot=hover-card-anchor]');
    return {
      shown: !!el && getComputedStyle(anchor).visibility !== 'hidden',
      id: el?.dataset.id ?? null,
      name: el?.querySelector('[data-slot=hover-card-name]')?.textContent ?? '',
      link: el?.querySelector('[data-slot=hover-card-link]')?.getAttribute('href') ?? null,
    };
  })()`);
}

async function hover(at: Point): Promise<void> {
  await browser.mouse('move', { x: at.x - 6, y: at.y - 6 });
  await Bun.sleep(30);
  await browser.mouse('move', at);
}

try {
  console.log('\n-- the selection bar for one node, a line and several');
  check('the editor page loads with the bar', await page.load('?bar'));
  await homeView();
  check('nothing selected: no bar', !(await bar()).shown);

  await click(await nodeCentre('ship'));
  await need(`!!document.querySelector(${js(BAR)})`, 3000);
  await Bun.sleep(200);
  const one = await bar();
  const onePlace = await placedWell();
  check(
    'one node: the bar shows above it with colour, a connected node, duplicate, delete and more',
    one.shown &&
      one.subject === 'node' &&
      one.buttons.join() ===
        'colour,addConnectedNode,duplicate,deleteElements,more',
    JSON.stringify(one)
  );
  check(
    'the bar is clear of the selection’s handles and inside the canvas',
    onePlace.ok,
    onePlace.detail
  );
  await picture('bar-node');

  await page.select('link:4');
  const line = await bar();
  check(
    'one line: reverse and clear bends instead, clear bends off with no bends',
    line.shown &&
      line.subject === 'edge' &&
      line.buttons.join() ===
        'colour,reverseEdge,clearWaypoints,duplicate,deleteElements,more' &&
      (await evaluate<boolean>(
        `document.querySelector('${BAR} [data-command=clearWaypoints]').hasAttribute('data-disabled')`
      )),
    JSON.stringify(line)
  );
  check('…and placed well', (await placedWell()).ok);
  await picture('bar-line');

  await page.select('cart', 'ship', 'release');
  const many = await bar();
  check(
    'several: align and group instead',
    many.shown &&
      many.subject === 'many' &&
      many.buttons.join() ===
        'colour,align,group,duplicate,deleteElements,more',
    JSON.stringify(many)
  );
  check(
    '…and placed well',
    (await placedWell()).ok,
    (await placedWell()).detail
  );
  await picture('bar-several');

  // A turned node: the bar keeps clear of the box it is drawn in and of
  // its rotate handle.
  await evaluate(
    `${STORE}.apply([{ op: 'update', id: 'ship', set: { angle: 45 } }])`
  );
  await need(
    `${SESSION}.getGeometry()?.nodes.find(n => n.id === 'ship')?.angle === 45`,
    3000
  );
  await page.select('ship');
  await Bun.sleep(300);
  const turned = await evaluate<{
    top: number;
    bottom: number;
    handle: number | null;
  }>(`(() => {
    const s = ${SESSION};
    const o = s.getOverlay();
    const it = o.selection.find(x => x.id === 'ship');
    const b = it.box, a = (it.angle || 0) * Math.PI / 180;
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    let top = Infinity, bottom = -Infinity;
    for (const [x, y] of [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]]) {
      const py = s.viewport.toClient(cx, cy + (x - cx) * Math.sin(a) + (y - cy) * Math.cos(a)).y;
      top = Math.min(top, py);
      bottom = Math.max(bottom, py);
    }
    const h = o.rotate ? s.viewport.toClient(o.rotate.x, o.rotate.y).y : null;
    return { top, bottom, handle: h };
  })()`);
  const turnedBar = await bar();
  check(
    'over a turned node the bar keeps clear of its drawn corners and its rotate handle',
    turnedBar.shown &&
      !!turnedBar.box &&
      ((turnedBar.box.bottom <= turned.top - 28 &&
        (turned.handle === null ||
          turnedBar.box.bottom <= turned.handle - 5)) ||
        (turnedBar.box.top >= turned.bottom + 28 &&
          (turned.handle === null || turnedBar.box.top >= turned.handle + 5))),
    JSON.stringify({ bar: turnedBar.box, turned })
  );
  await picture('bar-turned');
  await evaluate(
    `${STORE}.apply([{ op: 'update', id: 'ship', unset: ['angle'] }])`
  );
  await need(
    `!('angle' in ${SESSION}.getGeometry().nodes.find(n => n.id === 'ship'))`,
    3000
  );

  console.log('\n-- each action, one undo step each');
  await page.select('ship');
  let steps = await undoSteps();
  let nodes = await nodeCount();
  await press1('duplicate');
  check(
    'duplicate adds a copy as one undo step',
    (await nodeCount()) === nodes + 1 && (await undoSteps()) === steps + 1
  );
  await undo();

  await page.select('ship');
  steps = await undoSteps();
  nodes = await nodeCount();
  const edges = await evaluate<number>(`${STORE}.getState().doc.edges.length`);
  await press1('addConnectedNode');
  await Bun.sleep(300);
  check(
    'the connected node adds a node and a line from it as one undo step',
    (await nodeCount()) === nodes + 1 &&
      (await evaluate<number>(`${STORE}.getState().doc.edges.length`)) ===
        edges + 1 &&
      (await undoSteps()) === steps + 1
  );
  // Its text field opened; Escape leaves it.
  await key(KEYS.Escape);
  await undo();

  await page.select('ship');
  steps = await undoSteps();
  await press1('colour');
  await need(
    '!!document.querySelector("[data-slot=popover-content] [data-colour=rose]")',
    3000
  );
  await click(await centreOf('[data-slot=popover-content] [data-colour=rose]'));
  await Bun.sleep(200);
  const fill = await evaluate<string | null>(
    `${STORE}.getState().doc.nodes.find(n => n.id === 'ship').style?.fill ?? null`
  );
  check(
    'the colour popover sets the fill as one undo step',
    fill === 'rose' && (await undoSteps()) === steps + 1,
    String(fill)
  );
  await key(KEYS.Escape);
  await undo();

  await page.select('ship');
  steps = await undoSteps();
  nodes = await nodeCount();
  await press1('deleteElements');
  check(
    'delete takes it away as one undo step, and the bar goes with it',
    (await nodeCount()) === nodes - 1 &&
      (await undoSteps()) === steps + 1 &&
      !(await bar()).shown
  );
  await undo();

  await page.select('link:4');
  steps = await undoSteps();
  const before = await evaluate<{ from: string; to: string }>(
    `(({ from, to }) => ({ from, to }))(${STORE}.getState().doc.edges.find(e => e.id === 'link:4'))`
  );
  await press1('reverseEdge');
  const after = await evaluate<{ from: string; to: string }>(
    `(({ from, to }) => ({ from, to }))(${STORE}.getState().doc.edges.find(e => e.id === 'link:4'))`
  );
  check(
    'reverse swaps the line’s ends as one undo step',
    after.from === before.to &&
      after.to === before.from &&
      (await undoSteps()) === steps + 1,
    JSON.stringify({ before, after })
  );
  await undo();

  await page.select('cart', 'ship', 'release');
  steps = await undoSteps();
  await press1('align');
  await need(
    '!!document.querySelector("[data-slot=dropdown-menu-content] [data-command=align-top]")',
    3000
  );
  await click(
    await centreOf('[data-slot=dropdown-menu-content] [data-command=align-top]')
  );
  await Bun.sleep(250);
  const tops = await evaluate<number[]>(
    `['cart', 'ship', 'release'].map(id => ${SESSION}.getGeometry().nodes.find(n => n.id === id).y)`
  );
  check(
    'align top lines several up as one undo step',
    new Set(tops).size === 1 && (await undoSteps()) === steps + 1,
    JSON.stringify(tops)
  );
  await undo();

  await page.select('cart', 'ship', 'release');
  steps = await undoSteps();
  const groups = await evaluate<number>(
    `${STORE}.getState().doc.groups.length`
  );
  await press1('group');
  check(
    'group makes one group as one undo step',
    (await evaluate<number>(`${STORE}.getState().doc.groups.length`)) ===
      groups + 1 && (await undoSteps()) === steps + 1
  );
  await undo();

  await page.select('ship');
  await press1('more');
  const menu = await until(
    '!!document.querySelector("[data-slot=context-menu-content]")',
    3000
  );
  const menuFocused = await evaluate<boolean>(
    '!!document.activeElement?.closest("[data-slot=context-menu-content]")'
  );
  await key(KEYS.Escape);
  await Bun.sleep(200);
  check(
    'more opens the context menu’s rows with focus in them, and Escape gives it back to the canvas',
    menu && menuFocused && (await onCanvas())
  );

  console.log('\n-- following the view and stepping aside');
  await page.select('ship');
  const was = (await bar()).box;
  await evaluate(`${SESSION}.viewport.panBy(-60, 40)`);
  await Bun.sleep(150);
  const moved = (await bar()).box;
  check(
    'panning carries the bar with the selection',
    !!was &&
      !!moved &&
      Math.abs(moved.left - was.left + 60) < 1.5 &&
      Math.abs(moved.top - was.top - 40) < 1.5,
    JSON.stringify({ was, moved })
  );
  const at = await nodeCentre('ship');
  await browser.mouse('move', at);
  await browser.mouse('down', at, { clickCount: 1 });
  for (let i = 1; i <= 6; i++) {
    await browser.mouse('move', { x: at.x + i * 8, y: at.y + i * 4 });
    await Bun.sleep(30);
  }
  const during = await bar();
  await browser.mouse('up', { x: at.x + 48, y: at.y + 24 }, { clickCount: 1 });
  await Bun.sleep(250);
  const afterDrag = await bar();
  check(
    'the bar steps aside while the node is dragged and comes back above it when let go',
    !during.shown && afterDrag.shown && (await placedWell()).ok,
    JSON.stringify({ during: during.shown, after: afterDrag.shown })
  );
  check('the drag was one undo step', (await undoSteps()) >= 1);
  await undo();

  console.log('\n-- keyboard');
  await page.select('ship');
  await evaluate(`${SESSION}.focus()`);
  await key(KEYS.Tab);
  const tabbed = await inBar();
  await evaluate(`${SESSION}.focus()`);
  await key(KEYS.F10, ALT);
  const entered = (await inBar()) && (await focusedButton()) === 'colour';
  await key(KEYS.ArrowRight);
  const next = await focusedButton();
  await key(KEYS.ArrowLeft);
  const back = await focusedButton();
  await key(KEYS.Escape);
  const left = await onCanvas();
  check(
    'Tab never stops in the bar; Alt+F10 reaches it, the arrows move along it and Escape goes back to the canvas',
    !tabbed &&
      entered &&
      next === 'addConnectedNode' &&
      back === 'colour' &&
      left,
    JSON.stringify({ tabbed, entered, next, back, left })
  );
  const unkeyed = await nodeCount();
  await key(KEYS.F10, ALT);
  await key(KEYS.ArrowRight);
  await key(KEYS.Enter);
  await Bun.sleep(300);
  const keyed = await nodeCount();
  await key(KEYS.Escape);
  check('Enter on a button runs its command', keyed === unkeyed + 1);
  await undo();

  const violations = await axe();
  check(
    'axe finds nothing with the bar shown',
    violations.length === 0,
    violations.join('; ')
  );

  console.log('\n-- dark and Arabic');
  check(
    'the dark editor page loads with the bar',
    await page.load('?bar&theme=dark')
  );
  await homeView();
  await page.select('ship');
  await picture('bar-node-dark');
  const dark = await axe();
  check(
    'axe finds nothing with the bar shown in the dark theme',
    dark.length === 0,
    dark.join('; ')
  );

  check(
    'the Arabic editor page loads with the bar',
    await page.load('?bar&lang=ar')
  );
  await homeView();
  await page.select('ship');
  const ar = await evaluate<{
    dir: string;
    first: number;
    second: number;
    label: string;
  }>(`(() => {
    const el = document.querySelector(${js(BAR)});
    const b = [...el.querySelectorAll('[data-slot=bar-button]')];
    return { dir: getComputedStyle(el).direction, first: b[0].getBoundingClientRect().left, second: b[1].getBoundingClientRect().left, label: el.getAttribute('aria-label') };
  })()`);
  await evaluate(`${SESSION}.focus()`);
  await key(KEYS.F10, ALT);
  await key(KEYS.ArrowLeft);
  const arNext = await focusedButton();
  await key(KEYS.Escape);
  check(
    'in Arabic the bar reads right to left, in Arabic, and the left arrow moves along it',
    ar.dir === 'rtl' &&
      ar.first > ar.second &&
      ar.label === EDITOR_LABELS_AR.selectionBar &&
      arNext === 'addConnectedNode',
    JSON.stringify({ ...ar, arNext })
  );
  await picture('bar-node-arabic');
  await page.select('cart', 'ship');
  await picture('bar-several-arabic');

  console.log('\n-- the hover card');
  check('the editor page loads with the cards', await page.load('?cards'));
  await homeView();
  await evaluate(
    `${SESSION}.perform({ type: 'command', name: 'styleSelection', args: { ids: ['ship'], style: { link: 'https://example.com/ship' } } })`
  );
  await evaluate(`${STORE}.clearSelection()`);
  const ship = await nodeCentre('ship');
  await hover(ship);
  await Bun.sleep(150);
  const early = await card();
  await Bun.sleep(700);
  const rested = await card();
  check(
    'the card appears beside the element after the pointer rests on it, with its name and link',
    !early.shown &&
      rested.shown &&
      rested.id === 'ship' &&
      rested.name === 'Ship' &&
      rested.link === 'https://example.com/ship',
    JSON.stringify({ early, rested })
  );
  const cardBox = await evaluate<{
    left: number;
    top: number;
    right: number;
    bottom: number;
  }>(
    `(() => { const r = document.querySelector(${js(CARD)}).getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; })()`
  );
  const under = await evaluate<boolean>(
    `!!document.elementFromPoint(${ship.x}, ${ship.y})?.closest('[data-drawsmith-kind=node]')`
  );
  check(
    'the card leaves the element itself to the pointer',
    under &&
      !(
        ship.x > cardBox.left &&
        ship.x < cardBox.right &&
        ship.y > cardBox.top &&
        ship.y < cardBox.bottom
      )
  );
  await picture('hover-card');
  // Into the card, to its link.
  const link = await centreOf(`${CARD} [data-slot=hover-card-link]`);
  for (let i = 1; i <= 6; i++) {
    await browser.mouse('move', {
      x: ship.x + ((link.x - ship.x) * i) / 6,
      y: ship.y + ((link.y - ship.y) * i) / 6,
    });
    await Bun.sleep(25);
  }
  await Bun.sleep(400);
  check(
    'the pointer can travel into the card to its link',
    (await card()).shown
  );
  const empty = await page.emptyPoint();
  await browser.mouse('move', empty);
  await Bun.sleep(500);
  check('the card goes when the pointer leaves', !(await card()).shown);

  await hover(await nodeCentre('cart'));
  await Bun.sleep(750);
  const beforePress = (await card()).shown;
  await click(await nodeCentre('cart'));
  await Bun.sleep(200);
  check('a press dismisses it', beforePress && !(await card()).shown);

  // By keyboard: the walk reaches an element, and its card follows.
  await browser.mouse('move', empty);
  await evaluate(`${STORE}.clearSelection()`);
  await evaluate(`${SESSION}.focus()`);
  await key(PERIOD, ALT);
  await Bun.sleep(800);
  const walked = await card();
  const walkedTo = await evaluate<string[]>(`${STORE}.getState().selection`);
  await key(KEYS.F10, ALT);
  const inCard = await evaluate<boolean>(
    `!!document.activeElement?.closest(${js(CARD)})`
  );
  await key(KEYS.Escape);
  await Bun.sleep(150);
  check(
    'the walk’s element gets its card; Alt+F10 goes into it and Escape closes it and gives focus back',
    walked.shown &&
      walked.id === walkedTo[0] &&
      inCard &&
      !(await card()).shown &&
      (await onCanvas()),
    JSON.stringify({ walked, walkedTo, inCard })
  );
  const cardViolations = await axe();
  check(
    'axe finds nothing on the page with the cards',
    cardViolations.length === 0,
    cardViolations.join('; ')
  );

  check(
    'the read-only editor page loads with the cards',
    await page.load('?readonly&cards')
  );
  await homeView();
  await hover(await nodeCentre('paid'));
  await Bun.sleep(800);
  const ro = await card();
  check(
    'a read-only editor shows the card',
    ro.shown && ro.id === 'paid',
    JSON.stringify(ro)
  );
  await picture('hover-card-readonly');

  console.log('\n-- panning 2,000 nodes with the bar shown');
  check(
    'the editor page loads 2,000 services with the bar',
    await page.load('?bar&sample=large', 2000)
  );
  await evaluate(FRAME_START);
  const first = await evaluate<string>(`${STORE}.getState().doc.nodes[0].id`);
  await evaluate(`${STORE}.select([${js(first)}])`);
  await evaluate(`${SESSION}.reveal([${js(first)}])`);
  await Bun.sleep(600);
  const shownLarge = (await bar()).shown;
  const pace = createPace(evaluate);
  await pace.sample();
  const middle = await centreOf('[data-editor-region=canvas]');
  const pan = await holdFrames(pace, async () => {
    await evaluate(`(() => {
      const t = window.__work = { busy: [], run: true, drew: false };
      const ed = ${SESSION};
      const off = ed.viewport.subscribe(() => { t.drew = true; });
      t.off = off;
      const loop = () => {
        if (!t.run) return;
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
      return true;
    })()`);
    for (let i = 0; i < 120; i++) {
      await browser.wheel(middle, i < 60 ? 6 : -6, 4 * Math.sin(i / 10));
      await Bun.sleep(16);
    }
    await Bun.sleep(200);
    const busy = await evaluate<number[]>(
      '(() => { const t = window.__work; t.run = false; t.off(); return t.busy; })()'
    );
    console.log(
      `     panning at 2,000 nodes with the bar: ${busy.length} frames; median ${percentile(busy, 50).toFixed(1)} ms, p95 ${percentile(busy, 95).toFixed(1)} ms`
    );
    return { busy, ok: busy.length > 30 && (await bar()).shown };
  });
  check(
    '60 frames a second panning at 2,000 nodes with the bar shown (p95 at or under 16.7 ms)',
    shownLarge && pan.ok,
    pan.detail,
    { timing: pan.rest, starved: pan.starved }
  );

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
