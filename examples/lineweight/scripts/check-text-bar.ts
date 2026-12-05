// Builds the gallery, serves it, and holds the bar of looks that floats
// above an open text field on its editor page (`?bar`): it shows while a
// label is typed and not before; its buttons are off with nothing
// selected; a click on bold, italic, underline or a line through gives the
// selected words that look in the open field, focus and the selection
// staying in it; a palette colour colours them; the link popover takes an
// address the link guard takes, refuses one it refuses, and takes a link
// off; Enter saves the label with its looks; in Arabic its words are the
// Arabic ones; axe is clean with it shown. Pictures go to --pictures.
//
//   bun scripts/check-text-bar.ts                 (from examples/lineweight)
//   bun scripts/check-text-bar.ts --engine webkit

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
  SHIFT,
  serveFolder,
} from '@drawsmith/checks/browser';
import { createChecks, startWatchdog } from '@drawsmith/checks/checks';
import { buildExample } from '@drawsmith/checks/chrome';
import { argument } from '@drawsmith/checks/command-line';
import {
  focus,
  js,
  KEYS,
  KNOWN_IN_WEBKIT,
  press,
} from '@drawsmith/checks/page-checks';
import { EDITOR_LABELS_AR } from '@drawsmith/registry/src/components/editor/labels-ar.ts';
import { editorPage, STORE } from './editor-page.ts';

const HERE = join(import.meta.dir, '..');

const ENGINE = engineArgument();
const absent = await missing(ENGINE);
if (absent) {
  console.log(`${absent}: text bar check SKIPPED`);
  process.exit(0);
}

const pictures =
  argument('pictures') ?? mkdtempSync(join(tmpdir(), 'lineweight-text-bar-'));
mkdirSync(pictures, { recursive: true });

const DIST = buildExample(HERE);
const server = serveFolder(DIST);
const browser: Driver = await openBrowser(ENGINE, {
  width: 1440,
  height: 900,
});
const stopWatchdog = startWatchdog('lineweight text bar check', async () => {
  await browser.close();
  server.stop();
});
const checks = createChecks(ENGINE, KNOWN_IN_WEBKIT);
const { check } = checks;
console.log(`${ENGINE_NAME[ENGINE]}: ${browser.version}`);

const page = editorPage(browser, server.origin);
const { evaluate, need, click, nodeCentre, centreOf } = page;

const BAR = '[data-slot=text-bar]';
const FIELD = '.drawsmith-text-layer .drawsmith-text-field';

/** The bar as drawn: shown, its buttons by look, which are on and off. */
interface BarState {
  shown: boolean;
  looks: string[];
  enabled: string[];
  pressed: string[];
  labels: string[];
}

function bar(): Promise<BarState> {
  return evaluate<BarState>(`(() => {
    const el = document.querySelector(${js(BAR)});
    const anchor = document.querySelector('[data-slot=text-bar-anchor]');
    const shown = !!el && getComputedStyle(anchor).visibility !== 'hidden';
    const buttons = el ? [...el.querySelectorAll('[data-slot=bar-button]')] : [];
    const look = b => b.dataset.look;
    return {
      shown,
      looks: buttons.map(look),
      enabled: buttons.filter(b => !b.disabled && b.getAttribute('aria-disabled') !== 'true').map(look),
      pressed: buttons.filter(b => b.getAttribute('aria-pressed') === 'true').map(look),
      labels: buttons.map(b => b.getAttribute('aria-label') ?? ''),
    };
  })()`);
}

/** The open field: whether it has focus, its text, and the look of the
 *  part of its text named. */
function field(word: string): Promise<{
  focused: boolean;
  text: string;
  weight: string;
  style: string;
  line: string;
  color: string;
} | null> {
  return evaluate(`(() => {
    const el = document.querySelector(${js(FIELD)});
    if (!el) return null;
    const runs = [...el.querySelectorAll('[data-drawsmith-run]')];
    const run = runs.find(r => r.textContent.includes(${js(word)})) ?? el;
    const cs = getComputedStyle(run);
    return {
      focused: document.activeElement === el,
      text: el.value ?? el.textContent,
      weight: cs.fontWeight,
      style: cs.fontStyle,
      line: cs.textDecorationLine,
      color: cs.color,
    };
  })()`);
}

const look = (name: string) => centreOf(`${BAR} [data-look="${name}"]`);

