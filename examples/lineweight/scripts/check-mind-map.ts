// Builds the gallery, serves it, and edits a mind map region on a free
// canvas in the complete editor on its editor page. Enter on a selected
// topic adds its next sibling and opens its field in the text its siblings
// are drawn in, and Enter in that field keeps what was typed and adds
// nothing. A topic selected alone shows two plus buttons: one on the side
// its children grow, which adds a child, and one below, which adds the
// next sibling; the root shows only the first. Each opens the new topic's
// field, is named for a screen reader, is reached with Alt+F10 and Enter,
// and is large enough for a finger after a tap. The region's hairline and
// chip show only while the pointer is over it or something in it is
// selected, and never on the page that turns them off (`?nomarks`).
// Pictures go to --pictures.
//
//   bun scripts/check-mind-map.ts                    (from examples/lineweight)
//   bun scripts/check-mind-map.ts --pictures /some/folder

import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
import { pageTouch } from '@drawsmith/checks/events';
import {
  js,
  KEYS,
  KNOWN_IN_WEBKIT,
  press,
} from '@drawsmith/checks/page-checks';
import type { DiagramDoc } from '@drawsmith/core';
import { editorPage, SESSION, STORE } from './editor-page.ts';

const HERE = join(import.meta.dir, '..');
const WIDTH = 1440;
const HEIGHT = 900;
const F2: Key = { key: 'F2', code: 'F2', keyCode: 113 };

const ENGINE = engineArgument();
const absent = await missing(ENGINE);
if (absent) {
  console.log(`${absent}: mind map check SKIPPED`);
  process.exit(0);
}

const pictures =
  argument('pictures') ?? mkdtempSync(join(tmpdir(), 'lineweight-mind-map-'));
mkdirSync(pictures, { recursive: true });

const DIST = buildExample(HERE);
const server = serveFolder(DIST);
const browser: Driver = await openBrowser(ENGINE, {
  width: WIDTH,
  height: HEIGHT,
});
const stopWatchdog = startWatchdog('lineweight mind map check', async () => {
  await browser.close();
  server.stop();
});
const checks = createChecks(ENGINE, KNOWN_IN_WEBKIT);
const { check } = checks;
console.log(`${ENGINE_NAME[ENGINE]}: ${browser.version}`);

const page = editorPage(browser, server.origin);
const { evaluate, need } = page;
const key = (k: Key, modifiers = 0) => press(browser, k, modifiers);

/** A mind map region beside a free node. */
const MAP: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'free', label: 'Free', x: 0, y: 0, w: 120, h: 48 },
    { id: 'root', label: 'Launch', group: 'map' },
    { id: 'a', label: 'Press', group: 'map' },
    { id: 'a1', label: 'Write the note', group: 'map' },
    { id: 'a2', label: 'Call the paper', group: 'map' },
    { id: 'b', label: 'Video', group: 'map' },
  ],
  edges: [
    { id: 'ra', from: 'root', to: 'a', toHead: 'none' },
    { id: 'aa1', from: 'a', to: 'a1', toHead: 'none' },
    { id: 'aa2', from: 'a', to: 'a2', toHead: 'none' },
    { id: 'rb', from: 'root', to: 'b', toHead: 'none' },
  ],
  groups: [
    {
      id: 'map',
      label: 'Ideas',
      frame: false,
      layout: { name: 'radial' },
      x: 400,
      y: 200,
    },
  ],
};

async function picture(name: string): Promise<void> {
  await Bun.sleep(250);
  writeFileSync(join(pictures, `${name}.png`), await browser.screenshot());
}

/** Where an element is drawn, on screen: a node's or group's box at
 *  fractions of its width and height, or an edge's middle point. */
function onScreen(id: string, fx = 0.5, fy = 0.5): Promise<Point> {
  return evaluate<Point>(`(() => {
    const s = ${SESSION};
    const g = s.getGeometry();
    const b = g.nodes.find(n => n.id === ${js(id)}) ?? g.groups.find(n => n.id === ${js(id)});
    if (b) return s.viewport.toClient(b.x + b.w * ${fx}, b.y + b.h * ${fy});
    const e = g.edges.find(n => n.id === ${js(id)});
    const a = e.points[0], z = e.points[e.points.length - 1];
    return s.viewport.toClient((a.x + z.x) / 2, (a.y + z.y) / 2);
  })()`);
}

