// Builds the gallery, serves it, and holds what a kind of the page's own
// adds to the complete editor (`?kind`, a timeline): its row leads the
// context menu of one of its events in the kind's words and adds an event
// when chosen; its field shows in the inspector for an event and makes it
// a milestone when pressed, as one undo step; the tool rail offers its
// two nodes; and an event is moved to another turn by a drag, which shows
// the line and words of where it would land, and by an arrow key, each
// one undo step. Its handles: the plus beside the last event adds one by
// a press and by the keyboard, the grip under a selected milestone slides
// it, the milestone that ends the timeline is drawn bold, and with the
// plus drawn the page's own way (`?kind=own`) a press on it still adds.
// Pictures go to --pictures.
//
//   bun scripts/check-kinds.ts                    (from examples/lineweight)
//   bun scripts/check-kinds.ts --engine webkit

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
import { KEYS, KNOWN_IN_WEBKIT } from '@drawsmith/checks/page-checks';
import { editorPage, SESSION, STORE } from './editor-page.ts';

const HERE = join(import.meta.dir, '..');
const ADD = 'custom:timeline/addAfter';
const ROW = `[data-slot=context-menu-item][data-command="${ADD}"]`;
const FIELD = '[data-section=kind] [data-field=milestone]';
const PLUS =
  '[data-drawsmith-overlay="kindHandles"][data-drawsmith-handle="addEvent"]';
const GRIP =
  '[data-drawsmith-overlay="kindHandles"][data-drawsmith-handle="slideMilestone"]';

const ENGINE = engineArgument();
const absent = await missing(ENGINE);
if (absent) {
  console.log(`${absent}: kinds check SKIPPED`);
  process.exit(0);
}

const pictures =
  argument('pictures') ?? mkdtempSync(join(tmpdir(), 'lineweight-kinds-'));
mkdirSync(pictures, { recursive: true });

const DIST = buildExample(HERE);
const server = serveFolder(DIST);
const browser: Driver = await openBrowser(ENGINE, { width: 1440, height: 900 });
const stopWatchdog = startWatchdog('lineweight kinds check', async () => {
  await browser.close();
  server.stop();
});
const checks = createChecks(ENGINE, KNOWN_IN_WEBKIT);
const { check } = checks;
console.log(`${ENGINE_NAME[ENGINE]}: ${browser.version}`);

const page = editorPage(browser, server.origin);
const { evaluate, need, exists, centreOf, click } = page;

async function picture(name: string): Promise<void> {
  await Bun.sleep(250);
  writeFileSync(join(pictures, `${name}.png`), await browser.screenshot());
}

const nodeCount = () =>
  evaluate<number>(`${STORE}.getState().doc.nodes.length`);
const shapeOf = (id: string) =>
  evaluate<string | null>(
    `${STORE}.getState().doc.nodes.find(n => n.id === ${JSON.stringify(id)})?.shape ?? null`
  );
const textOf = (selector: string) =>
  evaluate<string>(
    `document.querySelector(${JSON.stringify(selector)})?.textContent ?? ''`
  );

