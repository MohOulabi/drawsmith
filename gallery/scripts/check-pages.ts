// Builds the gallery, serves it, and uses the pages of the complete editor
// on its editor page (`?pages`, a file of three pages that link to each
// other): a tab pressed shows its page, each page keeps its own undo and
// camera, a page is added, renamed in place, duplicated, moved by keys and
// by a drag, deleted and brought back by the line it leaves, a page link
// is followed from the inspector and by a press in a read-only editor, a
// copy on one page is pasted on another through the canvas's own
// clipboard events with a clipboard of the page's own (never the
// system's), a three page draw.io file is opened through the import
// dialog and written again with its three pages, the last page cannot be
// deleted, and twenty pages scroll along the strip at a phone's width.
// The strip is checked with axe in both languages and both modes.
// Pictures go to --pictures.
//
//   bun scripts/check-pages.ts                        (from gallery)
//   bun scripts/check-pages.ts --engine webkit
//   bun scripts/check-pages.ts --pictures /some/folder

import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { axeViolations, describeViolation } from '@drawsmith/checks/axe';
import {
  ALT,
  CTRL,
  type Driver,
  ENGINE_NAME,
  engineArgument,
  type Key,
  META,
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
import { editorPage, SESSION, STORE } from './editor-page.ts';

const HERE = join(import.meta.dir, '..');

const ENGINE = engineArgument();
const absent = await missing(ENGINE);
if (absent) {
  console.log(`${absent}: pages check SKIPPED`);
  process.exit(0);
}

const pictures =
  argument('pictures') ?? mkdtempSync(join(tmpdir(), 'lineweight-pages-'));
mkdirSync(pictures, { recursive: true });

/** A draw.io file of three pages that link to each other. */
const DRAWIO = readFileSync(
  join(HERE, '../packages/core/src/drawio/fixtures/page-links.drawio'),
  'utf8'
);

const DIST = buildExample(HERE);
const server = serveFolder(DIST);
const browser: Driver = await openBrowser(ENGINE, { width: 1440, height: 900 });
const stopWatchdog = startWatchdog('lineweight pages check', async () => {
  await browser.close();
  server.stop();
});
const checks = createChecks(ENGINE, KNOWN_IN_WEBKIT);
const { check } = checks;
console.log(`${ENGINE_NAME[ENGINE]}: ${browser.version}`);

const page = editorPage(browser, server.origin);
const { evaluate, need } = page;

const MOD = process.platform === 'darwin' ? META : CTRL;
const F2: Key = { key: 'F2', code: 'F2', keyCode: 113 };
const DELETE: Key = { key: 'Delete', code: 'Delete', keyCode: 46 };
const Z: Key = { key: 'z', code: 'KeyZ', keyCode: 90 };
const A: Key = { key: 'a', code: 'KeyA', keyCode: 65 };
const HOME: Key = { key: 'Home', code: 'Home', keyCode: 36 };

const TAB = '[data-slot=page-tab]';
const ACTIVE = `${TAB}[data-state=active]`;
const DIALOG = '[data-slot=dialog-content]';

interface Tab {
  id: string;
  name: string;
  active: boolean;
  stop: boolean;
}

const tabs = (): Promise<Tab[]> =>
  evaluate<Tab[]>(
    `[...document.querySelectorAll(${js(TAB)})].map(t => ({ id: t.dataset.page, name: t.textContent, active: t.getAttribute('aria-selected') === 'true', stop: t.tabIndex === 0 }))`
  );
const tabNames = async () =>
  (await tabs()).map(t => t.name.replace(/\d+ of \d+|[٠-٩]+ من [٠-٩]+/, ''));
const nodeIds = () =>
  evaluate<string[]>(`${STORE}.getState().doc.nodes.map(n => n.id)`);
const shows = (id: string) =>
  `${STORE}.getState().doc.nodes.some(n => n.id === ${js(id)}) && (${SESSION}?.getGeometry()?.nodes.some(n => n.id === ${js(id)}) ?? false)`;
const reportedFile = () =>
  evaluate<{
    pages: { id: string; name?: string; doc: { nodes: { id: string }[] } }[];
  } | null>('window.lineweightPages.file()');
const reportedCount = () =>
  evaluate<number>('window.lineweightPages.reported()');

/** Presses the tab of a page. */
async function showPage(id: string, waitFor: string): Promise<void> {
  await page.click(await page.centreOf(`${TAB}[data-page="${id}"]`));
  await need(shows(waitFor));
  await Bun.sleep(150);
}

/** Puts the keys on the canvas. */
async function focusCanvas(): Promise<void> {
  await evaluate(`${SESSION}.focus()`);
  await Bun.sleep(50);
}

/** Puts the keys on a page's tab. */
async function focusTab(id: string): Promise<void> {
  await evaluate(
    `document.querySelector(${js(`${TAB}[data-page="${id}"]`)}).focus()`
  );
  await Bun.sleep(50);
}

/** A drag from one point to another, in steps. */
async function drag(
  from: { x: number; y: number },
  to: { x: number; y: number }
): Promise<void> {
  await browser.mouse('move', from);
  await browser.mouse('down', from, { clickCount: 1 });
  for (let i = 1; i <= 10; i++)
    await browser.mouse('move', {
      x: from.x + ((to.x - from.x) * i) / 10,
      y: from.y + ((to.y - from.y) * i) / 10,
    });
  await browser.mouse('up', to, { clickCount: 1 });
  await Bun.sleep(150);
}

/** Axe over the strip and the line a deleted page leaves. */
async function stripAxe(): Promise<string> {
  const found = await axeViolations(
    page,
    "document.querySelector('[data-slot=page-strip]')"
  );
  return found.map(describeViolation).join('; ');
}

async function picture(name: string): Promise<void> {
  writeFileSync(join(pictures, `${name}.png`), await browser.screenshot());
}

try {
  // The file of three pages.
  await need(`true`);
  if (!(await page.load('?pages', 3))) throw new Error('the page did not load');
  check(
    'the strip shows the three pages, the first shown and the only tab stop',
    (await tabNames()).join() === 'Overview,Checkout,Payments' &&
      (await tabs())
        .filter(t => t.active)
        .map(t => t.id)
        .join() === 'overview' &&
      (await tabs()).filter(t => t.stop).length === 1,
    JSON.stringify(await tabs())
  );
  check(
    'the tabs are a tablist that controls the canvas',
    await evaluate<boolean>(
      `(() => { const l = document.querySelector('[data-slot=page-tabs]'); const t = document.querySelector(${js(ACTIVE)}); return l.getAttribute('role') === 'tablist' && t.getAttribute('role') === 'tab' && document.getElementById(t.getAttribute('aria-controls'))?.dataset.editorRegion === 'canvas'; })()`
    )
  );
  const axeLight = await stripAxe();
  check('axe finds nothing in the strip', axeLight === '', axeLight);
  await picture('pages-1440');

  // Switching.
  await showPage('checkout', 'cart');
  check(
    'a press on a tab shows its page and says so',
    (await tabs()).find(t => t.active)?.id === 'checkout' &&
      (
        await evaluate<string>(
          "document.querySelector('[data-slot=page-said]').textContent"
        )
      ).includes('Checkout'),
    JSON.stringify((await tabs()).find(t => t.active))
  );

  // Each page keeps its own undo.
  await page.select('cart');
  await focusCanvas();
  await press(browser, DELETE);
  await need(`!${STORE}.getState().doc.nodes.some(n => n.id === 'cart')`);
  await showPage('overview', 'shop');
  const overviewUndo = await evaluate<boolean>(`${STORE}.getState().canUndo`);
  await page.select('shop');
  await focusCanvas();
  await press(browser, DELETE);
  await need(`!${STORE}.getState().doc.nodes.some(n => n.id === 'shop')`);
  await showPage('checkout', 'pay');
  const cartGone = !(await nodeIds()).includes('cart');
  await focusCanvas();
  await press(browser, Z, MOD);
  await need(shows('cart'));
  await showPage('overview', 'checkout');
  const shopStillGone = !(await nodeIds()).includes('shop');
  await focusCanvas();
  await press(browser, Z, MOD);
  await need(shows('shop'));
  check(
    'undo on each page takes back only that page’s own step',
    !overviewUndo && cartGone && shopStillGone,
    `${overviewUndo} ${cartGone} ${shopStillGone}`
  );
  const fileNow = await reportedFile();
  check(
    'the file reported holds each page’s document as it now stands',
    fileNow?.pages
      .find(p => p.id === 'checkout')
      ?.doc.nodes.some(n => n.id === 'cart') === true &&
      fileNow?.pages
        .find(p => p.id === 'overview')
        ?.doc.nodes.some(n => n.id === 'shop') === true
  );

  // A drag is one report, at its end.
  const before = await reportedCount();
  const shopAt = await page.nodeCentre('shop');
  await drag(shopAt, { x: shopAt.x + 30, y: shopAt.y + 120 });
  await Bun.sleep(200);
  const after = await reportedCount();
  check(
    'a drag of many frames reaches onFileChange once, when it ends',
    after - before === 1,
    `${before} then ${after}`
  );
  await focusCanvas();
  await press(browser, Z, MOD);

  // Each page keeps its camera.
  await evaluate(`${SESSION}.viewport.zoomTo(1.7)`);
  await Bun.sleep(200);
  const kept = await evaluate<{ x: number; y: number; zoom: number }>(
    `${SESSION}.viewport.get()`
  );
  await showPage('payments', 'card');
  await showPage('overview', 'shop');
  await Bun.sleep(300);
  const back = await evaluate<{ x: number; y: number; zoom: number }>(
    `${SESSION}.viewport.get()`
  );
  check(
    'a page shown again has the camera it was left with',
    Math.abs(back.zoom - kept.zoom) < 0.01 &&
      Math.abs(back.x - kept.x) < 1 &&
      Math.abs(back.y - kept.y) < 1,
    `${JSON.stringify(kept)} then ${JSON.stringify(back)}`
  );
  await evaluate(`${SESSION}.viewport.fit()`);

  // Adding.
  await page.click(await page.centreOf('[data-action=add-page]'));
  await need(`document.querySelectorAll(${js(TAB)}).length === 4`);
  await need(`${STORE}.getState().doc.nodes.length === 0`);
  const added = await tabs();
  check(
    'Add page puts an empty page after the one shown and shows it',
    added[1]?.active === true && added[1]?.name.startsWith('Page 2'),
    JSON.stringify(added.map(t => t.name))
  );
  const newId = added[1]?.id as string;

  // Renaming in place, by F2, and Escape keeping the old name.
  await focusTab(newId);
  await press(browser, F2);
  await need(
    "document.activeElement?.getAttribute('data-slot') === 'page-name-field'"
  );
  await press(browser, A, MOD);
  await browser.insertText('Notes');
  await press(browser, KEYS.Enter);
  await need(
    `(${js(ACTIVE)} && document.querySelector(${js(ACTIVE)}).textContent.startsWith('Notes'))`
  );
  const focusAfter = await evaluate<string>(
    'document.activeElement?.dataset.page ?? ""'
  );
  await press(browser, F2);
  await need(
    "document.activeElement?.getAttribute('data-slot') === 'page-name-field'"
  );
  await browser.insertText('Nothing');
  await press(browser, KEYS.Escape);
  await Bun.sleep(150);
  check(
    'F2 renames a page in place, Enter keeps the name and Escape the old one',
    (await tabs())[1]?.name.startsWith('Notes') === true &&
      focusAfter === newId &&
      (await reportedFile())?.pages[1]?.name === 'Notes',
    `${JSON.stringify((await tabs())[1])} ${focusAfter}`
  );

  // Renaming from the menu.
  await page.click(await page.centreOf('[data-action=page-menu]'));
  await need("!!document.querySelector('[data-menu=page]')");
  await page.click(await page.centreOf('[data-action=rename-page]'));
  await need(
    "document.activeElement?.getAttribute('data-slot') === 'page-name-field'"
  );
  await press(browser, A, MOD);
  await browser.insertText('Notes A');
  await press(browser, KEYS.Enter);
  check(
    'the menu’s Rename opens the same field',
    await page.until(
      `document.querySelector(${js(ACTIVE)}).textContent.startsWith('Notes A')`,
      3000
    )
  );

  // Duplicating.
  await page.click(await page.centreOf('[data-action=page-menu]'));
  await need("!!document.querySelector('[data-menu=page]')");
  await page.click(await page.centreOf('[data-action=duplicate-page]'));
  await need(`document.querySelectorAll(${js(TAB)}).length === 5`);
  const duplicated = await tabs();
  check(
    'Duplicate puts a copy right after the page and shows it',
    duplicated[2]?.active === true &&
      duplicated[2]?.name.startsWith('Notes A') === true &&
      duplicated[2]?.id !== newId,
    JSON.stringify(duplicated.map(t => t.name))
  );
  const copyId = duplicated[2]?.id as string;

  // Moving by keys, then by a drag.
  await focusTab(copyId);
  await press(browser, KEYS.ArrowRight, ALT | SHIFT);
  await Bun.sleep(150);
  const moved = await tabs();
  check(
    'Alt with Shift and an arrow moves the page and keeps the keys on it',
    moved[3]?.id === copyId &&
      (await evaluate<string>('document.activeElement?.dataset.page ?? ""')) ===
        copyId,
    JSON.stringify(moved.map(t => t.id))
  );
  await press(browser, KEYS.ArrowLeft);
  await press(browser, HOME);
  check(
    'the arrows and Home move the keys along the tabs without showing a page',
    (await evaluate<string>('document.activeElement?.dataset.page ?? ""')) ===
      'overview' && (await tabs()).find(t => t.active)?.id === copyId
  );
  const first = await page.centreOf(`${TAB}[data-page="overview"]`);
  const last = await page.centreOf(
    `${TAB}[data-page="${(await tabs()).at(-1)?.id}"]`
  );
  await drag(first, { x: last.x + 30, y: last.y });
  const dragged = await tabs();
  check(
    'a tab dragged along the strip lands where it is let go',
    dragged.at(-1)?.id === 'overview' && dragged.length === 5,
    JSON.stringify(dragged.map(t => t.id))
  );

  // Deleting, and Undo on the line it leaves.
  const checkoutAt = (await tabs()).findIndex(t => t.id === 'checkout');
  await showPage('checkout', 'cart');
  const redoBefore = await evaluate<boolean>(`${STORE}.getState().canRedo`);
  await focusTab('checkout');
  await press(browser, DELETE);
  await need(`document.querySelectorAll(${js(TAB)}).length === 4`);
  await need("!!document.querySelector('[data-slot=page-deleted]')");
  const line = await evaluate<string>(
    "document.querySelector('[data-slot=page-deleted]').textContent"
  );
  const axeDeleted = await stripAxe();
  await picture('pages-deleted');
  await page.click(await page.centreOf('[data-action=undo-delete-page]'));
  await need(`document.querySelectorAll(${js(TAB)}).length === 5`);
  await need(shows('cart'));
  const restored = await tabs();
  check(
    'Delete takes a page out and leaves a line with Undo that names it',
    line.includes('Deleted Checkout') && axeDeleted === '',
    `${line} ${axeDeleted}`
  );
  check(
    'Undo brings the page back in its place with its own history',
    restored[checkoutAt]?.id === 'checkout' &&
      restored[checkoutAt]?.active === true &&
      redoBefore &&
      (await evaluate<boolean>(`${STORE}.getState().canRedo`)) &&
      !(await page.exists('[data-slot=page-deleted]')),
    JSON.stringify(restored.map(t => t.id))
  );

  // A page link followed from the inspector, to an element there.
  await showPage('overview', 'payments');
  await page.select('payments');
  await need("!!document.querySelector('[data-action=go-to-page]')");
  const offered = await evaluate<boolean>(
    "!!document.querySelector('[data-field=link-page]')"
  );
  await page.click(await page.centreOf('[data-action=go-to-page]'));
  await need(shows('card'));
  await Bun.sleep(400);
  const centre = await evaluate<{ x: number; y: number }>(
    "(() => { const r = document.querySelector('[data-editor-region=canvas]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()"
  );
  const card = await page.nodeCentre('card');
  check(
    'a page link with an element shows the page, selects it and centres it',
    offered &&
      (await tabs()).find(t => t.active)?.id === 'payments' &&
      (await evaluate<string>(`${STORE}.getState().selection.join()`)) ===
        'card' &&
      Math.abs(card.x - centre.x) < 24 &&
      Math.abs(card.y - centre.y) < 24,
    `${JSON.stringify(card)} ${JSON.stringify(centre)}`
  );

  // A copy on one page pasted on another, through the canvas's own
  // clipboard events, with a clipboard of the page's own.
  await page.select('card');
  await focusCanvas();
  await evaluate(`(() => {
    window.pagesClip = new DataTransfer();
    const e = new Event('copy', { bubbles: true, cancelable: true });
    Object.defineProperty(e, 'clipboardData', { value: window.pagesClip });
    document.activeElement.dispatchEvent(e);
    return true;
  })()`);
  const copied = await evaluate<string>(
    "window.pagesClip.getData('text/plain')"
  );
  await showPage('overview', 'shop');
  await focusCanvas();
  const count = (await nodeIds()).length;
  await evaluate(`(() => {
    const e = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(e, 'clipboardData', { value: window.pagesClip });
    document.activeElement.dispatchEvent(e);
    return true;
  })()`);
  await need(`${STORE}.getState().doc.nodes.length === ${count + 1}`);
  check(
    'a copy on one page pastes on another through the canvas’s clipboard',
    copied.includes('card') &&
      (await evaluate<boolean>(
        `${STORE}.getState().doc.nodes.some(n => n.label === 'Card check')`
      )),
    copied.slice(0, 80)
  );

  // The last page cannot go.
  const ids = (await tabs()).map(t => t.id);
  for (const id of ids.slice(1)) {
    await focusTab(id);
    await press(browser, DELETE);
  }
  await need(`document.querySelectorAll(${js(TAB)}).length === 1`);
  await focusTab(ids[0] as string);
  await press(browser, DELETE);
  await Bun.sleep(150);
  await page.click(await page.centreOf('[data-action=page-menu]'));
  await need("!!document.querySelector('[data-menu=page]')");
  check(
    'the last page cannot be deleted, and its menu row says why',
    (await tabs()).length === 1 &&
      (await evaluate<boolean>(
        "document.querySelector('[data-action=delete-page]').hasAttribute('data-disabled')"
      )),
    String((await tabs()).length)
  );
  await press(browser, KEYS.Escape);

  // A draw.io file of three pages, opened whole and written again.
  await page.click(await page.centreOf('[data-action=import]'));
  await need(`!!document.querySelector(${js(DIALOG)})`);
  await evaluate(`(() => {
    const t = document.querySelector('[data-slot=import-text]');
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    set.call(t, ${js(DRAWIO)});
    t.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`);
  await need("!!document.querySelector('[data-action=import-open-pages]')");
  const summary = await evaluate<string>(
    "document.querySelector('[data-slot=import-summary]')?.textContent ?? ''"
  );
  await page.click(await page.centreOf('[data-action=import-open-pages]'));
  await need(
    `!document.querySelector(${js(DIALOG)}) && document.querySelectorAll(${js(TAB)}).length === 3`
  );
  await Bun.sleep(300);
  const opened = await reportedFile();
  check(
    'a draw.io file of three pages opens as three pages, its links kept',
    summary.includes('3 pages') &&
      opened?.pages.length === 3 &&
      JSON.stringify(opened).includes('#page='),
    `${summary} ${opened?.pages.length}`
  );
  await page.click(await page.centreOf('[data-action=export]'));
  await need(`!!document.querySelector(${js(DIALOG)})`);
  await page.click(await page.centreOf('[data-format=drawio]'));
  await need(
    "(document.querySelector('[data-slot=export-text]')?.value ?? '').includes('<mxfile')"
  );
  const pagesRow = await page.exists('[data-option=pages]');
  const everyText = await evaluate<string>(
    "document.querySelector('[data-slot=export-text]').value"
  );
  await page.click(await page.centreOf('[data-pages=this]'));
  await need(
    "(document.querySelector('[data-slot=export-text]')?.value.match(/<diagram /g) ?? []).length === 1"
  );
  await page.click(await page.centreOf('[data-format=json]'));
  await page.click(await page.centreOf('[data-pages=every]'));
  await need(
    "(document.querySelector('[data-slot=export-text]')?.value ?? '').includes('\"pages\"')"
  );
  const json = JSON.parse(
    await evaluate<string>(
      "document.querySelector('[data-slot=export-text]').value"
    )
  ) as { pages?: unknown[] };
  check(
    'the export dialog writes every page, or the page shown, as asked',
    pagesRow &&
      (everyText.match(/<diagram /g) ?? []).length === 3 &&
      json.pages?.length === 3,
    `${(everyText.match(/<diagram /g) ?? []).length} ${json.pages?.length}`
  );
  // A PDF of every page, or of the page shown, caught at its link and
  // never written: its pages counted from the file.
  await evaluate(`(() => {
    window.__pdfs = [];
    const make = URL.createObjectURL.bind(URL);
    const blobs = new Map();
    URL.createObjectURL = b => { const url = make(b); if (b instanceof Blob) blobs.set(url, b); return url; };
    HTMLAnchorElement.prototype.click = function () {
      const b = this.download && blobs.get(this.href);
      if (b && b.type === 'application/pdf') window.__pdfs.push(b);
    };
  })()`);
  const pdfPages = async (): Promise<number> => {
    const before = await evaluate<number>('window.__pdfs.length');
    // The file is made again after a choice: wait for that to start.
    await Bun.sleep(300);
    await need(
      `!document.querySelector(${js(`${DIALOG} [data-action=export-download]`)})?.disabled`
    );
    await page.click(
      await page.centreOf(`${DIALOG} [data-action=export-download]`)
    );
    await need(`window.__pdfs.length > ${before}`);
    return evaluate<number>(
      `window.__pdfs[${before}].arrayBuffer().then(b => (new TextDecoder('latin1').decode(b).match(/\\/Type\\s*\\/Page(?![a-z])/g) ?? []).length)`
    );
  };
  await page.click(await page.centreOf('[data-format=pdf]'));
  await page.click(await page.centreOf('[data-pages=every]'));
  const everyPdf = await pdfPages();
  await page.click(await page.centreOf('[data-pages=this]'));
  const thisPdf = await pdfPages();
  check(
    'the export dialog writes every page as one PDF of three pages, or the page shown as one',
    everyPdf === 3 && thisPdf === 1,
    `${everyPdf} ${thisPdf}`
  );
  await press(browser, KEYS.Escape);

  // A read-only editor follows a link at a press.
  if (!(await page.load('?pages=readonly', 3)))
    throw new Error('the read-only page did not load');
  await page.click(await page.nodeCentre('checkout'));
  await need(shows('cart'));
  check(
    'a press on a node with a page link in a read-only editor shows the page',
    (await tabs()).find(t => t.active)?.id === 'checkout' &&
      !(await page.exists('[data-action=add-page]'))
  );

  // Arabic, right to left, in the dark.
  if (!(await page.load('?pages&lang=ar&theme=dark', 3)))
    throw new Error('the Arabic page did not load');
  await focusTab('overview');
  await press(browser, KEYS.ArrowLeft);
  const arFocus = await evaluate<string>(
    'document.activeElement?.dataset.page ?? ""'
  );
  const firstRight = await evaluate<boolean>(
    `(() => { const t = [...document.querySelectorAll(${js(TAB)})]; return t[0].getBoundingClientRect().left > t[1].getBoundingClientRect().left; })()`
  );
  const axeAr = await stripAxe();
  await picture('pages-ar-dark');
  check(
    'in Arabic the first tab stands at the right and the left arrow goes on',
    (await tabs())[0]?.name.startsWith('نظرة عامة') === true &&
      arFocus === 'checkout' &&
      firstRight &&
      axeAr === '',
    `${(await tabs())[0]?.name} ${arFocus} ${firstRight} ${axeAr}`
  );

  // Twenty pages at a phone's width scroll and never wrap.
  await browser.setScreen({ width: 390, height: 844, scale: 2, mobile: true });
  if (!(await page.load('?pages', 3))) throw new Error('reload failed');
  const threeCanvas = await evaluate<number>(
    "document.querySelector('[data-editor-region=canvas]').getBoundingClientRect().height"
  );
  if (!(await page.load('?pages=twenty', 3)))
    throw new Error('the twenty pages did not load');
  const strip = await evaluate<{
    height: number;
    scroll: number;
    width: number;
    canvas: number;
  }>(`(() => {
    const s = document.querySelector('[data-slot=page-strip]');
    const l = document.querySelector('[data-slot=page-tabs]');
    return { height: s.getBoundingClientRect().height, scroll: l.scrollWidth, width: l.clientWidth, canvas: document.querySelector('[data-editor-region=canvas]').getBoundingClientRect().height };
  })()`);
  await focusTab('page:1');
  await press(browser, KEYS.ArrowLeft);
  const wrapped = await evaluate<string>(
    'document.activeElement?.dataset.page ?? ""'
  );
  await picture('pages-twenty-390');
  check(
    'twenty pages scroll along a strip one tab high, the canvas as tall as with three',
    strip.height <= 40 &&
      strip.scroll > strip.width &&
      Math.abs(strip.canvas - threeCanvas) < 1 &&
      wrapped === 'page:20',
    `${JSON.stringify(strip)} ${threeCanvas} ${wrapped}`
  );
  await browser.setScreen(null);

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

console.log(`pictures in ${pictures}`);
console.log(`\n${checks.summary()}`);
process.exit(checks.failures() > 0 ? 1 : 0);