async function click(at: Point, modifiers = 0): Promise<void> {
  await browser.mouse('move', at, { modifiers });
  await browser.mouse('down', at, { clickCount: 1, modifiers });
  await browser.mouse('up', at, { clickCount: 1, modifiers });
  await Bun.sleep(150);
}

/** Selects `ids` and gives the canvas focus, so keys reach the session. */
async function pick(...ids: string[]): Promise<void> {
  await page.select(...ids);
  await evaluate(`${SESSION}.focus()`);
  await Bun.sleep(60);
}

/** Opens the editor with nothing drawn and loads `doc` into it, with
 *  `more` added to the address. */
async function open(doc: DiagramDoc, more = ''): Promise<void> {
  if (!(await page.load(`?sample=empty${more}`, 0)))
    throw new Error('the empty editor did not load');
  await evaluate(`${STORE}.load(${js(doc)})`);
  await need(
    `(${SESSION}?.getGeometry()?.nodes.length ?? 0) >= ${doc.nodes.length} && ${SESSION}.getStatus() === 'ok'`
  );
  await evaluate(`${SESSION}.viewport.fit()`);
  await Bun.sleep(500);
}

/** The field open on the canvas, if any. */
type Field = { id: string; fontWeight: number; fontSize: number } | null;
const field = () =>
  evaluate<Field>(`(() => {
    const f = ${SESSION}.getOverlay().field;
    return f ? { id: f.id, fontWeight: f.fontWeight, fontSize: f.fontSize } : null;
  })()`);
const labelOf = (id: string) =>
  evaluate<string | null>(
    `${STORE}.getState().doc.nodes.find(n => n.id === ${js(id)})?.label ?? null`
  );
const kidsOf = (id: string) =>
  evaluate<string[]>(
    `${STORE}.getState().doc.edges.filter(e => e.from === ${js(id)}).map(e => e.to)`
  );
const selection = () => evaluate<string[]>(`${STORE}.getState().selection`);
const nodeCount = () =>
  evaluate<number>(`${STORE}.getState().doc.nodes.length`);

/** A plus button on screen: its command, name, centre and size. */
type Plus = { command: string; name: string; x: number; y: number; w: number };
// The buttons are the mind map kind's handles, drawn on the canvas: read
// from the overlay, each with the word a screen reader is told and the
// side of the area a press finds it in (a finger's after a tap).
const pluses = (finger = false) =>
  evaluate<Plus[]>(`(() => {
    const s = ${SESSION};
    const o = s.getOverlay();
    const drawn = new Set([...document.querySelectorAll('[data-drawsmith-overlay=kindHandles]')]
      .map(g => g.getAttribute('data-drawsmith-handle')));
    return o.kindHandles.filter(h => drawn.has(h.name)).map(h => {
      const at = s.viewport.toClient(h.x, h.y);
      return { command: h.name, name: h.word, x: at.x, y: at.y,
        w: ${finger} ? o.feel.touch.hit : o.feel.handle.hit };
    });
  })()`);
/** A node's box on screen. */
const screenBox = (id: string) =>
  evaluate<{ x: number; y: number; w: number; h: number }>(`(() => {
    const s = ${SESSION};
    const b = s.getGeometry().nodes.find(n => n.id === ${js(id)});
    const a = s.viewport.toClient(b.x, b.y), z = s.viewport.toClient(b.x + b.w, b.y + b.h);
    return { x: a.x, y: a.y, w: z.x - a.x, h: z.y - a.y };
  })()`);
/** Waits for the plus buttons to settle by the selection. */
async function settled(finger = false): Promise<Plus[]> {
  await Bun.sleep(250);
  return pluses(finger);
}