try {
  if (!(await page.load('?kind', 3))) throw new Error('the page did not load');

  // The tool rail offers the kind's two nodes.
  const offered = await evaluate<string[]>(
    `[...document.querySelectorAll('[data-slot=tool-rail] [data-kind-node]')].map(b => b.dataset.kindNode + ':' + b.getAttribute('aria-label'))`
  );
  check(
    'the tool rail offers the kind’s nodes, named in its words',
    offered.join() === 'event:Event,milestone:Milestone',
    offered.join()
  );
  // They come first, before the shapes.
  const railFirst = await evaluate<string>(
    `document.querySelector('[data-slot=tool-rail-shapes] button')?.dataset.kindNode ?? ''`
  );
  check(
    'the kind’s nodes come first in the rail',
    railFirst === 'event',
    railFirst
  );

  // The menu row, in the kind's words, adds an event after the selected one.
  await click(await page.nodeCentre('launch'));
  await page.rightClick(await page.nodeCentre('launch'));
  await need(`!!document.querySelector(${JSON.stringify(ROW)})`);
  const first = await evaluate<string | null>(
    `document.querySelector('[data-slot=context-menu-content] [data-slot=context-menu-item]')?.dataset.command ?? null`
  );
  const rowText = await textOf(ROW);
  await picture('menu');
  check(
    'the kind’s row leads the menu of its event, in its words',
    first === ADD && rowText.startsWith('Add event after'),
    `${first} ${rowText}`
  );
  const before = await nodeCount();
  await click(await centreOf(ROW));
  await need(`${STORE}.getState().doc.nodes.length === ${before + 1}`);
  check('the row adds an event', (await nodeCount()) === before + 1);
  await evaluate(`${STORE}.undo()`);
  await Bun.sleep(200);

  // The inspector's field makes the event a milestone, as one undo step.
  await page.select('launch');
  await need(`!!document.querySelector(${JSON.stringify(FIELD)})`);
  const pressedBefore = await evaluate<string | null>(
    `document.querySelector(${JSON.stringify(FIELD)}).getAttribute('aria-pressed')`
  );
  check(
    'the kind’s field shows for its event, named in its words',
    (await textOf(FIELD)) === 'Milestone' && pressedBefore === 'false',
    `${await textOf(FIELD)} ${pressedBefore}`
  );
  const steps = await evaluate<number>(
    `${STORE}.getState().history.undo.length`
  );
  await click(await centreOf(FIELD));
  await need(
    `${STORE}.getState().doc.nodes.find(n => n.id === 'launch')?.shape === 'diamond'`
  );
  await picture('milestone');
  const pressed = await evaluate<string | null>(
    `document.querySelector(${JSON.stringify(FIELD)}).getAttribute('aria-pressed')`
  );
  check(
    'pressing the field makes a milestone, as one undo step',
    (await shapeOf('launch')) === 'diamond' &&
      pressed === 'true' &&
      (await evaluate<number>(`${STORE}.getState().history.undo.length`)) ===
        steps + 1,
    `${await shapeOf('launch')} ${pressed}`
  );
  await evaluate(`${STORE}.undo()`);
  await need(
    `${STORE}.getState().doc.nodes.find(n => n.id === 'launch')?.shape === 'round'`
  );

  // The kind's own move: an event dragged to the gap between two others
  // shows the line and its words there, and lands as one undo step.
  const order = () =>
    evaluate<string>(`${STORE}.getState().doc.nodes.map(n => n.id).join()`);
  const undoSteps = () =>
    evaluate<number>(`${STORE}.getState().history.undo.length`);
  const from = await page.nodeCentre('founded');
  const launch = await page.nodeCentre('launch');
  const today = await page.nodeCentre('today');
  const gap = { x: (launch.x + today.x) / 2 + 6, y: from.y + 4 };
  const stepsBefore = await undoSteps();
  await browser.mouse('move', from);
  await browser.mouse('down', from, { clickCount: 1 });
  for (let i = 1; i <= 6; i++)
    await browser.mouse('move', {
      x: from.x + ((gap.x - from.x) * i) / 6,
      y: from.y + ((gap.y - from.y) * i) / 6,
    });
  await need(`!!${SESSION}.getOverlay().insert`);
  const line = await evaluate<{
    x: number;
    top: number;
    bottom: number;
  } | null>(
    `(() => { const l = document.querySelector('.drawsmith-insert'); if (!l) return null; const r = l.getBoundingClientRect(); return { x: r.left + r.width / 2, top: r.top, bottom: r.bottom }; })()`
  );
  const words = await evaluate<string>(
    `${SESSION}.getOverlay().hint?.text ?? ''`
  );
  const shownWords = await textOf('.drawsmith-hint');
  await picture('move');
  check(
    'a dragged event shows the line in the gap it would land in',
    line !== null &&
      Math.abs(line.x - (launch.x + today.x) / 2) < 3 &&
      line.top < from.y &&
      line.bottom > from.y,
    JSON.stringify(line)
  );
  check(
    'the landing’s words are shown by the pointer',
    words === 'After Launch' && shownWords.includes('After Launch'),
    `${words} | ${shownWords}`
  );
  check(
    'nothing changes before the drop',
    (await order()) === 'founded,launch,today',
    await order()
  );
  await browser.mouse('up', gap, { clickCount: 1 });
  await need(`${STORE}.getState().doc.nodes[0].id === 'launch'`);
  check(
    'the drop moves the event there as one undo step',
    (await order()) === 'launch,founded,today' &&
      (await undoSteps()) === stepsBefore + 1 &&
      !(await exists('.drawsmith-insert')),
    `${await order()} ${await undoSteps()}`
  );
  await need(
    `(() => { const g = ${SESSION}.getGeometry(); const x = id => g.nodes.find(n => n.id === id)?.x; return x('launch') < x('founded') && x('founded') < x('today'); })()`
  );
  await picture('moved');
  await evaluate(`${STORE}.undo()`);
  await need(`${STORE}.getState().doc.nodes[0].id === 'founded'`);
  check(
    'one undo takes the move back',
    (await order()) === 'founded,launch,today' &&
      (await undoSteps()) === stepsBefore,
    await order()
  );

  // The same move by the arrow keys, a step a press.
  await page.select('founded');
  await browser.key('down', KEYS.ArrowRight);
  await browser.key('up', KEYS.ArrowRight);
  await need(`${STORE}.getState().doc.nodes[0].id === 'launch'`);
  const said = await evaluate<string>(`${SESSION}.getAnnouncement()`);
  check(
    'an arrow key moves the event a turn, and says where',
    (await order()) === 'launch,founded,today' &&
      (await undoSteps()) === stepsBefore + 1 &&
      said === 'After Launch',
    `${await order()} ${said}`
  );
  await evaluate(`${STORE}.undo()`);
  await need(`${STORE}.getState().doc.nodes[0].id === 'founded'`);
  check(
    'one undo takes the key’s move back',
    (await order()) === 'founded,launch,today',
    await order()
  );

  // The kind's handles. The plus stands beside the last event when it is
  // selected, and a press on it adds an event after it as one undo step.
  await page.select('today');
  await need(`!!document.querySelector(${JSON.stringify(PLUS)})`);
  const plusWord = await evaluate<string>(
    `${SESSION}.getOverlay().kindHandles.find(h => h.name === 'addEvent')?.word ?? ''`
  );
  await picture('plus');
  const plusSteps = await undoSteps();
  await click(await centreOf(PLUS));
  await need(`${STORE}.getState().doc.nodes.length === 4`);
  const added = await evaluate<string>(
    `${STORE}.getState().doc.nodes.at(-1).id`
  );
  check(
    'pressing the plus adds an event after the last, as one undo step',
    (await order()) === `founded,launch,today,${added}` &&
      (await undoSteps()) === plusSteps + 1 &&
      plusWord === 'Add event after',
    `${await order()} ${await undoSteps()} ${plusWord}`
  );
  // The plus is now beside the new last event, which is selected.
  await need(
    `${SESSION}.getOverlay().kindHandles.find(h => h.name === 'addEvent')?.id === ${JSON.stringify(added)}`
  );
  check('the plus follows to the new last event', true);
  await evaluate(`${STORE}.undo()`);
  await need(`${STORE}.getState().doc.nodes.length === 3`);

  // With nothing selected it shows for the last event under the pointer.
  await page.select();
  await browser.mouse('move', await page.nodeCentre('today'));
  await need(`!!document.querySelector(${JSON.stringify(PLUS)})`);
  check('the plus shows for the last event under the pointer', true);
  await browser.mouse('move', await page.emptyPoint());

  // By the keyboard: the keys go to the handle, and Enter presses it.
  await page.select('today');
  await need(`!!document.querySelector(${JSON.stringify(PLUS)})`);
  await evaluate(`${SESSION}.perform({ type: 'nextHandle' })`);
  await need(
    `document.querySelector(${JSON.stringify(PLUS)})?.getAttribute('data-drawsmith-state')?.includes('focused') === true`
  );
  const saidHandle = await evaluate<string>(`${SESSION}.getAnnouncement()`);
  await evaluate(`document.querySelector('.drawsmith-canvas svg')?.focus()`);
  await browser.key('down', KEYS.Enter);
  await browser.key('up', KEYS.Enter);
  await need(`${STORE}.getState().doc.nodes.length === 4`);
  check(
    'the handle is reached by the keyboard, said, and pressed with Enter',
    saidHandle.includes('Add event after'),
    saidHandle
  );
  await evaluate(`${STORE}.undo()`);
  await need(`${STORE}.getState().doc.nodes.length === 3`);

  // A selected milestone has a grip under it, which slides it along the
  // line a little either way as one undo step.
  await page.select('launch');
  await need(`!!document.querySelector(${JSON.stringify(FIELD)})`);
  await click(await centreOf(FIELD));
  await need(
    `${STORE}.getState().doc.nodes.find(n => n.id === 'launch')?.shape === 'diamond'`
  );
  await need(`!!document.querySelector(${JSON.stringify(GRIP)})`);
  const shiftOf = () =>
    evaluate<number>(
      `${STORE}.getState().doc.nodes.find(n => n.id === 'launch')?.meta?.shift ?? 0`
    );
  const xOf = () =>
    evaluate<number>(
      `${SESSION}.getGeometry().nodes.find(n => n.id === 'launch').x`
    );
  const gripAt = await centreOf(GRIP);
  const xBefore = await xOf();
  const gripSteps = await undoSteps();
  await browser.mouse('move', gripAt);
  await browser.mouse('down', gripAt, { clickCount: 1 });
  for (let i = 1; i <= 6; i++)
    await browser.mouse('move', { x: gripAt.x + (i * 150) / 6, y: gripAt.y });
  await picture('grip');
  // The milestone follows the grip, and stops where it may go no further.
  check(
    'the milestone follows the grip while it is dragged',
    (await shiftOf()) === 40,
    String(await shiftOf())
  );
  await browser.mouse(
    'up',
    { x: gripAt.x + 150, y: gripAt.y },
    { clickCount: 1 }
  );
  await need(
    `(${STORE}.getState().doc.nodes.find(n => n.id === 'launch')?.meta?.shift ?? 0) !== 0`
  );
  await need(
    `${SESSION}.getGeometry().nodes.find(n => n.id === 'launch').x > ${xBefore}`
  );
  check(
    'the grip slides the milestone as far as it may go, as one undo step',
    (await shiftOf()) === 40 &&
      Math.abs((await xOf()) - xBefore - 40) < 0.5 &&
      (await undoSteps()) === gripSteps + 1 &&
      (await order()) === 'founded,launch,today',
    `${await shiftOf()} ${(await xOf()) - xBefore} ${await undoSteps()}`
  );
  await picture('slid');
  await evaluate(`${STORE}.undo()`);
  await need(
    `(${STORE}.getState().doc.nodes.find(n => n.id === 'launch')?.meta?.shift ?? 0) === 0`
  );

  // The kind's look: a milestone that ends the timeline is bold, one in
  // the middle is not.
  const weightOf = (id: string) =>
    evaluate<string | null>(
      `document.querySelector('[data-drawsmith-kind="node"][data-drawsmith-id="${id}"] text')?.getAttribute('font-weight') ?? null`
    );
  const middle = await weightOf('launch');
  await page.select('today');
  await need(`!!document.querySelector(${JSON.stringify(FIELD)})`);
  await click(await centreOf(FIELD));
  await need(
    `document.querySelector('[data-drawsmith-kind="node"][data-drawsmith-id="today"] text')?.getAttribute('font-weight') === '700'`
  );
  await picture('look');
  check(
    'a milestone is drawn by where it stands: bold at the end only',
    middle !== '700' && (await weightOf('today')) === '700',
    `${middle} ${await weightOf('today')}`
  );
  await evaluate(`${STORE}.undo()`);
  await evaluate(`${STORE}.undo()`);
  await need(`${STORE}.getState().doc.nodes.every(n => n.shape === 'round')`);

  // A line is not about an event: no field for it.
  await page.select('e1');
  await Bun.sleep(200);
  check('the field is not shown for a line', !(await exists(FIELD)));

  check(
    'no console errors or warnings',
    browser.errors.length === 0,
    browser.errors.slice(0, 3).join(' | ')
  );

  // The plus drawn the page's own way is pressed as the library's is.
  if (!(await page.load('?kind=own', 3)))
    throw new Error('the page did not load');
  await page.select('today');
  await need(
    `!!document.querySelector(${JSON.stringify(`${PLUS} [data-own-plus]`)})`
  );
  const libraryDisc = await exists(`${PLUS} > circle`);
  await picture('own-plus');
  await click(await centreOf(`${PLUS} [data-own-plus]`));
  await need(`${STORE}.getState().doc.nodes.length === 4`);
  check(
    'a plus drawn the page’s own way still adds an event',
    !libraryDisc && (await nodeCount()) === 4,
    `${libraryDisc} ${await nodeCount()}`
  );
  check(
    'no console errors or warnings with the page’s own plus',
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
