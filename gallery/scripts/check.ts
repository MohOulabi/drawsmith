// Builds the gallery, serves it, and drives it in headless Chrome in its
// four states (Galley and Lampblack, English and Arabic): no console errors,
// axe clean, every text and its ground at 4.5 to 1 (3 to 1 for large text)
// and every control border and focus ring at 3 to 1, each menu, dialog and
// palette opened and closed by keyboard with focus given back, the arrow
// keys mirrored in Arabic, nothing moving under reduced motion, and the
// diagram drawn in the system's colours. Pictures of each state, and of
// each part opened, go to the folder given with --pictures (or a temporary
// one), to be looked at beside the design by a person.
//
//   bun run check                      (from gallery)
//   bun run check --pictures /some/folder
//   bun scripts/check.ts --engine webkit   (Playwright's WebKit build; see
//                                          tools/checks/src/browser.ts)
//
// It reaches the browser through the shared driver in tools/checks, so
// every app drives Chrome the same way.

import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { axeViolations } from '@drawsmith/checks/axe';
import {
  CTRL,
  type Driver,
  ENGINE_NAME,
  engineArgument,
  type Key,
  missing,
  openBrowser,
  SHIFT,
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
  COLOUR_TOOLS,
  contrastProblems,
  focused as focusedIn,
  focus as focusIn,
  js,
  KEYS,
  KNOWN_IN_WEBKIT,
  press as pressIn,
  ringOfFocused as ringIn,
  TAB_WALK,
} from '@drawsmith/checks/page-checks';
import { DEFAULT_THEME } from '@drawsmith/core/theme';

const HERE = join(import.meta.dir, '..');
const WIDTH = 1440;
const HEIGHT = 900;

const ENGINE = engineArgument();
const absent = await missing(ENGINE);
if (absent) {
  console.log(`${absent}: gallery check SKIPPED`);
  process.exit(0);
}

const pictures =
  argument('pictures') ?? mkdtempSync(join(tmpdir(), 'lineweight-pictures-'));
mkdirSync(pictures, { recursive: true });

const DIST = buildExample(HERE);
const server = serveFolder(DIST);
const browser: Driver = await openBrowser(ENGINE, {
  width: WIDTH,
  height: HEIGHT,
});
const stopWatchdog = startWatchdog('lineweight check', async () => {
  await browser.close();
  server.stop();
});
const checks = createChecks(ENGINE, KNOWN_IN_WEBKIT);
const { check } = checks;
const until = waitInPage(e => browser.evaluate(e));
const need = needOf(until);
console.log(`${ENGINE_NAME[ENGINE]}: ${browser.version}`);

const press = (key: Key, modifiers = 0): Promise<void> =>
  pressIn(browser, key, modifiers);
const focused = (): Promise<string> => focusedIn(browser);
const focus = (selector: string): Promise<void> => focusIn(browser, selector);
const ringOfFocused = () => ringIn(browser);

/** Waits for focus to come back to an element, by id: what floats fades
 *  out before it lets go of focus. */
function focusBack(id: string): Promise<boolean> {
  return until(`document.activeElement?.id === ${js(id)}`, 2000);
}

const exists = (selector: string): Promise<boolean> =>
  browser.evaluate<boolean>(`!!document.querySelector(${js(selector)})`);

/** A picture of the window as it is now. */
async function picture(name: string): Promise<void> {
  await Bun.sleep(250);
  writeFileSync(join(pictures, `${name}.png`), await browser.screenshot());
}

/** A picture of the whole page, by opening the window to its height. */
async function pagePicture(name: string): Promise<void> {
  const height = await browser.evaluate<number>(
    'document.documentElement.scrollHeight'
  );
  await browser.setScreen({ width: WIDTH, height, scale: 1, mobile: false });
  await Bun.sleep(400);
  writeFileSync(join(pictures, `${name}.png`), await browser.screenshot());
  await browser.setScreen({
    width: WIDTH,
    height: HEIGHT,
    scale: 1,
    mobile: false,
  });
  await Bun.sleep(200);
}

const STATES = [
  { name: 'light', query: '', rtl: false },
  { name: 'dark', query: '?theme=dark', rtl: false },
  { name: 'ar', query: '?lang=ar', rtl: true },
  { name: 'dark-ar', query: '?theme=dark&lang=ar', rtl: true },
];

