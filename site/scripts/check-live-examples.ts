// Every live example on the site is used, not only loaded: a node is
// clicked, and a line where there is one, and every disclosure, tab and
// menu the example itself shows is opened, both before and after the
// click, since an editor shows more once something is selected. Any error
// the page throws or logs fails the page, naming the example.

import type { Driver, Point } from '@drawsmith/checks/browser';

const ESCAPE = { key: 'Escape', code: 'Escape', keyCode: 27 };

/** Where an example's result is drawn: a docs page's example, and a
 *  gallery page's stage. */
const RESULT = '.example-result, .gallery-stage';

/** The controls an example shows that open something: disclosures, tabs,
 *  menus and collapsed sections, not yet open. Read in the page. */
const OPENERS = `[
  'details:not([open]) > summary',
  '[role="tab"][aria-selected="false"]',
  'button[aria-expanded="false"]',
  '[aria-haspopup]:not([aria-expanded="true"])',
].map(s => s.replace(/^([^ ]+)/, '$1:not([data-check-tried])')).join(', ')`;

/** At most this many controls of one example are opened, so a large
 *  editor's every row does not make one page take minutes. */
const MOST_CONTROLS = 16;

/** The centre of the n-th element of `selector` inside example `i`,
 *  scrolled into view, or null. */
function centreOf(i: number, selector: string, mark = false): string {
  return `(() => {
    const result = document.querySelectorAll(${JSON.stringify(RESULT)})[${i}];
    const all = result ? [...result.querySelectorAll(${selector})] : [];
    const seen = all.filter(el => {
      const r = el.getBoundingClientRect();
      return r.width > 2 && r.height > 2 && getComputedStyle(el).visibility !== 'hidden';
    });
    const el = seen[0];
    if (!el) return null;
    if (${mark}) el.setAttribute('data-check-tried', '');
    el.scrollIntoView({ block: 'center', inline: 'center' });
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, count: seen.length };
  })()`;
}

/** What the page shows when React gave up: Next's error page or overlay. */
const BROKEN = `(() => {
  const text = document.body.innerText || '';
  return Boolean(document.querySelector('nextjs-portal')) ||
    /Application error: a client-side exception/.test(text);
})()`;

/** One page's examples, driven; what went wrong, as lines. */
export async function driveExamples(
  browser: Driver,
  open: (path: string) => Promise<void>,
  path: string
): Promise<string[]> {
  const problems: string[] = [];
  browser.errors.length = 0;
  await open(path);
  const count = await browser.evaluate<number>(
    `document.querySelectorAll(${JSON.stringify(RESULT)}).length`
  );
  const click = async (at: Point) => {
    await browser.mouse('move', at);
    await browser.mouse('down', at, { clickCount: 1 });
    await browser.mouse('up', at, { clickCount: 1 });
    await Bun.sleep(120);
  };
  const openAll = async (i: number) => {
    for (let n = 0; n < MOST_CONTROLS; n++) {
      const at = await browser.evaluate<(Point & { count: number }) | null>(
        centreOf(i, OPENERS, true)
      );
      if (!at) break;
      await click(at);
      // A menu that opened over the page is closed again before the next.
      const menu = await browser.evaluate<boolean>(
        'Boolean(document.querySelector(\'[role="menu"], [role="listbox"], [role="dialog"]\'))'
      );
      if (menu) {
        await browser.key('down', ESCAPE);
        await browser.key('up', ESCAPE);
        await Bun.sleep(80);
      }
    }
  };
  for (let i = 0; i < count; i++) {
    const load = await browser.evaluate<Point | null>(
      centreOf(i, "'[data-load-example]'")
    );
    if (load) {
      await click(load);
      await browser.evaluate(
        `new Promise(done => { const t = Date.now(); const tick = () => { const s = document.querySelectorAll(${JSON.stringify(RESULT)})[${i}]?.querySelector('[data-drawsmith-status]'); if ((s && s.dataset.drawsmithStatus !== 'loading') || Date.now() - t > 15000) done(true); else setTimeout(tick, 100); }; tick(); })`
      );
    }
    await openAll(i);
    for (const kind of ['node', 'edge']) {
      const at = await browser.evaluate<Point | null>(
        centreOf(i, `'[data-drawsmith-kind="${kind}"]'`)
      );
      if (!at) continue;
      await click(at);
      await openAll(i);
    }
  }
  await Bun.sleep(200);
  if (browser.errors.length)
    problems.push(`${path}: ${browser.errors.slice(0, 3).join(' | ')}`);
  if (await browser.evaluate<boolean>(BROKEN))
    problems.push(`${path}: the page shows an error in place of its content`);
  return problems;
}
