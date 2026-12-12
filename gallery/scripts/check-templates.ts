// Builds the gallery, serves it, and starts diagrams from the complete
// editor's templates through its template dialog, in English and Arabic,
// then builds on each by hand as a person would: a swimlane gains a lane
// from a lane's context menu and from the canvas's, a lane dragged by its
// title moves among the lanes, Duplicate copies a lane as the next one,
// a lane resized by the edge it shares with the next moves it for both
// and stays a lane, Tidy up and Auto layout are off on lanes and say
// why, and Delete closes its gap; a user journey gains a stage and a task from
// Add sibling, and a timeline a period, both reading from the right in
// Arabic with the timeline's title over the board's start, an event from
// Add inside, the next event from a point below an event, with no line,
// an event dragged to the next period taking its colour, and a period
// moved earlier from the menu, the menu wording each stack row by what it
// adds and the element list leaving out the undrawn timeline and board; a connected copy of a table, a class,
// a C4 element and a network device keeps its kind; deleting an org
// chart's manager hangs the reports under the lead; and a message's end
// moves to the next lifeline by an arrow key, said in the editor's
// language. Each is one undo step. Pictures go to --pictures.
//
//   bun scripts/check-templates.ts                      (from gallery)
//   bun scripts/check-templates.ts --pictures /some/folder
//   bun scripts/check-templates.ts --engine webkit

import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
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
import { js, KNOWN_IN_WEBKIT, press } from '@drawsmith/checks/page-checks';
import type { DiagramDoc, DiagramGroup, DiagramNode } from '@drawsmith/core';
import { EDITOR_LABELS } from '@drawsmith/registry/src/components/editor/labels.tsx';
import { EDITOR_LABELS_AR } from '@drawsmith/registry/src/components/editor/labels-ar.ts';
import { editorPage, SESSION, STORE } from './editor-page.ts';

const HERE = join(import.meta.dir, '..');
const ESCAPE: Key = { key: 'Escape', code: 'Escape', keyCode: 27 };
const LEFT: Key = { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 };
const RIGHT: Key = { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 };

const ENGINE = engineArgument();
const absent = await missing(ENGINE);
if (absent) {
  console.log(`${absent}: templates check SKIPPED`);
  process.exit(0);
}

const pictures =
  argument('pictures') ?? mkdtempSync(join(tmpdir(), 'lineweight-templates-'));
mkdirSync(pictures, { recursive: true });

const DIST = buildExample(HERE);
const server = serveFolder(DIST);
const browser: Driver = await openBrowser(ENGINE, { width: 1440, height: 900 });
const stopWatchdog = startWatchdog('lineweight templates check', async () => {
  await browser.close();
  server.stop();
});
const checks = createChecks(ENGINE, KNOWN_IN_WEBKIT);
const { check } = checks;
console.log(`${ENGINE_NAME[ENGINE]}: ${browser.version}`);

const page = editorPage(browser, server.origin);
const { evaluate, need } = page;

const doc = () => evaluate<DiagramDoc>(`${STORE}.getState().doc`);
const steps = () => evaluate<number>(`${STORE}.getState().history.undo.length`);
const said = () => evaluate<string>(`${SESSION}.getAnnouncement()`);
const picture = async (name: string) =>
  writeFileSync(join(pictures, `${name}.png`), await browser.screenshot());
const group = (d: DiagramDoc, id: string) =>
  d.groups?.find(g => g.id === id) as DiagramGroup;
const node = (d: DiagramDoc, id: string) =>
  d.nodes.find(n => n.id === id) as DiagramNode;
const added = (before: DiagramDoc, after: DiagramDoc) => {
  const was = new Set(before.nodes.map(n => n.id));
  return after.nodes.filter(n => !was.has(n.id));
};

const toClient = (p: Point) =>
  evaluate<Point>(
    `(() => { const p = ${SESSION}.viewport.toClient(${p.x}, ${p.y}); return { x: p.x, y: p.y }; })()`
  );
const boxOf = (id: string) =>
  evaluate<{ x: number; y: number; w: number; h: number }>(
    `(() => { const g = ${SESSION}.getGeometry(); return g.nodes.find(n => n.id === ${js(id)}) ?? g.groups.find(n => n.id === ${js(id)}); })()`
  );
/** A point on the header band at the top of a frame, clear of what it
 *  holds. */
