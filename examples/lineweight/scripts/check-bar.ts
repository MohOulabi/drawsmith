// Builds the gallery, serves it, and holds the editor's document bar at
// every width round the narrow layout's edge, in English and Arabic, with
// and without the lists column and the inspector: no word of the bar is
// ever cut off at its edge (the words fold away first, and the bar is
// marked `data-folded`), and a bar of only a name and a state holds whole
// from 720 pixels on. In the narrow layout the document's state stays
// readable: under its name where the bar has room, and in the
// accessibility tree at every width, following each change.
//
//   bun scripts/check-bar.ts                      (from examples/lineweight)
//   bun scripts/check-bar.ts --engine webkit

import { join } from 'node:path';
import {
  type Driver,
  engineArgument,
  missing,
  openBrowser,
  serveFolder,
} from '@drawsmith/checks/browser';
import { createChecks, startWatchdog } from '@drawsmith/checks/checks';
import { buildExample } from '@drawsmith/checks/chrome';
import { KNOWN_IN_WEBKIT } from '@drawsmith/checks/page-checks';
import { editorPage, SESSION } from './editor-page';

const HERE = join(import.meta.dir, '..');
const HEIGHT = 800;

const ENGINE = engineArgument();
const absent = await missing(ENGINE);
if (absent) {
  console.log(`${absent}: bar check SKIPPED`);
  process.exit(0);
}

const DIST = buildExample(HERE);
const server = serveFolder(DIST);
const browser: Driver = await openBrowser(ENGINE, {
  width: 1440,
  height: HEIGHT,
});
const stopWatchdog = startWatchdog('lineweight bar check', async () => {
  await browser.close();
  server.stop();
});
const checks = createChecks(ENGINE, KNOWN_IN_WEBKIT);
const { check } = checks;
const page = editorPage(browser, server.origin);

const at = (width: number): Promise<void> =>
  browser.setScreen({ width, height: HEIGHT, scale: 1, mobile: false });

interface Bar {
  folded: boolean;
  /** How far the bar's row reaches past what it shows, in pixels. */
  over: number;
  /** Whether a button's word or a key hint is shown. */
  words: boolean;
}

/** The bar as it is drawn now. */
function readBar(): Promise<Bar> {
  return page.evaluate<Bar>(`(() => {
    const bar = document.querySelector('[data-slot=document-bar]');
    const row = bar.querySelector('[data-slot=document-group]').parentElement;
    const shown = e => e.getBoundingClientRect().width > 2 && getComputedStyle(e).display !== 'none';
    const words = [...row.querySelectorAll('[data-slot=bar-button] > span, [data-slot=kbd]')]
      .filter(e => !e.querySelector('svg'))
      .some(shown);
    return {
      folded: bar.hasAttribute('data-folded'),
      over: row.scrollWidth - row.clientWidth,
      words,
    };
  })()`);
}

const WIDTHS: number[] = [];
for (let w = 720; w <= 900; w += 10) WIDTHS.push(w);
WIDTHS.push(1000, 1100, 1200, 1300, 1440);

try {
  // The gallery's own bar, with the host's logo, text view and main
  // action, is more than fits even as icons in the narrow layout, where
  // what is left scrolls; its words still never run past the edge. A bar
  // of a name and a state holds whole.
  for (const query of [
    '',
    '?nolists',
    '?nopanels',
    '?nolists&nopanels',
    '?lang=ar&nolists',
    '?plain',
    '?plain&nolists',
    '?plain&nopanels',
    '?plain&nolists&nopanels',
    '?plain&lang=ar&nolists',
  ]) {
    const name = query || 'as it is';
    await at(1440);
    check(`the editor page loads (${name})`, await page.load(query));
    const cut: string[] = [];
    const spilt: string[] = [];
    let unfolded = false;
    // Narrowing, then widening again, so a fold is undone as well as made.
    for (const width of [...WIDTHS.toReversed(), ...WIDTHS]) {
      await at(width);
      await Bun.sleep(100);
      const bar = await readBar();
      if (bar.over > 1 && bar.words) cut.push(`${width}: ${bar.over}`);
      if (query.includes('plain') && bar.over > 1)
        spilt.push(`${width}: ${bar.over}`);
      if (width === 1440) unfolded = !bar.folded && bar.words;
    }
    check(
      `no word of the bar is cut off at its edge from 720 to 1440 pixels (${name})`,
      cut.length === 0,
      cut.join(', ')
    );
    if (query.includes('plain'))
      check(
        `a bar of a name and a state holds whole from 720 to 1440 pixels (${name})`,
        spilt.length === 0,
        spilt.join(', ')
      );
    check(
      `widened to 1440 pixels again, the bar unfolds with its words (${name})`,
      unfolded
    );
  }

  // The document's state in the narrow layout.
  for (const lang of ['en', 'ar'] as const) {
    const query = `?plain${lang === 'ar' ? '&lang=ar' : ''}`;
    for (const width of [700, 600, 360]) {
      await at(width);
      check(
        `the editor page loads (${query} at ${width})`,
        await page.load(query)
      );
      const before = await page.evaluate<string>(
        "document.querySelector('[data-slot=document-state]').textContent"
      );
      await page.evaluate(
        `${SESSION}.perform({ type: 'command', name: 'relabel', args: { id: 'cart', label: 'Basket' } })`
      );
      await Bun.sleep(150);
      const state = await page.evaluate<{
        narrow: boolean;
        text: string;
        read: boolean;
        seen: boolean;
        under: boolean;
      }>(`(() => {
        const s = document.querySelector('[data-slot=document-state]');
        const n = document.querySelector('[data-slot=document-name]');
        const bar = document.querySelector('[data-slot=document-bar]').getBoundingClientRect();
        const css = getComputedStyle(s);
        const r = s.getBoundingClientRect();
        return {
          narrow: !!document.querySelector('[data-slot=editor-frame][data-narrow]'),
          text: s.textContent,
          read: css.display !== 'none' && css.visibility !== 'hidden' && !s.closest('[aria-hidden=true], [hidden]'),
          seen: r.width >= 24 && r.left >= bar.left && r.right <= bar.right, w: r.width,
          under: r.top >= n.getBoundingClientRect().bottom - 2,
        };
      })()`);
      check(
        `in the narrow layout at ${width} pixels the document's state is in the accessibility tree and follows a change (${lang})`,
        state.narrow && state.read && state.text !== before,
        JSON.stringify({ ...state, before })
      );
      if (width === 700)
        check(
          `in the narrow layout at ${width} pixels the document's state is shown under its name (${lang})`,
          state.seen && state.under,
          JSON.stringify(state)
        );
    }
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
