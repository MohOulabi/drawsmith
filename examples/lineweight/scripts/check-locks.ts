// Builds the gallery, serves it, and holds a lock on a group in the
// complete editor on its editor page: a locked frame holding two nodes, a
// locked mind map region and a board whose first column is locked. By
// pointer and by key, each member refuses a move, Delete and a text
// field, the inspector shows its label and place turned off, the frame
// outlines no drop for a shape from the palette or a node dragged over it
// and neither joins it, the map adds no topic with Tab or Enter and takes no topic
// dragged onto another, and the column lets no card out and takes none
// in. None of it leaves an undo step. The inspector names the group a
// selected member is locked with. Each group is then unlocked with
// Shift+Mod+L, the same move is made, and undo gives back the document
// exactly. A selected topic of the map is said with the map, in English
// and Arabic. Pictures go to --pictures.
//
//   bun scripts/check-locks.ts                      (from examples/lineweight)
//   bun scripts/check-locks.ts --pictures /some/folder
//   bun scripts/check-locks.ts --engine webkit

import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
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
  type Point,
  SHIFT,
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
import type { DiagramDoc } from '@drawsmith/core';
import { editorPage, SESSION, STORE } from './editor-page.ts';

const HERE = join(import.meta.dir, '..');
const WIDTH = 1440;
const HEIGHT = 900;
const DELETE: Key = { key: 'Delete', code: 'Delete', keyCode: 46 };
const L: Key = { key: 'L', code: 'KeyL', keyCode: 76 };
const Z: Key = { key: 'z', code: 'KeyZ', keyCode: 90 };
const F2: Key = { key: 'F2', code: 'F2', keyCode: 113 };

const ENGINE = engineArgument();
const absent = await missing(ENGINE);
if (absent) {
  console.log(`${absent}: locks check SKIPPED`);
  process.exit(0);
}

const pictures =
  argument('pictures') ?? mkdtempSync(join(tmpdir(), 'lineweight-locks-'));
mkdirSync(pictures, { recursive: true });

const DIST = buildExample(HERE);
const server = serveFolder(DIST);
const browser: Driver = await openBrowser(ENGINE, {
  width: WIDTH,
  height: HEIGHT,
});
const stopWatchdog = startWatchdog('lineweight locks check', async () => {
  await browser.close();
  server.stop();
});
const checks = createChecks(ENGINE, KNOWN_IN_WEBKIT);
const { check } = checks;
console.log(`${ENGINE_NAME[ENGINE]}: ${browser.version}`);

const page = editorPage(browser, server.origin);
const { evaluate, need } = page;
const key = (k: Key, modifiers = 0) => press(browser, k, modifiers);

const mac = await evaluate<boolean>(
  "navigator.platform.startsWith('Mac') || /Mac OS X/.test(navigator.userAgent)"
);
const MOD = mac ? META : CTRL;

/* A locked frame holding a and b and a loose node c; a locked mind map
   region; a board whose first column is locked. */
const DOC: DiagramDoc = {
  version: 1,
  groups: [
    { id: 'plan', label: 'Plan', locked: true },
    {
      id: 'map',
      label: 'Ideas',
      frame: false,
      layout: { name: 'radial' },
      x: 760,
      y: 40,
      w: 360,
      h: 220,
      locked: true,
    },
    {
      id: 'board',
      frame: false,
      layout: { name: 'stack', axis: 'across', gap: 32 },
      x: 0,
      y: 360,
      w: 10,
      h: 10,
    },
    {
      id: 'todo',
      label: 'To do',
      group: 'board',
      layout: { name: 'stack' },
      locked: true,
    },
    { id: 'done', label: 'Done', group: 'board', layout: { name: 'stack' } },
  ],
  nodes: [
    { id: 'a', label: 'Draft', x: 0, y: 40, w: 140, h: 60, group: 'plan' },
    { id: 'b', label: 'Review', x: 220, y: 40, w: 140, h: 60, group: 'plan' },
    { id: 'c', label: 'Loose', x: 480, y: 220, w: 140, h: 60 },
    { id: 'root', label: 'Launch', group: 'map' },
    { id: 'm', label: 'Press', group: 'map' },
    { id: 'n', label: 'Video', group: 'map' },
    { id: 'k1', label: 'Write the brief', w: 200, group: 'todo' },
    { id: 'k2', label: 'Draw the columns', w: 200, group: 'todo' },
    { id: 'k3', label: 'Set up', w: 200, group: 'done' },
  ],
  edges: [
    { id: 'ab', from: 'a', to: 'b' },
    { id: 'rm', from: 'root', to: 'm', toHead: 'none' },
    { id: 'rn', from: 'root', to: 'n', toHead: 'none' },
  ],
};