async function picture(name: string): Promise<void> {
  await Bun.sleep(300);
  writeFileSync(join(pictures, `${name}.png`), await browser.screenshot());
}

/** The saved runs of a node's label, keys sorted. */
const saved = (id: string): Promise<string> =>
  evaluate<string>(
    `JSON.stringify((${STORE}.getState().doc.nodes.find(n => n.id === ${js(id)})?.labelRuns ?? null)?.map(r => Object.fromEntries(Object.entries(r).sort())))`
  );

/** Opens the field on a node with its text selected. */
async function openField(id: string): Promise<void> {
  await page.select(id);
  await focus(browser, '.drawsmith-diagram');
  await press(browser, KEYS.Enter);
  await need(`!!document.querySelector(${js(FIELD)})`, 3000);
  await Bun.sleep(200);
}

try {
  console.log('\n-- the bar of looks over an open text field');
  check('the editor page loads with the bars', await page.load('?bar'));
  await click(await nodeCentre('ship'));
  await Bun.sleep(200);
  check(
    'a selected node with no field open: no text bar',
    !(await bar()).shown
  );

  await openField('ship');
  await need(`!!document.querySelector(${js(BAR)})`, 3000);
  const opened = await bar();
  check(
    'an open field shows the bar with bold, italic, underline, a line through, colour and link',
    opened.shown &&
      opened.looks.join() ===
        'fontWeight,italic,underline,strikethrough,textColor,link',
    JSON.stringify(opened)
  );
  check(
    'with the whole label selected, every button is on',
    opened.enabled.length === 6,
    JSON.stringify(opened.enabled)
  );
  check(
    'the selection bar steps aside while the field is open',
    !(await evaluate<boolean>(
      `(() => { const a = document.querySelector('[data-slot=selection-bar-anchor]'); return !!document.querySelector('[data-slot=selection-bar]') && getComputedStyle(a).visibility !== 'hidden'; })()`
    ))
  );

  // The end of the label, then the last two letters selected by key.
  await press(browser, KEYS.ArrowRight);
  await Bun.sleep(80);
  const collapsed = await bar();
  check(
    'with only a caret, the buttons are off',
    collapsed.enabled.length === 0,
    JSON.stringify(collapsed.enabled)
  );
  await press(browser, KEYS.ArrowLeft, SHIFT);
  await press(browser, KEYS.ArrowLeft, SHIFT);
  await Bun.sleep(120);

  await click(await look('fontWeight'));
  await need(
    `getComputedStyle([...document.querySelectorAll('${FIELD} [data-drawsmith-run]')].find(r => r.textContent === 'ip') ?? document.body).fontWeight === '700'`,
    3000
  );
  const bold = await field('ip');
  check(
    'Bold makes the selected letters bold in the open field',
    bold?.weight === '700',
    JSON.stringify(bold)
  );
  check(
    'and focus stays in the field',
    bold?.focused === true,
    JSON.stringify(bold)
  );
  const afterBold = await bar();
  check(
    'the bar shows bold as pressed for the selection',
    afterBold.pressed.includes('fontWeight'),
    JSON.stringify(afterBold.pressed)
  );

  await click(await look('italic'));
  await Bun.sleep(150);
  await click(await look('underline'));
  await Bun.sleep(150);
  const sloped = await field('ip');
  check(
    'Italic and Underline add to it, the selection kept',
    sloped?.weight === '700' &&
      sloped.style === 'italic' &&
      sloped.line.includes('underline'),
    JSON.stringify(sloped)
  );
  await click(await look('underline'));
  await Bun.sleep(150);
  const unlined = await field('ip');
  check(
    'a second press takes the underline off',
    unlined?.line === 'none' && unlined.style === 'italic',
    JSON.stringify(unlined)
  );

  await click(await look('textColor'));
  await need(
    "!!document.querySelector('[data-slot=popover-content] [data-slot=colour-swatches]')",
    3000
  );
  await picture(`text-bar-colour-${ENGINE}`);
  const swatch = await evaluate<string | null>(
    `(() => { const s = [...document.querySelectorAll('[data-slot=popover-content] [data-slot=colour-swatches] [role=radio]')].find(r => r.getAttribute('value') && r.getAttribute('value') !== 'default'); if (!s) return null; s.setAttribute('data-check-swatch', ''); return s.getAttribute('value'); })()`
  );
  if (swatch) await click(await centreOf('[data-check-swatch]'));
  await Bun.sleep(200);
  const coloured = await evaluate<string>(
    `(() => { const r = [...document.querySelectorAll('${FIELD} [data-drawsmith-run]')].find(r => r.textContent === 'ip'); return r ? r.style.color : ''; })()`
  );
  check(
    'a palette colour colours the selected letters with its theme variable',
    swatch !== null && coloured === `var(--drawsmith-${swatch})`,
    `${swatch} → ${coloured}`
  );
  await press(browser, KEYS.Escape);
  await Bun.sleep(200);
  const back = await field('ip');
  check(
    'Escape closes the colour choices and focus goes back to the field',
    back?.focused === true,
    JSON.stringify(back)
  );

  await click(await look('link'));
  await need("!!document.querySelector('[data-field=run-link]')", 3000);
  await evaluate("document.querySelector('[data-field=run-link]').focus()");
  await browser.insertText('javascript:alert(1)');
  await press(browser, KEYS.Enter);
  await Bun.sleep(150);
  check(
    'an address the link guard refuses is said to be wrong and not set',
    await evaluate<boolean>(
      "document.querySelector('[data-field=run-link]')?.getAttribute('aria-invalid') === 'true'"
    )
  );
  await evaluate(
    "(() => { const i = document.querySelector('[data-field=run-link]'); i.select(); })()"
  );
  await browser.insertText('https://example.com/ship');
  await press(browser, KEYS.Enter);
  await need("!document.querySelector('[data-field=run-link]')", 3000);
  await Bun.sleep(150);
  const linked = await bar();
  const linkedField = await field('ip');
  check(
    'a good one is set, the popover closes and focus is back in the field',
    linked.pressed.includes('link') && linkedField?.focused === true,
    JSON.stringify({ pressed: linked.pressed, linkedField })
  );

  await press(browser, KEYS.Enter);
  await Bun.sleep(300);
  const runs = await saved('ship');
  check(
    'Enter saves the label with its looks and its link',
    runs.includes('"fontWeight":700') &&
      runs.includes('"italic":true') &&
      runs.includes('"link":"https://example.com/ship"') &&
      runs.includes('"textColor"') &&
      !runs.includes('underline'),
    runs
  );

  await openField('ship');
  await need(`!!document.querySelector(${js(BAR)})`, 3000);
  await press(browser, KEYS.ArrowRight);
  await press(browser, KEYS.ArrowLeft);
  await press(browser, KEYS.ArrowLeft, SHIFT);
  await Bun.sleep(120);
  await click(await look('link'));
  await need("!!document.querySelector('[data-action=remove-link]')", 3000);
  await click(await centreOf('[data-action=remove-link]'));
  await Bun.sleep(200);
  await press(browser, KEYS.Enter);
  await Bun.sleep(300);
  const unlinked = await saved('ship');
  check(
    'Remove link takes the link off the selected letter only',
    unlinked.includes('"link":"https://example.com/ship"') &&
      (unlinked.match(/"link"/g) ?? []).length === 1 &&
      unlinked.includes('"text":"p"'),
    unlinked
  );

  await openField('ship');
  await need(`!!document.querySelector(${js(BAR)})`, 3000);
  const violations = (await axeViolations(browser)).map(describeViolation);
  check(
    'axe is clean with the text bar shown',
    violations.length === 0,
    violations.join(' | ')
  );
  await press(browser, KEYS.Escape);

  console.log('\n-- in Arabic');
  check(
    'the editor page loads in Arabic with the bars',
    await page.load('?bar&lang=ar')
  );
  await openField('ship');
  await need(`!!document.querySelector(${js(BAR)})`, 3000);
  const ar = await bar();
  const words = EDITOR_LABELS_AR;
  check(
    'its buttons are named in Arabic',
    ar.labels.join('|') ===
      [
        words.bold,
        words.italic,
        words.underline,
        words.strikethrough,
        words.textColour,
        words.link,
      ].join('|'),
    ar.labels.join('|')
  );
  check(
    'the bar itself is named in Arabic and reads right to left',
    await evaluate<boolean>(
      `document.querySelector(${js(BAR)})?.getAttribute('aria-label') === ${js(words.textBar)} && document.querySelector(${js(BAR)})?.getAttribute('dir') === 'rtl'`
    )
  );
  await picture(`text-bar-ar-${ENGINE}`);
  await press(browser, KEYS.Escape);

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
