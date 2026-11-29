// Keys reaching only the canvas, and the page in light and dark with axe.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/keys.ts                  (from examples/react-vite)
//   bun scripts/edit/keys.ts --engine webkit

import { axeViolations } from '@drawsmith/checks/axe';
import { CTRL, SHIFT } from '@drawsmith/checks/browser';
import { type EditPage, runAlone } from './page.ts';

/** Keys reaching only the canvas, and the page in light and dark with axe. */
export async function run(page: EditPage): Promise<void> {
  const {
    browser,
    ORIGIN,
    ready,
    evaluate,
    settle,
    need,
    shot,
    ED,
    STORE,
    doc,
    click,
    key,
    check,
  } = page;

  // On the page's own sample, whatever the part before left loaded.
  await browser.goto(`${ORIGIN}/edit.html`);
  await ready();
  await evaluate('document.fonts.ready.then(() => true)');
  await need(`${ED()}.getGeometry().nodes.some(n => n.id === 'W')`);
  await settle();

  // Keys reach only the canvas.
  await evaluate("document.querySelector('.edit-canvas svg').focus()");
  await evaluate(`${STORE()}.select(['W'])`);
  const wx = JSON.parse(await doc()).nodes.find(
    (n: { id: string }) => n.id === 'W'
  ).x;
  await key('ArrowRight', 'ArrowRight', 39);
  await key('ArrowRight', 'ArrowRight', 39, SHIFT);
  const nudged = JSON.parse(await doc()).nodes.find(
    (n: { id: string }) => n.id === 'W'
  ).x;
  check(
    'arrows nudge the selection, ten with Shift',
    nudged === wx + 11,
    `${wx} -> ${nudged}`
  );
  await key('z', 'KeyZ', 90, CTRL);
  await need(`${ED()}.getGeometry().nodes.find(n => n.id === 'W').x === ${wx}`);
  check(
    'a run of nudges undoes as one step',
    JSON.parse(await doc()).nodes.find((n: { id: string }) => n.id === 'W')
      .x === wx
  );

  // Light and dark, and axe.
  await click({ x: 1300, y: 860 });
  await evaluate(`${STORE()}.select(['GW', 'link:0'])`);
  await settle();
  for (const mode of ['light', 'dark']) {
    await evaluate(
      `document.documentElement.classList.toggle('dark', ${mode === 'dark'}); document.documentElement.classList.toggle('light', ${mode === 'light'})`
    );
    await settle();
    await shot(mode === 'dark' ? '07-dark' : '06-light');
    const found = await axeViolations({ evaluate });
    check(
      `axe: no violations on the edit page, ${mode}`,
      found.length === 0,
      found.map(v => `${v.id} x${v.nodes}: ${v.help} [${v.targets}]`).join('; ')
    );
  }
  await evaluate(
    "document.documentElement.classList.remove('dark'); document.documentElement.classList.add('light')"
  );
}

if (import.meta.main) await runAlone(run);
