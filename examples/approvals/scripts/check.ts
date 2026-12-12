// Builds the approvals example, serves it and drives it, in light and
// dark, in English and Arabic: the whole flow opens with every step's
// icon drawn, the line under the limit straight along the top to the
// record and no line turning more than twice; an unfinished flow opens
// with the problem the types' rules find in the problems list; a record
// step is added by pressing the kind's item in the tool rail, which shows
// its icon, at the place the flow keeps for it, and the rules then find
// nothing reaches it; a
// line from the budget check into it is refused, drawn with the reason the
// types give, and leaves the document as it was; the two lines that
// finish the flow are drawn by pressing, and the problems are gone. Run
// sends the request through: the run holds at the approval with its
// question shown, the approval and the join drawn held, the budget check
// done; the reminder's timer ends and the run says it is held; Approve
// starts a run from where it held, the join goes on with the check that reached it before, and
// the record is drawn done, with the marks read from the drawn outlines'
// own stroke and colour. Nothing is logged as an error and axe finds
// nothing. At 390 wide the page fits, the rail's tools scroll so the last
// step comes into sight, and the run is answered while the reminder still
// waits, which the run going on takes at once, with no reminder sent.
// Pictures go to --pictures (or a temporary folder).
//
//   bun scripts/check.ts [--pictures <folder>]   (from examples/approvals)
//   bun scripts/check.ts --engine webkit

import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { axeViolations, describeViolation } from '@drawsmith/checks/axe';
import {
  type Driver,
  ENGINE_NAME,
  engineArgument,
  missing,
  openBrowser,
  type Point,
  serveFolder,
} from '@drawsmith/checks/browser';
import { createChecks, startWatchdog } from '@drawsmith/checks/checks';
import { buildExample, WAIT_MS, waitInPage } from '@drawsmith/checks/chrome';
import { argument } from '@drawsmith/checks/command-line';
import { js, KNOWN_IN_WEBKIT } from '@drawsmith/checks/page-checks';
import type { DiagramDoc } from '@drawsmith/core';
import { RUN_MARKS } from '@drawsmith/workflow/run';
import { placeOf } from '../src/flow/sample.ts';
import {
  type ApprovalStepTypes,
  approvalStepTypes,
  STEP_SIZE,
} from '../src/flow/step-types.ts';
import { type Lang, WORDS } from '../src/flow/words.ts';

const HERE = join(import.meta.dir, '..');
const ENGINE = engineArgument();
const absent = await missing(ENGINE);
if (absent) {
  console.log(`${absent}: approvals check SKIPPED`);
  process.exit(0);
}

/** The page's step types in each language, as the page makes them. */
const STEP_TYPES: Record<Lang, ApprovalStepTypes> = {
  en: approvalStepTypes(false, WORDS.en.labels),
  ar: approvalStepTypes(true, WORDS.ar.labels),
};

const PICTURES =
  argument('pictures') ?? mkdtempSync(join(tmpdir(), 'approvals-check-'));
mkdirSync(PICTURES, { recursive: true });
const DIST = buildExample(HERE);
const server = serveFolder(DIST);
const browser: Driver = await openBrowser(ENGINE, {
  width: 1440,
  height: 900,
});
const stopWatchdog = startWatchdog('approvals check', async () => {
  await browser.close();
  server.stop();
});
const checks = createChecks(ENGINE, KNOWN_IN_WEBKIT);
const { check } = checks;
console.log(`${ENGINE_NAME[ENGINE]}: ${browser.version}`);

const evaluate = <T>(source: string): Promise<T> => browser.evaluate<T>(source);
const until = waitInPage(evaluate);
const PAGE = 'window.approvalsPage';
const SESSION = `${PAGE}.session()`;
const STORE = `${PAGE}.store`;

const doc = (): Promise<DiagramDoc> =>
  evaluate<DiagramDoc>(`JSON.parse(JSON.stringify(${STORE}.getState().doc))`);

async function load(query: string): Promise<boolean> {
  browser.errors.length = 0;
  await browser.goto(`${server.origin}/${query}`);
  const ready = await until(
    `!!${PAGE} && ${SESSION}?.getStatus() === 'ok' && document.querySelectorAll('[data-drawsmith-part=node]').length >= 7`,
    WAIT_MS
  );
  await evaluate('document.fonts.ready.then(() => true)');
  await Bun.sleep(400);
  return ready;
}

