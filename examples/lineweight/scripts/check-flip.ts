// Builds the gallery, serves it, and flips nodes in the complete editor on
// its editor page. The inspector's two flip buttons beside the quarter
// turn buttons mirror a selected node in place, and the context menu's
// Flip across and Flip down rows mirror several shapes with a line between
// them as one picture. After each press the drawn outline is read where
// the shape's flat and rounded sides are, the lines' drawn ends are read
// against the boxes, and each press is one undo step. With rotation
// switched off in the store's policy the buttons do not show and the rows
// are turned off. Pictures go to --pictures.
//
//   bun scripts/check-flip.ts                        (from examples/lineweight)
//   bun scripts/check-flip.ts --engine webkit
//   bun scripts/check-flip.ts --pictures /some/folder

import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  type Driver,
  ENGINE_NAME,
  engineArgument,
  missing,
  openBrowser,
  serveFolder,
} from '@drawsmith/checks/browser';
import { createChecks, startWatchdog } from '@drawsmith/checks/checks';
import { buildExample } from '@drawsmith/checks/chrome';
import { argument } from '@drawsmith/checks/command-line';
import { js, KNOWN_IN_WEBKIT } from '@drawsmith/checks/page-checks';
import type { DiagramDoc } from '@drawsmith/core';
import { editorPage, NODES, SESSION, STORE } from './editor-page.ts';

const HERE = join(import.meta.dir, '..');

const ENGINE = engineArgument();
const absent = await missing(ENGINE);
if (absent) {
  console.log(`${absent}: flip check SKIPPED`);
  process.exit(0);
}

const pictures =
  argument('pictures') ?? mkdtempSync(join(tmpdir(), 'lineweight-flip-'));
mkdirSync(pictures, { recursive: true });

const DIST = buildExample(HERE);
const server = serveFolder(DIST);
const browser: Driver = await openBrowser(ENGINE, { width: 1440, height: 900 });
const stopWatchdog = startWatchdog('lineweight flip check', async () => {
  await browser.close();
  server.stop();
});
const checks = createChecks(ENGINE, KNOWN_IN_WEBKIT);
const { check } = checks;
console.log(`${ENGINE_NAME[ENGINE]}: ${browser.version}`);

const page = editorPage(browser, server.origin);
const { evaluate, need } = page;

const INSPECTOR = '[data-slot=inspector]';
const MENU = '[data-slot=context-menu-content]';
const ANGLE = `${INSPECTOR} [data-field="angle"]`;

/** A delay, flat on its left and round on its right, a trapezoid,
 *  narrow at its top, and a rectangle, with lines between them that
 *  name the sides they leave from. */
const SHAPES: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'd', label: 'Wait', shape: 'delay', x: 80, y: 80, w: 160, h: 80 },
    {
      id: 'z',
      label: 'Load',
      shape: 'trapezoid',
      x: 400,
      y: 80,
      w: 160,
      h: 80,
    },
    { id: 'r', label: 'Done', x: 400, y: 320, w: 160, h: 80 },
  ],
  edges: [
    { id: 'dz', from: 'd', to: 'z', fromPort: 'right', toPort: 'left' },
    { id: 'zr', from: 'z', to: 'r', fromPort: 'bottom', toPort: 'top' },
  ],
};

async function picture(name: string): Promise<void> {
  await Bun.sleep(250);
  writeFileSync(join(pictures, `${name}.png`), await browser.screenshot());
}

async function open(more = ''): Promise<void> {
  if (!(await page.load(`?sample=empty${more}`, 0)))
    throw new Error('the empty editor did not load');
  await evaluate(`${STORE}.load(${js(SHAPES)})`);
  await need(
    `(${SESSION}?.getGeometry()?.nodes.length ?? 0) >= 3 && ${SESSION}.getStatus() === 'ok'`
  );
  await evaluate(`${SESSION}.viewport.fit()`);
  await Bun.sleep(500);
}

/** Which corners of node `id`'s drawn outline are filled, read from the
 *  drawn path: a point just inside each corner of its box. */
type Corners = { tl: boolean; tr: boolean; bl: boolean; br: boolean };
const corners = (id: string) =>
  evaluate<Corners | null>(`(() => {
    const g = document.querySelector(${js(`${NODES}[data-drawsmith-id="${id}"]`)});
    const p = g && g.querySelector('.drawsmith-shape path, path.drawsmith-shape');
    if (!p) return null;
    const b = p.getBBox();
    const at = (x, y) => p.isPointInFill(new DOMPoint(x, y));
    const i = 6;
    return {
      tl: at(b.x + i, b.y + i), tr: at(b.x + b.width - i, b.y + i),
      bl: at(b.x + i, b.y + b.height - i), br: at(b.x + b.width - i, b.y + b.height - i),
    };
  })()`);