try {
  for (const state of STATES) {
    console.log(`\n-- ${state.name}`);
    browser.errors.length = 0;
    await browser.setScreen({
      width: WIDTH,
      height: HEIGHT,
      scale: 1,
      mobile: false,
    });
    await browser.goto(`${server.origin}/${state.query}`);
    const ready = await until(
      "document.readyState === 'complete' && !!document.querySelector('.drawsmith-diagram [data-drawsmith-kind=node]')",
      WAIT_MS
    );
    check(`${state.name}: the page loads and draws its diagram`, ready);
    await browser.evaluate('document.fonts.ready.then(() => true)');
    await Bun.sleep(300);

    const kept = await browser.evaluate<string>('location.search');
    check(
      `${state.name}: the theme and language stay in the address`,
      kept === state.query,
      kept
    );
    const root = await browser.evaluate<{ theme: string; dir: string }>(
      '({ theme: document.documentElement.dataset.theme, dir: document.documentElement.dir })'
    );
    check(
      `${state.name}: the page is in its theme and direction`,
      root.theme === (state.name.startsWith('dark') ? 'dark' : 'light') &&
        root.dir === (state.rtl ? 'rtl' : 'ltr'),
      JSON.stringify(root)
    );

    await pagePicture(state.name);

    // The diagram is drawn in the system's colours: the engine's variables
    // inside the diagram, scoped there from the theme, equal the
    // stylesheet's, and its lines are at the line weight.
    const colours = await browser.evaluate<string[]>(`(() => {
      ${COLOUR_TOOLS}
      const svg = document.querySelector('.drawsmith-diagram');
      const page = getComputedStyle(document.documentElement);
      const drawn = getComputedStyle(svg);
      const out = [];
      const pairs = { slate: 'graphite', rose: 'madder', amber: 'ochre', emerald: 'terre-verte', teal: 'verdigris', sky: 'woad', indigo: 'iron-gall', violet: 'folium' };
      // Each pigment is the stylesheet's, except the dark theme's graphite,
      // which the drawing lifts so its lines read on the dark ground.
      const dark = document.documentElement.dataset.theme === 'dark';
      for (const [key, pigment] of Object.entries(pairs)) {
        for (const tint of ['', '-soft', '-faint', '-ink', '-on']) {
          const a = rgba(drawn.getPropertyValue('--drawsmith-' + key + tint));
          const b = rgba(tint || (dark && key === 'slate') ? page.getPropertyValue('--drawsmith-' + key + tint) : page.getPropertyValue('--lw-pigment-' + pigment));
          if (a.some((v, i) => Math.abs(v - b[i]) > 1)) out.push(key + tint + ' ' + a + ' / ' + b);
        }
      }
      const edge = rgba(drawn.getPropertyValue('--drawsmith-edge'));
      const slate = rgba(drawn.getPropertyValue('--drawsmith-slate'));
      if (edge.some((v, i) => Math.abs(v - slate[i]) > 1)) out.push('edge ' + edge + ' is not graphite ' + slate);
      for (const [name, token] of [['background', 'ground-raised'], ['ink', 'ink'], ['muted', 'ink-soft'], ['selection', 'hand']]) {
        const a = rgba(drawn.getPropertyValue('--drawsmith-' + name));
        const b = rgba(page.getPropertyValue('--lw-' + token));
        if (a.some((v, i) => Math.abs(v - b[i]) > 1)) out.push(name + ' ' + a + ' / ' + b);
      }
      // The shadows are the default theme's, which the stylesheet restates.
      for (const [name, want] of Object.entries(${js({ light: DEFAULT_THEME.light.shadows, dark: DEFAULT_THEME.dark.shadows })}[dark ? 'dark' : 'light'])) {
        const a = rgba(drawn.getPropertyValue('--drawsmith-shadow-' + name));
        const b = rgba(want);
        if (a.some((v, i) => Math.abs(v - b[i]) > (i === 3 ? 0.02 : 3))) out.push('shadow ' + name + ' ' + a + ' / ' + b);
      }
      const outline = svg.querySelector('[data-drawsmith-kind=node] path');
      const weight = outline && outline.getAttribute('stroke-width');
      if (weight !== '1.4') out.push('node outline at ' + weight);
      return out;
    })()`);
    check(
      `${state.name}: the diagram is drawn in the system's colours and weights`,
      colours.length === 0,
      colours.slice(0, 4).join('; ')
    );

    // Accessibility.
    const violations = await axeViolations(browser);
    check(
      `${state.name}: axe finds no violations`,
      violations.length === 0,
      violations
        .map(v => `${v.id} x${v.nodes} (${v.help}): ${v.targets}`)
        .join('; ')
    );

    const contrast = await contrastProblems(browser);
    check(
      `${state.name}: text at 4.5 to 1 (large 3 to 1), control borders at 3 to 1`,
      contrast.length === 0,
      contrast.slice(0, 6).join('; ')
    );

    // Every stop the Tab key reaches shows a ring in the hand's colour at
    // 3 to 1 against what is behind it.
    // The walk starts before the first control of the page.
    await browser.evaluate(
      "(() => { const s = document.createElement('span'); s.tabIndex = -1; document.body.prepend(s); s.focus(); s.addEventListener('blur', () => s.remove()); })()"
    );
    const rings: string[] = [];
    let stops = 0;
    const seen = new Set<string>();
    for (let i = 0; i < 400; i++) {
      await press(KEYS.Tab, TAB_WALK[ENGINE]);
      const at = await browser.evaluate<string>(
        "(() => { const e = document.activeElement; if (!e || e === document.body) return ''; if (e.hasAttribute('data-radix-focus-guard')) return 'guard'; const r = e.getBoundingClientRect(); return e.tagName + (e.id || '') + ':' + Math.round(r.left + scrollX) + ',' + Math.round(r.top + scrollY); })()"
      );
      if (at === 'guard') continue;
      if (!at || seen.has(at)) break;
      seen.add(at);
      stops++;
      const ring = await ringOfFocused();
      if (!ring.inDiagram && !ring.ok) rings.push(`${ring.name} (${ring.why})`);
    }
    check(
      `${state.name}: every one of ${stops} tab stops has a hand-coloured ring at 3 to 1`,
      stops > 60 && rings.length === 0,
      rings.slice(0, 6).join('; ')
    );
    check(
      `${state.name}: no console errors or warnings`,
      browser.errors.length === 0,
      browser.errors.slice(0, 3).join(' | ')
    );
  }

  // Keyboard, in English and in Arabic.
  for (const state of [STATES[0], STATES[3]] as const) {
    if (!state) continue;
    const tag = state.name;
    const next = state.rtl ? KEYS.ArrowLeft : KEYS.ArrowRight;
    const back = state.rtl ? KEYS.ArrowRight : KEYS.ArrowLeft;
    console.log(`\n-- keyboard, ${tag}`);
    browser.errors.length = 0;
    await browser.goto(`${server.origin}/${state.query}`);
    await need(
      "!!document.querySelector('.drawsmith-diagram [data-drawsmith-kind=node]')"
    );
    await browser.evaluate('document.fonts.ready.then(() => true)');

    // Dropdown menu.
    await focus('#try-menu');
    await press(KEYS.Enter);
    const menuOpen = await until(
      "document.querySelector('#try-menu').getAttribute('aria-expanded') === 'true' && !!document.activeElement.closest('[role=menu]')",
      3000
    );
    await press(KEYS.ArrowDown);
    await picture(`${tag}-open-menu`);
    await press(KEYS.Escape);
    await need(
      "document.querySelector('#try-menu').getAttribute('aria-expanded') === 'false'",
      3000
    );
    await focusBack('try-menu');
    const afterMenu = await focused();
    check(
      `${tag}: the dropdown menu opens by Enter, closes by Escape, and gives focus back`,
      menuOpen && afterMenu === 'try-menu',
      `open ${menuOpen}, focus ${afterMenu}`
    );

    // Context menu, by Shift+F10, with its submenu opened by the arrow
    // that points where it opens.
    await focus('#try-context');
    await press(KEYS.F10, SHIFT);
    const contextOpen = await until(
      "!!document.querySelector('[data-slot=context-menu-content]')",
      3000
    );
    let onSub = false;
    for (let i = 0; i < 8 && !onSub; i++) {
      await press(KEYS.ArrowDown);
      onSub = await browser.evaluate<boolean>(
        "document.activeElement?.getAttribute('data-slot') === 'context-menu-sub-trigger'"
      );
    }
    await press(back);
    const wrongWay = await exists('[data-slot=context-menu-sub-content]');
    await press(next);
    const subOpen = await until(
      "!!document.querySelector('[data-slot=context-menu-sub-content]')",
      3000
    );
    const subSide = await browser.evaluate<string>(
      "document.querySelector('[data-slot=context-menu-sub-content]')?.dataset.side ?? ''"
    );
    await picture(`${tag}-open-context-menu`);
    check(`${tag}: the context menu opens by Shift+F10`, contextOpen);
    check(
      `${tag}: its submenu opens with ${next.key} and not ${back.key}, on the ${state.rtl ? 'left' : 'right'}`,
      onSub &&
        !wrongWay &&
        subOpen &&
        subSide === (state.rtl ? 'left' : 'right'),
      `on sub ${onSub}, wrong way ${wrongWay}, side ${subSide}`
    );
    await press(KEYS.Escape);
    await press(KEYS.Escape);
    await need(
      "!document.querySelector('[data-slot=context-menu-content]')",
      3000
    );
    await focusBack('try-context');
    check(
      `${tag}: Escape closes the context menu and focus goes back to its target`,
      (await focused()) === 'try-context'
    );

    // Popover: opens by Enter with focus inside, closes by Escape.
    await focus('#try-popover');
    await press(KEYS.Enter);
    const popoverOpen = await until(
      "!!document.activeElement.closest('[data-slot=popover-content]')",
      3000
    );
    await picture(`${tag}-open-popover`);
    await press(KEYS.Escape);
    await need(
      "document.querySelector('#try-popover').getAttribute('aria-expanded') === 'false'",
      3000
    );
    await focusBack('try-popover');
    const afterPopover = await focused();
    check(
      `${tag}: the popover opens by Enter, closes by Escape and gives focus back`,
      popoverOpen && afterPopover === 'try-popover',
      `open ${popoverOpen}, focus ${afterPopover}`
    );

    // Dialog.
    await focus('#try-dialog');
    await press(KEYS.Enter);
    const dialogOpen = await until(
      "!!document.querySelector('[data-slot=dialog-content]') && !!document.activeElement.closest('[data-slot=dialog-content]')",
      3000
    );
    await picture(`${tag}-open-dialog`);
    await press(KEYS.Escape);
    await need("!document.querySelector('[data-slot=dialog-content]')", 3000);
    await focusBack('try-dialog');
    const afterDialog = await focused();
    check(
      `${tag}: the dialog opens by Enter, keeps focus, closes by Escape and gives focus back`,
      dialogOpen && afterDialog === 'try-dialog',
      `open ${dialogOpen}, focus ${afterDialog}`
    );

    // Command palette, by Ctrl+K, searched and run by the keyboard.
    await focus('#try-palette');
    await press(KEYS.K, CTRL);
    const paletteOpen = await until(
      "document.activeElement?.getAttribute('data-slot') === 'command-input'",
      3000
    );
    const right = state.rtl ? 'اليمنى' : 'right';
    await browser.insertText(right);
    await need(
      `document.querySelector('[data-slot=dialog-content] [data-slot=command-item][data-selected=true]')?.textContent.includes(${js(right)})`,
      3000
    );
    await picture(`${tag}-open-palette`);
    await press(KEYS.Enter);
    await need("!document.querySelector('[data-slot=dialog-content]')", 3000);
    await focusBack('try-palette');
    const ran = await browser.evaluate<string>(
      "document.querySelector('#try-last').textContent"
    );
    check(
      `${tag}: the palette opens by Ctrl+K, finds a command, runs it by Enter and gives focus back`,
      paletteOpen && ran.includes(right) && (await focused()) === 'try-palette',
      `ran ${JSON.stringify(ran)}, focus ${await focused()}`
    );
    await press(KEYS.Enter);
    await need(
      "document.activeElement?.getAttribute('data-slot') === 'command-input'",
      3000
    );
    await press(KEYS.Escape);
    await need("!document.querySelector('[data-slot=dialog-content]')", 3000);
    await focusBack('try-palette');
    check(
      `${tag}: the palette opened from its button closes by Escape back to it`,
      (await focused()) === 'try-palette'
    );

    // Select.
    await focus('#try-select');
    await press(KEYS.Enter);
    const listOpen = await until(
      "!!document.querySelector('[data-slot=select-content]')",
      3000
    );
    await picture(`${tag}-open-select`);
    await press(KEYS.ArrowDown);
    await press(KEYS.Enter);
    await need("!document.querySelector('[data-slot=select-content]')", 3000);
    await focusBack('try-select');
    const chosen = await browser.evaluate<string>(
      "document.querySelector('#try-select').textContent"
    );
    check(
      `${tag}: the select opens by Enter, chooses by the arrows and Enter, and gives focus back`,
      listOpen && (await focused()) === 'try-select' && chosen.length > 0,
      `open ${listOpen}, chose ${chosen}, focus ${await focused()}`
    );

    // Arrow keys follow the direction of the page.
    const roving: [string, string, string][] = [
      ['toolbar', '#try-toolbar [role=toolbar] button', ''],
      ['toggle group', '#try-toggles [role=radio]', ''],
      ['tabs', '#try-tabs [role=tab]', ''],
      ['swatch picker', '#try-swatches [data-state=checked]', ''],
      ['radio group', '#try-radio [role=radio]', ''],
    ];
    for (const [name, selector] of roving) {
      await focus(selector);
      const from = await focused();
      // A radio group checks what an arrow key reaches, so the control
      // started from is marked and reached again by its mark.
      await browser.evaluate(
        "document.activeElement.setAttribute('data-walk-from', '')"
      );
      await press(back);
      const afterBack = await focused();
      await focus('[data-walk-from]');
      await browser.evaluate(
        "document.activeElement.removeAttribute('data-walk-from')"
      );
      await press(next);
      const afterNext = await focused();
      // The order the controls are read in, which in an Arabic page runs
      // from the right.
      const order = await browser.evaluate<string[]>(
        `[...document.querySelectorAll(${js(selector.replace('[data-state=checked]', '[role=radio]'))})].filter(e => !e.disabled).sort((a, b) => { const p = a.getBoundingClientRect(), q = b.getBoundingClientRect(); return Math.abs(p.top - q.top) > 4 ? p.top - q.top : ${state.rtl ? 'q.left - p.left' : 'p.left - q.left'}; }).map(e => e.id || e.getAttribute('aria-label') || e.textContent.trim().slice(0, 40))`
      );
      const i = order.indexOf(from);
      check(
        `${tag}: in the ${name}, ${next.key} moves on to the next control as read and ${back.key} does not`,
        i >= 0 && afterNext === order[i + 1] && afterBack !== order[i + 1],
        `from ${from}, next ${afterNext}, back ${afterBack}, order ${order.join(' > ')}`
      );
    }
    await focus('#try-slider [role=slider]');
    const before = Number(
      await browser.evaluate<string>(
        "document.activeElement.getAttribute('aria-valuenow')"
      )
    );
    await press(next);
    const after = Number(
      await browser.evaluate<string>(
        "document.activeElement.getAttribute('aria-valuenow')"
      )
    );
    check(
      `${tag}: the slider grows with ${next.key}`,
      after > before,
      `${before} to ${after}`
    );

    // The colour picker: its area and hue grow with the key towards the
    // end of the line, a run of keys and a drag are each one change, and
    // a hex typed is set on Enter.
    const picker = '#try-picker';
    const nowOf = () =>
      browser.evaluate<number>(
        "Number(document.activeElement.getAttribute('aria-valuenow'))"
      );
    const changes = () =>
      browser.evaluate<number>(
        "Number(document.querySelector('#try-picker-steps').dataset.count)"
      );
    const changes0 = await changes();
    await focus(`${picker} [data-slot=colour-area]`);
    const s0 = await nowOf();
    for (let i = 0; i < 4; i++) await press(back);
    const s1 = await nowOf();
    await focus(`${picker} [data-slot=colour-hue]`);
    const h0 = await nowOf();
    await press(next);
    const h1 = await nowOf();
    const changes1 = await changes();
    const area = await browser.evaluate<{ x: number; y: number; w: number }>(
      `(() => { const r = document.querySelector('${picker} [data-slot=colour-area]').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width }; })()`
    );
    const from = { x: area.x + area.w * 0.2, y: area.y + 20 };
    await browser.mouse('move', from);
    await browser.mouse('down', from, { clickCount: 1 });
    for (let i = 1; i <= 12; i++) {
      await browser.mouse(
        'move',
        { x: from.x + area.w * 0.05 * i, y: from.y + 4 * i },
        { pressed: true }
      );
      await Bun.sleep(16);
    }
    await browser.mouse(
      'up',
      { x: from.x + area.w * 0.6, y: from.y + 48 },
      { clickCount: 1 }
    );
    await Bun.sleep(100);
    const changes2 = await changes();
    await focus(`${picker} [data-slot=colour-hex]`);
    await browser.evaluate('document.activeElement.select()');
    await browser.insertText('#2F6');
    await press(KEYS.Enter);
    const typed = await browser.evaluate<string>(
      `document.querySelector('${picker} [data-slot=colour-hex]').value`
    );
    await browser.evaluate('document.activeElement.select()');
    await browser.insertText('not a colour');
    await press(KEYS.Enter);
    const refused = await browser.evaluate<string | null>(
      "document.activeElement.getAttribute('aria-invalid')"
    );
    await press(KEYS.Escape);
    const putBack = await browser.evaluate<string>(
      'document.activeElement.value'
    );
    check(
      `${tag}: the colour picker's area and hue grow with ${next.key}, a run of keys and a drag are one change each, and a hex is typed, refused when it is not one, and put back by Escape`,
      s1 < s0 &&
        h1 > h0 &&
        changes1 - changes0 === 2 &&
        changes2 - changes1 === 1 &&
        typed === '#22ff66' &&
        refused === 'true' &&
        putBack === '#22ff66',
      JSON.stringify({
        s0,
        s1,
        h0,
        h1,
        changes0,
        changes1,
        changes2,
        typed,
        refused,
        putBack,
      })
    );
    check(
      `${tag}: no console errors or warnings while driven`,
      browser.errors.length === 0,
      browser.errors.slice(0, 3).join(' | ')
    );
  }

  // Motion: what floats fades in, except under reduced motion, where it
  // is there at once and nothing changes over time.
  for (const reduce of [false, true]) {
    await browser.emulateMedia({
      reducedMotion: reduce ? 'reduce' : 'no-preference',
    });
    await browser.goto(`${server.origin}/`);
    await need(
      "!!document.querySelector('.drawsmith-diagram [data-drawsmith-kind=node]')"
    );
    await focus('#try-menu');
    await press(KEYS.Enter);
    await need(
      "document.querySelector('#try-menu').getAttribute('aria-expanded') === 'true'",
      3000
    );
    const motion = await browser.evaluate<{
      running: number;
      transition: string;
    }>(`(() => ({
      running: document.getAnimations().filter(a => a.playState === 'running' && a.effect && a.effect.getComputedTiming().duration > 0).length,
      transition: getComputedStyle(document.querySelector('#try-dialog')).transitionDuration,
    }))()`);
    await press(KEYS.Escape);
    if (reduce)
      check(
        'reduced motion: the menu opens with nothing animated and controls change state at once',
        motion.running === 0 && /^0s(, 0s)*$/.test(motion.transition),
        JSON.stringify(motion)
      );
    else
      check(
        'without reduced motion the menu fades in, so the check above has something to stop',
        motion.running > 0,
        JSON.stringify(motion)
      );
  }
  await browser.emulateMedia({ reducedMotion: null });
} catch (error) {
  checks.fail();
  console.log(`FAIL the check stopped: ${String(error)}`);
} finally {
  stopWatchdog();
  await browser.close();
  server.stop();
}

console.log(`\n${checks.summary()}`);
console.log(`Pictures: ${pictures}`);
process.exit(checks.failures() > 0 ? 1 : 0);
