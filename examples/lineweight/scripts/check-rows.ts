// Builds the gallery, serves it, and holds the rows of a table and a class
// box on the canvas of the complete editor: a click on a row of the
// selected table selects it, drawn as a band over the row's words and
// shown as the current line of the inspector's Rows section; the arrows
// go to the next row, Alt with an arrow moves it (its words drawn in the
// new order), Enter adds a row after it, Delete removes it and leaves the
// table, and Escape goes back to the table alone. A row chosen in the
// Rows section is drawn on the canvas. In a class, Alt+Enter goes into
// the first row and the arrows cross into the next compartment. Each row
// is said in the status region, in English and Arabic, and axe finds
// nothing with a row selected. Pictures go to --pictures.
//
//   bun scripts/check-rows.ts                      (from examples/lineweight)
//   bun scripts/check-rows.ts --pictures /some/folder
//   bun scripts/check-rows.ts --engine webkit

import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { axeViolations, describeViolation } from '@drawsmith/checks/axe';
import {
  ALT,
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
  js,
  KEYS,
  KNOWN_IN_WEBKIT,
  press,
} from '@drawsmith/checks/page-checks';
import type { DiagramDoc } from '@drawsmith/core';
import { DEFAULT_LABELS, type Labels } from '@drawsmith/react/edit';
import { EDITOR_AR } from '@drawsmith/registry/src/components/editor/engine-labels-ar.ts';
import { editorPage, NODES, SESSION, STORE } from './editor-page.ts';

const HERE = join(import.meta.dir, '..');
const WIDTH = 1440;
const HEIGHT = 900;
const DELETE: Key = { key: 'Delete', code: 'Delete', keyCode: 46 };

const ENGINE = engineArgument();
const absent = await missing(ENGINE);
if (absent) {
  console.log(`${absent}: rows check SKIPPED`);
  process.exit(0);
}

const pictures =
  argument('pictures') ?? mkdtempSync(join(tmpdir(), 'lineweight-rows-'));
mkdirSync(pictures, { recursive: true });

const DIST = buildExample(HERE);
const server = serveFolder(DIST);
const browser: Driver = await openBrowser(ENGINE, {
  width: WIDTH,
  height: HEIGHT,
});
const stopWatchdog = startWatchdog('lineweight rows check', async () => {
  await browser.close();
  server.stop();
});
const checks = createChecks(ENGINE, KNOWN_IN_WEBKIT);
const { check } = checks;
console.log(`${ENGINE_NAME[ENGINE]}: ${browser.version}`);

const page = editorPage(browser, server.origin);
const { evaluate, need } = page;
const key = async (k: Key, modifiers = 0) => {
  await press(browser, k, modifiers);
  await Bun.sleep(150);
};

const TABLE: DiagramDoc = {
  version: 1,
  kind: 'er',
  nodes: [
    {
      id: 'orders',
      label: 'Orders',
      x: 80,
      y: 80,
      compartments: [['PK\tid\tbigint', '\temail\ttext', '\tnote\tvarchar']],
    },
  ],
  edges: [],
};

const CLASS: DiagramDoc = {
  version: 1,
  kind: 'class',
  nodes: [
    {
      id: 'User',
      label: 'User',
      x: 80,
      y: 80,
      compartments: [['-name: String', '+age: int'], ['+login(): void']],
    },
  ],
  edges: [],
};

const SECTION = '[data-slot=inspector] [data-section=rows]';
const BAND = '[data-drawsmith-overlay=selectedRow].drawsmith-selected-row';

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where the words `text` of node `id` are drawn on screen. */
const wordsAt = (id: string, text: string): Promise<Box | null> =>
  evaluate<Box | null>(`(() => {
    const item = document.querySelector(${js(`${NODES}[data-drawsmith-id="${id}"]`)});
    const t = [...(item?.querySelectorAll('text') ?? [])].find(e => e.textContent === ${js(text)});
    if (!t) return null;
    const r = t.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  })()`);

/** The band drawn over the selected row, on screen, or null. */
const bandDrawn = (): Promise<Box | null> =>
  evaluate<Box | null>(`(() => {
    const e = document.querySelector(${js(BAND)});
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  })()`);