/** Where line `id` is drawn to start and end, from its drawn path, and the
 *  boxes of its ends from the session's picture. */
type Box = { x: number; y: number; w: number; h: number };
type Ends = {
  start: [number, number];
  end: [number, number];
  from: Box;
  to: Box;
};
const endsOf = (id: string) =>
  evaluate<Ends | null>(`(() => {
    const s = ${SESSION};
    const g = s.getGeometry();
    const e = g.edges.find(e => e.id === ${js(id)});
    const drawn = document.querySelector(${js(`.drawsmith-diagram [data-drawsmith-kind=edge][data-drawsmith-id="${id}"] path`)});
    if (!e || !drawn) return null;
    const n = (drawn.getAttribute('d').match(/-?[0-9.]+/g) || []).map(Number);
    const box = id => { const b = g.nodes.find(b => b.id === id); return { x: b.x, y: b.y, w: b.w, h: b.h }; };
    const doc = ${STORE}.getState().doc;
    const edge = doc.edges.find(x => x.id === ${js(id)});
    return { start: [n[0], n[1]], end: [n[n.length - 2], n[n.length - 1]], from: box(edge.from), to: box(edge.to) };
  })()`);

/** Which side of `b` the point `p` lies nearest: a line's drawn end
 *  stops short of the box by its arrowhead and meets a slanted side
 *  inside the box. */
function sideOf(p: [number, number], b: Box): string {
  const [x, y] = p;
  const away: [string, number][] = [
    ['left', Math.abs(x - b.x)],
    ['right', Math.abs(x - (b.x + b.w))],
    ['top', Math.abs(y - b.y)],
    ['bottom', Math.abs(y - (b.y + b.h))],
  ];
  away.sort((m, n) => m[1] - n[1]);
  return (away[0] as [string, number])[0];
}

const steps = () => evaluate<number>(`${STORE}.getState().history.undo.length`);
const docText = () =>
  evaluate<string>(`JSON.stringify(${STORE}.getState().doc)`);
const field = <T>(id: string, key: string) =>
  evaluate<T>(
    `${STORE}.getState().doc.nodes.find(n => n.id === ${js(id)})?.${key}`
  );

/** Presses what `selector` finds with the pointer. */
async function press(selector: string): Promise<void> {
  await page.click(await page.centreOf(selector));
  await Bun.sleep(300);
}

/** Opens the context menu on node `id`, with what is selected kept. */
async function menuOn(id: string): Promise<boolean> {
  await page.rightClick(await page.nodeCentre(id));
  return page.until(`!!document.querySelector(${js(MENU)})`, 3000);
}