async function picture(name: string): Promise<void> {
  await Bun.sleep(250);
  writeFileSync(join(pictures, `${name}.png`), await browser.screenshot());
}

/** The document as text, which two moments compare in. */
const docText = (): Promise<string> =>
  evaluate<string>(`JSON.stringify(${STORE}.getState().doc)`);

const steps = (): Promise<number> =>
  evaluate<number>(`${STORE}.getState().history.undo.length`);

/** Where a node or group is drawn, on screen: its box's point at
 *  fractions `fx`, `fy` of its width and height. */
function onScreen(id: string, fx = 0.5, fy = 0.5): Promise<Point> {
  return evaluate<Point>(`(() => {
    const s = ${SESSION};
    const g = s.getGeometry();
    const b = g.nodes.find(n => n.id === ${js(id)}) ?? g.groups.find(n => n.id === ${js(id)});
    return s.viewport.toClient(b.x + b.w * ${fx}, b.y + b.h * ${fy});
  })()`);
}

async function click(at: Point, count = 1): Promise<void> {
  await browser.mouse('move', at);
  for (let i = 1; i <= count; i++) {
    await browser.mouse('down', at, { clickCount: i });
    await browser.mouse('up', at, { clickCount: i });
  }
  await Bun.sleep(120);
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
  await Bun.sleep(250);
}

/** Selects `ids` and gives the canvas focus, so keys reach the session. */
async function pick(...ids: string[]): Promise<void> {
  await page.select(...ids);
  await evaluate(`${SESSION}.focus()`);
  await Bun.sleep(60);
}

/** Whether the inspector's label field and place fields are all turned
 *  off (`off`), or all on. */
const fieldsOff = (off: boolean): Promise<boolean> =>
  evaluate<boolean>(`(() => {
    const fields = ['label', 'x', 'y', 'w', 'h'].map(f => {
      const e = document.querySelector('[data-field=' + f + ']');
      return e?.matches('input, textarea') ? e : e?.querySelector('input, textarea');
    });
    return fields.every(e => e && e.matches(':disabled') === ${off});
  })()`);

const fieldOpen = (): Promise<boolean> =>
  evaluate<boolean>(`${SESSION}.getOverlay().field !== null`);

const groupOf = (id: string): Promise<string | null> =>
  evaluate<string | null>(
    `${STORE}.getState().doc.nodes.find(n => n.id === ${js(id)})?.group ?? null`
  );

/** Unlocks group `id` by key, as a person would. */
async function unlock(id: string): Promise<void> {
  await pick(id);
  await key(L, MOD | SHIFT);
  await need(
    `${STORE}.getState().doc.groups.find(g => g.id === ${js(id)}).locked !== true`
  );
  await evaluate(`${STORE}.clearSelection()`);
  await Bun.sleep(200);
}

/** Undoes by key until the document is `was` again, and says whether it
 *  took exactly one step. */
async function undoTo(was: string): Promise<boolean> {
  await evaluate(`${SESSION}.focus()`);
  await key(Z, MOD);
  await Bun.sleep(300);
  return (await docText()) === was;
}