/** The selected row's band as the session places it (`rowBoxes`), on
 *  screen. */
const bandPlaced = (): Promise<Box | null> =>
  evaluate<Box | null>(`(() => {
    const s = ${SESSION};
    const b = s.getOverlay().row?.box;
    if (!b) return null;
    const a = s.viewport.toClient(b.x, b.y);
    const c = s.viewport.toClient(b.x + b.w, b.y + b.h);
    return { x: a.x, y: a.y, w: c.x - a.x, h: c.y - a.y };
  })()`);

const near = (a: Box | null, b: Box | null): boolean =>
  !!a &&
  !!b &&
  Math.abs(a.x - b.x) < 1.5 &&
  Math.abs(a.y - b.y) < 1.5 &&
  Math.abs(a.w - b.w) < 1.5 &&
  Math.abs(a.h - b.h) < 1.5;

/** Whether the band holds the words in its height. */
const holds = (band: Box | null, words: Box | null): boolean =>
  !!band &&
  !!words &&
  words.y + words.h / 2 > band.y &&
  words.y + words.h / 2 < band.y + band.h;

const rowNow = () =>
  evaluate<{ compartment: number; row: number } | null>(
    `${STORE}.getState().row`
  );
const rowsNow = (id = 0) =>
  evaluate<string[]>(`${STORE}.getState().doc.nodes[0].compartments[${id}]`);
const said = () => evaluate<string>(`${SESSION}.getAnnouncement()`);
const current = () =>
  evaluate<string | null>(
    `document.querySelector(${js(`${SECTION} li[data-current]`)})?.getAttribute('data-row') ?? null`
  );

async function picture(name: string): Promise<void> {
  writeFileSync(join(pictures, `${name}.png`), await browser.screenshot());
}

