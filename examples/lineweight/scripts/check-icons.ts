// Builds the gallery, serves it, and holds the editor's icons: the icon
// picker in the inspector (the built-in icons there with no setup, the
// sets apart as choices, a grid of the icons drawn from their glyphs, the
// search, the keys, the chosen icon marked and named, Remove icon); an
// icon of one's own from a typed name, from pasted SVG code and from an
// SVG file, kept in the document and drawn in the node's colour or its
// own; a host's set of three thousand icons with only what is in sight in
// the page; an editor given no set; the icon node in the tool rail; and
// the picker in the dark mode and in Arabic.
//
//   bun scripts/check-icons.ts                     (from examples/lineweight)
//   bun scripts/check-icons.ts --engine webkit

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { axeViolations, describeViolation } from '@drawsmith/checks/axe';
import {
  CTRL,
  type Driver,
  ENGINE_NAME,
  engineArgument,
  type Key,
  META,
  missing,
  openBrowser,
  serveFolder,
} from '@drawsmith/checks/browser';
import { createChecks, startWatchdog } from '@drawsmith/checks/checks';
import { buildExample } from '@drawsmith/checks/chrome';
import {
  js,
  KEYS,
  KNOWN_IN_WEBKIT,
  press,
} from '@drawsmith/checks/page-checks';
import { editorPage, NODES, SESSION, STORE } from './editor-page.ts';

const HERE = join(import.meta.dir, '..');
const END: Key = { key: 'End', code: 'End', keyCode: 35 };
const V: Key = { key: 'v', code: 'KeyV', keyCode: 86 };

const ENGINE = engineArgument();
const absent = await missing(ENGINE);
if (absent) {
  console.log(`${absent}: icons check SKIPPED`);
  process.exit(0);
}

const DIST = buildExample(HERE);
const server = serveFolder(DIST);
const files = mkdtempSync(join(tmpdir(), 'drawsmith-icons-'));
const browser: Driver = await openBrowser(ENGINE, {
  width: 1440,
  height: 900,
});
const stopWatchdog = startWatchdog('lineweight icons check', async () => {
  await browser.close();
  server.stop();
});
const checks = createChecks(ENGINE, KNOWN_IN_WEBKIT);
const { check } = checks;
console.log(`${ENGINE_NAME[ENGINE]}: ${browser.version}`);

const page = editorPage(browser, server.origin);
const { evaluate, until, need, exists, click, centreOf } = page;
const key = (k: Key, modifiers = 0) => press(browser, k, modifiers);
const mac = await evaluate<boolean>(
  "navigator.platform.startsWith('Mac') || /Mac OS X/.test(navigator.userAgent)"
);
const MOD = mac ? META : CTRL;

const TRIGGER = '[data-slot=inspector] [data-slot=icon-trigger]';
const PICKER = '[data-slot=popover-content][data-icon-field]';
const GRID = `${PICKER} [data-slot=icon-grid]`;
const OPTION = `${PICKER} [data-slot=icon-option]`;
const SOURCE = `${PICKER} [data-slot=icon-source]`;
const USE = `${PICKER} [data-action=use-icon]`;
const PROBLEM = `${PICKER} [data-slot=icon-problem]`;
const PREVIEW = `${PICKER} [data-slot=icon-preview]`;
const KEEP = `${PICKER} [data-slot=icon-keep-colours]`;

/** A two-colour mark as SVG code, small enough to type. */
const MARK =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect x="2" y="2" width="20" height="20" fill="#e11d48"/><circle cx="12" cy="12" r="5" fill="#fde047"/></svg>';
/** Another, written to a file. */
const FILE_MARK =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><path d="M4 4h24v24H4z" fill="#2563eb"/><path d="M8 16h16" fill="none" stroke="#ffffff" stroke-width="3"/></svg>';

const icon = (id: string): Promise<string | undefined> =>
  evaluate<string | undefined>(
    `${STORE}.getState().doc.nodes.find(n => n.id === ${js(id)})?.icon`
  );
const kept = (): Promise<{ id: string; colors?: string; paths: number }[]> =>
  evaluate(
    `(${STORE}.getState().doc.icons ?? []).map(i => ({ id: i.id, colors: i.colors, paths: i.paths.length }))`
  );
/** The paints of the icon drawn on a node. */
const paints = (id: string): Promise<string[]> =>
  evaluate<string[]>(
    `[...document.querySelectorAll(${js(`${NODES}[data-drawsmith-id="${id}"] .drawsmith-icon path`)})].map(p => (p.getAttribute('fill') === 'none' ? p.getAttribute('stroke') : p.getAttribute('fill')) ?? '')`
  );
const text = (selector: string): Promise<string> =>
  evaluate<string>(
    `document.querySelector(${js(selector)})?.textContent?.trim() ?? ''`
  );
const count = (selector: string): Promise<number> =>
  evaluate<number>(`document.querySelectorAll(${js(selector)}).length`);

