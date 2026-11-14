// Builds the workflow example, serves it, and drives it in headless Chrome:
// in each of its four states (Galley and Lampblack, English and Arabic) no
// console errors, axe clean, contrast, a ring in the hand on every tab
// stop, and a picture taken mid-run; then, in English and in Arabic, a step
// added by each of the three ways, an allowed line and every rule's
// refusal with its reason, a setting changed and undone, the switch in a
// card working without changing the selection, a run to its end with the
// log the seed gives and the marks seen on steps and lines, Stop, the
// problems list, save and open giving the same document, and Auto layout;
// nothing moving under reduced motion while the states still change, a
// flowing line held in the theme's still form; an export made mid-run
// showing the run's state as the canvas does, outside the cards and the
// labels; and the frame bar held while a run marks a 200-step workflow.
// Pictures go to the folder given with --pictures (or a temporary one).
//
//   bun scripts/check.ts                       (from examples/workflow)
//   bun scripts/check.ts --pictures /some/folder
//   bun scripts/check.ts --engine webkit

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DiagramDoc } from '@drawsmith/core';
import { DEFAULT_THEME } from '@drawsmith/core/svg';
import {
  contrastProblems,
  focus as focusIn,
  js,
  KEYS,
  KNOWN_IN_WEBKIT,
  press as pressIn,
  ringOfFocused,
  TAB_WALK,
} from '../../lineweight/scripts/page-checks.ts';
import {
  ALT,
  CTRL,
  type Driver,
  ENGINE_NAME,
  engineArgument,
  META,
  missing,
  openBrowser,
  type Point,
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
import {
  comparePictures,
  describeCompared,
  PICTURE_CHANNEL,
  PICTURE_MEAN,
  PICTURE_SHARE,
  pageImagePng,
  pngIntoPage,
  svgIntoPage,
} from '../../react-vite/scripts/pictures.ts';
import {
  createPace,
  FRAME_START,
  holdFrames,
} from '../../react-vite/scripts/timing.ts';
import { WORDS } from '../src/words.ts';
import { planRun } from '../src/workflow/run.ts';
import { RUN_MARKS } from '../src/workflow/states.ts';

const HERE = join(import.meta.dir, '..');
const WIDTH = 1440;
const HEIGHT = 900;

function argument(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const ENGINE = engineArgument();
const absent = await missing(ENGINE);
if (absent) {
  console.log(`${absent}: workflow check SKIPPED`);
  process.exit(0);
}

const pictures =
  argument('pictures') ?? mkdtempSync(join(tmpdir(), 'workflow-check-'));
mkdirSync(pictures, { recursive: true });

const DIST = buildExample(HERE);
const server = serveFolder(DIST);
const browser: Driver = await openBrowser(ENGINE, {
  width: WIDTH,
  height: HEIGHT,
});
const stopWatchdog = startWatchdog('workflow check', async () => {
  await browser.close();
  server.stop();
  rmSync(DIST, { recursive: true, force: true });
});
const checks = createChecks(ENGINE, KNOWN_IN_WEBKIT);
const { check } = checks;
const until = waitInPage(e => browser.evaluate(e));
console.log(`${ENGINE_NAME[ENGINE]}: ${browser.version}`);
await browser.addInitScript(FRAME_START);

const AXE = await Bun.file(
  createRequire(join(HERE, 'package.json')).resolve('axe-core/axe.min.js')
).text();

const evaluate = <T>(source: string): Promise<T> => browser.evaluate<T>(source);
const press = (key: Parameters<typeof pressIn>[1], modifiers = 0) =>
  pressIn(browser, key, modifiers);
const PAGE = 'window.workflowPage';
const SESSION = `${PAGE}.session()`;
const STORE = `${PAGE}.store`;

const doc = (): Promise<DiagramDoc> =>
  evaluate<DiagramDoc>(`JSON.parse(JSON.stringify(${STORE}.getState().doc))`);
const selection = (): Promise<string[]> =>
  evaluate<string[]>(`[...${STORE}.getState().selection]`);
const status = (): Promise<string> =>
  evaluate<string>(
    "document.querySelector('.drawsmith-canvas [role=status]').textContent"
  );

/** A canvas point on screen. */
const onScreen = (x: number, y: number): Promise<Point> =>
  evaluate<Point>(
    `(() => { const p = ${SESSION}.viewport.toClient(${x}, ${y}); return { x: p.x, y: p.y }; })()`
  );

async function boxOf(id: string) {
  const b = await evaluate<{ x: number; y: number; w: number; h: number }>(
    `(() => { const b = ${SESSION}.getGeometry().nodes.find(n => n.id === ${js(id)}); return b && { x: b.x, y: b.y, w: b.w, h: b.h }; })()`
  );
  if (!b) throw new Error(`no step ${id}`);
  return b;
}

async function centreOf(id: string): Promise<Point> {
  const b = await boxOf(id);
  return onScreen(b.x + b.w / 2, b.y + b.h / 2);
}

/** Where a connection point of a step is drawn on screen: 20 pixels out
 *  of its box, at the port the overlay names. */
async function pointOf(id: string, port: string): Promise<Point> {
  await evaluate(`${STORE}.select([${js(id)}])`);
  await Bun.sleep(50);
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
  await Bun.sleep(80);
}

/** Presses at `from` and moves through `via` to `to`, a step a frame;
 *  lets go unless `hold`. */
async function drag(
  from: Point,
  to: Point,
  { via = [] as Point[], hold = false } = {}
): Promise<void> {
  await browser.mouse('move', from);
  await browser.mouse('down', from, { clickCount: 1 });
  let at = from;
  for (const target of [...via, to])
    for (let i = 1; i <= 10; i++) {
      const p = {
        x: at.x + ((target.x - at.x) * i) / 10,
        y: at.y + ((target.y - at.y) * i) / 10,
      };
      await browser.mouse('move', p, { pressed: true });
      await Bun.sleep(16);
      if (i === 10) at = target;
    }
  if (!hold) await release(to);
}

async function release(at: Point): Promise<void> {
  await browser.mouse('up', at, { clickCount: 1 });
  await Bun.sleep(120);
}

/** An empty spot on the canvas, well clear of every step. */
function emptyPoint(): Promise<Point> {
  return evaluate<Point>(`(() => {
    const r = document.querySelector('[data-editor-region=canvas]').getBoundingClientRect();
    for (let fy = 0.15; fy < 0.85; fy += 0.05)
      for (let fx = 0.15; fx < 0.85; fx += 0.05) {
        const x = r.left + r.width * fx, y = r.top + r.height * fy;
        let clear = true;
        for (let dx = -170; dx <= 170 && clear; dx += 34)
          for (let dy = -80; dy <= 80 && clear; dy += 20) {
            const near = document.elementFromPoint(x + dx, y + dy);
            if (!near || !near.closest('.drawsmith-canvas') || near.closest('[data-drawsmith-kind], [data-card], [data-editor-region] > div:not(.drawsmith-canvas)')) clear = false;
          }
        if (clear) return { x, y };
      }
    throw new Error('no empty point on the canvas');
  })()`);
}

const STATES = [
  { name: 'light', query: '', rtl: false },
  { name: 'dark', query: '?theme=dark', rtl: false },
  { name: 'ar', query: '?lang=ar', rtl: true },
  { name: 'dark-ar', query: '?theme=dark&lang=ar', rtl: true },
] as const;

async function load(query: string): Promise<boolean> {
  browser.errors.length = 0;
  await browser.goto(`${server.origin}/${query}`);
  const ready = await until(
    `!!${PAGE} && ${SESSION}?.getStatus() === 'ok' && document.querySelectorAll('[data-card]').length >= 6`,
    WAIT_MS
  );
  await evaluate('document.fonts.ready.then(() => true)');
  await Bun.sleep(400);
  return ready;
}

/** Waits for the run to end, as the log says. */
const runEnded = (ms = 20_000) => until(`!${PAGE}.runner.get().running`, ms);

/** The log as the page shows it: the time, the key and the step. */
const shownLog = (): Promise<string[]> =>
  evaluate<string[]>(
    "[...document.querySelectorAll('[data-list=log] li')].map(l => [l.dataset.at, l.dataset.key, l.dataset.step ?? ''].join(':'))"
  );

/** Sets the seed field as a person types it. */
async function setSeed(seed: number): Promise<void> {
  await evaluate(`(() => {
    const input = document.querySelector('[data-seed]');
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    set.call(input, '${seed}');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await Bun.sleep(50);
}

/** What the marks drew while `body` ran: every mark seen on a step and on
 *  a line, sampled each frame, and the chips the cards showed. */
async function watchMarks(body: () => Promise<void>) {
  await evaluate(`(() => {
    const seen = window.__seen = { steps: {}, lines: {}, chips: {} };
    const tick = () => {
      if (!window.__seen) return;
      for (const g of document.querySelectorAll('.drawsmith-diagram [data-drawsmith-mark]')) {
        const into = g.classList.contains('drawsmith-node') ? seen.steps : g.classList.contains('drawsmith-edge') ? seen.lines : null;
        if (into) into[g.dataset.drawsmithMark] = true;
      }
      for (const c of document.querySelectorAll('[data-card] [data-status]')) seen.chips[c.dataset.status] = true;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  })()`);
  await body();
  return evaluate<{
    steps: Record<string, true>;
    lines: Record<string, true>;
    chips: Record<string, true>;
  }>('(() => { const s = window.__seen; window.__seen = null; return s; })()');
}

const mac = await evaluate<boolean>(
  "navigator.platform.startsWith('Mac') || /Mac OS X/.test(navigator.userAgent)"
);
const MOD = mac ? META : CTRL;
const Z = { key: 'z', code: 'KeyZ', keyCode: 90 };
const C = { key: 'c', code: 'KeyC', keyCode: 67 };
const undo = async () => {
  await evaluate(`${SESSION}.focus()`);
  await press(Z, MOD);
  await Bun.sleep(150);
};

try {
  // The four states: what anyone sees first, and a picture mid-run.
  for (const state of STATES) {
    console.log(`\n-- ${state.name}`);
    await browser.setScreen({
      width: WIDTH,
      height: HEIGHT,
      scale: 1,
      mobile: false,
    });
    check(
      `${state.name}: the page loads with the sample`,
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
    await browser.evaluate(AXE);
    const violations = await evaluate<string[]>(
      "axe.run(document, { resultTypes: ['violations'] }).then(r => r.violations.map(v => v.id + ' x' + v.nodes.length + ': ' + v.nodes.slice(0, 2).map(n => n.target.join(' ')).join(' | ')))"
    );
    check(
      `${state.name}: axe finds no violations`,
      violations.length === 0,
      violations.join('; ')
    );
    const contrast = await contrastProblems(browser);
    check(
      `${state.name}: text at 4.5 to 1 (large 3 to 1), control borders at 3 to 1`,
      contrast.length === 0,
      contrast.slice(0, 6).join('; ')
    );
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
      stops >= 8 && rings.length === 0,
      rings.slice(0, 6).join('; ')
    );
    // Mid-run: a step running, lines flowing, steps done.
    await evaluate(`${SESSION}.viewport.fit()`);
    await setSeed(3);
    await click(await centre('[data-run=start]'));
    await until(
      `!!document.querySelector('.drawsmith-node[data-drawsmith-mark~=running]') && !!document.querySelector('.drawsmith-node[data-drawsmith-mark~=done]')`,
      5000
    );
    await Bun.sleep(250);
    writeFileSync(
      join(pictures, `workflow-${state.name}.png`),
      await browser.screenshot()
    );
    // And the running step's card up close, beside the one before it.
    const near = await evaluate<{
      x: number;
      y: number;
      width: number;
      height: number;
    }>(`(() => {
      const r = document.querySelector('.drawsmith-node[data-drawsmith-mark~=running]').getBoundingClientRect();
      return { x: Math.max(0, r.left - 260), y: r.top - 120, width: r.width + 520, height: r.height + 240 };
    })()`);
    writeFileSync(
      join(pictures, `workflow-${state.name}-close.png`),
      await browser.screenshot(near, 2)
    );
    await click(await centre('[data-run=stop]'));
    check(
      `${state.name}: no console errors or warnings`,
      browser.errors.length === 0,
      browser.errors.slice(0, 3).join(' | ')
    );
  }

  for (const state of [STATES[0], STATES[2]] as const) {
    const w = WORDS[state.rtl ? 'ar' : 'en'];
    const tag = state.name;
    console.log(`\n-- driven, ${tag}`);
    await load(state.query);
    const steps = async () => (await doc()).nodes.length;

    // A step added by each of the three ways.
    const n0 = await steps();
    await click(await centre('[data-step-kind=action]'));
    await click(await emptyPoint());
    const clicked = (await doc()).nodes.at(-1);
    await drag(await centre('[data-step-kind=condition]'), await emptyPoint());
    const dragged = (await doc()).nodes.at(-1);
    await focusIn(browser, '[data-step-kind=wait]');
    await press(KEYS.Enter);
    await Bun.sleep(150);
    const keyed = (await doc()).nodes.at(-1);
    check(
      `${tag}: a step is added by a click, by a drag and by Enter`,
      (await steps()) === n0 + 3 &&
        clicked?.shape === 'custom:action' &&
        dragged?.shape === 'custom:condition' &&
        keyed?.shape === 'custom:wait' &&
        (await evaluate<number>(
          "document.querySelectorAll('[data-card]').length"
        )) ===
          n0 + 3,
      `${n0} -> ${await steps()}: ${[clicked, dragged, keyed].map(n => n?.shape).join(', ')}`
    );
    for (let i = 0; i < 3; i++) await undo();
    check(`${tag}: and each is one undo step`, (await steps()) === n0);

    // Lines: a loop with no wait is refused, then the allowed line.
    await evaluate(
      `${STORE}.apply([{ op: 'remove', id: 'payment-cancelled' }])`
    );
    await Bun.sleep(200);
    /** Drags a line from `from`'s point `port` to `to`, holds it there,
     *  reads what the canvas shows, and lets go. */
    async function tryLine(
      from: string,
      port: string,
      to: string,
      via: Point[] = []
    ): Promise<{
      refused: string | null;
      drawn: string;
      said: string;
      changed: boolean;
    }> {
      const before = JSON.stringify(await doc());
      const target = await centreOf(to);
      await drag(await pointOf(from, port), target, { via, hold: true });
      if (from === 'payment' && to === 'placed' && !state.rtl)
        writeFileSync(
          join(pictures, 'workflow-refused.png'),
          await browser.screenshot()
        );
      const shown = await evaluate<{ refused: string | null; drawn: string }>(
        `(() => { const r = ${SESSION}.getOverlay().connect?.refused; return { refused: r ? r.reason ?? '' : null, drawn: document.querySelector('.drawsmith-refused text')?.textContent ?? '' }; })()`
      );
      await release(target);
      return {
        ...shown,
        said: await status(),
        changed: JSON.stringify(await doc()) !== before,
      };
    }
    const refusals: [string, () => ReturnType<typeof tryLine>, string][] = [
      [
        'a loop with no wait',
        () => tryLine('payment', 'failed', 'stock'),
        w.reasons.loop,
      ],
      [
        'a trigger’s input',
        () => tryLine('payment', 'failed', 'placed'),
        w.reasons.triggerInput,
      ],
      [
        'an end’s output',
        () => tryLine('shipped', 'in', 'payment'),
        w.reasons.endOutput,
      ],
      [
        'an input to an input',
        () => tryLine('stock', 'in', 'shipped'),
        w.reasons.outputToInput,
      ],
      [
        'a used output',
        () => tryLine('payment', 'done', 'cancelled'),
        w.reasons.outputUsed,
      ],
    ];
    for (const [name, attempt, reason] of refusals) {
      const r = await attempt();
      check(
        `${tag}: ${name} is refused, drawn with its reason and said on the drop`,
        r.refused === reason &&
          r.drawn === reason &&
          !r.changed &&
          r.said.includes(reason),
        JSON.stringify(r)
      );
    }
    // To itself: the line leaves the step first, then comes back.
    {
      const away = await onScreen(
        (await boxOf('payment')).x + 600,
        (await boxOf('payment')).y + 300
      );
      const r = await tryLine('payment', 'failed', 'payment', [away]);
      check(
        `${tag}: a step to itself is refused with its reason`,
        r.refused === w.reasons.itself && !r.changed,
        JSON.stringify(r)
      );
    }
    const allowed = await tryLine('payment', 'failed', 'cancelled');
    const made = (await doc()).edges.find(
      e => e.from === 'payment' && e.to === 'cancelled'
    );
    check(
      `${tag}: an allowed line is made from an output to the input`,
      allowed.refused === null &&
        made?.fromPort === 'failed' &&
        made.toPort === 'in',
      JSON.stringify(made)
    );
    // Alt+C asks canConnect too.
    await evaluate(`${STORE}.select(['shipped', 'payment'])`);
    await evaluate(`${SESSION}.focus()`);
    const edgesBefore = (await doc()).edges.length;
    await press(C, ALT);
    check(
      `${tag}: Alt+C is refused with canConnect’s reason`,
      (await doc()).edges.length === edgesBefore &&
        (await status()).includes(w.reasons.endOutput),
      await status()
    );

    // A setting changed, shown on the card, and undone.
    await evaluate(`${STORE}.select(['payment'])`);
    await Bun.sleep(150);
    const field = '[data-section=step] input[data-field=service]';
    await focusIn(browser, field);
    await evaluate(`document.querySelector(${js(field)}).select()`);
    await browser.insertText('Billing');
    await press(KEYS.Enter);
    await Bun.sleep(150);
    const service = async () =>
      (await doc()).nodes.find(n => n.id === 'payment')?.meta as
        | { settings?: { service?: string } }
        | undefined;
    const card = () =>
      evaluate<string>(
        "document.querySelector('[data-card=payment]').textContent"
      );
    const setTo = (await service())?.settings?.service;
    const shownOnCard = (await card()).includes('Billing');
    await undo();
    check(
      `${tag}: a setting is changed in the inspector, shown on the card, and undone in one step`,
      setTo === 'Billing' &&
        shownOnCard &&
        (await service())?.settings?.service !== 'Billing',
      `${setTo}, card ${shownOnCard}, after undo ${(await service())?.settings?.service}`
    );

    // The switch in a card works without touching the selection.
    await evaluate(`${STORE}.select(['stock'])`);
    await click(await centre('[data-switch=payment]'));
    const off = (await doc()).nodes.find(n => n.id === 'payment')?.meta as
      | { off?: boolean }
      | undefined;
    check(
      `${tag}: the switch in a card turns its step off, leaving the selection as it was`,
      off?.off === true && (await selection()).join() === 'stock',
      `${JSON.stringify(off)} selection ${(await selection()).join()}`
    );
    await click(await centre('[data-switch=payment]'));

    // A run to its end, with the log the seed gives, twice.
    await evaluate(`${STORE}.select([])`);
    await setSeed(5);
    const expected = planRun(await doc(), 5)
      .filter(e => e.log)
      .map(e => `${e.log?.at}:${e.log?.key}:${e.log?.step ?? ''}`);
    const marks = await watchMarks(async () => {
      await click(await centre('[data-run=start]'));
      await runEnded();
    });
    const first = await shownLog();
    await click(await centre('[data-run=start]'));
    await runEnded();
    const second = await shownLog();
    check(
      `${tag}: a run ends with the log its seed gives, and again the same`,
      first.join() === expected.join() && second.join() === first.join(),
      `${first.length} lines; expected ${expected.length}: ${first.slice(0, 4).join(' ')}`
    );
    check(
      `${tag}: the run marks steps running, done and waiting, and lines flowing and passed`,
      ['waiting', 'running', 'done'].every(m => marks.steps[m]) &&
        marks.lines.flowing === true &&
        marks.lines.passed === true &&
        marks.chips.running === true &&
        marks.chips.done === true,
      JSON.stringify(marks)
    );
    const skipped = await evaluate<string[]>(
      "[...document.querySelectorAll('.drawsmith-node[data-drawsmith-mark~=skipped]')].map(g => g.dataset.drawsmithId)"
    );
    check(
      `${tag}: what the run did not reach is marked skipped`,
      skipped.length > 0,
      skipped.join()
    );
    const words = await evaluate<string>(
      "document.querySelector('[data-list=log] li:last-child').textContent"
    );
    check(
      `${tag}: the log says what happened in words, with times`,
      words.includes(w.line({ at: 0, key: 'finished' })),
      words
    );
    // Stop ends a run where it is.
    await click(await centre('[data-run=start]'));
    await Bun.sleep(700);
    await click(await centre('[data-run=stop]'));
    const stopped = await shownLog();
    await Bun.sleep(1200);
    check(
      `${tag}: Stop ends the run and says so, and nothing more happens`,
      stopped.at(-1)?.split(':')[1] === 'stopped' &&
        (await shownLog()).length === stopped.length &&
        !(await evaluate<boolean>(`${PAGE}.runner.get().running`)),
      stopped.slice(-2).join(' ')
    );

    // Problems before a run.
    const noProblems = await evaluate<string>(
      "document.querySelector('[data-list=problems]').textContent"
    );
    await evaluate(`${STORE}.apply([{ op: 'remove', id: 'stock-restock' }])`);
    await Bun.sleep(150);
    const problems = await evaluate<{ code: string; step: string }[]>(
      "[...document.querySelectorAll('[data-problem]')].map(b => ({ code: b.dataset.problem, step: b.dataset.step }))"
    );
    await click(await centre('[data-problem=unreached]'));
    const chosen = await selection();
    await evaluate(
      `${STORE}.apply([{ op: 'remove', id: 'placed-stock' }, { op: 'remove', id: 'placed' }])`
    );
    await Bun.sleep(150);
    const none = await evaluate<boolean>(
      "!!document.querySelector('[data-problem=no-trigger]')"
    );
    check(
      `${tag}: the problems list names a missing branch, a step nothing reaches and a missing trigger, in words with an icon`,
      noProblems.includes(w.noProblems) &&
        problems.some(p => p.code === 'branch-missing' && p.step === 'stock') &&
        problems.some(p => p.code === 'unreached' && p.step === 'restock') &&
        none &&
        (await evaluate<boolean>(
          "[...document.querySelectorAll('[data-problem]')].every(b => b.querySelector('svg') && b.textContent.trim().length > 4)"
        )),
      JSON.stringify(problems)
    );
    check(
      `${tag}: choosing a problem selects its step`,
      chosen.join() === 'restock',
      chosen.join()
    );

    // Save, then open what was saved.
    await load(state.query);
    await evaluate(`(() => {
      window.__saved = null;
      const make = URL.createObjectURL;
      URL.createObjectURL = blob => { blob.text().then(t => { window.__saved = t; }); return make(blob); };
      HTMLAnchorElement.prototype.click = function () {};
    })()`);
    await click(await centre('[data-action=save]'));
    await until('window.__saved !== null', 3000);
    const saved = await evaluate<string>('window.__saved');
    const before = await doc();
    await evaluate(`${STORE}.apply([{ op: 'remove', id: 'restock' }])`);
    await evaluate(`(() => {
      const input = document.querySelector('[data-open-file]');
      const files = new DataTransfer();
      files.items.add(new File([window.__saved], 'order.workflow.json', { type: 'application/json' }));
      input.files = files.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await Bun.sleep(400);
    const opened = await doc();
    check(
      `${tag}: Save writes the workflow as JSON with its settings, and Open gives the same document back`,
      JSON.stringify(JSON.parse(saved)) === JSON.stringify(before) &&
        JSON.stringify(opened) === JSON.stringify(before) &&
        saved.includes('"settings"'),
      `${saved.length} characters`
    );

    // Auto layout from the bar moves the steps and keeps them apart.
    const places = JSON.stringify((await doc()).nodes.map(n => [n.x, n.y]));
    await click(await centre('[data-action=auto-layout]'));
    await until(`!${SESSION}.isBusy()`, 10_000);
    await Bun.sleep(300);
    check(
      `${tag}: Auto layout lays the workflow out again`,
      JSON.stringify((await doc()).nodes.map(n => [n.x, n.y])) !== places
    );
    // The picture is exported through the editor's own dialog.
    await click(await centre('[data-action=export]'));
    const dialog = await until(
      '!!document.querySelector("[data-slot=dialog-content]")',
      3000
    );
    await press(KEYS.Escape);
    check(`${tag}: Export opens the editor's own dialog`, dialog);
    check(
      `${tag}: no console errors while driven`,
      browser.errors.length === 0,
      browser.errors.slice(0, 3).join(' | ')
    );
  }

  // Under reduced motion nothing moves, and the states still change.
  console.log('\n-- reduced motion');
  await browser.emulateMedia({ reducedMotion: 'reduce' });
  await load('');
  await setSeed(2);
  await click(await centre('[data-run=start]'));
  await until(
    "!!document.querySelector('.drawsmith-edge[data-drawsmith-mark~=flowing]')",
    5000
  );
  const still = await evaluate<{
    animation: string;
    dash: string;
    width: string;
  }>(`(() => {
    const p = document.querySelector('.drawsmith-edge[data-drawsmith-mark~=flowing] [data-drawsmith-piece~=line]');
    const s = getComputedStyle(p);
    return { animation: s.animationName, dash: s.strokeDasharray, width: s.strokeWidth };
  })()`);
  await runEnded();
  const doneSteps = await evaluate<number>(
    "document.querySelectorAll('.drawsmith-node[data-drawsmith-mark~=done]').length"
  );
  const flowing = RUN_MARKS.flowing;
  // Lineweight's dash, which is the default theme's.
  const dash = DEFAULT_THEME.edge.dash;
  check(
    "under reduced motion a flowing line holds still in the theme's still form, and the steps still change state",
    still.animation === 'none' &&
      still.dash.replace(/px|,/g, '') === dash &&
      Number.parseFloat(still.width) === flowing?.strokeWidth &&
      doneSteps > 0,
    JSON.stringify({ ...still, doneSteps })
  );
  const moving = await evaluate<number>(
    "document.getAnimations().filter(a => a.playState === 'running').length"
  );
  check('and nothing on the page is animating', moving === 0, `${moving}`);

  // An export made mid-run shows the run's state as the canvas does. Under
  // reduced motion, so a flowing line holds its still form; the cards are
  // HTML and the export draws plain steps, so they are left out, and so
  // are labels, which the canvas sets in the page's family.
  for (const theme of ['light', 'dark'] as const) {
    console.log(`\n-- export mid-run, ${theme}`);
    await browser.setScreen({
      width: WIDTH,
      height: HEIGHT,
      scale: 1,
      mobile: false,
    });
    await load(theme === 'dark' ? '?theme=dark' : '');
    await setSeed(3);
    await click(await centre('[data-run=start]'));
    const midRun = await until(
      "!!document.querySelector('.drawsmith-edge[data-drawsmith-mark~=flowing]') && !!document.querySelector('.drawsmith-node[data-drawsmith-mark~=done]')",
      8000
    );
    await evaluate(`${PAGE}.runner.stop()`);
    await evaluate(`${STORE}.select([])`);
    await browser.mouse('move', { x: 2, y: 2 });
    await evaluate(`(() => {
      window.exported = null;
      const make = URL.createObjectURL;
      URL.createObjectURL = function (b) {
        if (b instanceof Blob && b.type === 'image/svg+xml') window.exported = b;
        return make.call(URL, b);
      };
    })()`);
    await click(await centre('[data-action=export]'));
    await until('!!document.querySelector("[data-dialog=export]")', 3000);
    await click(await centre('[data-format=svg]'));
    const download = '[data-dialog=export] [data-action=export-download]';
    await until(`!document.querySelector(${js(download)})?.disabled`, 30_000);
    await click(await centre(download));
    const caught = await until('window.exported !== null', 30_000);
    await press(KEYS.Escape);
    await until('!document.querySelector("[data-dialog=export]")', 3000);
    const svg = caught ? await evaluate<string>('window.exported.text()') : '';
    writeFileSync(join(pictures, `workflow-export-${theme}.svg`), svg);
    const flowingLine = await evaluate<string>(
      "document.querySelector('.drawsmith-edge[data-drawsmith-mark~=flowing]')?.dataset.drawsmithId ?? ''"
    );
    check(
      `${theme}: mid-run, the export dialog's SVG draws the steps done and the flowing line in the theme's styles`,
      midRun &&
        caught &&
        flowingLine !== '' &&
        svg.includes('stroke="var(--drawsmith-indigo)"') &&
        svg.includes(`stroke-dasharray="${DEFAULT_THEME.edge.dash}"`) &&
        !svg.includes('data-drawsmith-mark'),
      `${svg.length} characters; flowing ${flowingLine}`
    );

    // The region round the flowing line, in diagram units, inside the
    // drawing; the canvas shows it at twice the pixels (WebKit keeps the
    // device scale it opened with, so its view is zoomed to 2 instead).
    const SLACK = 2;
    const zoom = ENGINE === 'chrome' ? 1 : 2;
    // As much round the line as the canvas shows whole at that zoom.
    const room = await evaluate<{ w: number; h: number }>(
      `(() => { const r = document.querySelector('[data-editor-region=canvas]').getBoundingClientRect(); return { w: Math.floor(r.width / ${zoom}) - 24, h: Math.floor(r.height / ${zoom}) - 24 }; })()`
    );
    const region = await evaluate<{
      x: number;
      y: number;
      w: number;
      h: number;
      vx: number;
      vy: number;
    }>(`(() => {
      const vb = ${SESSION}.getScene().viewBox;
      const pts = ${SESSION}.getGeometry().edges.find(e => e.id === ${js(flowingLine)}).points;
      const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
      const b = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
      const w = Math.min(b.w + 640, ${room.w}), h = Math.min(b.h + 400, ${room.h});
      const x = Math.max(vb.x + 4, Math.floor(b.x + b.w / 2 - w / 2));
      const y = Math.max(vb.y + 4, Math.floor(b.y + b.h / 2 - h / 2));
      const right = Math.min(vb.x + vb.w - 4, x + w);
      const bottom = Math.min(vb.y + vb.h - 4, y + h);
      return { x, y, w: right - x, h: bottom - y, vx: vb.x, vy: vb.y };
    })()`);
    if (zoom === 1)
      await browser.setScreen({
        width: WIDTH,
        height: HEIGHT,
        scale: 2,
        mobile: false,
      });
    await Bun.sleep(100);
    const stage = await evaluate<{
      x: number;
      y: number;
      w: number;
      h: number;
    }>(
      "(() => { const r = document.querySelector('[data-editor-region=canvas]').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()"
    );
    const box = {
      x: region.x - SLACK,
      y: region.y - SLACK,
      w: region.w + 2 * SLACK,
      h: region.h + 2 * SLACK,
    };
    await evaluate(`(() => {
      const ed = ${SESSION};
      ed.viewport.set({ x: 0, y: 0, zoom: ${zoom} });
      const at = ed.viewport.toClient(${box.x}, ${box.y});
      const want = { x: Math.round(${stage.x + stage.w / 2 - (box.w * zoom) / 2}), y: Math.round(${stage.y + stage.h / 2 - (box.h * zoom) / 2}) };
      ed.viewport.panBy(want.x - at.x, want.y - at.y);
    })()`);
    await evaluate(
      'new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))'
    );
    await Bun.sleep(300);
    const at = await evaluate<Point>(
      `(() => { const p = ${SESSION}.viewport.toClient(${box.x}, ${box.y}); return { x: p.x, y: p.y }; })()`
    );
    const shot = await browser.screenshot(
      { x: at.x, y: at.y, width: box.w * zoom, height: box.h * zoom },
      1
    );
    // The cards, the steps beneath them and every label, in the
    // screenshot's pixels, with room for an outline's antialiasing.
    const left = await evaluate<number[][]>(`(() => {
      const f = ${2 / zoom};
      const pad = (r, p) => [(r.left - ${at.x}) * f - p, (r.top - ${at.y}) * f - p, (r.right - ${at.x}) * f + p, (r.bottom - ${at.y}) * f + p];
      const canvas = document.querySelector('[data-editor-region=canvas]');
      return [
        ...[...canvas.querySelectorAll('svg.drawsmith-diagram .drawsmith-node, [data-card]')].map(e => pad(e.getBoundingClientRect(), 8)),
        ...[...canvas.querySelectorAll('svg.drawsmith-diagram text')].map(e => pad(e.getBoundingClientRect(), 6)),
      ].filter(b => b[2] > 0 && b[3] > 0);
    })()`);
    await browser.setScreen({
      width: WIDTH,
      height: HEIGHT,
      scale: 1,
      mobile: false,
    });
    await pngIntoPage(evaluate, 'shotPixels', shot);
    await svgIntoPage(
      evaluate,
      'exportedPixels',
      'window.exported.text()',
      {
        x: region.x - region.vx,
        y: region.y - region.vy,
        w: region.w,
        h: region.h,
      },
      2
    );
    writeFileSync(join(pictures, `workflow-mid-run-live-${theme}.png`), shot);
    writeFileSync(
      join(pictures, `workflow-mid-run-exported-${theme}.png`),
      await pageImagePng(evaluate, 'exportedPixels')
    );
    const compared = await comparePictures(
      evaluate,
      'exportedPixels',
      'shotPixels',
      left,
      2 * SLACK
    );
    check(
      `${theme}: the export mid-run matches the canvas outside the cards and labels: drawn pixels within ${PICTURE_MEAN}/255 on average, ${PICTURE_SHARE}% or fewer off by more than ${PICTURE_CHANNEL}/255`,
      compared.ok,
      describeCompared(compared)
    );
    check(
      `${theme}: no console errors while exporting mid-run`,
      browser.errors.length === 0,
      browser.errors.slice(0, 3).join(' | ')
    );
  }
  await browser.emulateMedia({ reducedMotion: null });

  // The frame bar while a run marks 200 steps, 20 running side by side.
  console.log('\n-- 200 steps');
  await browser.goto(`${server.origin}/?sample=large`);
  const large = await until(
    `!!${PAGE} && ${SESSION}?.getStatus() === 'ok' && ${SESSION}.getGeometry().nodes.length === 200`,
    60_000
  );
  check('the 200-step workflow is drawn', large);
  await evaluate(`${SESSION}.viewport.fit()`);
  await Bun.sleep(500);
  const pace = createPace(evaluate);
  await pace.sample(30);
  let changes = 0;
  const held = await holdFrames(pace, async () => {
    const run = await evaluate<{
      busy: number[];
      changes: number;
    }>(`new Promise(done => {
      const marks = ${SESSION}.marks;
      const out = { busy: [], changes: 0 };
      // Each change of the marks is timed from the moment it is made until
      // the page is ready for the next task: React's render of the marked
      // elements and the browser's style work with it.
      const update = marks.update;
      marks.update = changes => {
        const start = performance.now();
        update(changes);
        out.changes++;
        const ch = new MessageChannel();
        ch.port1.onmessage = () => out.busy.push(performance.now() - start);
        ch.port2.postMessage(0);
      };
      ${PAGE}.runner.start(${STORE}.getState().doc, 1, marks);
      setTimeout(() => {
        ${PAGE}.runner.stop();
        marks.update = update;
        done(out);
      }, 4000);
    })`);
    changes = run.changes;
    return { busy: run.busy, ok: run.changes > 100 };
  });
  check(
    'a run marking 200 steps keeps each change under the frame bar (p95 at or under 16.7 ms)',
    held.ok,
    `${changes} changes; ${held.detail}`,
    { timing: held.rest }
  );
  writeFileSync(
    join(pictures, 'workflow-large.png'),
    await browser.screenshot()
  );
  check(
    'no console errors with 200 steps',
    browser.errors.length === 0,
    browser.errors.slice(0, 3).join(' | ')
  );
} catch (error) {
  checks.fail();
  console.error(error);
} finally {
  stopWatchdog();
  await browser.close();
  server.stop();
  rmSync(DIST, { recursive: true, force: true });
}

console.log(`\npictures: ${pictures}`);
console.log(`${ENGINE_NAME[ENGINE]}: ${checks.summary()}`);
console.log(checks.failures() ? `${checks.failures()} failed` : 'all passed');
process.exit(checks.failures() ? 1 : 0);
