// Builds the gallery, serves it, and starts diagrams from the complete
// editor's templates through its template dialog, in English and Arabic,
// then builds on each by hand as a person would: a swimlane gains a lane
// from a lane's context menu and from the canvas's, a lane dragged by its
// title moves among the lanes, Duplicate copies a lane as the next one
// and Delete closes its gap; a user journey gains a stage from Add sibling
// and a timeline a period from a connection point beside a period, both
// reading from the right in Arabic, and the next event from a point below
// an event on the same dashed line; a connected copy of a table, a class,
// a C4 element and a network device keeps its kind; deleting an org
// chart's manager hangs the reports under the lead; and a message's end
// moves to the next lifeline by an arrow key, said in the editor's
// language. Each is one undo step. Pictures go to --pictures.
//
//   bun scripts/check-templates.ts                      (from examples/lineweight)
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

    // A user journey: a stage from Add sibling, reading the page's way.
    await start('journey', ar);
    before = await doc();
    check(
      `Add sibling on a stage adds a stage after it with its touchpoint and feeling (${lang})`,
      await menu(await centre('section:0'), '[data-command=addSibling]')
    );
    after = await doc();
    const stage = added(before, after);
    const s0 = node(before, 'section:0').x ?? 0;
    const s1 = node(before, 'section:1').x ?? 0;
    check(
      `the new stage stands where the next one stood, with a card like the one beside it (${lang})`,
      stage.length === 2 &&
        stage[0]?.shape === 'stadium' &&
        stage[0]?.x === s1 &&
        stage[1]?.label?.split('\n')[1] === '4/5' &&
        (node(after, 'section:1').x ?? 0) - s1 === s1 - s0,
      JSON.stringify(stage)
    );
    await picture(`templates-${lang}-4-journey-stage`);

    // A timeline: a period beside a period, and the next event.
    await start('timeline', ar);
    before = await doc();
    await point('period:2', ar ? 'left' : 'right');
    after = await doc();
    const period = added(before, after);
    const p2 = node(before, 'period:2').x ?? 0;
    check(
      `a point beside the last period adds a period with its event on the reading side (${lang})`,
      period.length === 2 &&
        period[0]?.shape === 'rect' &&
        (ar ? (period[0]?.x ?? 0) < p2 : (period[0]?.x ?? 0) > p2) &&
        after.edges.some(e => e.from === period[0]?.id && e.dash === true),
      JSON.stringify(period)
    );
    await evaluate(`${STORE}.undo()`);
    await settle();
    await point('event:1', 'bottom');
    after = await doc();
    const line = after.edges.find(e => e.from === 'event:1');
    check(
      `a point below an event adds the next event on the same dashed line with no head (${lang})`,
      line?.dash === true && line.toHead === 'none',
      JSON.stringify(line)
    );
    await picture(`templates-${lang}-5-timeline-event`);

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