/** Opens the editor with nothing drawn and loads the document into it. */
async function open(): Promise<void> {
  if (!(await page.load('?sample=empty', 0)))
    throw new Error('the empty editor did not load');
  await evaluate(`${STORE}.load(${js(DOC)})`);
  await need(
    `(${SESSION}?.getGeometry()?.nodes.length ?? 0) >= ${DOC.nodes.length} && ${SESSION}.getStatus() === 'ok'`
  );
  await evaluate(`${SESSION}.viewport.fit()`);
  await Bun.sleep(600);
}

try {
  await open();
  const start = await docText();
  const startSteps = await steps();
  await picture('locks-start');

  // The frame and its members.
  const a = await onScreen('a');
  await click(a);
  check(
    'a member of a locked frame is selected by a click',
    (await evaluate<string>(`${STORE}.getState().selection.join()`)) === 'a'
  );
  check(
    'a member of a locked frame has no resize or turn handles',
    await evaluate<boolean>(
      `${SESSION}.getOverlay().handles.length === 0 && ${SESSION}.getOverlay().rotate === null`
    )
  );
  const words = await evaluate<string>(
    `document.querySelector('[data-field=locked-by]')?.textContent ?? ''`
  );
  check(
    'the inspector names the frame the member is locked with',
    words.includes('Plan'),
    words
  );
  check(
    "the inspector shows a locked member's label and place without letting them change",
    await fieldsOff(true)
  );
  await picture('locks-member-inspector');
  const row = await evaluate<{
    title: string;
    pressed: string;
  } | null>(`(() => {
    const t = document.querySelector('[data-slot=element-row][data-id=a] [data-toggle=locked]');
    return t ? { title: t.getAttribute('title') ?? '', pressed: t.getAttribute('aria-pressed') } : null;
  })()`);
  check(
    'the element list shows a member locked with its frame, its own lock still off',
    row?.title.includes('Plan') === true && row.pressed === 'false',
    JSON.stringify(row)
  );
  const free = await evaluate<string | null>(
    `document.querySelector('[data-slot=element-row][data-id=c] [data-toggle=locked]')?.getAttribute('title') ?? null`
  );
  check(
    'the element list shows a loose node as not locked',
    !free,
    String(free)
  );
  await drag(a, { x: a.x + 120, y: a.y + 90 });
  await pick('a');
  await key(KEYS.ArrowRight);
  await key(DELETE);
  await key(KEYS.Enter);
  const enterField = await fieldOpen();
  await key(F2);
  const f2Field = await fieldOpen();
  await click(a, 2);
  const doubleField = await fieldOpen();
  check(
    'a member of a locked frame is not moved, deleted or renamed by pointer or key',
    (await docText()) === start && !enterField && !f2Field && !doubleField,
    `fields ${enterField} ${f2Field} ${doubleField}`
  );
  await key(KEYS.Escape);

  // Nothing joins it: a node dragged over it, a shape placed in it.
  const inside = await onScreen('plan', 0.5, 0.9);
  await drag(await onScreen('c'), inside);
  check(
    'a node dragged over a locked frame does not join it',
    (await groupOf('c')) === null
  );
  await evaluate(`${STORE}.load(${js(DOC)})`);
  await Bun.sleep(400);
  await evaluate(
    `${SESSION}.place.arm({ shape: 'rect', label: 'New', w: 60, h: 30 })`
  );
  const spot = await onScreen('plan', 0.5, 0.92);
  await browser.mouse('move', spot);
  await Bun.sleep(80);
  const outlined = await evaluate<boolean>(
    `${SESSION}.getOverlay().drop !== null`
  );
  await click(spot);
  check(
    'a shape from the palette over a locked frame outlines no drop and does not join it',
    !outlined &&
      (await evaluate<boolean>(
        `${STORE}.getState().doc.nodes.some(n => n.label === 'New' && n.group === undefined)`
      ))
  );
  // Back to the document as it was, for the checks after.
  await evaluate(`${STORE}.load(${js(DOC)})`);
  await Bun.sleep(400);

  // The mind map region.
  await pick('m');
  await key(KEYS.Tab);
  await key(KEYS.Enter);
  await Bun.sleep(200);
  await key(KEYS.Escape);
  await drag(await onScreen('n'), await onScreen('m'));
  await pick('m');
  await key(DELETE);
  await pick('rm');
  await key(DELETE);
  check(
    'a locked mind map adds no topic, takes no topic dragged onto another and keeps its topics and branches',
    (await docText()) === start
  );

  // The locked column.
  await drag(await onScreen('k2'), await onScreen('k3', 0.5, 0.1));
  await drag(await onScreen('k3'), await onScreen('k1', 0.5, 0.1));
  await drag(await onScreen('k2'), await onScreen('k1', 0.5, 0.1));
  await pick('k1');
  await key(DELETE);
  check(
    'a locked column lets no card out, takes none in, keeps their order and deletes none',
    (await docText()) === start
  );
  check(
    'nothing refused left an undo step',
    (await steps()) === startSteps,
    `${await steps()} steps`
  );
  await picture('locks-refused');

  // Unlocked, each is allowed again, and undo is exact.
  await unlock('plan');
  let was = await docText();
  await drag(await onScreen('a'), {
    x: (await onScreen('a')).x + 60,
    y: (await onScreen('a')).y + 40,
  });
  const moved = (await docText()) !== was;
  check(
    'a member of an unlocked frame moves, and undo gives the document back',
    moved && (await undoTo(was))
  );
  was = await docText();
  await drag(await onScreen('c'), await onScreen('plan', 0.5, 0.9));
  const joined = (await groupOf('c')) === 'plan';
  check(
    'a node dragged into an unlocked frame joins it, and undo gives the document back',
    joined && (await undoTo(was))
  );
  was = await docText();
  await pick('a');
  await key(DELETE);
  const gone = (await groupOf('a')) === null && (await docText()) !== was;
  check(
    'a member of an unlocked frame is deleted, and undo gives the document back',
    gone && (await undoTo(was))
  );
  await pick('a');
  await key(KEYS.Enter);
  check(
    'a member of an unlocked frame opens its text field',
    await fieldOpen()
  );
  await key(KEYS.Escape);
  await click(await onScreen('a'));
  check(
    "the inspector lets an unlocked member's label and place change",
    await fieldsOff(false)
  );

  await unlock('map');
  was = await docText();
  await pick('m');
  await key(KEYS.Tab);
  await Bun.sleep(300);
  await key(KEYS.Escape);
  const added = await evaluate<number>(`${STORE}.getState().doc.nodes.length`);
  check(
    'an unlocked mind map adds a topic with Tab, and undo gives the document back',
    added === DOC.nodes.length + 1 && (await undoTo(was)),
    `${added} nodes`
  );

  await unlock('todo');
  was = await docText();
  await drag(await onScreen('k2'), await onScreen('k3', 0.5, 0.1));
  const out = (await groupOf('k2')) === 'done';
  check(
    'a card leaves an unlocked column, and undo gives the document back',
    out && (await undoTo(was))
  );
  await picture('locks-unlocked');

  // A topic of a mind map region is said with the region, in Arabic too.
  for (const [query, words] of [
    ['?sample=empty', 'Press, in Ideas'],
    ['?sample=empty&lang=ar', 'Press، في Ideas'],
  ] as const) {
    if (!(await page.load(query, 0)))
      throw new Error('the editor did not load');
    await evaluate(`${STORE}.load(${js(DOC)})`);
    await need(`(${SESSION}?.getGeometry()?.regions?.length ?? 0) === 1`);
    // The canvas has focus first, as when a person walks to the topic: the
    // first focus on a canvas holding a mind map says how its keys go,
    // and the selection's words come after it. (Headless Chrome moves
    // focus without a focus event, so only WebKit says the keys here.)
    await evaluate(`${SESSION}.focus()`);
    await Bun.sleep(60);
    await page.select('m');
    const said = await evaluate<string>(`${SESSION}.getAnnouncement()`);
    check(
      `a topic of a mind map region is said with the region (${query})`,
      said === words,
      said
    );
  }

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
