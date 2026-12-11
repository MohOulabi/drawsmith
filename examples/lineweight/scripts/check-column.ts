// Builds the gallery, serves it, and holds the editor in columns 560, 700
// and 900 pixels wide on a wide page: each too narrow to dock its rail,
// element list and inspector beside a canvas, so it takes its narrow
// layout by its own width, not the window's. The canvas
// draws the whole diagram inside its column; the inspector, with a node
// selected, opens over the canvas whole and inside the column; the
// element list and the history open the same way; and axe finds nothing
// with either open, in English and in Arabic. At 375 pixels wide with
// `readableFit`, the flow opens with its labels at a size that reads.
//
//   bun scripts/check-column.ts                   (from examples/lineweight)
//   bun scripts/check-column.ts --engine webkit

import { join } from 'node:path';
import { axeViolations } from '@drawsmith/checks/axe';
import {
  type Driver,
  engineArgument,
  missing,
  openBrowser,
  serveFolder,
} from '@drawsmith/checks/browser';
import { createChecks, startWatchdog } from '@drawsmith/checks/checks';
import { buildExample } from '@drawsmith/checks/chrome';
import { KEYS, KNOWN_IN_WEBKIT } from '@drawsmith/checks/page-checks';
import { editorPage, NODES } from './editor-page';

const HERE = join(import.meta.dir, '..');
const COLUMNS = [560, 700, 900] as const;

const ENGINE = engineArgument();
const absent = await missing(ENGINE);
if (absent) {
  console.log(`${absent}: column check SKIPPED`);
  process.exit(0);
}

const DIST = buildExample(HERE);
const server = serveFolder(DIST);
const browser: Driver = await openBrowser(ENGINE, {
  width: 1440,
  height: 800,
});
const stopWatchdog = startWatchdog('lineweight column check', async () => {
  await browser.close();
  server.stop();
});
const checks = createChecks(ENGINE, KNOWN_IN_WEBKIT);
const { check } = checks;
const page = editorPage(browser, server.origin);

const press = async (key: (typeof KEYS)[keyof typeof KEYS]) => {
  await browser.key('down', key);
  await browser.key('up', key);
};

/** Whether the element `selector` finds is drawn, holds no more than it
 *  shows across, and lies inside the editor's column. */
const whole = (selector: string): Promise<boolean> =>
  page.evaluate<boolean>(`(() => {
    const e = document.querySelector(${JSON.stringify(selector)});
    if (!e || e.hidden || e.closest('[hidden]')) return false;
    const r = e.getBoundingClientRect();
    const c = document.querySelector('.lineweight').getBoundingClientRect();
    return r.width > 120 && r.height > 120 && e.scrollWidth <= e.clientWidth + 1 &&
      r.left >= c.left - 1 && r.right <= c.right + 1 && r.top >= c.top - 1 && r.bottom <= c.bottom + 1;
  })()`);

/** axe over the editor, by rule, or 'none'. */
const axe = async (): Promise<string> => {
  const found = await axeViolations(
    browser,
    "document.querySelector('.lineweight')"
  );
  return found.length
    ? found.map(v => `${v.id} (${v.nodes}): ${v.targets}`).join('; ')
    : 'none';
};

