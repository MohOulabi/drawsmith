// Builds the gallery, serves it, and holds the editor at a phone's size,
// 390 by 844, in English and Arabic, light and dark: every button of the
// rail can be brought into sight and pressed there, the last of the shapes
// included, and the button that opens the lists is on screen from the
// start and opens them. On a shorter screen the rail is taller than its
// room, so its tools scroll and its end stays in sight.
//
//   bun scripts/check-phone.ts                      (from examples/lineweight)
//   bun scripts/check-phone.ts --engine webkit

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
import { editorPage } from './editor-page';

const HERE = join(import.meta.dir, '..');
const WIDTH = 390;
const HEIGHT = 844;
/** A phone's height with its bars or keyboard showing. */
const SHORT = 520;

const ENGINE = engineArgument();
const absent = await missing(ENGINE);
if (absent) {
  console.log(`${absent}: phone check SKIPPED`);
  process.exit(0);
}

const DIST = buildExample(HERE);
const server = serveFolder(DIST);
const browser: Driver = await openBrowser(ENGINE, {
  width: WIDTH,
  height: HEIGHT,
});
const stopWatchdog = startWatchdog('lineweight phone check', async () => {
  await browser.close();
  server.stop();
});
const checks = createChecks(ENGINE, KNOWN_IN_WEBKIT);
const { check } = checks;
const page = editorPage(browser, server.origin);

/** Every button of the rail: whether it can be brought into sight, and
 *  whether the point at its middle is then the button itself. */
interface Reach {
  count: number;
  scrolls: boolean;
  out: string[];
}

function reachEvery(): Promise<Reach> {
  return page.evaluate<Reach>(`(() => {
    const rail = document.querySelector('[data-slot=tool-rail]');
    const tools = rail.querySelector('[data-slot=tool-rail-tools]');
    const buttons = [...rail.querySelectorAll('button')];
    const out = [];
    for (const b of buttons) {
      b.scrollIntoView({ block: 'nearest' });
      const r = b.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const hit = document.elementFromPoint(x, y);
      if (y < 0 || y > innerHeight || !hit || !b.contains(hit))
        out.push(b.getAttribute('aria-label') ?? b.dataset.shape ?? '?');
    }
    return {
      count: buttons.length,
      scrolls: !!tools && tools.scrollHeight > tools.clientHeight,
      out,
    };
  })()`);
}

try {
  for (const query of ['', '?lang=ar&theme=dark']) {
    const tag = query ? 'Arabic dark' : 'English light';
    await browser.setScreen({
      width: WIDTH,
      height: HEIGHT,
      scale: 1,
      mobile: true,
    });
    check(
      `${tag}: the editor page loads at a phone's size`,
      await page.load(query)
    );
    const toggle = await page.evaluate<{
      top: number;
      bottom: number;
    }>(`(() => {
      const r = document.querySelector('[data-toggle=lists]').getBoundingClientRect();
      return { top: r.top, bottom: r.bottom };
    })()`);
    check(
      `${tag}: the button that opens the lists is on screen from the start`,
      toggle.top >= 0 && toggle.bottom <= HEIGHT,
      JSON.stringify(toggle)
    );
    const reach = await reachEvery();
    check(
      `${tag}: every one of the rail's ${reach.count} buttons can be brought into sight and pressed`,
      reach.count > 10 && reach.out.length === 0,
      JSON.stringify(reach)
    );
    // A shorter screen, as a phone with its keyboard or bars showing: the
    // rail is taller than the room, so its tools scroll, and every button
    // is still in reach, the lists button in sight without scrolling.
    await browser.setScreen({
      width: WIDTH,
      height: SHORT,
      scale: 1,
      mobile: true,
    });
    await Bun.sleep(300);
    const short = await reachEvery();
    const shortToggle = await page.evaluate<number>(
      "document.querySelector('[data-toggle=lists]').getBoundingClientRect().bottom"
    );
    check(
      `${tag}: at ${SHORT} high the rail's tools scroll, every button can be brought into sight, and the lists button stays in sight`,
      short.scrolls && short.out.length === 0 && shortToggle <= SHORT,
      JSON.stringify({ ...short, shortToggle })
    );
    // The last shape, pressed where it was scrolled to, arms itself.
    await page.evaluate(
      "[...document.querySelectorAll('[data-slot=tool-rail-shapes] [data-shape]')].at(-1).setAttribute('data-phone-last', '')"
    );
    const last = '[data-phone-last]';
    await page.click(await page.centreOf(last));
    const armed = await page.evaluate<boolean>(
      `document.querySelector(${JSON.stringify(last)})?.hasAttribute('data-armed') ?? false`
    );
    check(`${tag}: the last shape, scrolled to, is pressed`, armed);
    await page.click(await page.centreOf('[data-toggle=lists]'));
    const open = await page.until(
      "!document.querySelector('[data-editor-region=lists]').hidden",
      3000
    );
    check(`${tag}: the lists open from the rail's end`, open);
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
process.exit(checks.failures() > 0 ? 1 : 0);