async function open(): Promise<void> {
  if (await exists(PICKER)) return;
  await click(await centreOf(TRIGGER));
  await need(`!!document.querySelector(${js(PICKER)})`);
  await Bun.sleep(200);
}

async function close(): Promise<void> {
  for (let i = 0; i < 3 && (await exists(PICKER)); i++) {
    await key(KEYS.Escape);
    await Bun.sleep(150);
  }
}

/** Chooses one of the picker's sets by its name. */
async function chooseSet(name: string): Promise<void> {
  await evaluate(
    `[...document.querySelectorAll(${js(`${PICKER} [data-slot=icon-set]`)})].find(b => b.textContent.startsWith(${js(name)})).click()`
  );
  await Bun.sleep(150);
}

/** Puts text in the Custom field as typing does. */
async function give(source: string): Promise<void> {
  await evaluate(`(() => {
    const field = document.querySelector(${js(SOURCE)});
    field.focus();
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(field, ${js(source)});
    field.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await Bun.sleep(150);
}

const usable = (): Promise<boolean> =>
  until(`document.querySelector(${js(USE)})?.disabled === false`, 5000);

try {
  // The picker, with the built-in icons and no setup.
  console.log('\n-- the icon picker');
  check('the editor page loads', await page.load(''));
  await page.select('cart');
  check(
    'a node has an icon field that says it has none',
    (await exists(TRIGGER)) && (await text(TRIGGER)) === 'None',
    await text(TRIGGER)
  );
  await open();
  const sets = await evaluate<string[]>(
    `[...document.querySelectorAll(${js(`${PICKER} [data-slot=icon-set]`)})].map(b => b.textContent)`
  );
  const drawn = await evaluate<{ options: number; pictures: number }>(
    `({ options: document.querySelectorAll(${js(OPTION)}).length, pictures: document.querySelectorAll(${js(`${OPTION} svg path`)}).length })`
  );
  check(
    'the built-in icons are there with no setup: a choice with its count, then Custom, and a grid of the icons drawn from their glyphs',
    sets.length === 2 &&
      /^Built-in\s*60$/.test(sets[0] ?? '') &&
      sets[1] === 'Custom' &&
      drawn.options > 20 &&
      drawn.pictures >= drawn.options,
    JSON.stringify({ sets, drawn })
  );
  check(
    'the search field has focus when the picker opens',
    await evaluate<boolean>(
      `document.activeElement === document.querySelector(${js(`${PICKER} [data-slot=icon-search]`)})`
    )
  );
  const named = await evaluate<boolean>(
    `[...document.querySelectorAll(${js(OPTION)})].every(o => (o.getAttribute('aria-label') ?? '').length > 0) && !!document.querySelector(${js(GRID)}).getAttribute('aria-label')`
  );
  check('the grid and every icon in it have a name', named);
  const before = await evaluate<number>(`${STORE}.getState().version`);
  await click(await centreOf(`${OPTION}[data-icon=database]`));
  const chosen =
    (await until(
      `${STORE}.getState().doc.nodes.find(n => n.id === 'cart')?.icon === 'database'`,
      3000
    )) &&
    (await until(
      `document.querySelectorAll(${js(`${NODES}[data-drawsmith-id="cart"] .drawsmith-icon path`)}).length > 0`,
      3000
    ));
  const marked = await evaluate<string[]>(
    `[...document.querySelectorAll(${js(`${OPTION}[aria-selected=true]`)})].map(o => o.dataset.icon)`
  );
  check(
    'a press on an icon gives it to the node, draws it, marks it in the grid and names it under the grid and in the field, as one change',
    chosen &&
      marked.join() === 'database' &&
      (await text(`${PICKER} [data-slot=icon-name]`)) === 'database' &&
      (await text(TRIGGER)) === 'database' &&
      (await evaluate<number>(`${STORE}.getState().version`)) === before + 1,
    JSON.stringify({
      chosen,
      marked,
      name: await text(`${PICKER} [data-slot=icon-name]`),
      field: await text(TRIGGER),
      changes: (await evaluate<number>(`${STORE}.getState().version`)) - before,
    })
  );

  // Search and keys.
  await evaluate(
    `document.querySelector(${js(`${PICKER} [data-slot=icon-search]`)}).focus()`
  );
  await browser.insertText('ser');
  await Bun.sleep(200);
  const found = await evaluate<string[]>(
    `[...document.querySelectorAll(${js(OPTION)})].map(o => o.dataset.icon)`
  );
  check(
    'typing in the search field leaves the icons whose name holds the text, and the choice says how many',
    found.length > 0 &&
      found.every(n => n.includes('ser')) &&
      found.includes('server') &&
      (await text(`${PICKER} [data-slot=icon-set-count]`)) ===
        String(found.length),
    found.join()
  );
  await key(KEYS.ArrowDown);
  const inGrid = await evaluate<boolean>(
    `document.activeElement === document.querySelector(${js(GRID)})`
  );
  await key(KEYS.ArrowRight);
  const active = await evaluate<string>(
    `document.getElementById(document.querySelector(${js(GRID)}).getAttribute('aria-activedescendant'))?.dataset.icon ?? ''`
  );
  await key(KEYS.Enter);
  check(
    'Down from the field goes into the grid, the arrows move through it and Enter chooses',
    inGrid &&
      active === found[1] &&
      (await until(
        `${STORE}.getState().doc.nodes.find(n => n.id === 'cart')?.icon === ${js(found[1])}`,
        3000
      )),
    JSON.stringify({ inGrid, active })
  );
  const gridHadFocus = await evaluate<boolean>(
    `document.activeElement === document.querySelector(${js(GRID)})`
  );
  await browser.key('down', V, 0, { text: 'v' });
  await browser.key('up', V);
  await Bun.sleep(200);
  check(
    'a letter typed over the grid goes on searching',
    gridHadFocus &&
      (await evaluate<string>(
        `document.querySelector(${js(`${PICKER} [data-slot=icon-search]`)}).value`
      )) === 'serv' &&
      (await evaluate<boolean>(
        `document.activeElement === document.querySelector(${js(`${PICKER} [data-slot=icon-search]`)})`
      ))
  );
  await click(await centreOf(`${PICKER} [data-action=remove-icon]`));
  check(
    'Remove icon takes the icon off',
    (await until(
      `${STORE}.getState().doc.nodes.find(n => n.id === 'cart')?.icon === undefined`,
      3000
    )) && (await text(TRIGGER)) === 'None'
  );
  const violations = (await axeViolations(browser)).map(describeViolation);
  check(
    'axe finds nothing with the picker open',
    violations.length === 0,
    violations.slice(0, 3).join(' | ')
  );

  // An icon of one's own.
  console.log('\n-- an icon of one own');
  await chooseSet('Custom');
  await give('lucide:home');
  const missingSet = await text(PROBLEM);
  await give('nosuchicon');
  const missingName = await text(PROBLEM);
  check(
    'a typed name whose set the editor was not given says the set is not available, and one no set has says so',
    /"lucide" is not available/.test(missingSet) &&
      /never fetched/.test(missingSet) &&
      /"nosuchicon"/.test(missingName) &&
      (await evaluate<boolean>(`document.querySelector(${js(USE)}).disabled`)),
    JSON.stringify({ missingSet, missingName })
  );
  await give('server');
  const namePreview =
    (await usable()) && (await count(`${PREVIEW} svg path`)) > 0;
  await click(await centreOf(USE));
  check(
    'a typed name a set has is shown in the preview and used',
    namePreview &&
      (await until(
        `${STORE}.getState().doc.nodes.find(n => n.id === 'cart')?.icon === 'server'`,
        3000
      ))
  );

  await give('<svg viewBox="0 0 24 24"><script>1</script></svg>');
  await until(`!!document.querySelector(${js(PROBLEM)})`, 5000);
  const refused = await text(PROBLEM);
  check(
    'SVG code that holds more than drawing is refused with the reason beside the field',
    /script/.test(refused) &&
      (await evaluate<boolean>(
        `document.querySelector(${js(USE)}).disabled`
      )) &&
      (await evaluate<boolean>(
        `document.querySelector(${js(SOURCE)}).getAttribute('aria-invalid') === 'true'`
      )),
    refused
  );

  await give(MARK);
  const codePreview =
    (await usable()) && (await count(`${PREVIEW} svg path`)) === 2;
  const steps = await evaluate<number>(`${STORE}.getState().version`);
  await click(await centreOf(USE));
  const stored = await until(
    `(${STORE}.getState().doc.icons ?? []).length === 1 && (${STORE}.getState().doc.nodes.find(n => n.id === 'cart')?.icon ?? '').startsWith('doc:')`,
    3000
  );
  await until(
    `document.querySelectorAll(${js(`${NODES}[data-drawsmith-id="cart"] .drawsmith-icon path`)}).length === 2`,
    3000
  );
  const plain = await paints('cart');
  const markup = await evaluate<boolean>(
    `JSON.stringify(${STORE}.getState().doc.icons).includes('<')`
  );
  check(
    'pasted SVG code is previewed, kept in the document as path data and drawn on the node in the node colour, as one change',
    codePreview &&
      stored &&
      !markup &&
      plain.length === 2 &&
      plain.every(p => !/e11d48|fde047/i.test(p)) &&
      (await evaluate<number>(`${STORE}.getState().version`)) === steps + 1 &&
      (await text(TRIGGER)) === 'Custom',
    JSON.stringify({ codePreview, stored, markup, plain })
  );
  await click(await centreOf(KEEP));
  await until(
    `(${STORE}.getState().doc.icons ?? [])[0]?.colors === 'keep'`,
    3000
  );
  await until(
    `[...document.querySelectorAll(${js(`${NODES}[data-drawsmith-id="cart"] .drawsmith-icon path`)})].some(p => /e11d48/i.test(p.getAttribute('fill') ?? ''))`,
    3000
  );
  const coloured = await paints('cart');
  check(
    'Keep its own colours draws the icon in the colours its SVG gave, with one glyph still kept',
    coloured.some(p => /e11d48/i.test(p)) &&
      coloured.some(p => /fde047/i.test(p)) &&
      (await kept()).length === 1 &&
      (await evaluate<string>(
        `document.querySelector(${js(KEEP)}).getAttribute('aria-checked')`
      )) === 'true',
    coloured.join()
  );

  // An SVG file, chosen in the file input.
  const path = join(files, 'mark.svg');
  writeFileSync(path, FILE_MARK);
  await page.select('pick');
  await open();
  await chooseSet('Custom');
  await browser.chooseFiles(`${PICKER} [data-slot=icon-file]`, [path]);
  const read = await until(
    `document.querySelector(${js(SOURCE)}).value.includes('viewBox="0 0 32 32"')`,
    5000
  );
  const filePreview =
    (await usable()) && (await count(`${PREVIEW} svg path`)) === 2;
  await click(await centreOf(USE));
  const fromFile = await until(
    `(${STORE}.getState().doc.icons ?? []).length === 2 && (${STORE}.getState().doc.nodes.find(n => n.id === 'pick')?.icon ?? '').startsWith('doc:')`,
    3000
  );
  check(
    'an SVG file chosen from disk is read into the field, previewed and kept in the document',
    read && filePreview && fromFile,
    JSON.stringify({ read, filePreview, fromFile })
  );
  const inDocument = await count(
    `${PICKER} [data-slot=icon-custom] [data-slot=icon-option]`
  );
  // The same file on another node is the same glyph.
  await page.select('ship');
  await open();
  await chooseSet('Custom');
  await browser.chooseFiles(`${PICKER} [data-slot=icon-file]`, [path]);
  await usable();
  await click(await centreOf(USE));
  await until(
    `(${STORE}.getState().doc.nodes.find(n => n.id === 'ship')?.icon ?? '').startsWith('doc:')`,
    3000
  );
  check(
    'the icons the document keeps are offered again, and the same glyph on a second node is kept once',
    inDocument === 2 &&
      (await kept()).length === 2 &&
      (await icon('ship')) === (await icon('pick')),
    JSON.stringify({ inDocument, kept: await kept() })
  );
  // Undo takes the glyph out with the node's icon.
  await close();
  await evaluate(`${STORE}.undo()`);
  check(
    'undo takes the icon off the node and leaves the document its glyphs as they were',
    (await icon('ship')) === undefined && (await kept()).length === 2
  );
  check(
    'no console errors or warnings with the picker',
    browser.errors.length === 0,
    browser.errors.slice(0, 3).join(' | ')
  );

  // A host's own set, far larger than fits.
  console.log("\n-- a host's sets");
  check(
    'the editor page loads with a host set of three thousand icons',
    await page.load('?icons=sets')
  );
  await page.select('cart');
  await open();
  const hostSets = await evaluate<string[]>(
    `[...document.querySelectorAll(${js(`${PICKER} [data-slot=icon-set]`)})].map(b => b.textContent)`
  );
  await chooseSet('Tiles');
  const inPage = await count(OPTION);
  check(
    'each set the host gave is a choice under its own label, and of three thousand icons only those in sight are in the page',
    hostSets.length === 3 &&
      /^Built-in\s*60$/.test(hostSets[0] ?? '') &&
      /^Tiles\s*3,000$/.test(hostSets[1] ?? '') &&
      hostSets[2] === 'Custom' &&
      inPage > 0 &&
      inPage <= 70,
    JSON.stringify({ hostSets, inPage })
  );
  await evaluate(`document.querySelector(${js(GRID)}).focus()`);
  await key(END, MOD);
  await Bun.sleep(200);
  const last = await evaluate<{ active: string; inPage: number; top: number }>(
    `(() => { const g = document.querySelector(${js(GRID)}); return { active: document.getElementById(g.getAttribute('aria-activedescendant'))?.dataset.icon ?? '', inPage: document.querySelectorAll(${js(OPTION)}).length, top: g.scrollTop }; })()`
  );
  await key(KEYS.Enter);
  check(
    'the keys reach the last of them, scrolled into sight and drawn, and Enter gives it to the node',
    last.active === 'grid:tile-2999' &&
      last.top > 1000 &&
      last.inPage <= 70 &&
      (await until(
        `${STORE}.getState().doc.nodes.find(n => n.id === 'cart')?.icon === 'grid:tile-2999'`,
        3000
      )) &&
      (await until(
        `document.querySelectorAll(${js(`${NODES}[data-drawsmith-id="cart"] .drawsmith-icon path`)}).length > 0`,
        3000
      )),
    JSON.stringify(last)
  );
  await evaluate(
    `document.querySelector(${js(`${PICKER} [data-slot=icon-search]`)}).focus()`
  );
  await browser.insertText('tile-0042');
  await Bun.sleep(250);
  check(
    'a search narrows every set at once, each choice saying how many it left',
    (
      await evaluate<string[]>(
        `[...document.querySelectorAll(${js(`${PICKER} [data-slot=icon-set-count]`)})].map(e => e.textContent)`
      )
    ).join() === '0,1' && (await count(OPTION)) === 1
  );
  await close();
  check(
    "no console errors or warnings with a host's sets",
    browser.errors.length === 0,
    browser.errors.slice(0, 3).join(' | ')
  );

  // No icon set at all.
  console.log('\n-- an editor given no icon set');
  check(
    'the editor page loads with no icon set',
    await page.load('?icons=none')
  );
  await page.select('cart');
  await open();
  const onlyCustom = await evaluate<string[]>(
    `[...document.querySelectorAll(${js(`${PICKER} [data-slot=icon-set]`)})].map(b => b.textContent)`
  );
  await give('server');
  const noSet = await text(PROBLEM);
  await give(MARK);
  await usable();
  await click(await centreOf(USE));
  const alone = await until(
    `document.querySelectorAll(${js(`${NODES}[data-drawsmith-id="cart"] .drawsmith-icon path`)}).length === 2`,
    3000
  );
  check(
    'with no set the picker offers Custom alone, a typed name is refused, and SVG code is still kept in the document and drawn',
    onlyCustom.join() === 'Custom' && /"server"/.test(noSet) && alone,
    JSON.stringify({ onlyCustom, noSet, alone })
  );
  await close();

  // The icon node in the tool rail.
  console.log('\n-- the icon node');
  check('the editor page loads', await page.load(''));
  const RAIL = '[data-slot=tool-rail] [data-shape=icon]';
  const nodesBefore = await evaluate<number>(
    `${STORE}.getState().doc.nodes.length`
  );
  check(
    'the tool rail offers a node that is its icon, named and drawn from a glyph',
    (await exists(RAIL)) &&
      (await evaluate<boolean>(
        `document.querySelector(${js(RAIL)}).getAttribute('aria-label') === 'Icon node' && !!document.querySelector(${js(`${RAIL} svg path`)})`
      ))
  );
  await evaluate(`document.querySelector(${js(RAIL)}).focus()`);
  await key(KEYS.Enter);
  const added = await until(
    `${STORE}.getState().doc.nodes.length === ${nodesBefore + 1}`,
    3000
  );
  const node = await evaluate<{ id: string; shape?: string; icon?: string }>(
    `(() => { const n = ${STORE}.getState().doc.nodes.at(-1); return { id: n.id, shape: n.shape, icon: n.icon }; })()`
  );
  const opened = await until(`!!document.querySelector(${js(PICKER)})`, 5000);
  check(
    'Enter on it adds a node of shape icon with an icon to draw, selected, and the picker opens for it',
    added &&
      node.shape === 'icon' &&
      typeof node.icon === 'string' &&
      opened &&
      (await evaluate<boolean>(
        `${STORE}.getState().selection.join() === ${js(node.id)}`
      )),
    JSON.stringify({ added, node, opened })
  );
  await click(await centreOf(`${OPTION}[data-icon=cloud]`));
  const drawnNode = await until(
    `${STORE}.getState().doc.nodes.at(-1).icon === 'cloud' && document.querySelectorAll(${js(`${NODES}[data-drawsmith-id="${node.id}"] .drawsmith-icon path`)}).length > 0`,
    3000
  );
  check('and an icon chosen there is the node drawn', drawnNode);
  await close();
  // Dragged in from the rail, as the shapes are.
  const from = await centreOf(RAIL);
  const to = await page.emptyPoint();
  await browser.mouse('move', from);
  await browser.mouse('down', from, { clickCount: 1 });
  for (let i = 1; i <= 8; i++)
    await browser.mouse(
      'move',
      {
        x: from.x + ((to.x - from.x) * i) / 8,
        y: from.y + ((to.y - from.y) * i) / 8,
      },
      { pressed: true }
    );
  await browser.mouse('up', to, { clickCount: 1 });
  const dragged = await until(
    `${STORE}.getState().doc.nodes.length === ${nodesBefore + 2} && ${STORE}.getState().doc.nodes.at(-1).shape === 'icon'`,
    3000
  );
  check(
    'dragged onto the canvas it places one where it is let go, and the picker opens again',
    dragged && (await until(`!!document.querySelector(${js(PICKER)})`, 5000))
  );
  await close();
  // In a narrow editor the panels column is shut until asked for.
  await browser.setScreen({ width: 640, height: 800, scale: 1, mobile: false });
  const narrow = await until(
    '!!document.querySelector("[data-slot=editor-frame][data-narrow]")',
    3000
  );
  const shut = !(await evaluate<boolean>(
    `(() => { const p = document.querySelector('[data-slot=inspector]'); return !!p && p.getBoundingClientRect().width > 0; })()`
  ));
  await evaluate(`document.querySelector(${js(RAIL)}).focus()`);
  await key(KEYS.Enter);
  const narrowOpened = await until(
    `!!document.querySelector(${js(PICKER)})`,
    5000
  );
  await click(await centreOf(`${OPTION}[data-icon=database]`));
  const narrowChosen = await until(
    `${STORE}.getState().doc.nodes.at(-1).icon === 'database'`,
    3000
  );
  check(
    'in a narrow editor, where the panels column is shut, adding one opens the column and the picker, and an icon can be chosen there',
    narrow && shut && narrowOpened && narrowChosen,
    JSON.stringify({ narrow, shut, narrowOpened, narrowChosen })
  );
  await close();
  await key(KEYS.Escape);
  await browser.setScreen({
    width: 1440,
    height: 900,
    scale: 1,
    mobile: false,
  });
  await Bun.sleep(300);
  check(
    'no console errors or warnings with the icon node',
    browser.errors.length === 0,
    browser.errors.slice(0, 3).join(' | ')
  );

  // An icon and its label as one block, placed by the two alignments.
  console.log('\n-- an icon and its label');
  check('the editor page loads', await page.load(''));
  const INSPECTOR = '[data-slot=inspector]';
  /** Where a node's box, icon and words are drawn, in canvas units. */
  const parts = (
    id: string
  ): Promise<{
    box: { x: number; y: number; w: number; h: number };
    icon: { x: number; y: number; w: number; h: number } | null;
    words: { x: number; y: number; w: number; h: number } | null;
  }> =>
    evaluate(`(() => {
      const box = ${SESSION}.getGeometry().nodes.find(n => n.id === ${js(id)});
      const node = document.querySelector(${js(NODES)} + '[data-drawsmith-id="' + ${js(id)} + '"]');
      const rect = el => { if (!el) return null; const b = el.getBBox(); return { x: b.x, y: b.y, w: b.width, h: b.height }; };
      return { box: { x: box.x, y: box.y, w: box.w, h: box.h }, icon: rect(node.querySelector('.drawsmith-icon')), words: rect(node.querySelector('text')) };
    })()`);
  const centre = (r: { x: number; y: number; w: number; h: number }) => ({
    x: r.x + r.w / 2,
    y: r.y + r.h / 2,
  });
  const near = (a: number, b: number, by = 2.5) => Math.abs(a - b) <= by;
  const settled = async (expression: string): Promise<boolean> => {
    const ok = await until(expression, 3000);
    await Bun.sleep(250);
    return ok;
  };
  await evaluate(
    `${STORE}.apply([{ op: 'update', id: 'cart', set: { icon: 'database', w: 180, h: 220 } }])`
  );
  await settled(
    `(${SESSION}.getGeometry().nodes.find(n => n.id === 'cart')?.h ?? 0) === 220 && !!document.querySelector(${js(`${NODES}[data-drawsmith-id="cart"] .drawsmith-icon`)})`
  );
  const tall = await parts('cart');
  const block = (p: Awaited<ReturnType<typeof parts>>) => {
    if (!p.icon || !p.words)
      throw new Error('the icon or the words are not drawn');
    const x = Math.min(p.icon.x, p.words.x);
    const y = Math.min(p.icon.y, p.words.y);
    return {
      x,
      y,
      w: Math.max(p.icon.x + p.icon.w, p.words.x + p.words.w) - x,
      h: Math.max(p.icon.y + p.icon.h, p.words.y + p.words.h) - y,
    };
  };
  const gapOf = (p: Awaited<ReturnType<typeof parts>>) =>
    (p.words?.y ?? 0) - ((p.icon?.y ?? 0) + (p.icon?.h ?? 0));
  check(
    'in a node made tall, the icon and the label stay together in the middle, the icon just above the label',
    near(centre(block(tall)).x, centre(tall.box).x) &&
      near(centre(block(tall)).y, centre(tall.box).y, 4) &&
      gapOf(tall) > 0 &&
      gapOf(tall) < 16,
    JSON.stringify({ ...tall, gap: gapOf(tall) })
  );
  await page.select('cart');
  await click(
    await centreOf(`${INSPECTOR} [data-field=align] [data-value=left]`)
  );
  await click(
    await centreOf(`${INSPECTOR} [data-field=valign] [data-value=top]`)
  );
  await settled(
    `${STORE}.getState().doc.nodes.find(n => n.id === 'cart')?.style?.valign === 'top'`
  );
  const corner = await parts('cart');
  check(
    'aligned left and to the top, the block of both goes to that corner, still together',
    block(corner).x - corner.box.x < 14 &&
      block(corner).y - corner.box.y < 14 &&
      near(corner.icon?.x ?? 0, corner.words?.x ?? -99, 6) &&
      gapOf(corner) > 0 &&
      gapOf(corner) < 16,
    JSON.stringify(corner)
  );
  await click(
    await centreOf(`${INSPECTOR} [data-field=align] [data-value=right]`)
  );
  await click(
    await centreOf(`${INSPECTOR} [data-field=valign] [data-value=bottom]`)
  );
  await settled(
    `${STORE}.getState().doc.nodes.find(n => n.id === 'cart')?.style?.valign === 'bottom'`
  );
  const far = await parts('cart');
  check(
    'and right and to the bottom, to the opposite corner',
    far.box.x + far.box.w - (block(far).x + block(far).w) < 14 &&
      far.box.y + far.box.h - (block(far).y + block(far).h) < 14,
    JSON.stringify(far)
  );

  // The icon's own settings, under the icon field.
  const SETTINGS = `${INSPECTOR} [data-slot=icon-settings]`;
  check(
    'a node with an icon has icon settings under the icon field: a size, a colour and a place',
    (await exists(`${SETTINGS} [data-field=iconSize]`)) &&
      (await exists(`${SETTINGS} [data-field=iconColor]`)) &&
      (await exists(`${SETTINGS} [data-field=iconPlace]`))
  );
  await click(
    await centreOf(`${SETTINGS} [data-field=iconPlace] [data-value=before]`)
  );
  await settled(
    `${STORE}.getState().doc.nodes.find(n => n.id === 'cart')?.style?.iconPlace === 'before'`
  );
  const beside = await parts('cart');
  check(
    'Before the label puts the icon on the same line, before the words',
    !!beside.icon &&
      !!beside.words &&
      beside.icon.x + beside.icon.w < beside.words.x &&
      near(centre(beside.icon).y, centre(beside.words).y, 4),
    JSON.stringify(beside)
  );
  await evaluate(`(() => {
    const field = document.querySelector(${js(`${SETTINGS} input[data-field=iconSize]`)});
    field.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, '44');
    field.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await key(KEYS.Enter);
  await settled(
    `${STORE}.getState().doc.nodes.find(n => n.id === 'cart')?.style?.iconSize === 44`
  );
  const larger = await parts('cart');
  await click(
    await centreOf(
      `${SETTINGS} [data-field=iconColor] [data-slot=colour-trigger]`
    )
  );
  await need(
    `!!document.querySelector('[data-slot=popover-content][data-colour-field=iconColor] [data-colour=rose]')`
  );
  await click(
    await centreOf(
      '[data-slot=popover-content][data-colour-field=iconColor] [data-colour=rose]'
    )
  );
  const coloured2 = await settled(
    `${STORE}.getState().doc.nodes.find(n => n.id === 'cart')?.style?.iconColor === 'rose'`
  );
  await key(KEYS.Escape);
  await Bun.sleep(200);
  const rose = await paints('cart');
  check(
    'the size and the colour set there are the icon drawn',
    (larger.icon?.w ?? 0) > (beside.icon?.w ?? 99) * 1.4 &&
      coloured2 &&
      rose.length > 0 &&
      rose.every(p => /rose/.test(p)),
    JSON.stringify({ was: beside.icon, icon: larger.icon, rose })
  );
  // A custom icon that keeps its colours has the switch there and no
  // colour to choose.
  await open();
  await chooseSet('Custom');
  await give(MARK);
  await usable();
  await click(await centreOf(USE));
  await close();
  const switchThere = await until(
    `!!document.querySelector(${js(`${SETTINGS} [data-slot=icon-keep-colours]`)})`,
    3000
  );
  const colourBefore = await exists(`${SETTINGS} [data-field=iconColor]`);
  await click(await centreOf(`${SETTINGS} [data-slot=icon-keep-colours]`));
  const keptNow = await settled(
    `(${STORE}.getState().doc.icons ?? [])[0]?.colors === 'keep'`
  );
  check(
    'a custom icon has Keep its own colours beside its settings, and while it keeps them there is no icon colour to choose',
    switchThere &&
      colourBefore &&
      keptNow &&
      !(await exists(`${SETTINGS} [data-field=iconColor]`)),
    JSON.stringify({ switchThere, colourBefore, keptNow })
  );

  // Only what the selected shape draws is offered.
  console.log('\n-- what a shape draws');
  await evaluate(
    `${STORE}.apply([{ op: 'add', node: { id: 'words', shape: 'text', label: 'asd', x: 40, y: 420 } }])`
  );
  await settled(`!!${SESSION}.getGeometry().nodes.find(n => n.id === 'words')`);
  await page.select('words');
  const offered = (): Promise<Record<string, boolean>> =>
    evaluate(
      `Object.fromEntries(['icon', 'color', 'fill', 'textColor', 'strokeWidth', 'radius', 'align', 'fontSize'].map(f => [f, !!document.querySelector(${js(INSPECTOR)} + ' [data-field=' + f + ']')]))`
    );
  const forWords = await offered();
  await page.select('checkout');
  const forBox = await offered();
  check(
    'a text element is offered its text settings and no icon, outline, fill, line weight or corner, which a box is',
    !forWords.icon &&
      !forWords.color &&
      !forWords.fill &&
      !forWords.strokeWidth &&
      !forWords.radius &&
      forWords.textColor === true &&
      forWords.align === true &&
      forWords.fontSize === true &&
      forBox.icon === true &&
      forBox.color === true &&
      forBox.fill === true &&
      forBox.strokeWidth === true &&
      forBox.radius === true,
    JSON.stringify({ forWords, forBox })
  );
  await page.select('paid');
  const forDiamond = await offered();
  check(
    'a diamond is offered an icon and no corner radius',
    forDiamond.icon === true && !forDiamond.radius,
    JSON.stringify(forDiamond)
  );

  // A text element given a size keeps it, and its words are placed in it.
  console.log('\n-- a text element given a size');
  await page.select('words');
  await evaluate(
    `${SESSION}.perform({ type: 'command', name: 'resize', args: { id: 'words', box: { x: 40, y: 420, w: 240, h: 160 } } })`
  );
  await settled(
    `(${SESSION}.getGeometry().nodes.find(n => n.id === 'words')?.h ?? 0) === 160`
  );
  const sized = await parts('words');
  await click(
    await centreOf(`${INSPECTOR} [data-field=align] [data-value=center]`)
  );
  await click(
    await centreOf(`${INSPECTOR} [data-field=valign] [data-value=middle]`)
  );
  await settled(
    `${STORE}.getState().doc.nodes.find(n => n.id === 'words')?.style?.valign === 'middle'`
  );
  const centred = await parts('words');
  const shownAs = await evaluate<string[]>(
    `[...document.querySelectorAll(${js(`${INSPECTOR} [data-field=align] [data-state=on], ${INSPECTOR} [data-field=valign] [data-state=on]`)})].map(e => e.dataset.value)`
  );
  check(
    'the alignment shown for it is the one it is drawn with: centre and middle once chosen',
    shownAs.join() === 'center,middle',
    shownAs.join()
  );
  check(
    'made taller, a text element is drawn at that height with its words at the top, where they start',
    sized.box.h === 160 &&
      sized.box.w === 240 &&
      !!sized.words &&
      sized.words.y - sized.box.y < 14,
    JSON.stringify(sized)
  );
  check(
    'choosing centre and middle keeps its size and puts its words in the middle of it',
    centred.box.h === 160 &&
      centred.box.w === 240 &&
      (await evaluate<number>(
        `${STORE}.getState().doc.nodes.find(n => n.id === 'words').h`
      )) === 160 &&
      !!centred.words &&
      near(centre(centred.words).x, centre(centred.box).x, 3) &&
      near(centre(centred.words).y, centre(centred.box).y, 4),
    JSON.stringify(centred)
  );
  await click(
    await centreOf(`${INSPECTOR} [data-field=valign] [data-value=bottom]`)
  );
  await settled(
    `${STORE}.getState().doc.nodes.find(n => n.id === 'words')?.style?.valign === 'bottom'`
  );
  const low = await parts('words');
  check(
    'and bottom puts them at the bottom, the size still kept',
    low.box.h === 160 &&
      !!low.words &&
      low.box.y + low.box.h - (low.words.y + low.words.h) < 14,
    JSON.stringify(low)
  );
  check(
    'no console errors or warnings with icon settings and text elements',
    browser.errors.length === 0,
    browser.errors.slice(0, 3).join(' | ')
  );

  // Dark, and right to left.
  console.log('\n-- dark and Arabic');
  check('the editor page loads dark', await page.load('?theme=dark'));
  await page.select('cart');
  await open();
  const dark = (await axeViolations(browser)).map(describeViolation);
  check(
    'axe finds nothing with the picker open in the dark mode',
    dark.length === 0,
    dark.slice(0, 3).join(' | ')
  );
  await close();
  check('the editor page loads in Arabic', await page.load('?lang=ar'));
  await page.select('cart');
  await open();
  await evaluate(`document.querySelector(${js(GRID)}).focus()`);
  await key(KEYS.ArrowLeft);
  const mirrored = await evaluate<{
    active: string;
    second: string;
    leftOf: boolean;
  }>(
    `(() => {
      const g = document.querySelector(${js(GRID)});
      const all = [...document.querySelectorAll(${js(OPTION)})];
      const a = all[0].getBoundingClientRect(), b = all[1].getBoundingClientRect();
      return { active: document.getElementById(g.getAttribute('aria-activedescendant'))?.dataset.icon ?? '', second: all[1].dataset.icon, leftOf: b.left < a.left };
    })()`
  );
  const arabic = (await axeViolations(browser)).map(describeViolation);
  check(
    'in Arabic the grid runs from the right, Left moves on to the next icon, and axe finds nothing',
    mirrored.leftOf &&
      mirrored.active === mirrored.second &&
      arabic.length === 0,
    JSON.stringify({ ...mirrored, arabic: arabic.slice(0, 2) })
  );
  await close();
  check(
    'no console errors or warnings in the dark mode and in Arabic',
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
  rmSync(files, { recursive: true, force: true });
}

console.log(`\n${checks.summary()}`);
process.exit(checks.failures() > 0 ? 1 : 0);