try {
  for (const COLUMN of COLUMNS)
    for (const lang of ['en', 'ar'] as const) {
      const query = lang === 'ar' ? '?lang=ar' : '';
      check(
        `the editor page loads (${COLUMN}, ${lang})`,
        await page.load(query)
      );
      // The editor put in a column of the page, as a host's layout would.
      await page.evaluate(`(() => {
      const l = document.querySelector('.lineweight');
      l.style.width = '${COLUMN}px';
      l.style.marginInline = 'auto';
    })()`);
      await page.need(
        '!!document.querySelector("[data-slot=editor-frame][data-narrow]")'
      );
      await Bun.sleep(300);
      await page.evaluate('window.lineweightEditor.session().viewport.fit()');
      await Bun.sleep(300);

      const drawn = await page.evaluate<{
        nodes: number;
        inside: boolean;
        canvas: number;
      }>(`(() => {
      const c = document.querySelector('[data-editor-region=canvas]').getBoundingClientRect();
      const nodes = [...document.querySelectorAll(${JSON.stringify(NODES)})];
      return {
        nodes: nodes.length,
        canvas: Math.round(c.width),
        inside: nodes.every(n => { const r = n.getBoundingClientRect(); return r.left >= c.left - 1 && r.right <= c.right + 1 && r.top >= c.top - 1 && r.bottom <= c.bottom + 1; }),
      };
    })()`);
      check(
        `in a ${COLUMN} pixel column the canvas takes the room left by the rail and draws every node inside it (${COLUMN}, ${lang})`,
        drawn.nodes >= 7 && drawn.inside && drawn.canvas >= COLUMN - 120,
        JSON.stringify(drawn)
      );

      await page.select('cart');
      await page.click(await page.centreOf('[data-toggle=panels]'));
      await page.need(
        '!document.querySelector("[data-editor-region=panels]").hidden'
      );
      const inspector = await whole('[data-editor-region=panels]');
      const over = await page.evaluate<{
        canvas: number;
        over: boolean;
      }>(`(() => {
      const c = document.querySelector('[data-editor-region=canvas]').getBoundingClientRect();
      const p = document.querySelector('[data-editor-region=panels]').getBoundingClientRect();
      return { canvas: Math.round(c.width), over: p.left >= c.left - 1 && p.right <= c.right + 1 };
    })()`);
      check(
        `with the inspector open the canvas keeps its room and the inspector lies over it (${COLUMN}, ${lang})`,
        over.canvas >= COLUMN - 120 && over.over,
        JSON.stringify(over)
      );
      const label = await page.evaluate<string>(`(() => {
      const want = window.lineweightEditor.store.getState().doc.nodes.find(n => n.id === 'cart')?.label;
      const fields = [...document.querySelectorAll('[data-slot=inspector] input, [data-slot=inspector] textarea')];
      return fields.some(f => f.value === want) ? want : '';
    })()`);
      check(
        `the inspector opens over the canvas whole, inside the column, for the selected node (${COLUMN}, ${lang})`,
        inspector && label.length > 0,
        `${inspector} ${label}`
      );
      const withPanels = await axe();
      check(
        `axe finds nothing with the inspector open (${COLUMN}, ${lang})`,
        withPanels === 'none',
        withPanels
      );
      await press(KEYS.Escape);
      await page.need(
        'document.querySelector("[data-editor-region=panels]").hidden'
      );

      await page.click(await page.centreOf('[data-toggle=lists]'));
      await page.need(
        '!document.querySelector("[data-editor-region=lists]").hidden'
      );
      const lists = await page.evaluate<{ tree: number; history: boolean }>(
        `(() => {
        const l = document.querySelector('[data-editor-region=lists]');
        const h = l.querySelector('[data-slot=history-list]');
        return { tree: l.querySelectorAll('[role=treeitem]').length, history: !!h && h.getBoundingClientRect().height > 40 };
      })()`
      );
      const listsWhole = await whole('[data-editor-region=lists]');
      check(
        `the element list and the history open over the canvas whole, inside the column (${COLUMN}, ${lang})`,
        listsWhole && lists.tree >= 7 && lists.history,
        `${listsWhole} ${JSON.stringify(lists)}`
      );
      const withLists = await axe();
      check(
        `axe finds nothing with the lists open (${COLUMN}, ${lang})`,
        withLists === 'none',
        withLists
      );
      await press(KEYS.Escape);
    }

  // A phone's width with `readableFit`: the flow opens with its labels at
  // 12 pixels or more, from its reading start, and the rest is panned to.
  for (const lang of ['en', 'ar'] as const) {
    const query = `?readable=12${lang === 'ar' ? '&lang=ar' : ''}`;
    check(
      `the editor page loads with readableFit (${lang})`,
      await page.load(query)
    );
    await page.evaluate(`(() => {
      const l = document.querySelector('.lineweight');
      l.style.width = '375px';
      l.style.marginInline = 'auto';
    })()`);
    await page.need(
      '!!document.querySelector("[data-slot=editor-frame][data-narrow]")'
    );
    await Bun.sleep(500);
    const opened = await page.evaluate<{
      label: number;
      start: number;
      outside: number;
    }>(`(() => {
      const c = document.querySelector('[data-editor-region=canvas]').getBoundingClientRect();
      const boxes = [...document.querySelectorAll(${JSON.stringify(NODES)})].map(n => n.getBoundingClientRect());
      const rtl = ${lang === 'ar'};
      const start = rtl
        ? c.right - Math.max(...boxes.map(b => b.right))
        : Math.min(...boxes.map(b => b.left)) - c.left;
      const label = [...document.querySelectorAll(${JSON.stringify(`${NODES} text`)})]
        .map(t => parseFloat(getComputedStyle(t).fontSize) * window.lineweightEditor.session().viewport.get().zoom)
        .reduce((a, b) => Math.min(a, b), Infinity);
      return {
        label: Math.round(label * 100) / 100,
        start: Math.round(start),
        outside: boxes.filter(b => b.right > c.right + 1 || b.left < c.left - 1).length,
      };
    })()`);
    check(
      `at 375 pixels the flow opens with labels of 12 pixels or more, from its ${lang === 'ar' ? 'right' : 'left'} edge, the rest to pan to (${lang})`,
      opened.label >= 11.99 &&
        opened.start >= 0 &&
        opened.start < 60 &&
        opened.outside > 0,
      JSON.stringify(opened)
    );
  }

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