try {
  // The inspector's buttons, on one node.
  await open();
  await page.select('d');
  await Bun.sleep(300);
  const before = await corners('d');
  const named = await evaluate<string[]>(
    `[...document.querySelectorAll(${js(`${ANGLE} button[data-action^=flip]`)})].map(b => b.dataset.action + ':' + b.getAttribute('aria-label'))`
  );
  check(
    'the inspector shows Flip across and Flip down beside the turn buttons',
    named.join() === 'flip-across:Flip across,flip-down:Flip down',
    JSON.stringify(named)
  );
  let count = await steps();
  let text = await docText();
  await press(`${ANGLE} [data-action=flip-across]`);
  await picture('button-across');
  const across = await corners('d');
  const dz = await endsOf('dz');
  check(
    'Flip across draws the delay round on its left and flat on its right',
    before?.tl === true &&
      before.tr === false &&
      across?.tl === false &&
      across.tr === true,
    JSON.stringify({ before, across })
  );
  check(
    'the line named from its right side now leaves from the left of the box',
    dz !== null && sideOf(dz.start, dz.from) === 'left',
    JSON.stringify(dz)
  );
  check(
    'the press is one undo step that writes the flag and keeps the place',
    (await steps()) === count + 1 &&
      (await field<boolean>('d', 'flipX')) === true &&
      (await field<number>('d', 'x')) === 80,
    `${await steps()} ${count}`
  );
  await evaluate(`${STORE}.undo()`);
  check(
    'undo puts the document back',
    (await docText()) === text,
    await docText()
  );

  await page.select('z');
  await Bun.sleep(300);
  const zBefore = await corners('z');
  count = await steps();
  await press(`${ANGLE} [data-action=flip-down]`);
  await picture('button-down');
  const zDown = await corners('z');
  const zr = await endsOf('zr');
  check(
    'Flip down draws the trapezoid narrow at its bottom',
    zBefore?.tl === false &&
      zBefore.bl === true &&
      zDown?.tl === true &&
      zDown.bl === false,
    JSON.stringify({ zBefore, zDown })
  );
  check(
    'the line named from its bottom now leaves from the top of the box',
    zr !== null && sideOf(zr.start, zr.from) === 'top',
    JSON.stringify(zr)
  );
  check(
    'that press is one undo step too',
    (await steps()) === count + 1 && (await field<boolean>('z', 'flipY')),
    `${await steps()} ${count}`
  );

  // The context menu's rows, on several shapes with a line between them.
  await open();
  await page.select('d', 'z', 'r');
  text = await docText();
  count = await steps();
  const opened = await menuOn('d');
  const rows = await evaluate<string[]>(
    `[...document.querySelectorAll(${js(`${MENU} [data-command=flip]`)})].map(r => r.dataset.call + ':' + r.textContent.trim() + ':' + r.hasAttribute('data-disabled'))`
  );
  check(
    'the context menu offers Flip across and Flip down, both on',
    opened &&
      rows.length === 2 &&
      rows[0]?.startsWith('flip-across:Flip across:') === true &&
      rows[1]?.startsWith('flip-down:Flip down:') === true &&
      rows.every(r => r.endsWith(':false')),
    JSON.stringify(rows)
  );
  await press(`${MENU} [data-call=flip-across]`);
  await picture('menu-across');
  const places = await evaluate<Record<string, number>>(
    `Object.fromEntries(${STORE}.getState().doc.nodes.map(n => [n.id, n.x]))`
  );
  const dDrawn = await corners('d');
  const dzAfter = await endsOf('dz');
  check(
    'Flip across mirrors the three as one picture, one undo step',
    places.d === 400 &&
      places.z === 80 &&
      places.r === 80 &&
      (await steps()) === count + 1,
    JSON.stringify(places)
  );
  check(
    'the delay is drawn round on its left on the right of the picture',
    dDrawn?.tl === false && dDrawn.tr === true,
    JSON.stringify(dDrawn)
  );
  check(
    'the line between them leaves the left of the delay and meets the right of the trapezoid',
    dzAfter !== null &&
      sideOf(dzAfter.start, dzAfter.from) === 'left' &&
      sideOf(dzAfter.end, dzAfter.to) === 'right',
    JSON.stringify(dzAfter)
  );
  count = await steps();
  if (!(await menuOn('z'))) throw new Error('the menu did not open again');
  await press(`${MENU} [data-call=flip-down]`);
  await picture('menu-down');
  const ys = await evaluate<Record<string, number>>(
    `Object.fromEntries(${STORE}.getState().doc.nodes.map(n => [n.id, n.y]))`
  );
  const zrAfter = await endsOf('zr');
  const zFlipped = await corners('z');
  check(
    'Flip down mirrors them top to bottom, one more undo step',
    ys.d === 320 &&
      ys.z === 320 &&
      ys.r === 80 &&
      (await steps()) === count + 1,
    JSON.stringify(ys)
  );
  check(
    'the trapezoid is drawn narrow at its bottom and its line leaves its top',
    zFlipped?.bl === false &&
      zFlipped.tl === true &&
      zrAfter !== null &&
      sideOf(zrAfter.start, zrAfter.from) === 'top' &&
      sideOf(zrAfter.end, zrAfter.to) === 'bottom',
    JSON.stringify({ zFlipped, zrAfter })
  );
  await evaluate(`${STORE}.undo()`);
  await evaluate(`${STORE}.undo()`);
  check(
    'two undo steps put the document back',
    (await docText()) === text,
    await docText()
  );

  // With rotation off the buttons go and the rows are turned off.
  await open();
  await evaluate(
    `${STORE}.setPolicy({ ...${STORE}.getState().policy, abilities: { rotate: false } })`
  );
  await page.select('d');
  await Bun.sleep(300);
  const offButtons = await evaluate<number>(
    `document.querySelectorAll(${js(`${ANGLE} [data-action^=flip]`)}).length`
  );
  await menuOn('d');
  const offRows = await evaluate<string[]>(
    `[...document.querySelectorAll(${js(`${MENU} [data-command=flip]`)})].map(r => String(r.hasAttribute('data-disabled')))`
  );
  check(
    'with rotation off no flip button shows and both rows are turned off',
    offButtons === 0 && offRows.join() === 'true,true',
    `${offButtons} ${JSON.stringify(offRows)}`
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

console.log(`pictures in ${pictures}`);
console.log(`\n${checks.summary()}`);
process.exit(checks.failures() > 0 ? 1 : 0);