try {
  // B: Enter on a topic, and Enter in its field.
  await open(MAP);
  await pick('a1');
  await key(F2);
  await Bun.sleep(150);
  const own = await field();
  await key(KEYS.Escape);
  await Bun.sleep(100);
  await click(await onScreen('a1'));
  await key(KEYS.Enter);
  await Bun.sleep(300);
  const [made] = await selection();
  const opened = await field();
  check(
    'Enter on a topic adds its next sibling and opens its field',
    made !== undefined &&
      made !== 'a1' &&
      opened?.id === made &&
      JSON.stringify(await kidsOf('a')) === JSON.stringify(['a1', made, 'a2']),
    `${made} ${JSON.stringify(opened)} ${JSON.stringify(await kidsOf('a'))}`
  );
  check(
    'the new topic is written in the text its siblings are drawn in',
    own !== null &&
      opened?.fontWeight === own.fontWeight &&
      opened?.fontSize === own.fontSize,
    `${JSON.stringify(own)} ${JSON.stringify(opened)}`
  );
  await browser.insertText('Hello');
  await Bun.sleep(150);
  await picture('enter-typing');
  const before = await nodeCount();
  await key(KEYS.Enter);
  await Bun.sleep(300);
  check(
    'Enter in the field keeps the text, closes the field and adds nothing',
    (await labelOf(made as string)) === 'Hello' &&
      (await labelOf('a1')) === 'Write the note' &&
      (await field()) === null &&
      (await nodeCount()) === before,
    `${await labelOf(made as string)} ${await labelOf('a1')} ${await nodeCount()} ${before}`
  );
  await picture('enter-done');

  // C: the plus buttons by a selected topic.
  await open(MAP);
  await pick('a1');
  let shown = await settled();
  const a1 = await screenBox('a1');
  const childBtn = shown.find(b => b.command === 'addChild');
  const siblingBtn = shown.find(b => b.command === 'addSibling');
  await picture('plus-leaf');
  check(
    'a topic shows a child button on the side its children grow and a sibling button below',
    shown.length === 2 &&
      !!childBtn &&
      childBtn.x > a1.x + a1.w &&
      childBtn.y > a1.y &&
      childBtn.y < a1.y + a1.h &&
      !!siblingBtn &&
      siblingBtn.y > a1.y + a1.h &&
      siblingBtn.x > a1.x &&
      siblingBtn.x < a1.x + a1.w,
    `${JSON.stringify(shown)} ${JSON.stringify(a1)}`
  );
  check(
    'both buttons are named for a screen reader',
    shown.every(b => b.name.length > 0) &&
      new Set(shown.map(b => b.name)).size === 2,
    shown.map(b => b.name).join(' | ')
  );
  await pick('b');
  shown = await settled();
  const b = await screenBox('b');
  const leftChild = shown.find(x => x.command === 'addChild');
  check(
    'on the left of the root the child button is on the left',
    !!leftChild && leftChild.x < b.x,
    `${JSON.stringify(leftChild)} ${JSON.stringify(b)}`
  );
  await pick('root');
  shown = await settled();
  await picture('plus-root');
  check(
    'the root shows only the child button',
    shown.length === 1 && shown[0]?.command === 'addChild',
    JSON.stringify(shown)
  );
  await pick('free');
  check(
    'a node outside the map shows no plus buttons',
    (await settled()).length === 0
  );

  await pick('a1');
  shown = await settled();
  let n0 = await nodeCount();
  await click(shown.find(x => x.command === 'addChild') as Point);
  await Bun.sleep(300);
  let [added] = await selection();
  check(
    'the child button adds a child and opens its field',
    (await nodeCount()) === n0 + 1 &&
      JSON.stringify(await kidsOf('a1')) === JSON.stringify([added]) &&
      (await field())?.id === added &&
      (await pluses()).length === 0,
    `${added} ${JSON.stringify(await field())} ${JSON.stringify(await kidsOf('a1'))}`
  );
  await key(KEYS.Escape);
  await pick('a1');
  shown = await settled();
  n0 = await nodeCount();
  await click(shown.find(x => x.command === 'addSibling') as Point);
  await Bun.sleep(300);
  [added] = await selection();
  check(
    'the sibling button adds the next sibling and opens its field',
    (await nodeCount()) === n0 + 1 &&
      JSON.stringify(await kidsOf('a')) ===
        JSON.stringify(['a1', added, 'a2']) &&
      (await field())?.id === added,
    `${added} ${JSON.stringify(await kidsOf('a'))}`
  );
  await key(KEYS.Escape);

  // By keyboard: Alt+F10 from the canvas reaches the child button.
  await pick('a2');
  await settled();
  await key(KEYS.F10, ALT);
  await Bun.sleep(150);
  // The keys are on a handle of the canvas: the one the overlay marks.
  const focused = await evaluate<string | null>(
    `${SESSION}.getOverlay().kindHandles.find(h => h.focused)?.name ?? null`
  );
  n0 = await nodeCount();
  await key(KEYS.Enter);
  await Bun.sleep(300);
  [added] = await selection();
  check(
    'Alt+F10 reaches the child button and Enter on it adds a child with its field open',
    focused === 'addChild' &&
      (await nodeCount()) === n0 + 1 &&
      JSON.stringify(await kidsOf('a2')) === JSON.stringify([added]) &&
      (await field())?.id === added,
    `${focused} ${added} ${JSON.stringify(await kidsOf('a2'))}`
  );
  await key(KEYS.Escape);

  // By finger: a tap on a topic gives buttons a finger can take.
  const at = await onScreen('a1');
  await pick('a1');
  await evaluate(pageTouch('start', [{ id: 1, x: at.x, y: at.y }]));
  await evaluate(pageTouch('end', []));
  shown = await settled(true);
  await picture('plus-finger');
  check(
    'after a tap the buttons are large enough for a finger',
    shown.length === 2 && shown.every(x => x.w >= 44),
    JSON.stringify(shown)
  );
  n0 = await nodeCount();
  // A finger a little off the sibling button's middle still takes it.
  const tap = shown.find(x => x.command === 'addSibling') as Plus;
  await evaluate(pageTouch('start', [{ id: 2, x: tap.x + 12, y: tap.y + 12 }]));
  await evaluate(pageTouch('end', []));
  await Bun.sleep(300);
  check(
    'a tap on the sibling button adds a topic',
    (await nodeCount()) === n0 + 1
  );
  await key(KEYS.Escape);

  // D: the region's hairline and chip.
  const marked = () =>
    evaluate<number>(
      `document.querySelectorAll('.drawsmith-region, .drawsmith-region-chip').length`
    );
  await open(MAP);
  const away = await onScreen('free', 0.5, 2.5);
  await browser.mouse('move', away);
  await Bun.sleep(150);
  const atRest = await marked();
  await browser.mouse('move', await onScreen('a1'));
  await Bun.sleep(150);
  const hovered = await marked();
  await browser.mouse('move', away);
  await Bun.sleep(150);
  const left = await marked();
  await pick('a1');
  await Bun.sleep(150);
  const selected = await marked();
  await picture('marks-selected');
  await pick('free');
  await Bun.sleep(150);
  const elsewhere = await marked();
  check(
    'the hairline and chip show only while hovered or holding the selection',
    atRest === 0 &&
      hovered === 2 &&
      left === 0 &&
      selected === 2 &&
      elsewhere === 0,
    `${atRest} ${hovered} ${left} ${selected} ${elsewhere}`
  );
  await open(MAP, '&nomarks');
  await browser.mouse('move', await onScreen('a1'));
  await Bun.sleep(150);
  const offHover = await marked();
  await pick('a1');
  await key(KEYS.Escape);
  await Bun.sleep(150);
  const offRegion = await selection();
  check(
    'with region marks off none are drawn, and Escape still selects the region',
    offHover === 0 &&
      (await marked()) === 0 &&
      offRegion.length === 1 &&
      offRegion[0] === 'map',
    `${offHover} ${JSON.stringify(offRegion)}`
  );
  await picture('marks-off');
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

console.log(`pictures in ${pictures}`);
console.log(`\n${checks.summary()}`);
process.exit(checks.failures() > 0 ? 1 : 0);
