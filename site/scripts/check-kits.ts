// The small editor each UI kit example builds, driven the same way in
// Chrome on its page, with what is drawn read back after every step: Tab
// enters the toolbar once and the arrow keys move along it, Add puts a
// stage on the canvas, a right click on a stage opens the menu at the
// pointer with focus on its first row, Escape closes it with focus back on
// the canvas, Rename puts focus in the label field and the field renames
// the stage, a colour changes the stage as drawn, and Undo takes a change
// back. Each kit is one row of `KITS`.
//
// Part of `check-examples.ts`. Run alone after a build:
//   bun scripts/check-kits.ts [--port <n>]      (from site/)

import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  type Driver,
  type Key,
  missing,
  openBrowser,
  SHIFT,
} from '@drawsmith/checks/browser';
import { createChecks } from '@drawsmith/checks/checks';
import { argument } from '@drawsmith/checks/command-line';
import { serveSite } from './serve.ts';

/** Each kit's example, by its name, and the page that shows it. */
export const KITS: readonly { example: string; page: string }[] = [
  { example: 'kit-shadcn', page: '/docs/guides/editor-shadcn' },
  { example: 'kit-ariakit', page: '/docs/guides/editor-ariakit' },
  { example: 'kit-uisdk', page: '/docs/guides/editor-uisdk' },
];

/** The stage the menu and the inspector work on, by its id in the order
 *  flow, and the words it is drawn with. */
const STAGE = 'card';
const STAGE_LABEL = 'Card payment';

const TAB: Key = { key: 'Tab', code: 'Tab', keyCode: 9 };
const RIGHT: Key = { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 };
const ESCAPE: Key = { key: 'Escape', code: 'Escape', keyCode: 27 };
const ENTER: Key = { key: 'Enter', code: 'Enter', keyCode: 13 };

type Check = (name: string, ok: boolean, detail?: string) => void;

async function press(browser: Driver, key: Key, modifiers = 0): Promise<void> {
  await browser.key(
    'down',
    key,
    modifiers,
    key === ENTER ? { text: '\r' } : {}
  );
  await browser.key('up', key, modifiers);
  await Bun.sleep(150);
}

/** Waits up to `ms` for an expression in the page to be true. */
async function until(
  browser: Driver,
  expression: string,
  ms = 5000
): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await browser.evaluate<boolean>(`Boolean(${expression})`)) return true;
    await Bun.sleep(100);
  }
  return false;
}

/** Drives the kit examples on their pages; `open` loads a page and waits
 *  for its diagrams. */
export async function checkKits(
  browser: Driver,
  open: (path: string) => Promise<void>,
  check: Check,
  pictures: string
): Promise<void> {
  for (const kit of KITS) await checkKit(browser, open, check, pictures, kit);
}

