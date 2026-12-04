// Builds the gallery, serves it, and holds what one press on an item under
// "More shapes" does, with real pointer input: a click on a shape arms it
// for the next click on the canvas and adds nothing, wherever the panel
// lies (over a node or over empty canvas), Enter on a shape adds one in
// the middle of the view, a click on a template adds it once, and a drag
// out of the panel brings one shape in.
//
//   bun scripts/check-more-click.ts               (from examples/lineweight)
//   bun scripts/check-more-click.ts --engine webkit

import { join } from 'node:path';
import {
  type Driver,
  engineArgument,
  missing,
  openBrowser,
  type Point,
  serveFolder,
} from '@drawsmith/checks/browser';
import { createChecks, startWatchdog } from '@drawsmith/checks/checks';
import { buildExample } from '@drawsmith/checks/chrome';
import { KEYS, KNOWN_IN_WEBKIT, press } from '@drawsmith/checks/page-checks';
import { editorPage, SESSION, STORE } from './editor-page';

const HERE = join(import.meta.dir, '..');
const WIDTH = 1440;
const HEIGHT = 800;

const ENGINE = engineArgument();
const absent = await missing(ENGINE);
if (absent) {
  console.log(`${absent}: More shapes click check SKIPPED`);
  process.exit(0);
}

const DIST = buildExample(HERE);
const server = serveFolder(DIST);
const browser: Driver = await openBrowser(ENGINE, {
  width: WIDTH,
  height: HEIGHT,
});
const stopWatchdog = startWatchdog(
  'lineweight More shapes click check',
  async () => {
    await browser.close();
    server.stop();
  }
);
const checks = createChecks(ENGINE, KNOWN_IN_WEBKIT);
const { check } = checks;
const page = editorPage(browser, server.origin);
const { evaluate, need, centreOf, click, nodeCentre } = page;

const PANEL = '[data-slot=popover-content]';
const OPTION = `${PANEL} [data-slot=shape-option]`;

interface After {
  nodes: number;
  /** The shape armed for the next click on the canvas, or null. */
  placing: string | null;
  tool: string;
}

const after = (): Promise<After> =>
  evaluate<After>(`({
    nodes: ${STORE}.getState().doc.nodes.length,
    placing: ${SESSION}.place.get()?.shape ?? null,
    tool: ${SESSION}.getTool(),
  })`);

async function openPanel(): Promise<void> {
  await click(await centreOf('[data-action=more-shapes]'));
  await need(`!!document.querySelector(${JSON.stringify(OPTION)})`, 3000);
  await Bun.sleep(200);
}

/** The middle of the first shape option that lies over the canvas. */
const optionOverCanvas = (): Promise<{ at: Point; shape: string }> =>
  evaluate(`(() => {
    const canvas = document.querySelector('[data-editor-region=canvas]').getBoundingClientRect();
    for (const o of document.querySelectorAll(${JSON.stringify(OPTION)})) {
      const r = o.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (x > canvas.left + 4 && x < canvas.right - 4 && y > canvas.top + 4 && y < canvas.bottom - 4)
        return { at: { x, y }, shape: o.dataset.shape };
    }
    throw new Error('no shape option over the canvas');
  })()`);

/** The id of the node drawn under a point, or null. */
const nodeUnder = (at: Point): Promise<string | null> =>
  evaluate(`(() => {
    for (const n of document.querySelectorAll('.drawsmith-canvas [data-drawsmith-kind=node]')) {
      const r = n.getBoundingClientRect();
      if (${at.x} >= r.left && ${at.x} <= r.right && ${at.y} >= r.top && ${at.y} <= r.bottom)
        return n.getAttribute('data-drawsmith-id');
    }
    return null;
  })()`);

try {
  for (const where of ['empty canvas', 'a node'] as const) {
    check(`the editor page loads (${where})`, await page.load(''));
    await openPanel();
    let { at, shape } = await optionOverCanvas();
    if (where === 'a node') {
      // Bring a node under the option: close the panel, pan the view so
      // the node's middle is where the option was, and open it again.
      await press(browser, KEYS.Escape);
      await Bun.sleep(150);
      const cart = await nodeCentre('cart');
      await evaluate(
        `${SESSION}.viewport.panBy(${at.x - cart.x}, ${at.y - cart.y})`
      );
      await Bun.sleep(300);
      await openPanel();
      ({ at, shape } = await optionOverCanvas());
    }
    const under =
      where === 'a node'
        ? await evaluate<string | null>(`(() => {
            const panel = document.querySelector(${JSON.stringify(PANEL)});
            panel.style.visibility = 'hidden';
            return null;
          })()`).then(async () => {
            const id = await nodeUnder(at);
            await evaluate(
              `document.querySelector(${JSON.stringify(PANEL)}).style.visibility = ''`
            );
            return id;
          })
        : await nodeUnder(at);
    const before = await after();
    await click(at);
    await Bun.sleep(300);
    const now = await after();
    check(
      `a click on a shape under More shapes over ${where} arms it and adds nothing`,
      (where === 'a node' ? under !== null : under === null) &&
        now.nodes === before.nodes &&
        now.placing === shape,
      JSON.stringify({ under, shape, before, now })
    );
    // The next click on the canvas places one.
    await click(await page.emptyPoint());
    await Bun.sleep(300);
    const placed = await after();
    check(
      `then a click on the canvas adds exactly one and lets go of it (${where})`,
      placed.nodes === before.nodes + 1 && placed.placing === null,
      JSON.stringify(placed)
    );
  }

  // Enter on a shape adds one in the middle of the view, with nothing armed.
  check('the editor page loads (keys)', await page.load(''));
  await openPanel();
  const keyed = await after();
  await press(browser, KEYS.ArrowDown);
  await press(browser, KEYS.Enter);
  await Bun.sleep(300);
  const byKey = await after();
  check(
    'Enter on a shape under More shapes adds exactly one and arms nothing',
    byKey.nodes === keyed.nodes + 1 && byKey.placing === null,
    JSON.stringify({ keyed, byKey })
  );

  // A drag out of the panel brings exactly one in.
  check('the editor page loads (drag)', await page.load(''));
  await openPanel();
  const dragFrom = (await optionOverCanvas()).at;
  const dropAt = await page.emptyPoint();
  const dragged = await after();
  await browser.mouse('move', dragFrom);
  await browser.mouse('down', dragFrom, { clickCount: 1 });
  for (let i = 1; i <= 8; i++) {
    await browser.mouse('move', {
      x: dragFrom.x + ((dropAt.x - dragFrom.x) * i) / 8,
      y: dragFrom.y + ((dropAt.y - dragFrom.y) * i) / 8,
    });
  }
  await browser.mouse('up', dropAt, { clickCount: 1 });
  await Bun.sleep(300);
  const byDrag = await after();
  check(
    'a drag from a shape under More shapes onto the canvas adds exactly one and arms nothing',
    byDrag.nodes === dragged.nodes + 1 && byDrag.placing === null,
    JSON.stringify({ dragged, byDrag })
  );

  // A click on a template adds it once and arms nothing.
  check('the editor page loads (template)', await page.load(''));
  await openPanel();
  const tile = await centreOf(`${PANEL} [data-slot=template-option]`);
  const templated = await after();
  await click(tile);
  await Bun.sleep(600);
  const byTemplate = await after();
  const steps = await evaluate<number>(
    `${STORE}.getState().history.undo.length`
  );
  check(
    'a click on a template under More shapes adds it as one step and arms nothing',
    byTemplate.nodes > templated.nodes &&
      byTemplate.placing === null &&
      steps === 1,
    JSON.stringify({ templated, byTemplate, steps })
  );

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