try {
  for (const state of [
    { name: 'en', query: '?sample=empty', labels: DEFAULT_LABELS as Labels },
    { name: 'ar', query: '?sample=empty&lang=ar', labels: EDITOR_AR },
  ] as const) {
    const tag = `rows on the canvas (${state.name})`;
    console.log(`\n-- ${tag}`);
    if (!(await page.load(state.query, 0)))
      throw new Error('the editor did not load');
    await evaluate(`${STORE}.load(${js(TABLE)})`);
    await need(`(${SESSION}?.getGeometry()?.nodes.length ?? 0) === 1`);
    await Bun.sleep(300);

    // A first click selects the table, a second on a row the row.
    const email = await wordsAt('orders', 'email');
    if (!email) throw new Error('the words of the second row are not drawn');
    const onEmail = { x: email.x + email.w / 2, y: email.y + email.h / 2 };
    await page.click(onEmail);
    const first = await rowNow();
    await page.click(onEmail);
    const chosen = await rowNow();
    const band = await bandDrawn();
    check(
      `${tag}: a click selects the table, a second click on a row the row`,
      first === null && chosen?.compartment === 0 && chosen.row === 1,
      `${JSON.stringify(first)} ${JSON.stringify(chosen)}`
    );
    check(
      `${tag}: the band is drawn where the row is placed, over its words`,
      near(band, await bandPlaced()) &&
        holds(band, await wordsAt('orders', 'email')) &&
        !holds(band, await wordsAt('orders', 'note')),
      `${JSON.stringify(band)} ${JSON.stringify(await bandPlaced())}`
    );
    check(
      `${tag}: the Rows section shows the same row as current`,
      (await current()) === '1',
      String(await current())
    );
    check(
      `${tag}: the row is said`,
      (await said()) === state.labels.rowSelected(2, 3, 'email text'),
      await said()
    );
    const violations = (await axeViolations(browser)).map(describeViolation);
    check(
      `${tag}: axe finds no violations with a row selected`,
      violations.length === 0,
      violations.join('; ')
    );
    await picture(`rows-canvas-${state.name}`);

    await key(KEYS.ArrowDown);
    check(
      `${tag}: ArrowDown goes to the next row, on the canvas and in the Rows section`,
      (await rowNow())?.row === 2 &&
        (await current()) === '2' &&
        holds(await bandDrawn(), await wordsAt('orders', 'note')),
      `${JSON.stringify(await rowNow())} ${await current()}`
    );

    await key(KEYS.ArrowUp, ALT);
    await Bun.sleep(200);
    const moved = await rowsNow();
    const noteAt = await wordsAt('orders', 'note');
    const emailAt = await wordsAt('orders', 'email');
    check(
      `${tag}: Alt+ArrowUp moves the row up, drawn above the one it passed, still selected`,
      moved[1] === '\tnote\tvarchar' &&
        moved[2] === '\temail\ttext' &&
        !!noteAt &&
        !!emailAt &&
        noteAt.y < emailAt.y &&
        (await rowNow())?.row === 1 &&
        holds(await bandDrawn(), noteAt),
      `${JSON.stringify(moved)} ${noteAt?.y} ${emailAt?.y}`
    );

    await key(KEYS.Enter);
    await Bun.sleep(200);
    check(
      `${tag}: Enter adds a row after it and selects the new row, with no text field`,
      (await rowsNow()).length === 4 &&
        (await rowNow())?.row === 2 &&
        (await evaluate<boolean>(`${SESSION}.getOverlay().field === null`)),
      `${JSON.stringify(await rowsNow())} ${JSON.stringify(await rowNow())}`
    );

    await key(DELETE);
    await Bun.sleep(200);
    check(
      `${tag}: Delete removes the row and leaves the table selected`,
      (await rowsNow()).length === 3 &&
        (await evaluate<string>(`${STORE}.getState().selection.join()`)) ===
          'orders' &&
        (await rowNow()) !== null,
      `${JSON.stringify(await rowsNow())}`
    );

    await key(KEYS.Escape);
    check(
      `${tag}: Escape goes back to the table alone, the band gone`,
      (await rowNow()) === null &&
        (await bandDrawn()) === null &&
        (await evaluate<string>(`${STORE}.getState().selection.join()`)) ===
          'orders',
      String(await bandDrawn())
    );

    // From the Rows section to the canvas: a field of a row focused makes
    // it the selected row.
    await page.select('orders');
    await evaluate(
      `document.querySelector(${js(`${SECTION} [data-cell="0:2:1"]`)}).focus()`
    );
    await Bun.sleep(200);
    check(
      `${tag}: a row chosen in the Rows section is drawn on the canvas`,
      (await rowNow())?.row === 2 &&
        holds(await bandDrawn(), await wordsAt('orders', 'email')),
      JSON.stringify(await rowNow())
    );

    // A class: into its first row by key, and across its compartments.
    await evaluate(`${STORE}.load(${js(CLASS)})`);
    await need(`(${SESSION}?.getGeometry()?.nodes.length ?? 0) === 1`);
    await Bun.sleep(300);
    await page.click(await page.nodeCentre('User'));
    await key(KEYS.Enter, ALT);
    const entered = await rowNow();
    await key(KEYS.ArrowDown);
    await key(KEYS.ArrowDown);
    const crossed = await rowNow();
    check(
      `${tag}: Alt+Enter goes into a class's first row, and the arrows cross into its methods`,
      entered?.compartment === 0 &&
        entered.row === 0 &&
        crossed?.compartment === 1 &&
        crossed.row === 0 &&
        holds(await bandDrawn(), await wordsAt('User', '+login(): void')),
      `${JSON.stringify(entered)} ${JSON.stringify(crossed)}`
    );
    check(
      `${tag}: the method row is said as the third of three`,
      (await said()) === state.labels.rowSelected(3, 3, '+login(): void'),
      await said()
    );
    await key(KEYS.Enter, ALT | SHIFT);
    check(
      `${tag}: Alt+Shift+Enter goes back to the class`,
      (await rowNow()) === null
    );
    await picture(`rows-class-${state.name}`);

    check(
      `${tag}: no console errors or warnings`,
      browser.errors.length === 0,
      browser.errors.slice(0, 3).join(' | ')
    );
  }
} catch (error) {
  checks.fail();
  console.log(`FAIL the check stopped: ${String(error)}`);
} finally {
  stopWatchdog();
  await browser.close();
  server.stop();
}

console.log(`\n${checks.summary()}`);
console.log(`pictures: ${pictures}`);
process.exit(checks.failures() > 0 ? 1 : 0);
