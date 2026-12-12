// First the unit tests of the translation into a state machine. Then it
// builds the workflow example, serves it, and drives it in headless Chrome:
// in each of its four states (Galley and Lampblack, English and Arabic) no
// console errors, axe clean, contrast, a ring in the hand on every tab
// stop, and pictures taken mid-run and at the run's end; then, in English
// and in Arabic, a step added by each of the three ways, an allowed line
// and every rule's refusal with its reason, a setting changed and undone,
// the switch in a card working without changing the selection, a run to
// its end with the log the seed gives and the marks seen on steps and
// lines, the same file saved and run by `scripts/run.ts` printing the same
// log and refused there when it breaks a rule, Stop, the problems list,
// save and open giving the same document, and Auto layout; a step of the
// same type made from an output's point, starting with its type's name and
// the focus in its name field, and the page's own picker of step types
// where a line is dropped on empty canvas; the workflow's own delete
// joining the flow; nothing moving under reduced motion while the states
// still change, a flowing line held in the theme's still form; an export
// made mid-run showing the run's state as the canvas does, outside the
// cards and the labels; a picture of the workflow, as PNG and as SVG,
// matching the canvas, cards and all, outside the words, the shapes
// drawing each type's icon as its card does; the Mermaid export listing,
// in English and in Arabic, what it will not keep of the steps; and the
// frame bar held while a run marks a 200-step workflow.
// Pictures go to the folder given with --pictures (or a temporary one).
//
//   bun scripts/check.ts                       (from examples/workflow)
//   bun scripts/check.ts --pictures /some/folder
//   bun scripts/check.ts --engine webkit

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { axeViolations, describeViolation } from '@drawsmith/checks/axe';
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
} from '@drawsmith/checks/browser';
import { createChecks, startWatchdog } from '@drawsmith/checks/checks';
import {
  buildExample,
  needOf,
  WAIT_MS,
  waitInPage,
} from '@drawsmith/checks/chrome';
import { argument } from '@drawsmith/checks/command-line';
import {
  contrastProblems,
  focus as focusIn,
  js,
  KEYS,
  KNOWN_IN_WEBKIT,
  press as pressIn,
  ringOfFocused,
  TAB_WALK,
} from '@drawsmith/checks/page-checks';
import {
  comparePictures,
  describeCompared,
  PICTURE_CHANNEL,
  PICTURE_MEAN,
  PICTURE_SHARE,
  pageImagePng,
  pngIntoPage,
  svgIntoPage,
} from '@drawsmith/checks/pictures';
import { createPace, FRAME_START, holdFrames } from '@drawsmith/checks/timing';
import type { DiagramDoc } from '@drawsmith/core';
import { DEFAULT_THEME } from '@drawsmith/core/theme';
import type { RefusalAbout, StepConnectRefusal } from '@drawsmith/workflow';
import { WORDS } from '../src/words.ts';
import { STEP_TYPE_GLYPHS } from '../src/workflow/glyphs.ts';
import { playLog } from '../src/workflow/play.ts';
import { ORDER_MARKS } from '../src/workflow/states.ts';
import {
  type OrderStepTypes,
  orderStepTypes,
  STEP_SIZE,
} from '../src/workflow/step-types.ts';

/** The page's types in each language, as the page makes them. */
const STEP_TYPES: Record<'en' | 'ar', OrderStepTypes> = {
  en: orderStepTypes(false, WORDS.en.labels, DEFAULT_THEME.node.padding),
  ar: orderStepTypes(true, WORDS.ar.labels, DEFAULT_THEME.node.padding),
};

/** A refusal's sentence in a language, as the types say it. */
function refusal(
  lang: 'en' | 'ar',
  code: StepConnectRefusal,
  about: Partial<RefusalAbout>
): string {
  return STEP_TYPES[lang].labels.refusals[code]({
    from: '',
    to: '',
    fromPort: '',
    toPort: '',
    ...about,
  });
}

const HERE = join(import.meta.dir, '..');
const WIDTH = 1440;
const HEIGHT = 900;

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
const need = needOf(until);

{
  const unit = Bun.spawnSync(['bun', 'run', 'test'], { cwd: HERE });
  const said = `${unit.stdout.toString()}${unit.stderr.toString()}`;
  check(
    'the translation into a state machine passes its unit tests',
    unit.exitCode === 0,
    said
      .split('\n')
      .filter(l => /Tests|FAIL|×/.test(l))
      .join(' | ')
  );
}
console.log(`${ENGINE_NAME[ENGINE]}: ${browser.version}`);
await browser.addInitScript(FRAME_START);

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

/** The log a run of `d` with `seed` gives, worked out here with the
 *  page's own types, rules and handlers on a clock that does not wait. */
async function expectedLog(
  lang: 'en' | 'ar',
  d: DiagramDoc,
  seed: number
): Promise<string[]> {
  const { lines } = await playLog(STEP_TYPES[lang], d, seed);
  return lines.map(l => `${l.at}:${l.key}:${l.step ?? ''}`);
}

/** The log in the page's words, a line each: the time, two spaces, and
 *  what it says, as the run script prints it. */
