// Builds the gallery, serves it, and holds the keyboard shortcuts dialog
// of the complete editor: ? on the canvas opens it with focus in its
// filter, and a row of the command palette opens it too; it lists the
// keys in force under their groups as real lists, each chord drawn as key
// caps and said as words; the filter narrows it and says how many match,
// or that none does; Escape closes it and gives focus back to the canvas;
// with a shape selected ? opens it too and the selection stays; ? typed
// into a text field types a question mark and opens nothing; an
// editor given `shortcuts={false}` has neither the key nor the row; the
// timeline of `?kind` lists its own keys under its name; and in Arabic it
// reads right to left in Arabic words. axe finds nothing while it is open.
// Pictures go to --pictures.
//
//   bun scripts/check-shortcuts.ts                    (from gallery)
//   bun scripts/check-shortcuts.ts --engine webkit

import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { axeViolations, describeViolation } from '@drawsmith/checks/axe';
import {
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
import { buildExample } from '@drawsmith/checks/chrome';
import { argument } from '@drawsmith/checks/command-line';
import {
  focus,
  js,
  KEYS,
  KNOWN_IN_WEBKIT,
  press,
} from '@drawsmith/checks/page-checks';
import { editorPage, SESSION, STORE } from './editor-page.ts';

const HERE = join(import.meta.dir, '..');
const QUESTION: Key = { key: '?', code: 'Slash', keyCode: 191 };
const DIALOG = '[data-dialog=shortcuts]';
const FILTER = '[data-slot=shortcuts-filter]';
const ROW = `${DIALOG} [data-slot=shortcut]`;
const FIND = '[data-slot=element-search]';

const ENGINE = engineArgument();
const absent = await missing(ENGINE);
if (absent) {
  console.log(`${absent}: shortcuts check SKIPPED`);
  process.exit(0);
}

const pictures =
  argument('pictures') ?? mkdtempSync(join(tmpdir(), 'lineweight-shortcuts-'));
mkdirSync(pictures, { recursive: true });

const DIST = buildExample(HERE);
const server = serveFolder(DIST);
const browser: Driver = await openBrowser(ENGINE, { width: 1440, height: 900 });
const stopWatchdog = startWatchdog('lineweight shortcuts check', async () => {
  await browser.close();
  server.stop();
});
const checks = createChecks(ENGINE, KNOWN_IN_WEBKIT);
const { check } = checks;
console.log(`${ENGINE_NAME[ENGINE]}: ${browser.version}`);

const page = editorPage(browser, server.origin);
const { evaluate, need, until, exists, click, centreOf } = page;

async function picture(name: string): Promise<void> {
  await Bun.sleep(250);
  writeFileSync(join(pictures, `${name}.png`), await browser.screenshot());
}

/** ? as a person types it: Shift with the key that types it. */
async function question(): Promise<void> {
  await browser.key('down', QUESTION, SHIFT, { text: '?' });
  await browser.key('up', QUESTION, SHIFT);
  await Bun.sleep(150);
}

const isOpen = () => exists(DIALOG);
const onCanvas = (): Promise<boolean> =>
  evaluate<boolean>(
    "!!document.activeElement?.closest('[data-editor-region=canvas]')"
  );

/** The canvas with the keys and nothing selected. */
async function canvasKeys(): Promise<void> {
  await evaluate(`${STORE}.select([])`);
  await evaluate(`${SESSION}.focus()`);
  await Bun.sleep(150);
}

/** What the open dialog shows, read from what is drawn. */
interface Shown {
  dir: string;
  title: string;
  groups: { key: string; heading: string; items: number; list: string }[];
  rows: number;
  status: string;
  none: string;
}

function shown(): Promise<Shown> {
  return evaluate<Shown>(`(() => {
    const d = document.querySelector(${js(DIALOG)});
    return {
      dir: getComputedStyle(d).direction,
      title: d.querySelector('[data-slot=dialog-title], h2')?.textContent ?? '',
      groups: [...d.querySelectorAll('[data-slot=shortcut-group]')].map(g => ({
        key: g.dataset.group,
        heading: g.querySelector('h3')?.textContent ?? '',
        items: g.querySelectorAll(':scope > ul > li').length,
        list: g.querySelector('ul')?.tagName ?? '',
      })),
      rows: d.querySelectorAll('[data-slot=shortcut]').length,
      status: d.querySelector('[role=status]')?.textContent ?? '',
      none: d.querySelector('[data-slot=shortcuts-none]')?.textContent ?? '',
    };
  })()`);
}

async function axe(): Promise<string[]> {
  return (await axeViolations(browser)).map(describeViolation);
}

async function typeFilter(text: string): Promise<void> {
  await evaluate(`(() => {
    const f = document.querySelector(${js(FILTER)});
    f.focus();
    f.select();
    return true;
  })()`);
  await browser.insertText(text);
  await Bun.sleep(200);
}

try {
  const mac = await evaluate<boolean>(
    "navigator.platform.startsWith('Mac') || /Mac OS X/.test(navigator.userAgent)"
  );
  if (!(await page.load(''))) throw new Error('the page did not load');

  console.log('\n-- opened by ?');
  await canvasKeys();
  await question();
  await need(`!!document.querySelector(${js(DIALOG)})`);
  const inFilter = await evaluate<boolean>(
    `document.activeElement?.matches(${js(FILTER)}) ?? false`
  );
  check('? on the canvas opens the shortcuts dialog', await isOpen());
  check('focus starts in the filter', inFilter);
  await picture('open');
  const first = await shown();
  const keys = first.groups.map(g => g.key);
  check(
    'the keys are listed under their groups, as lists',
    ['general', 'edit', 'select', 'arrange', 'tools'].every(k =>
      keys.includes(k)
    ) &&
      first.groups.every(g => g.list === 'UL' && g.items > 0) &&
      first.rows > 30,
    JSON.stringify(first.groups.map(g => `${g.key}:${g.items}`))
  );
  check(
    'a flowchart lists no kind’s own keys',
    !keys.some(k => k.startsWith('kind:')),
    keys.join()
  );
  const undo = await evaluate<{ caps: string[]; said: string }>(`(() => {
    const c = document.querySelector('${DIALOG} [data-shortcut=undo] [data-slot=shortcut-chord]');
    return {
      caps: [...c.querySelectorAll('kbd')].map(k => k.textContent),
      said: c.querySelector('.sr-only')?.textContent ?? '',
    };
  })()`);
  check(
    'a chord is drawn as key caps and said as words',
    mac
      ? undo.caps.join() === '⌘,Z' && undo.said === 'Command Z'
      : undo.caps.join() === 'Ctrl,Z' && undo.said === 'Control Z',
    JSON.stringify(undo)
  );
  const capsHidden = await evaluate<boolean>(
    `[...document.querySelectorAll('${DIALOG} [data-slot=kbd-group]')].every(g => g.getAttribute('aria-hidden') === 'true')`
  );
  check('the caps are hidden from a screen reader, the words read', capsHidden);
  const open = await axe();
  check(
    'axe finds nothing with the dialog open',
    open.length === 0,
    open.join(' | ')
  );

  console.log('\n-- the filter');
  await typeFilter('dupl');
  const filtered = await shown();
  const names = await evaluate<string[]>(
    `[...document.querySelectorAll(${js(ROW)})].map(r => r.dataset.shortcut)`
  );
  check(
    'typing narrows the list and says how many match',
    names.join() === 'duplicate' && /1/.test(filtered.status),
    `${names.join()} ${filtered.status}`
  );
  await typeFilter(mac ? '⌘z' : 'ctrl+z');
  const byKey = await evaluate<string[]>(
    `[...document.querySelectorAll(${js(ROW)})].map(r => r.dataset.shortcut)`
  );
  check(
    'a shortcut is found by its keys too',
    byKey.includes('undo'),
    byKey.join()
  );
  await typeFilter('qqqq');
  const none = await shown();
  check(
    'nothing found says so',
    none.rows === 0 && none.none.includes('qqqq'),
    none.none
  );
  await picture('filtered');

  console.log('\n-- closing');
  await press(browser, KEYS.Escape);
  await until(`!document.querySelector(${js(DIALOG)})`);
  await Bun.sleep(200);
  check(
    'Escape closes it and gives focus back to the canvas',
    !(await isOpen()) && (await onCanvas())
  );

  console.log('\n-- from the command palette');
  await click(await centreOf('[data-action=commands]'));
  await need(
    `!!document.querySelector('[data-slot=command-item][data-id=shortcuts], [data-id=shortcuts]')`
  );
  await click(await centreOf('[data-id=shortcuts]'));
  await need(`!!document.querySelector(${js(DIALOG)})`);
  check('the palette’s row opens the dialog', await isOpen());
  await press(browser, KEYS.Escape);
  await until(`!document.querySelector(${js(DIALOG)})`);
  check('it closes again on Escape', !(await isOpen()));

  console.log('\n-- typing in a field');
  // With a shape selected the key still opens the dialog, and closing
  // it leaves the selection as it was.
  await page.select('cart');
  await evaluate(`${SESSION}.focus()`);
  await question();
  await need(`!!document.querySelector(${js(DIALOG)})`);
  const noField = !(await exists('.drawsmith-text-field'));
  await press(browser, KEYS.Escape);
  await until(`!document.querySelector(${js(DIALOG)})`);
  await Bun.sleep(150);
  const kept = await evaluate<string>(`${STORE}.getState().selection.join()`);
  check(
    '? with a shape selected opens the dialog and keeps the selection',
    noField && kept === 'cart' && (await onCanvas()),
    `${noField} ${kept}`
  );
  await focus(browser, FIND);
  await question();
  const typed = await evaluate<string>(
    `document.querySelector(${js(FIND)})?.value ?? ''`
  );
  check(
    '? typed into a text field types it and opens nothing',
    !(await isOpen()) && typed.includes('?'),
    typed
  );
  check(
    'no console errors or warnings',
    browser.errors.length === 0,
    browser.errors.slice(0, 3).join(' | ')
  );

  console.log('\n-- left out by the host');
  if (!(await page.load('?shortcuts=off')))
    throw new Error('the page did not load');
  await canvasKeys();
  await question();
  await Bun.sleep(300);
  const keyOff = !(await isOpen());
  await click(await centreOf('[data-action=commands]'));
  await need(
    `!!document.querySelector('[data-slot=command-input], [cmdk-input]')`
  );
  const rowOff = !(await exists('[data-id=shortcuts]'));
  await press(browser, KEYS.Escape);
  check(
    'an editor given no dialog has neither the key nor the row',
    keyOff && rowOff,
    `${keyOff} ${rowOff}`
  );

  console.log('\n-- a kind’s own keys');
  if (!(await page.load('?kind', 3))) throw new Error('the page did not load');
  await canvasKeys();
  await question();
  await need(`!!document.querySelector(${js(DIALOG)})`);
  const kind = await shown();
  const own = kind.groups.find(g => g.key === 'kind:custom:timeline');
  const ownKeys = await evaluate<string[]>(
    `[...document.querySelectorAll('${DIALOG} [data-group="kind:custom:timeline"] [data-slot=shortcut-chord]')].map(c => c.dataset.keys)`
  );
  check(
    'the timeline lists its own keys under its name',
    !!own && own.items > 0 && own.heading.includes('Timeline'),
    JSON.stringify(own)
  );
  check(
    'its keys are there with their chords, in its words',
    ownKeys.join() === 'Alt+N,Alt+M' &&
      (
        await evaluate<string>(
          `document.querySelector('${DIALOG} [data-shortcut="custom:timeline/addAfter"]')?.textContent ?? ''`
        )
      ).startsWith('Add event after'),
    ownKeys.join()
  );
  await picture('kind');
  const kindAxe = await axe();
  check(
    'axe finds nothing with a kind’s keys listed',
    kindAxe.length === 0,
    kindAxe.join(' | ')
  );
  await press(browser, KEYS.Escape);

  console.log('\n-- Arabic');
  if (!(await page.load('?lang=ar'))) throw new Error('the page did not load');
  await canvasKeys();
  await question();
  await need(`!!document.querySelector(${js(DIALOG)})`);
  const ar = await shown();
  check(
    'in Arabic it reads right to left, in Arabic words',
    ar.dir === 'rtl' &&
      ar.title === 'اختصارات لوحة المفاتيح' &&
      ar.groups.some(g => g.heading === 'التحرير'),
    `${ar.dir} ${ar.title} ${ar.groups.map(g => g.heading).join('،')}`
  );
  const arSaid = await evaluate<string>(
    `document.querySelector('${DIALOG} [data-shortcut=undo] [data-slot=shortcut-chord] .sr-only')?.textContent ?? ''`
  );
  check(
    'its keys are said in Arabic words',
    arSaid.startsWith(mac ? 'كوماند' : 'كنترول'),
    arSaid
  );
  await typeFilter('تكرار');
  const arFound = await shown();
  check(
    'the filter finds Arabic names and counts in Arabic',
    arFound.rows > 0 && arFound.status.length > 0,
    `${arFound.rows} ${arFound.status}`
  );
  await typeFilter('');
  await press(browser, { key: 'Backspace', code: 'Backspace', keyCode: 8 });
  await Bun.sleep(150);
  await picture('arabic');
  const arAxe = await axe();
  check('axe finds nothing in Arabic', arAxe.length === 0, arAxe.join(' | '));
  await press(browser, KEYS.Escape);
  await until(`!document.querySelector(${js(DIALOG)})`);
  check(
    'Escape gives focus back to the canvas in Arabic too',
    await onCanvas()
  );
  check(
    'no console errors or warnings in Arabic',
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