const headerOf = async (id: string) => {
  const b = await boxOf(id);
  return toClient({ x: b.x + b.w / 2, y: b.y + 10 });
};
const centre = async (id: string) => {
  const b = await boxOf(id);
  return toClient({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
};

async function settle(ms = 500): Promise<void> {
  await Bun.sleep(ms);
}

/** Starts the template `id` on an empty canvas through the dialog. */
async function start(id: string, ar: boolean): Promise<void> {
  await page.load(`?sample=empty${ar ? '&lang=ar' : ''}`, 0);
  await need('!!document.querySelector("[data-action=empty-templates]")');
  await evaluate(
    "document.querySelector('[data-action=empty-templates]').click()"
  );
  await need(`!!document.querySelector('[data-slot=template][data-id=${id}]')`);
  await evaluate(
    `document.querySelector('[data-slot=template][data-id=${id}]').click()`
  );
  await Bun.sleep(150);
  await evaluate(
    "document.querySelector('[data-action=template-use]').click()"
  );
  await need(
    `${STORE}.getState().doc.nodes.length > 0 && (${SESSION}.getGeometry()?.nodes.length ?? 0) > 0`
  );
  await settle(900);
}

/** Opens the context menu at `at` and chooses the row `pick` finds. */
async function menu(at: Point, pick: string): Promise<boolean> {
  await page.rightClick(at);
  await need('!!document.querySelector("[data-slot=context-menu-content]")');
  const found = await evaluate<boolean>(`(() => {
    const row = document.querySelector('[data-slot=context-menu-content] ${pick}');
    if (!row) return false;
    row.click();
    return true;
  })()`);
  await settle();
  if (!found) await press(browser, ESCAPE);
  return found;
}

/** The calls and words of the stack rows the context menu at `at` shows,
 *  the menu closed again. */
async function stackRows(at: Point): Promise<Record<string, string>> {
  await page.rightClick(at);
  await need('!!document.querySelector("[data-slot=context-menu-content]")');
  const rows = await evaluate<Record<string, string>>(`Object.fromEntries(
    [...document.querySelectorAll('[data-slot=context-menu-content] [data-call]')]
      .filter(r => ['add-inside', 'add-next', 'turn-earlier', 'turn-later'].includes(r.dataset.call))
      .map(r => [r.dataset.call, [...r.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim()]))`);
  await press(browser, ESCAPE);
  await settle(200);
  return rows;
}

/** The ids the element list shows as rows, at any depth. */
const listed = () =>
  evaluate<string[]>(
    `[...document.querySelectorAll('[data-slot=element-list] [role=treeitem]')].map(r => r.dataset.id)`
  );

/** Clicks the connection point on `side` of `id`. */
async function point(id: string, side: string): Promise<void> {
  await browser.mouse('move', await centre(id));
  await settle(200);
  const p = await evaluate<Point | null>(
    `(() => { const p = ${SESSION}.getOverlay().connect?.ports.find(p => p.id === ${js(id)} && p.port === ${js(side)}); return p ? { x: p.x, y: p.y } : null; })()`
  );
  if (!p) throw new Error(`no ${side} point on ${id}`);
  const at = await toClient(p);
  await browser.mouse('move', at);
  await settle(200);
  await page.click(at);
  await settle(700);
  await press(browser, ESCAPE);
  await settle(200);
}

/** A point on the canvas where nothing is drawn, beside a diagram that
 *  fills most of it. */
function openCanvas(): Promise<Point> {
  return evaluate<Point>(`(() => {
    const r = document.querySelector('[data-editor-region=canvas]').getBoundingClientRect();
    for (let fy = 0.05; fy < 0.95; fy += 0.03)
      for (let fx = 0.05; fx < 0.95; fx += 0.03) {
        const x = r.left + r.width * fx, y = r.top + r.height * fy;
        const at = document.elementFromPoint(x, y);
        if (at && at.closest('.drawsmith-canvas') && !at.closest('[data-drawsmith-kind]')) return { x, y };
      }
    throw new Error('no open canvas');
  })()`);
}

async function drag(from: Point, to: Point): Promise<void> {
  await browser.mouse('move', from);
  await browser.mouse('down', from, { clickCount: 1 });
  for (let i = 1; i <= 16; i++)
    await browser.mouse('move', {
      x: from.x + ((to.x - from.x) * i) / 16,
      y: from.y + ((to.y - from.y) * i) / 16,
    });
  await browser.mouse('up', to, { clickCount: 1 });
  await settle(800);
}

try {
  for (const ar of [false, true]) {
    const lang = ar ? 'ar' : 'en';
    console.log(`\n${lang}`);

    // A swimlane: a lane added from a lane's menu and from the canvas's.
    await start('swimlane', ar);
    let before = await doc();
    const lane1 = await boxOf('lane1');
    const title = (b: { x: number; y: number; w: number }) =>
      toClient({ x: ar ? b.x + b.w - 24 : b.x + 24, y: b.y + 12 });
    check(
      `a lane's context menu adds a lane after it (${lang})`,
      await menu(await title(lane1), '[data-command=frameSelection]')
    );
    let after = await doc();
    const lane =
      added(before, after).length === 0
        ? after.groups?.find(g => !g.id.startsWith('lane'))
        : undefined;
    check(
      `the new lane is empty, as broad as the others, and the lanes after it moved down (${lang})`,
      lane?.y === 148 &&
        lane.w === 740 &&
        group(after, 'lane2').y === 296 &&
        (await steps()) === 2,
      JSON.stringify(after.groups)
    );
    await press(browser, ESCAPE);
    await picture(`templates-${lang}-1-lane-added`);
    await evaluate(`${STORE}.undo()`);
    await settle();
    check(
      `the canvas's menu adds a lane after the last (${lang})`,
      (await menu(await openCanvas(), '[data-command=frameSelection]')) &&
        (await doc()).groups?.some(g => g.y === 444) === true,
      JSON.stringify((await doc()).groups?.map(g => [g.id, g.y]))
    );
    await press(browser, ESCAPE);
    await evaluate(`${STORE}.undo()`);
    await settle();

    // A lane dragged by its title to the top.
    before = await doc();
    await drag(
      await title(await boxOf('lane3')),
      await toClient({ x: 300, y: 10 })
    );
    after = await doc();
    check(
      `a lane dragged by its title moves to the top with its steps, as one step that is said (${lang})`,
      group(after, 'lane3').y === 0 &&
        group(after, 'lane1').y === 148 &&
        node(after, 's4').y === (node(before, 's4').y ?? 0) - 296 &&
        (await steps()) === 2 &&
        (await said()) ===
          (ar
            ? 'نقل الدور 3 إلى موضع آخر بين المسارات'
            : 'Moved Role 3 to another place among the lanes'),
      await said()
    );
    await picture(`templates-${lang}-2-lane-dragged`);
    await evaluate(`${STORE}.undo()`);
    await settle();

    // Duplicate and Delete.
    await page.select('lane2');
    await evaluate(
      `${SESSION}.perform({ type: 'command', name: 'duplicate' })`
    );
    await settle(800);
    after = await doc();
    check(
      `Duplicate copies a lane with its steps as the next lane (${lang})`,
      added(before, after).length === 2 &&
        after.groups?.some(g => g.id !== 'lane2' && g.y === 296) === true &&
        group(after, 'lane3').y === 444,
      JSON.stringify(after.groups?.map(g => [g.id, g.y]))
    );
    await picture(`templates-${lang}-3-lane-duplicated`);
    await evaluate(`${STORE}.undo()`);
    await settle();

    // A lane resized by the edge it shares with the next: both move and
    // the set stays a set, which a lane added and a lane dragged then
    // read as lanes.
    await page.select('lane2');
    await settle();
    const handle = await evaluate<Point | null>(
      `(() => { const m = ${SESSION}.getOverlay().handles.find(h => h.handle === 's'); return m ? { x: m.x, y: m.y } : null; })()`
    );
    const shared = handle && (await toClient(handle));
    const lower = handle && (await toClient({ x: handle.x, y: handle.y + 40 }));
    if (shared && lower) await drag(shared, lower);
    after = await doc();
    const two = group(after, 'lane2');
    const three = group(after, 'lane3');
    const edge = (two.y ?? 0) + (two.h ?? 0);
    check(
      `a lane resized by the edge it shares with the next moves that edge for both, as one step (${lang})`,
      edge > 296 &&
        three.y === edge &&
        (three.y ?? 0) + (three.h ?? 0) === 444 &&
        three.w === 740 &&
        node(after, 's4').y === node(before, 's4').y &&
        (await steps()) === 2,
      JSON.stringify(after.groups?.map(g => [g.id, g.y, g.h]))
    );
    await picture(`templates-${lang}-3-lane-resized`);
    check(
      `after it, a lane's menu still adds a lane after it (${lang})`,
      (await menu(
        await title(await boxOf('lane2')),
        '[data-command=frameSelection]'
      )) &&
        (await doc()).groups?.some(
          g => !g.id.startsWith('lane') && g.y === edge && g.h === two.h
        ) === true &&
        group(await doc(), 'lane3').y === edge + (two.h ?? 0),
      JSON.stringify((await doc()).groups?.map(g => [g.id, g.y, g.h]))
    );
    await press(browser, ESCAPE);
    await drag(
      await title(await boxOf('lane3')),
      await toClient({ x: 300, y: 10 })
    );
    after = await doc();
    check(
      `and a lane dragged by its title still moves to the top (${lang})`,
      group(after, 'lane3').y === 0 && group(after, 'lane1').y === three.h,
      JSON.stringify(after.groups?.map(g => [g.id, g.y, g.h]))
    );
    await picture(`templates-${lang}-3-lane-resized-moved`);
    for (let i = 0; i < 3; i++) await evaluate(`${STORE}.undo()`);
    await settle();
    check(
      `undo gives the lanes back exactly (${lang})`,
      JSON.stringify((await doc()).groups) === JSON.stringify(before.groups),
      JSON.stringify((await doc()).groups?.map(g => [g.id, g.y, g.h]))
    );

    // Tidy up and Auto layout leave the lanes as they are, and say why.
    await evaluate(`${STORE}.clearSelection()`);
    await settle();
    const tidyOff = await evaluate<{ off: boolean; why: string }>(`(() => {
      const b = document.querySelector('[data-slot=bar-button][data-command=tidy]');
      const id = b?.getAttribute('aria-describedby');
      return { off: b?.getAttribute('aria-disabled') === 'true', why: (id && document.getElementById(id)?.textContent) || '' };
    })()`);
    await page.rightClick(await openCanvas());
    await need("!!document.querySelector('[data-slot=context-menu-content]')");
    const layoutRow = await evaluate<{ off: boolean; why: string }>(`(() => {
      const r = document.querySelector('[data-slot=context-menu-content] [data-command=autoLayout]');
      const id = r?.getAttribute('aria-describedby');
      return { off: r?.hasAttribute('data-disabled') ?? false, why: (id && document.getElementById(id)?.textContent) || '' };
    })()`);
    await picture(`templates-${lang}-3-lanes-kept`);
    await press(browser, ESCAPE);
    await settle();
    const kept = ar ? EDITOR_LABELS_AR.lanesKept : EDITOR_LABELS.lanesKept;
    check(
      `on swimlanes Tidy up and Auto layout are off and say why (${lang})`,
      tidyOff.off &&
        tidyOff.why === kept &&
        layoutRow.off &&
        layoutRow.why === kept &&
        JSON.stringify((await doc()).groups) === JSON.stringify(before.groups),
      JSON.stringify({ tidyOff, layoutRow })
    );
    await page.select('lane1');
    await evaluate(
      `${SESSION}.perform({ type: 'command', name: 'deleteElements' })`
    );
    await settle(800);
    after = await doc();
    check(
      `deleting a lane takes its steps and the lanes after it close the gap (${lang})`,
      !after.groups?.some(g => g.id === 'lane1') &&
        group(after, 'lane2').y === 0 &&
        group(after, 'lane3').y === 148,
      JSON.stringify(after.groups?.map(g => [g.id, g.y]))
    );

    // A user journey: a stage from Add sibling on a stage's header, and
    // a task from Add sibling on a task, reading the page's way. The
    // menu words each row by what it adds.
    await start('journey', ar);
    const L = ar ? EDITOR_LABELS_AR : EDITOR_LABELS;
    const stageRows = await stackRows(await headerOf('section:0'));
    const taskRows = await stackRows(await centre('task:0'));
    check(
      `a stage's menu says Add inside and Add next, a task's Add next (${lang})`,
      stageRows['add-inside'] === L.addInside &&
        stageRows['add-next'] === L.addNext &&
        stageRows['turn-earlier'] === L.turnEarlier &&
        stageRows['turn-later'] === L.turnLater &&
        taskRows['add-next'] === L.addNext &&
        taskRows['add-inside'] === undefined,
      JSON.stringify({ stageRows, taskRows })
    );
    before = await doc();
    check(
      `Add sibling on a stage adds an empty stage after it (${lang})`,
      await menu(await headerOf('section:0'), '[data-command=addSibling]')
    );
    after = await doc();
    const stage = after.groups?.filter(
      g => !before.groups?.some(b => b.id === g.id)
    );
    const order = (d: DiagramDoc) =>
      d.groups?.filter(g => g.group === 'board').map(g => g.id) ?? [];
    const xs = await Promise.all(
      order(after).map(async id => (await boxOf(id)).x)
    );
    check(
      `the new stage takes the turn after the first, the board reading the page's way (${lang})`,
      stage?.length === 1 &&
        stage[0]?.style?.header === true &&
        order(after)[1] === stage[0]?.id &&
        xs.every(
          (x, i) =>
            i === 0 || (ar ? x < (xs[i - 1] ?? 0) : x > (xs[i - 1] ?? 0))
        ),
      JSON.stringify({ stage, xs })
    );
    await picture(`templates-${lang}-4-journey-stage`);
    await evaluate(`${STORE}.undo()`);
    await settle();
    before = await doc();
    check(
      `Add sibling on a task adds a task like it after it in its stage (${lang})`,
      await menu(await centre('task:1'), '[data-command=addSibling]')
    );
    after = await doc();
    const task = added(before, after);
    check(
      `the new task stands in the stage after the task, with no line (${lang})`,
      task.length === 1 &&
        task[0]?.group === 'section:1' &&
        task[0]?.x === undefined &&
        after.nodes.findIndex(n => n.id === task[0]?.id) ===
          after.nodes.findIndex(n => n.id === 'task:1') + 1 &&
        after.edges.length === 0,
      JSON.stringify(task)
    );

    // A timeline: a period from Add sibling, the next event from the
    // point below an event, and a period moved earlier.
    await start('timeline', ar);
    const titleBox = await boxOf('title');
    const periodBoxes = await Promise.all(
      [0, 1, 2].map(n => boxOf(`period:${n}`))
    );
    check(
      `the timeline's title stands over the board's start (${lang})`,
      ar
        ? titleBox.x + titleBox.w >=
            Math.max(...periodBoxes.map(b => b.x + b.w)) &&
            titleBox.x > Math.min(...periodBoxes.map(b => b.x))
        : titleBox.x <= Math.min(...periodBoxes.map(b => b.x)),
      JSON.stringify({ titleBox, periodBoxes })
    );
    const rowsNow = await listed();
    check(
      `the element list shows the title and periods in turn, not the undrawn timeline and board (${lang})`,
      !rowsNow.includes('timeline') &&
        !rowsNow.includes('board') &&
        rowsNow[0] === 'title' &&
        rowsNow.indexOf('period:0') < rowsNow.indexOf('period:1') &&
        rowsNow.indexOf('period:1') < rowsNow.indexOf('period:2') &&
        rowsNow.includes('event:0'),
      rowsNow.join(' ')
    );
    const periodRows = await stackRows(await headerOf('period:1'));
    const eventRows = await stackRows(await centre('event:2'));
    check(
      `a period's menu says Add inside and Add next, an event's Add next (${lang})`,
      periodRows['add-inside'] === L.addInside &&
        periodRows['add-next'] === L.addNext &&
        eventRows['add-next'] === L.addNext &&
        eventRows['turn-earlier'] === L.turnEarlier &&
        eventRows['add-inside'] === undefined,
      JSON.stringify({ periodRows, eventRows })
    );
    await picture(`templates-${lang}-5-timeline-start`);
    before = await doc();
    check(
      `Add inside on a period adds an event like its last at its end (${lang})`,
      await menu(await headerOf('period:1'), '[data-call=add-inside]')
    );
    after = await doc();
    const inside = added(before, after);
    check(
      `the event added inside stands last in its period, in its colour (${lang})`,
      inside.length === 1 &&
        inside[0]?.group === 'period:1' &&
        inside[0]?.style?.color === group(after, 'period:1').style?.color &&
        after.nodes.filter(n => n.group === 'period:1').at(-1)?.id ===
          inside[0]?.id,
      JSON.stringify(inside)
    );
    await evaluate(`${STORE}.undo()`);
    await settle();

    // An event dragged into the next period takes that period's colour,
    // and Undo gives it back its own.
    before = await doc();
    const steps1 = await steps();
    await drag(await centre('event:0'), await centre('event:3'));
    after = await doc();
    const movedEvent = node(after, 'event:0');
    check(
      `an event dragged into another period takes that period's colour (${lang})`,
      movedEvent.group === 'period:1' &&
        movedEvent.style?.color === group(after, 'period:1').style?.color &&
        (await steps()) === steps1 + 1,
      JSON.stringify({ movedEvent, steps: (await steps()) - steps1 })
    );
    await picture(`templates-${lang}-5-timeline-moved-event`);
    await evaluate(`${STORE}.undo()`);
    await settle();
    check(
      `Undo puts the event back in its period in its own colour (${lang})`,
      JSON.stringify(await doc()) === JSON.stringify(before),
      JSON.stringify(node(await doc(), 'event:0'))
    );

    before = await doc();
    check(
      `Add sibling on a period adds an empty period after it (${lang})`,
      await menu(await headerOf('period:2'), '[data-command=addSibling]')
    );
    after = await doc();
    const period = after.groups?.filter(
      g => !before.groups?.some(b => b.id === g.id)
    )[0];
    const p2 = await boxOf('period:2');
    const p3 = period ? await boxOf(period.id) : undefined;
    check(
      `the new period stands on the reading side of the last, coloured like it (${lang})`,
      !!period &&
        !!p3 &&
        period.style?.rail === 'dashed' &&
        (ar ? p3.x < p2.x : p3.x > p2.x),
      JSON.stringify({ period, p2, p3 })
    );
    await evaluate(`${STORE}.undo()`);
    await settle();
    before = await doc();
    await point('event:1', 'bottom');
    after = await doc();
    const event = added(before, after)[0];
    const e1 = await boxOf('event:1');
    const e2 = event ? await boxOf(event.id) : undefined;
    check(
      `a point below an event adds the next event under it in its period, with no line (${lang})`,
      event?.group === 'period:0' &&
        after.edges.length === 0 &&
        !!e2 &&
        e2.y > e1.y,
      JSON.stringify({ event, e1, e2 })
    );
    await picture(`templates-${lang}-5-timeline-event`);
    await evaluate(`${STORE}.undo()`);
    await settle();
    const steps0 = await steps();
    check(
      `Move earlier on a period takes the turn before it (${lang})`,
      await menu(await headerOf('period:1'), '[data-command=moveSibling]')
    );
    after = await doc();
    check(
      `the period moved is the first on the board, as one step (${lang})`,
      after.groups?.filter(g => g.group === 'board')[0]?.id === 'period:1' &&
        (await steps()) === steps0 + 1,
      JSON.stringify(after.groups?.map(g => g.id))
    );

    // Connected copies keep their kind.
    for (const [id, from, want] of [
      ['erd', 'entity3', (n: DiagramNode) => n.compartments?.length === 1],
      ['class', 'child2', (n: DiagramNode) => n.compartments?.length === 2],
      ['c4', 'db', (n: DiagramNode) => n.stereotype === 'container_db'],
      ['network', 'router', (n: DiagramNode) => n.icon === 'router'],
    ] as const) {
      await start(id, ar);
      before = await doc();
      await point(from, 'bottom');
      const copy = added(before, await doc())[0];
      check(
        `a connected copy in the ${id} template keeps its kind (${lang})`,
        !!copy && want(copy) && !copy.label,
        JSON.stringify(copy)
      );
      if (id === 'erd') await picture(`templates-${lang}-6-erd-copy`);
    }

    // An org chart's manager deleted.
    await start('org', ar);
    await page.select('manager1');
    await evaluate(
      `${SESSION}.perform({ type: 'command', name: 'deleteElements' })`
    );
    await settle(800);
    after = await doc();
    check(
      `deleting a manager hangs the reports under the lead (${lang})`,
      after.edges.filter(e => e.from === 'lead').length === 3,
      JSON.stringify(after.edges)
    );
    await picture(`templates-${lang}-7-org-deleted`);

    // A message's end by key.
    await start('sequence', ar);
    await page.select('message:0');
    await evaluate(`${SESSION}.focus()`);
    await press(browser, ar ? LEFT : RIGHT);
    await settle();
    after = await doc();
    check(
      `an arrow moves the selected message's arrowhead to the next lifeline, and it is said (${lang})`,
      after.edges.find(e => e.id === 'message:0')?.to === 'store' &&
        (await said()) ===
          (ar ? '«طلب» الآن إلى المخزن' : 'Request now goes to Store'),
      await said()
    );
    await picture(`templates-${lang}-8-message-end`);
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