async function checkKit(
  browser: Driver,
  open: (path: string) => Promise<void>,
  check: Check,
  pictures: string,
  { example, page }: { example: string; page: string }
): Promise<void> {
  const root = `document.querySelector('section[data-example="${example}"]')`;
  const canvas = `${root}?.querySelector('svg.drawsmith-diagram')`;
  const toolbar = `${root}?.querySelector('[role="toolbar"]')`;
  const nodes = `${canvas}?.querySelectorAll('g[data-drawsmith-part="node"]').length ?? 0`;
  const stage = `${canvas}?.querySelector('g[data-drawsmith-part="node"][data-drawsmith-id="${STAGE}"]')`;
  const drawnLabel = `(${stage}?.textContent ?? '').replace(/\\s+/g, ' ').trim()`;
  const field = `${root}?.querySelector('input[name="label"]')`;
  const menu = `[...document.querySelectorAll('[role="menu"]')].find(m => m.getBoundingClientRect().width > 0)`;
  const name = (what: string) => `${example}: ${what}`;

  /** The centre of an element on screen, scrolled into view. */
  const centre = (el: string) =>
    browser.evaluate<{ x: number; y: number } | null>(`(() => {
      const el = ${el};
      if (!el) return null;
      el.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
  const click = async (el: string, button: 'left' | 'right' = 'left') => {
    const at = await centre(el);
    if (!at) return null;
    await browser.mouse('move', at);
    await browser.mouse('down', at, { button, clickCount: 1 });
    await browser.mouse('up', at, { button, clickCount: 1 });
    await Bun.sleep(250);
    return at;
  };
  const button = (label: string) =>
    `[...(${toolbar}?.querySelectorAll('button') ?? [])].find(b => b.textContent.trim() === ${JSON.stringify(label)})`;
  const focusIn = (el: string) =>
    browser.evaluate<boolean>(
      `Boolean(${el}?.contains(document.activeElement))`
    );
  const focusIs = (el: string) =>
    browser.evaluate<boolean>(`document.activeElement === ${el}`);

  const errorsBefore = browser.errors.length;
  await open(page);
  const drawn = await until(browser, `${nodes} >= 5`, 15000);
  check(name('the editor draws the order flow'), drawn);
  if (!drawn) return;

  // Add puts a stage on the canvas, as drawn.
  const before = await browser.evaluate<number>(nodes);
  await click(button('Add'));
  const added = await until(browser, `${nodes} === ${before + 1}`);
  await press(browser, ESCAPE);
  const newDrawn = await browser.evaluate<boolean>(
    `[...(${canvas}?.querySelectorAll('g[data-drawsmith-part="node"]') ?? [])].some(g => g.textContent.includes('New stage'))`
  );
  check(
    name('Add draws one more stage, named New stage'),
    added && newDrawn,
    `stages ${before} then ${await browser.evaluate<number>(nodes)}`
  );

  // The toolbar is one tab stop, and the arrow keys move along it.
  await browser.evaluate(`${canvas}?.focus()`);
  await press(browser, TAB, SHIFT);
  const entered = await focusIn(toolbar);
  const first = await browser.evaluate<string>(
    `document.activeElement?.textContent ?? ''`
  );
  await press(browser, RIGHT);
  const moved =
    (await focusIn(toolbar)) &&
    (await browser.evaluate<string>(
      `document.activeElement?.textContent ?? ''`
    )) !== first;
  await press(browser, TAB);
  const leftOnce = await focusIs(canvas);
  check(
    name('Shift+Tab from the canvas enters the toolbar'),
    entered,
    `focus on ${await browser.evaluate<string>('document.activeElement?.outerHTML.slice(0, 80)')}`
  );
  check(name('the right arrow moves focus along the toolbar'), moved);
  check(name('Tab leaves the toolbar for the canvas at once'), leftOnce);

  // A right click on a stage opens the menu at the pointer, its first
  // row focused.
  const pointer = await click(stage, 'right');
  const opened = await until(browser, menu);
  const place = await browser.evaluate<{ x: number; y: number } | null>(
    `(() => { const m = ${menu}; if (!m) return null; const r = m.getBoundingClientRect(); return { x: r.left, y: r.top }; })()`
  );
  const near =
    pointer !== null &&
    place !== null &&
    Math.abs(place.x - pointer.x) <= 16 &&
    Math.abs(place.y - pointer.y) <= 16;
  check(
    name('a right click on a stage opens the menu at the pointer'),
    opened && near,
    `pointer ${JSON.stringify(pointer)}, menu ${JSON.stringify(place)}`
  );
  const firstRow = await browser.evaluate<string>(
    `(() => { const a = document.activeElement; return a?.getAttribute('role') === 'menuitem' && ${menu}?.querySelector('[role="menuitem"]') === a ? a.textContent.trim() : ''; })()`
  );
  check(
    name('the menu opens with focus on its first row'),
    firstRow === 'Rename',
    `focus on ${firstRow || 'something else'}`
  );
  writeFileSync(
    join(pictures, `${example}-menu.png`),
    await browser.screenshot()
  );

  // Escape closes it and gives focus back to the canvas.
  await press(browser, ESCAPE);
  const closed = await until(browser, `!(${menu})`);
  check(
    name('Escape closes the menu and focus is back on the canvas'),
    closed && (await until(browser, `document.activeElement === ${canvas}`)),
    `focus on ${await browser.evaluate<string>('document.activeElement?.outerHTML.slice(0, 80)')}`
  );

  // Rename puts focus in the label field, which renames the stage.
  const again = await click(stage, 'right');
  // A person reads the menu before choosing, so wait until it stands at the pointer with its first row focused.
  await until(
    browser,
    `(() => { const m = ${menu}; if (!m || document.activeElement?.getAttribute('role') !== 'menuitem') return false; const r = m.getBoundingClientRect(); return Math.abs(r.left - ${again?.x ?? 0}) <= 16 && Math.abs(r.top - ${again?.y ?? 0}) <= 16; })()`
  );
  const renameAt = await click(
    `[...(${menu}?.querySelectorAll('[role="menuitem"]') ?? [])].find(i => i.textContent.trim() === 'Rename')`
  );
  const inField = await until(browser, `document.activeElement === ${field}`);
  const afterRename = await browser.evaluate<string>(
    `(${menu} ? 'menu still open, ' : '') + 'focus on ' + (document.activeElement?.outerHTML.slice(0, 80) ?? 'nothing') + ', clicked ' + ${JSON.stringify(JSON.stringify(renameAt))} + ' on ' + document.elementFromPoint(${renameAt?.x ?? 0}, ${renameAt?.y ?? 0})?.outerHTML.slice(0, 80)`
  );
  await browser.evaluate(`${field}?.select()`);
  await browser.insertText('Pay by card');
  await press(browser, ENTER);
  const renamed = await until(browser, `${drawnLabel} === 'Pay by card'`);
  check(
    name('Rename in the menu puts focus in the label field'),
    inField,
    afterRename
  );
  check(
    name('the label field changes the stage as drawn'),
    renamed,
    `drawn "${await browser.evaluate<string>(drawnLabel)}", was "${STAGE_LABEL}"`
  );

  // A colour changes the stage as drawn. A kit gives the swatches as
  // radios or as toggle buttons, so a swatch not chosen is either.
  const look = `${stage}?.innerHTML ?? ''`;
  const plain = await browser.evaluate<string>(look);
  await click(
    `[...(${root}?.querySelectorAll('[role="radio"], button[aria-pressed]') ?? [])].find(r => r.getAttribute('aria-checked') !== 'true' && r.getAttribute('aria-pressed') !== 'true')`
  );
  const coloured = await until(browser, `${look} !== ${JSON.stringify(plain)}`);
  check(name('a colour changes the stage as drawn'), coloured);

  // Undo takes the colour back, then the name.
  await click(button('Undo'));
  const uncoloured = await until(
    browser,
    `${look} === ${JSON.stringify(plain)}`
  );
  await click(button('Undo'));
  const unnamed = await until(
    browser,
    `${drawnLabel} === ${JSON.stringify(STAGE_LABEL)}`
  );
  check(
    name('Undo takes the colour, then the name, back as drawn'),
    uncoloured && unnamed,
    `drawn "${await browser.evaluate<string>(drawnLabel)}"`
  );
  writeFileSync(
    join(pictures, `${example}-after.png`),
    await browser.screenshot()
  );
  check(
    name('no error on the page'),
    browser.errors.length === errorsBefore,
    browser.errors.slice(errorsBefore, errorsBefore + 4).join('\n     ')
  );
}

if (import.meta.main) {
  const checks = createChecks('chrome', {});
  const absent = await missing('chrome');
  if (absent) console.log(`${absent}: the kit checks SKIPPED`);
  else {
    const pictures = mkdtempSync(join(tmpdir(), 'drawsmith-kits-'));
    const server = serveSite(
      join(import.meta.dir, '..', 'out'),
      Number(argument('port') ?? 0)
    );
    const browser = await openBrowser('chrome', { width: 1280, height: 900 });
    try {
      await checkKits(
        browser,
        async path => {
          await browser.goto(`${server.origin}${path}`);
          await until(browser, "document.readyState === 'complete'", 15000);
          await Bun.sleep(300);
        },
        checks.check,
        pictures
      );
    } catch (error) {
      checks.fail();
      console.log(
        `FAIL ${error instanceof Error ? error.message : String(error)}`
      );
    } finally {
      await browser.close();
      server.stop();
      console.log(`pictures: ${pictures}`);
    }
  }
  console.log(checks.summary());
  process.exit(checks.failures() > 0 ? 1 : 0);
}