const onScreen = (x: number, y: number): Promise<Point> =>
  evaluate<Point>(
    `(() => { const p = ${SESSION}.viewport.toClient(${x}, ${y}); return { x: p.x, y: p.y }; })()`
  );

async function centreOf(id: string): Promise<Point> {
  const b = await evaluate<{ x: number; y: number; w: number; h: number }>(
    `(() => { const b = ${SESSION}.getGeometry().nodes.find(n => n.id === ${js(id)}); return b && { x: b.x, y: b.y, w: b.w, h: b.h }; })()`
  );
  if (!b) throw new Error(`no step ${id}`);
  return onScreen(b.x + b.w / 2, b.y + b.h / 2);
}

/** Where a step's connection point for `port` is drawn on screen. */
async function pointOf(id: string, port: string): Promise<Point> {
  await evaluate(`${STORE}.select([${js(id)}])`);
  await Bun.sleep(80);
  const at = await evaluate<Point | null>(
    `(() => { const p = ${SESSION}.getOverlay().connect?.ports.find(p => p.id === ${js(id)} && p.port === ${js(port)}); return p ? { x: p.x, y: p.y } : null; })()`
  );
  if (!at) throw new Error(`no point ${port} on ${id}`);
  return onScreen(at.x, at.y);
}

/** The middle of what `selector` finds, in client pixels. */
const centre = (selector: string): Promise<Point> =>
  evaluate<Point>(`(() => {
    const r = document.querySelector(${js(selector)}).getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);

async function click(at: Point): Promise<void> {
  await browser.mouse('move', at);
  await browser.mouse('down', at, { clickCount: 1 });
  await browser.mouse('up', at, { clickCount: 1 });
  await Bun.sleep(120);
}

/** Presses at `from` and moves to `to` a step a frame; lets go unless
 *  `hold`. */
async function drag(from: Point, to: Point, hold = false): Promise<void> {
  await browser.mouse('move', from);
  await browser.mouse('down', from, { clickCount: 1 });
  for (let i = 1; i <= 12; i++) {
    await browser.mouse(
      'move',
      {
        x: from.x + ((to.x - from.x) * i) / 12,
        y: from.y + ((to.y - from.y) * i) / 12,
      },
      { pressed: true }
    );
    await Bun.sleep(16);
  }
  if (!hold) await release(to);
}

async function release(at: Point): Promise<void> {
  await browser.mouse('up', at, { clickCount: 1 });
  await Bun.sleep(150);
}

/** The problems the list shows, as `<code> <step>`. */
const problems = (): Promise<string[]> =>
  evaluate<string[]>(
    "[...document.querySelectorAll('[data-list=problems] [data-problem]')].map(b => b.dataset.problem + ' ' + (b.dataset.step ?? ''))"
  );

/** The mark each step and line is drawn with, by id. */
const drawnMarks = (): Promise<Record<string, string>> =>
  evaluate<Record<string, string>>(
    `Object.fromEntries([...document.querySelectorAll('.drawsmith-diagram [data-drawsmith-mark]')].filter(g => g.dataset.drawsmithId).map(g => [g.dataset.drawsmithId, g.dataset.drawsmithMark]))`
  );

/** How a step's outline is drawn: its stroke's width, colour and dashes,
 *  read from the painted path. */
const outline = (id: string) =>
  evaluate<{ width: number; colour: string; dash: string }>(`(() => {
    const g = document.querySelector('.drawsmith-diagram [data-drawsmith-part=node][data-drawsmith-id=${js(id)}]');
    const p = g && (g.querySelector('[data-drawsmith-piece~=outline]') ?? g.querySelector('path'));
    if (!p) return { width: 0, colour: '', dash: '' };
    const s = getComputedStyle(p);
    return { width: parseFloat(s.strokeWidth), colour: s.stroke, dash: s.strokeDasharray };
  })()`);

/** The log's lines, as `<key> <detail>`. */
const logKeys = (): Promise<string[]> =>
  evaluate<string[]>(
    "[...document.querySelectorAll('[data-list=log] li')].map(l => l.dataset.key + (l.dataset.detail ? ' ' + l.dataset.detail : ''))"
  );

/** Where the flow puts a record, in client pixels: the middle of its
 *  place at the end of the top row. The view is zoomed out about its
 *  middle until that place is well inside the canvas. */
async function recordPlace(lang: Lang): Promise<Point> {
  const { x, y } = placeOf('record', lang);
  const middle = () => onScreen(x + STEP_SIZE.w / 2, y + STEP_SIZE.h / 2);
  for (let i = 0; i < 8; i++) {
    const at = await middle();
    const inside = await evaluate<boolean>(`(() => {
      const r = document.querySelector('[data-editor-region=canvas]').getBoundingClientRect();
      return ${at.x} > r.left + 120 && ${at.x} < r.right - 120 && ${at.y} > r.top + 60 && ${at.y} < r.bottom - 60;
    })()`);
    if (inside) return at;
    await evaluate(`${SESSION}.viewport.zoomBy(0.85)`);
    await Bun.sleep(120);
  }
  throw new Error("the record's place is not on the canvas");
}

const OVERFLOW =
  'document.documentElement.scrollWidth - document.documentElement.clientWidth';

async function picture(name: string): Promise<void> {
  await browser.mouse('move', { x: 2, y: 2 });
  await Bun.sleep(200);
  writeFileSync(join(PICTURES, `${name}.png`), await browser.screenshot());
}

const STATES = [
  { name: 'light', query: '', lang: 'en' },
  { name: 'dark', query: 'theme=dark', lang: 'en' },
  { name: 'ar', query: 'lang=ar', lang: 'ar' },
  { name: 'dark-ar', query: 'theme=dark&lang=ar', lang: 'ar' },
] as const;

try {
  for (const state of STATES) {
    const tag = state.name;
    const lang: Lang = state.lang;
    const w = WORDS[lang];
    const types = STEP_TYPES[lang];
    console.log(`\n-- ${tag}`);
    await browser.setScreen({
      width: 1440,
      height: 900,
      scale: 1,
      mobile: false,
    });
    // The whole flow as it opens: it reads the way its words do, every
    // line short and straight or with as few corners as it needs, the
    // line under the limit straight along the top to the record.
    check(`${tag}: the whole flow opens`, await load(`?${state.query}`));
    const routes = await evaluate<Record<string, { x: number; y: number }[]>>(
      `Object.fromEntries(${SESSION}.getGeometry().edges.map(e => [e.id, e.points]))`
    );
    const under = routes['route-record'] ?? [];
    const corners = Object.values(routes).map(p => p.length - 2);
    check(
      `${tag}: the line under the limit runs straight to the record`,
      under.length === 2 && under[0]?.y === under[1]?.y,
      JSON.stringify(under)
    );
    check(
      `${tag}: no line turns more than twice`,
      corners.every(c => c <= 2),
      JSON.stringify(routes)
    );
    const icons = await evaluate<number>(
      "document.querySelectorAll('.drawsmith-diagram [data-drawsmith-part=node] [data-drawsmith-piece~=icon], .drawsmith-diagram [data-drawsmith-part=node] .drawsmith-icon').length"
    );
    check(
      `${tag}: every step draws its type's icon`,
      icons >= 8,
      String(icons)
    );
    // The element list draws each step by its icon too, the one the
    // canvas draws, never by the box round it.
    const listed = await evaluate<Record<string, string>>(`Object.fromEntries(
      [...document.querySelectorAll('[data-slot=element-row][data-kind=node]')].map(r => [
        r.dataset.id,
        r.querySelector('[data-icon] [data-slot=icon-picture]') ? r.querySelector('[data-icon]').dataset.icon : '',
      ])
    )`);
    check(
      `${tag}: the element list shows each step's icon`,
      listed.approve === 'user' &&
        listed.check === 'shield' &&
        listed.route === 'flow:route' &&
        Object.keys(listed).length >= 7 &&
        Object.values(listed).every(icon => icon !== ''),
      JSON.stringify(listed)
    );
    // It opens whole, filling the canvas, with its smallest label at least
    // 11 pixels: the font size of each label times the view's zoom.
    const view = await evaluate<{
      smallest: number;
      inside: boolean;
      fill: number;
    }>(`(() => {
      const zoom = ${SESSION}.viewport.get().zoom;
      const c = document.querySelector('[data-editor-region=canvas]').getBoundingClientRect();
      const nodes = [...document.querySelectorAll('.drawsmith-diagram [data-drawsmith-part=node]')];
      const sizes = nodes.flatMap(n => [...n.querySelectorAll('text')].map(t => parseFloat(getComputedStyle(t).fontSize) * zoom));
      const boxes = nodes.map(n => n.getBoundingClientRect());
      const left = Math.min(...boxes.map(b => b.left)), right = Math.max(...boxes.map(b => b.right));
      return {
        smallest: Math.min(...sizes),
        inside: boxes.every(b => b.left >= c.left && b.right <= c.right && b.top >= c.top && b.bottom <= c.bottom),
        fill: (right - left) / c.width,
      };
    })()`);
    check(
      `${tag}: the flow opens whole, filling the canvas, its smallest label at least 11 pixels`,
      view.smallest >= 11 && view.inside && view.fill > 0.8,
      JSON.stringify(view)
    );
    await picture(`approvals-${tag}-opening`);

    const query = `?sample=unfinished${state.query ? `&${state.query}` : ''}`;
    check(`${tag}: the unfinished flow opens`, await load(query));
    await evaluate(`${SESSION}.viewport.fit()`);
    await Bun.sleep(200);
    const dir = await evaluate<string>(
      "document.querySelector('[data-slot=editor]').dir"
    );
    check(
      `${tag}: the editor runs ${lang === 'ar' ? 'right to left' : 'left to right'}`,
      dir === (lang === 'ar' ? 'rtl' : 'ltr'),
      dir
    );
    const first = await problems();
    check(
      `${tag}: the types' rules say the route's under way leads nowhere`,
      first.join() === 'port-unconnected route',
      first.join()
    );

    // A record step from the tool rail, by pressing.
    const before = (await doc()).nodes.length;
    const railItem = '[data-slot=tool-rail] [data-kind-node=record]';
    const shownIcon = await evaluate<string | null>(
      `document.querySelector(${js(railItem)})?.dataset.icon ?? null`
    );
    await click(await centre(railItem));
    await click(await recordPlace(lang));
    const added = (await doc()).nodes.at(-1);
    check(
      `${tag}: a record step is added from the rail by pressing`,
      (await doc()).nodes.length === before + 1 &&
        added?.shape === 'custom:approvals/record' &&
        added.label === types.labelOf('record'),
      JSON.stringify(added)
    );
    check(
      `${tag}: the rail offers it by the kind, with its icon, and adds it with the icon before its name`,
      shownIcon === 'database' &&
        added?.icon === 'database' &&
        added.style?.iconPlace === 'before',
      `${shownIcon} / ${JSON.stringify(added?.style)}`
    );
    const record = added?.id ?? '';
    await Bun.sleep(150);
    const second = await problems();
    check(
      `${tag}: the rules then say nothing reaches it`,
      second.includes(`unreachable ${record}`),
      second.join()
    );

    // A budget check into the record is refused, with the types' reason.
    const unchanged = JSON.stringify(await doc());
    const target = await centreOf(record);
    await drag(await pointOf('check', 'result'), target, true);
    const shown = await evaluate<{ refused: string | null; drawn: string }>(
      `(() => { const r = ${SESSION}.getOverlay().connect?.refused; return { refused: r ? r.reason ?? '' : null, drawn: document.querySelector('.drawsmith-refused text')?.textContent ?? '' }; })()`
    );
    await picture(`approvals-${tag}-refused`);
    await release(target);
    check(
      `${tag}: a budget check into the record is refused and drawn with its reason`,
      !!shown.refused && shown.drawn === shown.refused,
      JSON.stringify(shown)
    );
    const nameOf = (id: string) =>
      doc().then(d => d.nodes.find(n => n.id === id)?.label ?? id);
    check(
      `${tag}: the refusal names the steps and ports in the page's words`,
      shown.refused ===
        types.labels.refusals.type({
          from: await nameOf('check'),
          to: await nameOf(record),
          fromPort: types.labelOf('check', 'result'),
          toPort: types.labelOf('record', 'in'),
        }),
      shown.refused ?? ''
    );
    check(
      `${tag}: and the document is as it was`,
      JSON.stringify(await doc()) === unchanged
    );

    // The two lines that finish the flow.
    await drag(await pointOf('join', 'out'), await centreOf(record));
    await drag(await pointOf('route', 'under'), await centreOf(record));
    const finished = await doc();
    const lines = finished.edges.filter(e => e.to === record);
    // The flow reads which port each end is at, a side included.
    check(
      `${tag}: the join's out and the route's under way are drawn into the record`,
      lines.length === 2 &&
        types.freePorts(finished, 'join').outs.length === 0 &&
        !types.freePorts(finished, 'route').outs.some(p => p.name === 'under'),
      JSON.stringify(lines)
    );
    await Bun.sleep(150);
    const third = await problems();
    check(
      `${tag}: and the rules find nothing`,
      third.length === 0,
      third.join()
    );

    // The run, held at the approval.
    await evaluate(`${STORE}.select([])`);
    // The finished flow shown whole again, as it opens, before the run.
    await evaluate(`${SESSION}.viewport.fit({ opening: true })`);
    await Bun.sleep(300);
    await click(await centre('[data-run=start]'));
    const asked = await until(
      `!!document.querySelector('[data-asking=approve]')`,
      5000
    );
    const question = await evaluate<string>(
      "document.querySelector('[data-asking=approve] p')?.textContent ?? ''"
    );
    check(
      `${tag}: the run holds at the approval and asks its question`,
      asked &&
        question ===
          w.question(lang === 'ar' ? 'عمر' : 'Omar', await nameOf('approve')),
      question
    );
    await until(
      `document.querySelector('[data-list=log] li[data-key=ended]')?.dataset.detail === 'held'`,
      6000
    );
    const held = await drawnMarks();
    check(
      `${tag}: the drawing shows the approval and the join held, the check and the reminder done`,
      held.approve === 'held' &&
        held.join === 'held' &&
        held.check === 'done' &&
        held.reminder === 'done' &&
        held['check-join'] === 'passed',
      JSON.stringify(held)
    );
    const keysHeld = await logKeys();
    check(
      `${tag}: the log says the reminder went to the approver and the run is held`,
      keysHeld.includes(`reminded ${lang === 'ar' ? 'عمر' : 'Omar'}`) &&
        keysHeld.at(-1) === 'ended held',
      keysHeld.join(' | ')
    );
    const heldLook = await outline('approve');
    const plainLook = await outline(record);
    check(
      `${tag}: a held step is drawn dashed in the run's colour, a step not reached is not`,
      heldLook.dash !== 'none' &&
        heldLook.dash !== '' &&
        heldLook.colour !== plainLook.colour &&
        (plainLook.dash === 'none' || plainLook.dash === ''),
      `${JSON.stringify(heldLook)} / ${JSON.stringify(plainLook)}`
    );
    await picture(`approvals-${tag}-held`);

    // Approve: the run goes on from where it held.
    await click(await centre('[data-asking=approve] [data-answer=approved]'));
    const over = await until(
      `document.querySelector('[data-list=log]')?.dataset.phase === 'idle'`,
      6000
    );
    const keysDone = await logKeys();
    check(
      `${tag}: Approve resumes the run, the join goes on and the result is recorded`,
      over &&
        keysDone.slice(-4).join() ===
          [
            'answered approved',
            'joined',
            'recorded approved',
            'ended completed',
          ].join(),
      keysDone.join(' | ')
    );
    const done = await drawnMarks();
    check(
      `${tag}: the drawing shows every step on the way done and the lines passed`,
      [
        'request',
        'route',
        'parallel',
        'approve',
        'check',
        'join',
        record,
      ].every(id => done[id] === 'done') && done['approve-join'] === 'passed',
      JSON.stringify(done)
    );
    const doneLook = await outline(record);
    check(
      `${tag}: a done step is drawn at the run's line weight in its colour`,
      Math.abs(doneLook.width - (RUN_MARKS.done.strokeWidth ?? 0)) < 0.05 &&
        doneLook.colour !== plainLook.colour,
      `${JSON.stringify(doneLook)} / ${JSON.stringify(plainLook)}`
    );
    const words = await evaluate<string>(
      "document.querySelector('[data-list=log] li:last-child').textContent"
    );
    check(
      `${tag}: the log says it in the page's words`,
      words.includes(w.line({ at: 0, key: 'ended', detail: 'completed' })),
      words
    );
    await picture(`approvals-${tag}-done`);
    const found = await axeViolations({ evaluate });
    check(
      `${tag}: axe finds nothing`,
      found.length === 0,
      found.map(describeViolation).join(' | ')
    );
    check(
      `${tag}: nothing logged as an error`,
      browser.errors.length === 0,
      browser.errors.slice(0, 3).join(' | ')
    );
  }

  // At phone width: the page fits, and the run is answered the same way.
  for (const query of ['', '?lang=ar&theme=dark']) {
    await browser.setScreen({
      width: 390,
      height: 844,
      scale: 1,
      mobile: true,
    });
    const tag = `390${query ? ' Arabic dark' : ''}`;
    check(`${tag}: the flow opens`, await load(query));
    const phoneLabel = await evaluate<number>(`(() => {
      const zoom = ${SESSION}.viewport.get().zoom;
      const sizes = [...document.querySelectorAll('.drawsmith-diagram [data-drawsmith-part=node] text')].map(t => parseFloat(getComputedStyle(t).fontSize) * zoom);
      return Math.min(...sizes);
    })()`);
    check(
      `${tag}: the flow opens at a size its labels can be read at, from its start`,
      phoneLabel >= 11,
      String(phoneLabel)
    );
    await picture(`approvals-${tag.replaceAll(' ', '-')}-opening`);
    const over = await evaluate<number>(OVERFLOW);
    check(`${tag}: the page does not scroll sideways`, over <= 0, String(over));
    // The rail is taller than the screen: its tools scroll, so the last
    // of the steps can be brought into sight, and its end stays in sight.
    const rail = await evaluate<{ scrolls: boolean; last: number }>(`(() => {
      const tools = document.querySelector('[data-slot=tool-rail-tools]');
      const last = [...tools.querySelectorAll('[data-kind-node]')].at(-1);
      last.scrollIntoView({ block: 'nearest' });
      const r = last.getBoundingClientRect();
      return { scrolls: tools.scrollHeight > tools.clientHeight, last: r.bottom };
    })()`);
    check(
      `${tag}: the rail's tools scroll and the last step comes into sight`,
      rail.scrolls && rail.last > 0 && rail.last <= 844,
      JSON.stringify(rail)
    );
    await click(await centre('[data-run=start]'));
    // The lists open from their button at the end of the rail, which is
    // on screen.
    const toggle = await centre('[data-toggle=lists]');
    check(
      `${tag}: the button that opens the lists is on screen`,
      toggle.y > 0 && toggle.y < 844,
      JSON.stringify(toggle)
    );
    await click(await centre('[data-toggle=lists]'));
    const asked = await until(
      `!!document.querySelector('[data-asking=approve]')`,
      5000
    );
    check(`${tag}: the run asks its question`, asked);
    await picture(`approvals-${tag.replaceAll(' ', '-')}-held`);
    await click(await centre('[data-asking=approve] [data-answer=rejected]'));
    const ended = await until(
      `document.querySelector('[data-list=log]')?.dataset.phase === 'idle'`,
      8000
    );
    const keys = await logKeys();
    check(
      `${tag}: Reject resumes it and the rejection is recorded`,
      ended && keys.includes('recorded rejected'),
      keys.join(' | ')
    );
    // Answered while the reminder still waits on its timer, the run takes
    // the answer at once: no second run, and no reminder sent.
    const answeredAt = keys.indexOf('answered rejected');
    const reminder = keys.findIndex(
      k => k === 'no-reminder' || k.startsWith('reminded')
    );
    check(
      `${tag}: the run still going takes the answer, and sends no reminder`,
      answeredAt >= 0 &&
        keys[reminder] === 'no-reminder' &&
        answeredAt < reminder &&
        keys.filter(k => k === 'start').length === 1 &&
        !keys.includes('ended held'),
      keys.join(' | ')
    );
    check(
      `${tag}: nothing logged as an error`,
      browser.errors.length === 0,
      browser.errors.slice(0, 3).join(' | ')
    );
    await picture(`approvals-${tag.replaceAll(' ', '-')}-done`);
  }
  await browser.setScreen(null);
} catch (error) {
  checks.fail();
  console.log(`FAIL ${error instanceof Error ? error.stack : String(error)}`);
} finally {
  stopWatchdog();
  await browser.close();
  server.stop();
}
console.log(`pictures in ${PICTURES}`);
console.log(`\n${checks.summary()}`);
process.exit(checks.failures() > 0 ? 1 : 0);