const shownWords = (): Promise<string[]> =>
  evaluate<string[]>(
    "[...document.querySelectorAll('[data-list=log] li')].map(l => [...l.children].map(c => c.textContent).join('  '))"
  );

/** Runs the run script on `file` and gives what it printed and its exit
 *  code. */
function runScript(file: string, seed: number, lang: string) {
  const out = Bun.spawnSync(
    [
      'bun',
      join(HERE, 'scripts/run.ts'),
      file,
      '--seed',
      String(seed),
      '--lang',
      lang,
    ],
    { cwd: HERE }
  );
  return {
    code: out.exitCode,
    lines: out.stdout
      .toString()
      .split('\n')
      .filter(l => l !== ''),
  };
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
        const into = g.dataset.drawsmithPart === 'node' ? seen.steps : g.dataset.drawsmithPart === 'edge' ? seen.lines : null;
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
const DELETE = { key: 'Delete', code: 'Delete', keyCode: 46 };
const BACKSPACE = { key: 'Backspace', code: 'Backspace', keyCode: 8 };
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
    const violations = (await axeViolations(browser)).map(describeViolation);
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
    await need(
      `!!document.querySelector('[data-drawsmith-part=node][data-drawsmith-mark~=running]') && !!document.querySelector('[data-drawsmith-part=node][data-drawsmith-mark~=done]')`,
      5000
    );
    await Bun.sleep(250);
    writeFileSync(
      join(pictures, `workflow-${state.name}-running.png`),
      await browser.screenshot()
    );
    // And the running step's card up close, beside the one before it.
    const near = await evaluate<{
      x: number;
      y: number;
      width: number;
      height: number;
    }>(`(() => {
      const r = document.querySelector('[data-drawsmith-part=node][data-drawsmith-mark~=running]').getBoundingClientRect();
      return { x: Math.max(0, r.left - 260), y: r.top - 120, width: r.width + 520, height: r.height + 240 };
    })()`);
    writeFileSync(
      join(pictures, `workflow-${state.name}-close.png`),
      await browser.screenshot(near, 2)
    );
    // And the same run at its end.
    await runEnded();
    await browser.mouse('move', { x: 2, y: 2 });
    await Bun.sleep(250);
    writeFileSync(
      join(pictures, `workflow-${state.name}-finished.png`),
      await browser.screenshot()
    );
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
    await click(await centre('[data-step-type=action]'));
    await click(await emptyPoint());
    const clicked = (await doc()).nodes.at(-1);
    await drag(await centre('[data-step-type=condition]'), await emptyPoint());
    const dragged = (await doc()).nodes.at(-1);
    await focusIn(browser, '[data-step-type=wait]');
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
    const lang = state.rtl ? 'ar' : 'en';
    const nameOf = async (id: string) =>
      (await doc()).nodes.find(n => n.id === id)?.label ?? id;
    const refusals: [string, () => ReturnType<typeof tryLine>, string][] = [
      [
        'a loop with no wait',
        () => tryLine('payment', 'failed', 'stock'),
        w.reasons.loop,
      ],
      [
        'a trigger’s input',
        () => tryLine('payment', 'failed', 'placed'),
        refusal(lang, 'into-start', { to: await nameOf('placed') }),
      ],
      [
        'an end’s output',
        () => tryLine('shipped', 'in', 'payment'),
        refusal(lang, 'out-of-final', { from: await nameOf('shipped') }),
      ],
      [
        'a line from an in’s point, on the side the ins sit on,',
        () => tryLine('stock', 'in', 'shipped'),
        refusal(lang, 'direction', {}),
      ],
      [
        'a used output',
        () => tryLine('payment', 'done', 'cancelled'),
        refusal(lang, 'full', {
          from: await nameOf('payment'),
          fromPort: STEP_TYPES[lang].labelOf('action', 'done'),
          full: 'from',
        }),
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
        r.refused === refusal(lang, 'itself', {}) && !r.changed,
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
        (await status()).includes(
          refusal(lang, 'out-of-final', { from: await nameOf('shipped') })
        ),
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
    const expected = await expectedLog(lang, await doc(), 5);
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
      "[...document.querySelectorAll('[data-drawsmith-part=node][data-drawsmith-mark~=skipped]')].map(g => g.dataset.drawsmithId)"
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
      words.includes(w.line({ at: 0, key: 'ended', detail: 'completed' })),
      words
    );
    // The same file, saved and run by the script outside the page with the
    // same seed, prints the log the page shows, line for line; a file that
    // breaks a rule is refused there with its problems.
    {
      const folder = mkdtempSync(join(tmpdir(), 'workflow-run-'));
      const file = join(folder, 'order.workflow.json');
      writeFileSync(file, `${JSON.stringify(await doc(), null, 2)}\n`);
      const script = runScript(file, 5, lang);
      const page = await shownWords();
      writeFileSync(
        join(pictures, `run-logs-${tag}.txt`),
        `The page's log, seed 5:\n${page.join('\n')}\n\n` +
          `bun scripts/run.ts order.workflow.json --seed 5 --lang ${lang} (exit ${script.code}):\n${script.lines.join('\n')}\n`
      );
      check(
        `${tag}: the saved file run from a script with the same seed prints the page's log, line for line`,
        script.code === 0 &&
          page.length > 3 &&
          script.lines.join('\n') === page.join('\n'),
        `page ${page.length} lines, script ${script.lines.length} (exit ${script.code}): ${script.lines.slice(0, 3).join(' | ')}`
      );
      const broken = await doc();
      broken.edges = broken.edges.filter(e => e.id !== 'stock-restock');
      writeFileSync(file, JSON.stringify(broken));
      const refused = runScript(file, 5, lang);
      rmSync(folder, { recursive: true, force: true });
      check(
        `${tag}: the script refuses a file that breaks a rule, exits with a failure and prints the problems`,
        refused.code === 1 &&
          refused.lines.some(l =>
            l.endsWith(w.line({ at: 0, key: 'refused' }))
          ) &&
          refused.lines.some(l =>
            l.endsWith(
              STEP_TYPES[lang].labels.findings['port-unconnected']({
                step: (broken.nodes.find(n => n.id === 'stock')?.label ??
                  '') as string,
                port: STEP_TYPES[lang].labelOf('condition', 'no'),
              })
            )
          ),
        refused.lines.join(' | ')
      );
    }

    // Stop ends a run where it is.
    await click(await centre('[data-run=start]'));
    await Bun.sleep(700);
    await click(await centre('[data-run=stop]'));
    const stopped = await shownLog();
    await Bun.sleep(1200);
    const stoppedHow = await evaluate<string>(
      "document.querySelector('[data-list=log] li:last-child')?.dataset.detail ?? ''"
    );
    check(
      `${tag}: Stop ends the run and says so, and nothing more happens`,
      stopped.at(-1)?.split(':')[1] === 'ended' &&
        stoppedHow === 'cancelled' &&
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
    await click(await centre('[data-problem=unreachable]'));
    const chosen = await selection();
    await evaluate(
      `${STORE}.apply([{ op: 'remove', id: 'placed-stock' }, { op: 'remove', id: 'placed' }])`
    );
    await Bun.sleep(150);
    const none = await evaluate<boolean>(
      "!!document.querySelector('[data-problem=no-start]')"
    );
    check(
      `${tag}: the problems list names a missing branch, a step nothing reaches and a missing trigger, in words with an icon`,
      noProblems.includes(w.noProblems) &&
        problems.some(
          p => p.code === 'port-unconnected' && p.step === 'stock'
        ) &&
        problems.some(p => p.code === 'unreachable' && p.step === 'restock') &&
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
    await need('window.__saved !== null', 3000);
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
    await need(`!${SESSION}.isBusy()`, 10_000);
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

  // Building a workflow from its points: a click on a step's output makes
  // a step of the same type there, connected to its input; a click on the
  // middle of a side is refused by the workflow's rules, with the reason;
  // a line dropped on empty canvas opens the page's own picker of step
  // types, and one picked by keys is made and connected; Escape makes
  // nothing.
  for (const state of [STATES[0], STATES[2]]) {
    console.log(`\n-- building a workflow, ${state.name}`);
    const w = WORDS[state.rtl ? 'ar' : 'en'];
    await load(state.query);
    const errorsBefore = browser.errors.length;
    const PICKER = '[data-slot=node-picker]';
    const size = STEP_SIZE;
    const flip = state.rtl ? -1 : 1;
    await evaluate(
      `${STORE}.load(${JSON.stringify({
        version: 1,
        kind: 'custom:workflow',
        direction: state.rtl ? 'RL' : 'LR',
        nodes: [
          {
            id: 'bt',
            shape: 'custom:trigger',
            label: 'Placed',
            x: 0,
            ...size,
            y: 0,
          },
          {
            id: 'ba',
            shape: 'custom:action',
            label: 'Charge',
            x: flip * 300,
            ...size,
            y: 0,
          },
        ],
        edges: [
          { id: 'bta', from: 'bt', to: 'ba', fromPort: 'next', toPort: 'in' },
        ],
      })})`
    );
    await need(`${SESSION}.getGeometry()?.nodes.length === 2`, 5000);
    await evaluate(`(() => {
      const r = document.querySelector('svg.drawsmith-diagram').getBoundingClientRect();
      ${SESSION}.viewport.set({ x: ${state.rtl ? 'r.width * 0.75' : 'r.width * 0.15'}, y: r.height * 0.3, zoom: 0.8 });
    })()`);
    await Bun.sleep(300);
    const ids = async () => (await doc()).nodes.map(n => n.id);
    const ids0 = await ids();
    const undoSteps = () =>
      evaluate<number>(`${STORE}.getState().history.undo.length`);
    const steps0 = await undoSteps();
    await click(await pointOf('ba', 'done'));
    await need(
      `${STORE}.getState().doc.nodes.length === ${ids0.length + 1}`,
      3000
    );
    // It starts with its type's name, numbered once that name is taken,
    // and the focus is in its name field, ready to type over.
    const named = await until(
      `${STORE}.getState().doc.nodes.at(-1)?.label === ${js(w.stepTypes.action)} && document.activeElement?.matches('[data-section=step] input[data-field=name]') && document.activeElement.selectionEnd > 0`,
      3000
    );
    check(
      `${state.name}: a step made from an output starts with its step type's name, selected, the focus in its name field, as one undo step`,
      named && (await undoSteps()) === steps0 + 1,
      JSON.stringify({
        label: (await doc()).nodes.at(-1)?.label,
        focus: await evaluate<string>(
          'document.activeElement?.outerHTML.slice(0, 80) ?? ""'
        ),
        steps: (await undoSteps()) - steps0,
      })
    );
    const d1 = await doc();
    const copy = d1.nodes.find(n => !ids0.includes(n.id));
    const line = d1.edges.find(e => e.to === copy?.id);
    check(
      `${state.name}: a click on a step's output makes a step of its step type there, from that output to its input`,
      copy?.shape === 'custom:action' &&
        line?.from === 'ba' &&
        line.fromPort === 'done' &&
        line.toPort === 'in' &&
        (await selection()).join() === copy.id,
      JSON.stringify({ copy, line })
    );
    // A second copy of the same type is numbered.
    await click(await pointOf('ba', 'failed'));
    await need(
      `${STORE}.getState().doc.nodes.length === ${ids0.length + 2}`,
      3000
    );
    const second = `${w.stepTypes.action} ${w.number(2)}`;
    const numbered = await until(
      `${STORE}.getState().doc.nodes.at(-1)?.label === ${js(second)}`,
      3000
    );
    await browser.insertText('Refund');
    await press(KEYS.Enter);
    await Bun.sleep(150);
    check(
      `${state.name}: the next is numbered, and a name typed at once replaces it`,
      numbered && (await doc()).nodes.at(-1)?.label === 'Refund',
      `${(await doc()).nodes.at(-1)?.label}`
    );
    await undo();
    await undo();
    await need(
      `${STORE}.getState().doc.nodes.length === ${ids0.length + 1}`,
      3000
    );
    // The middle of a side stands for the step's first out, so a click
    // there makes a step after it as one from that out would, while the
    // out has room.
    const kept = await doc();
    const side = state.rtl ? 'left' : 'right';
    await click(await pointOf(copy?.id ?? '', side));
    const sideMade = await until(
      `${STORE}.getState().doc.nodes.length === ${kept.nodes.length + 1}`,
      3000
    );
    const sideLine = (await doc()).edges.find(
      e => e.from === copy?.id && !kept.edges.some(k => k.id === e.id)
    );
    check(
      `${state.name}: a click on the middle of a side makes the next step from the step's first out`,
      sideMade && sideLine?.fromPort === side,
      JSON.stringify(sideLine)
    );
    await undo();
    await need(
      `${STORE}.getState().doc.nodes.length === ${kept.nodes.length}`,
      3000
    );
    // A line from the copy's other output, dropped on empty canvas.
    const before = await ids();
    const from = await pointOf(copy?.id ?? '', 'failed');
    // Back towards the middle of the view, so the new step's points are
    // on the canvas and not under a column.
    await drag(from, { x: from.x - flip * 80, y: from.y + 220 });
    const opened = await until(`!!document.querySelector(${js(PICKER)})`, 3000);
    const offered = await evaluate<{
      options: string[];
      focused: string;
    }>(`(() => ({
      options: [...document.querySelectorAll('[data-slot=node-picker-option]')].map(o => o.dataset.choice),
      focused: document.activeElement?.dataset?.choice ?? '',
    }))()`);
    check(
      `${state.name}: a line dropped on empty canvas opens the page's picker of step types, the source's step type first`,
      opened &&
        offered.options.join() === 'action,condition,wait,end' &&
        offered.focused === 'action',
      JSON.stringify(offered)
    );
    if (state.name === 'light')
      writeFileSync(
        join(pictures, 'workflow-step-picker.png'),
        await browser.screenshot()
      );
    const violations = (
      await axeViolations(browser, `document.querySelector(${js(PICKER)})`)
    ).map(describeViolation);
    check(
      `${state.name}: axe finds nothing in the step picker`,
      violations.length === 0,
      violations.join(', ')
    );
    await press(state.rtl ? KEYS.ArrowLeft : KEYS.ArrowRight);
    await press(KEYS.Enter);
    await need(
      `${STORE}.getState().doc.nodes.length === ${before.length + 1}`,
      3000
    );
    const d2 = await doc();
    const made = d2.nodes.find(n => !before.includes(n.id));
    check(
      `${state.name}: the step type picked by keys is made at the drop point, from the output to its input`,
      made?.shape === 'custom:condition' &&
        d2.edges.some(
          e =>
            e.from === copy?.id &&
            e.to === made.id &&
            e.fromPort === 'failed' &&
            e.toPort === 'in'
        ) &&
        !(await evaluate<boolean>(`!!document.querySelector(${js(PICKER)})`)),
      JSON.stringify(made)
    );
    // Escape at the picker makes nothing. The view may still be gliding to
    // the new step.
    await Bun.sleep(400);
    const still = JSON.stringify(await doc());
    const yes = await pointOf(made?.id ?? '', 'yes');
    await drag(yes, await emptyPoint());
    const reopened = await until(
      `!!document.querySelector(${js(PICKER)})`,
      3000
    );
    await press(KEYS.Escape);
    const shut = await until(`!document.querySelector(${js(PICKER)})`, 3000);
    check(
      `${state.name}: Escape at the step picker makes nothing`,
      reopened && shut && JSON.stringify(await doc()) === still
    );
    check(
      `${state.name}: no console errors while building a workflow`,
      browser.errors.length === errorsBefore,
      browser.errors.slice(errorsBefore, errorsBefore + 3).join(' | ')
    );
  }

  // The workflow's own delete, on Delete and Backspace: a step with one
  // line in and one out is taken out of the flow and the lines either side
  // are joined, as one undo step; a chain of three joins across all three;
  // where the rules would refuse the join, it deletes as plain delete does.
  for (const state of [STATES[0], STATES[2]]) {
    console.log(`\n-- deleting in a flow, ${state.name}`);
    await load(state.query);
    const size = STEP_SIZE;
    const flip = state.rtl ? -1 : 1;
    const ids = ['t', 'a1', 'a2', 'a3', 'e'];
    const chain = {
      version: 1,
      kind: 'custom:workflow',
      direction: state.rtl ? 'RL' : 'LR',
      nodes: ids.map((id, i) => ({
        id,
        shape: `custom:${id === 't' ? 'trigger' : id === 'e' ? 'end' : 'action'}`,
        label: id,
        x: flip * i * 300,
        y: 0,
        ...size,
      })),
      edges: ids.slice(1).map((id, i) => ({
        id: `l${i}`,
        from: ids[i],
        fromPort: i === 0 ? 'next' : 'done',
        to: id,
        toPort: 'in',
      })),
    };
    await evaluate(`${STORE}.load(${JSON.stringify(chain)})`);
    await need(`${SESSION}.getGeometry()?.nodes.length === 5`, 5000);
    const lines = async () =>
      (await doc()).edges.map(e => `${e.id}:${e.from}>${e.to}`).join(' ');
    const deleteWith = async (key: typeof DELETE, select: string[]) => {
      await evaluate(`${STORE}.select(${JSON.stringify(select)})`);
      await evaluate(`${SESSION}.focus()`);
      await press(key);
      await Bun.sleep(200);
    };
    await deleteWith(DELETE, ['a2']);
    const joined = await lines();
    await undo();
    const back = await lines();
    check(
      `${state.name}: Delete takes a step out of the flow and joins the lines either side, as one undo step`,
      joined === 'l0:t>a1 l1:a1>a3 l3:a3>e' &&
        back === 'l0:t>a1 l1:a1>a2 l2:a2>a3 l3:a3>e',
      `${joined} / after undo ${back}`
    );
    await deleteWith(BACKSPACE, ['a3', 'a1', 'a2']);
    check(
      `${state.name}: Backspace on a chain of three joins across all three`,
      (await lines()) === 'l0:t>e',
      await lines()
    );
    // Out of stock: the wait's lines would join the stock check to itself.
    await load(state.query);
    await deleteWith(DELETE, ['restock']);
    const sample = await doc();
    check(
      `${state.name}: where the rules refuse the join, the step goes as plain delete takes it`,
      !sample.nodes.some(n => n.id === 'restock') &&
        !sample.edges.some(e => e.from === 'stock' && e.to === 'stock') &&
        sample.edges.length === 4,
      await lines()
    );
  }

  // A button floats beside the selected step and adds the step after it,
  // from its free output, as one undo step.
  console.log('\n-- add next step');
  for (const state of [STATES[0], STATES[2]]) {
    check(`${state.name}: the page loads`, await load(state.query));
    // Every output of the sample is taken; free the payment's failed one.
    await evaluate(
      `${STORE}.apply([{ op: 'remove', id: 'payment-cancelled' }], { source: 'user' })`
    );
    await evaluate(`${STORE}.select(['shipped'])`);
    await Bun.sleep(200);
    const forEnd = await evaluate<boolean>(
      '!!document.querySelector("[data-next-step] [data-action=next-step]")'
    );
    await evaluate(`${STORE}.select(['payment'])`);
    const NEXT = '[data-next-step] [data-action=next-step]';
    const shown = await until(`!!document.querySelector(${js(NEXT)})`, 3000);
    const placed = await evaluate<{ below: boolean }>(`(() => {
      const r = document.querySelector(${js(NEXT)}).getBoundingClientRect();
      const s = ${SESSION};
      const b = s.getGeometry().nodes.find(n => n.id === 'payment');
      const p = s.viewport.toClient(b.x, b.y), q = s.viewport.toClient(b.x + b.w, b.y + b.h);
      // Clear of the step's own points, 20 px out, and under its middle.
      return { below: r.top >= q.y + 24 && r.left < q.x && r.right > p.x };
    })()`);
    check(
      `${state.name}: an end step gets no button; the selected step does, below it`,
      !forEnd && shown && placed.below,
      JSON.stringify({ forEnd, shown, placed })
    );
    writeFileSync(
      join(pictures, `workflow-next-step-${state.name}.png`),
      await browser.screenshot()
    );
    const before = (await doc()).nodes.map(n => n.id);
    const steps = await evaluate<number>(
      `${STORE}.getState().history.undo.length`
    );
    await click(await centre(NEXT));
    await need(
      '!!document.querySelector("[data-slot=dropdown-menu-content] [data-step-type=end]")',
      3000
    );
    await click(
      await centre('[data-slot=dropdown-menu-content] [data-step-type=end]')
    );
    await need(
      `${STORE}.getState().doc.nodes.length === ${before.length + 1}`,
      3000
    );
    await press(KEYS.Escape);
    const d = await doc();
    const made = d.nodes.find(n => !before.includes(n.id));
    const b0 = await boxOf('payment');
    const b1 = await boxOf(made?.id ?? '');
    check(
      `${state.name}: it adds an end step after it, from the free output to its input, on the flow's side, as one undo step`,
      made?.shape === 'custom:end' &&
        d.edges.some(
          e =>
            e.from === 'payment' &&
            e.to === made.id &&
            e.fromPort === 'failed' &&
            e.toPort === 'in'
        ) &&
        (state.rtl ? b1.x < b0.x : b1.x > b0.x) &&
        (await evaluate<number>(`${STORE}.getState().history.undo.length`)) ===
          steps + 1,
      JSON.stringify({ made, b0, b1 })
    );
    // Now every output is taken: the button stays, off, saying why.
    await evaluate(`${STORE}.select(['payment'])`);
    await Bun.sleep(200);
    const off = await evaluate<boolean>(
      `document.querySelector(${js(NEXT)})?.hasAttribute('data-disabled') ?? false`
    );
    await evaluate(`${SESSION}.focus()`);
    await press(KEYS.F10, ALT);
    const reached = await evaluate<boolean>(
      `document.activeElement?.matches(${js(NEXT)}) ?? false`
    );
    await press(KEYS.Escape);
    const back = await evaluate<boolean>(
      "!!document.activeElement?.closest('.drawsmith-diagram')"
    );
    check(
      `${state.name}: with every output taken the button is off; Alt+F10 reaches it and Escape goes back to the canvas`,
      off && reached && back,
      JSON.stringify({ off, reached, back })
    );
  }

  // Under reduced motion nothing moves, and the states still change.
  console.log('\n-- reduced motion');
  await browser.emulateMedia({ reducedMotion: 'reduce' });
  await load('');
  await setSeed(2);
  await click(await centre('[data-run=start]'));
  await need(
    "!!document.querySelector('[data-drawsmith-part=edge][data-drawsmith-mark~=flowing]')",
    5000
  );
  const still = await evaluate<{
    animation: string;
    dash: string;
    width: string;
  }>(`(() => {
    const p = document.querySelector('[data-drawsmith-part=edge][data-drawsmith-mark~=flowing] [data-drawsmith-piece~=line]');
    const s = getComputedStyle(p);
    return { animation: s.animationName, dash: s.strokeDasharray, width: s.strokeWidth };
  })()`);
  await runEnded();
  const doneSteps = await evaluate<number>(
    "document.querySelectorAll('[data-drawsmith-part=node][data-drawsmith-mark~=done]').length"
  );
  const flowing = ORDER_MARKS.flowing;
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
      "!!document.querySelector('[data-drawsmith-part=edge][data-drawsmith-mark~=flowing]') && !!document.querySelector('[data-drawsmith-part=node][data-drawsmith-mark~=done]')",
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
    await need('!!document.querySelector("[data-dialog=export]")', 3000);
    await click(await centre('[data-format=svg]'));
    const download = '[data-dialog=export] [data-action=export-download]';
    await need(`!document.querySelector(${js(download)})?.disabled`, 30_000);
    await click(await centre(download));
    const caught = await until('window.exported !== null', 30_000);
    await press(KEYS.Escape);
    await need('!document.querySelector("[data-dialog=export]")', 3000);
    const svg = caught ? await evaluate<string>('window.exported.text()') : '';
    writeFileSync(join(pictures, `workflow-export-${theme}.svg`), svg);
    const flowingLine = await evaluate<string>(
      "document.querySelector('[data-drawsmith-part=edge][data-drawsmith-mark~=flowing]')?.dataset.drawsmithId ?? ''"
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
        ...[...canvas.querySelectorAll('svg.drawsmith-diagram [data-drawsmith-part=node], [data-card]')].map(e => pad(e.getBoundingClientRect(), 8)),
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

  // A picture of the workflow looks like it: each step's shape draws its
  // type's icon where the card draws it and its name on the card's first
  // row, so the PNG and the SVG match the canvas, cards and all, outside
  // the words (the canvas sets the cards' in HTML, the picture its own).
  for (const theme of ['light', 'dark'] as const) {
    console.log(`\n-- a picture of the workflow, ${theme}`);
    await browser.setScreen({
      width: WIDTH,
      height: HEIGHT,
      scale: 1,
      mobile: false,
    });
    await load(theme === 'dark' ? '?theme=dark' : '');
    if (theme === 'light') {
      const icons = await evaluate<Record<string, string[]>>(`(() => {
        const out = {};
        const doc = ${STORE}.getState().doc;
        for (const card of document.querySelectorAll('[data-card]')) {
          const stepType = doc.nodes.find(n => n.id === card.dataset.card).shape.replace('custom:', '');
          out[stepType] = [...card.querySelector('svg[data-slot=icon]').querySelectorAll('path')].map(p => p.getAttribute('d'));
        }
        return out;
      })()`);
      const want = Object.fromEntries(
        Object.entries(STEP_TYPE_GLYPHS).map(([k, g]) => [
          k,
          g.paths.map(p => p.d),
        ])
      );
      check(
        "the steps' shapes draw the icons the cards draw, path for path",
        Object.keys(icons).length === 5 &&
          Object.entries(icons).every(
            ([k, d]) => JSON.stringify(d) === JSON.stringify(want[k])
          ),
        JSON.stringify(icons)
      );
    }
    await evaluate(`${STORE}.select([])`);
    await browser.mouse('move', { x: 2, y: 2 });
    await evaluate(`(() => {
      window.made = {};
      const make = URL.createObjectURL;
      URL.createObjectURL = function (b) {
        if (b instanceof Blob) window.made[b.type] = b;
        return make.call(URL, b);
      };
    })()`);
    await click(await centre('[data-action=export]'));
    await need('!!document.querySelector("[data-dialog=export]")', 3000);
    const download = '[data-dialog=export] [data-action=export-download]';
    const ready = `!document.querySelector('[data-slot=export-body][data-busy]') && !document.querySelector(${js(download)})?.disabled`;
    for (const format of ['png', 'svg']) {
      await click(await centre(`[data-format=${format}]`));
      await Bun.sleep(100);
      await need(ready, 30_000);
      await click(await centre(download));
    }
    const caught = await until(
      "!!window.made['image/png'] && !!window.made['image/svg+xml']",
      30_000
    );
    await press(KEYS.Escape);
    await need('!document.querySelector("[data-dialog=export]")', 3000);
    if (caught)
      writeFileSync(
        join(pictures, `workflow-${theme}.png`),
        Buffer.from(
          await evaluate<string>(`(async () => {
            const b = new Uint8Array(await window.made['image/png'].arrayBuffer());
            let s = '';
            for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
            return btoa(s);
          })()`),
          'base64'
        )
      );

    // As much of the drawing round its middle as the canvas shows whole,
    // at twice the pixels (WebKit's view is zoomed to 2 instead).
    const SLACK = 2;
    const zoom = ENGINE === 'chrome' ? 1 : 2;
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
      const w = Math.min(vb.w - 8, ${room.w}), h = Math.min(vb.h - 8, ${room.h});
      const x = Math.floor(vb.x + vb.w / 2 - w / 2), y = Math.floor(vb.y + vb.h / 2 - h / 2);
      return { x, y, w, h, vx: vb.x, vy: vb.y };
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
    // The words, left out: those the canvas draws (the cards' and any in
    // the drawing) and those the picture draws (the steps' names), in the
    // screenshot's pixels, with room for a glyph past its box.
    const words = await evaluate<number[][]>(`(async () => {
      const f = ${2 / zoom};
      const pad = (r, p) => [(r.left - ${at.x}) * f - p, (r.top - ${at.y}) * f - p, (r.right - ${at.x}) * f + p, (r.bottom - ${at.y}) * f + p];
      const canvas = document.querySelector('[data-editor-region=canvas]');
      const out = [...canvas.querySelectorAll('svg.drawsmith-diagram text')].map(e => pad(e.getBoundingClientRect(), 6));
      // Each step's name, where the picture sets it on the card's first
      // row, past the icon: an image draws an SVG's words in a face of
      // its own, so they may run wider than the page sets them.
      for (const n of ${SESSION}.getGeometry().nodes) {
        const a = ${SESSION}.viewport.toClient(n.x + 30, n.y + 2);
        const b = ${SESSION}.viewport.toClient(n.x + n.w - 8, n.y + 38);
        out.push(pad({ left: a.x, top: a.y, right: b.x, bottom: b.y }, 0));
      }
      // The editor's controls over the canvas (the minimap and the zoom
      // control), which cover the drawing where a small view puts them.
      for (const e of document.querySelectorAll('[data-slot=minimap], [data-slot=zoom-control]'))
        out.push(pad(e.getBoundingClientRect(), 4));
      const walk = document.createTreeWalker(canvas, NodeFilter.SHOW_TEXT);
      for (let t = walk.nextNode(); t; t = walk.nextNode()) {
        if (!t.parentElement?.closest('[data-card]') || !t.textContent.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(t);
        for (const r of range.getClientRects()) out.push(pad(r, 6));
      }
      const host = document.createElement('div');
      host.style.cssText = 'position:fixed;left:0;top:0;visibility:hidden';
      host.innerHTML = await window.made['image/svg+xml'].text();
      document.body.append(host);
      for (const t of host.querySelectorAll('text')) {
        const b = t.getBBox();
        out.push([(b.x - ${box.x}) * 2 - 6, (b.y - ${box.y}) * 2 - 6, (b.x + b.width - ${box.x}) * 2 + 6, (b.y + b.height - ${box.y}) * 2 + 6]);
      }
      host.remove();
      return out.filter(b => b[2] > 0 && b[3] > 0);
    })()`);
    await browser.setScreen({
      width: WIDTH,
      height: HEIGHT,
      scale: 1,
      mobile: false,
    });
    await pngIntoPage(evaluate, 'shotPixels', shot);
    const crop = {
      x: region.x - region.vx,
      y: region.y - region.vy,
      w: region.w,
      h: region.h,
    };
    // The PNG, cut to the region at its own two pixels a unit.
    await evaluate(`(async () => {
      const bitmap = await createImageBitmap(window.made['image/png']);
      const c = new OffscreenCanvas(${Math.round(crop.w * 2)}, ${Math.round(crop.h * 2)});
      c.getContext('2d').drawImage(bitmap, -${crop.x * 2}, -${crop.y * 2});
      window.pngPixels = c.getContext('2d').getImageData(0, 0, c.width, c.height);
    })()`);
    await svgIntoPage(
      evaluate,
      'svgPixels',
      "window.made['image/svg+xml'].text()",
      crop,
      2
    );
    writeFileSync(join(pictures, `workflow-canvas-${theme}.png`), shot);
    writeFileSync(
      join(pictures, `workflow-picture-${theme}.png`),
      await pageImagePng(evaluate, 'pngPixels')
    );
    for (const [what, pixels] of [
      ['PNG', 'pngPixels'],
      ['SVG', 'svgPixels'],
    ] as const) {
      const compared = await comparePictures(
        evaluate,
        pixels,
        'shotPixels',
        words,
        2 * SLACK
      );
      check(
        `${theme}: the workflow's ${what} matches the canvas, cards and all, outside the words: drawn pixels within ${PICTURE_MEAN}/255 on average, ${PICTURE_SHARE}% or fewer off by more than ${PICTURE_CHANNEL}/255`,
        caught && compared.ok,
        describeCompared(compared)
      );
    }
    check(
      `${theme}: no console errors while exporting the picture`,
      browser.errors.length === 0,
      browser.errors.slice(0, 3).join(' | ')
    );
  }

  // The Mermaid export lists, before the download, what it will not keep
  // of the steps, in the page's words.
  for (const lang of ['en', 'ar'] as const) {
    console.log(`\n-- Mermaid, ${lang}`);
    await load(lang === 'ar' ? '?lang=ar' : '');
    await click(await centre('[data-action=export]'));
    await need('!!document.querySelector("[data-dialog=export]")', 3000);
    await click(await centre('[data-format=mermaid]'));
    await need(
      "!!document.querySelector('[data-dialog=export] [data-slot=export-text]')?.value",
      30_000
    );
    const lost = await evaluate<{ grade: string; items: string[] }>(`(() => {
      const list = document.querySelector('[data-dialog=export] [data-slot=export-warnings]');
      return { grade: list?.dataset.grade ?? '', items: [...(list?.querySelectorAll('li') ?? [])].map(li => li.textContent.trim()) };
    })()`);
    const text = await evaluate<string>(
      "document.querySelector('[data-dialog=export] [data-slot=export-text]').value"
    );
    writeFileSync(
      join(pictures, `workflow-mermaid-${lang}.png`),
      await browser.screenshot()
    );
    await press(KEYS.Escape);
    const w = WORDS[lang];
    // One line for each kind of loss over all five step types: the six
    // steps drawn as plain shapes, named by type and grouped by the
    // built-in each becomes, then six whose settings and six whose
    // connection points go; the writer's other warnings follow.
    const k = w.stepTypes;
    const said =
      lang === 'en'
        ? [
            new RegExp(
              `^6 nodes are drawn as plain shapes: ${k.trigger} and ${k.end} as [^,]+, ${k.condition} as [^,]+, ${k.action} and ${k.wait} as [^,]+\\.$`
            ),
            /^Settings on 6 nodes are not carried\.$/,
            /^Lines at 6 nodes lose their connection points and end on the nearest side\.$/,
          ]
        : [
            new RegExp(
              `^تُرسم \\S+ عقد أشكالًا بسيطة: ${k.trigger} و${k.end} على هيئة [^،]+، ${k.condition} على هيئة [^،]+، ${k.action} و${k.wait} على هيئة [^.]+\\.$`
            ),
            /^لا تُحفظ إعدادات \S+ عقد\.$/,
            /^تفقد الخطوط عند \S+ عقد نقاط وصلها، فتنتهي عند أقرب جانب\.$/,
          ];
    check(
      `${lang}: the Mermaid export lists, before the download, one line for each kind of loss over all the steps (drawn as plain shapes, settings, connection points), and carries each step type as a class`,
      lost.grade === 'nearest' &&
        said.every((re, i) => re.test(lost.items[i] ?? '')) &&
        !lost.items
          .slice(3)
          .some(i => /node|عقد/.test(i) && !/first on/.test(i)) &&
        text.includes('drawsmith-custom-condition') &&
        /\n {2}stock\{/.test(text),
      `${JSON.stringify(lost.items.slice(0, 4))}; ${JSON.stringify(text.slice(0, 120))}`
    );
  }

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
      ${PAGE}.runner.start(${STORE}.getState().doc, marks);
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
    { timing: held.rest, starved: held.starved }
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
