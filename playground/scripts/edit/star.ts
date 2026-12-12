// The star plugin with the page's `?star` switch: a button that floats by
// the node selected and follows the view, and the key S, each starring the
// node in one undo step, and a starred node kept from Delete.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/star.ts              (from playground)

import type { DiagramDoc, Point } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

const STAR_DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  nodes: [
    { id: 'sa', label: 'Order', x: 0, y: 0, w: 160 },
    { id: 'sb', label: 'Ship', x: 260, y: 0, w: 160 },
  ],
  edges: [{ id: 'sab', from: 'sa', to: 'sb' }],
};

/** The star button is there once and shown. */
const SHOWN =
  "document.querySelectorAll('.star-button').length === 1 && !document.querySelector('.star-button').hidden";

export async function run(page: EditPage): Promise<void> {
  const {
    browser,
    errors,
    evaluate,
    settle,
    need,
    until,
    shotPair,
    ED,
    STORE,
    ready,
    centerOf,
    mouse,
    key,
    ORIGIN,
    check,
  } = page;

  console.log('\na plugin: a star by the node selected');
  await browser.goto(`${ORIGIN}/edit.html?star`);
  check('the page is drawn with the star plugin', await ready());
  await evaluate('document.fonts.ready.then(() => true)');
  const errorsBefore = errors.length;
  await evaluate(`${STORE()}.load(${JSON.stringify(STAR_DOC)})`);
  await need(`${ED()}.getGeometry()?.nodes.length === 2`);
  await evaluate(`${ED()}.viewport.set({ x: 200, y: 200, zoom: 1 })`);
  await settle();
  const shown = () => evaluate<boolean>(SHOWN);
  check('no star shows with nothing selected', !(await shown()));

  const click = async (at: Point) => {
    await mouse('mouseMoved', at);
    await mouse('mousePressed', at);
    await mouse('mouseReleased', at);
    await settle();
  };
  await click(await centerOf('sa'));
  check('the star shows by the node selected', await until(SHOWN));
  const corner = async () =>
    evaluate<{ x: number; y: number; ok: boolean }>(`(() => {
      const b = document.querySelector('.star-button').getBoundingClientRect();
      const g = ${ED()}.getGeometry().nodes.find(n => n.id === 'sa');
      const at = ${ED()}.viewport.toClient(g.x + g.w, g.y);
      const x = b.left + b.width / 2, y = b.top + b.height / 2;
      return { x, y, ok: Math.abs(x - at.x) < 1 && Math.abs(y - at.y) < 1 };
    })()`);
  const first = await corner();
  check(
    'it sits on the top right corner of the node',
    first.ok,
    JSON.stringify(first)
  );
  await shotPair('star-shown');
  await evaluate(`${ED()}.viewport.panBy(40, 30)`);
  await settle();
  const panned = await corner();
  check(
    'it follows the view',
    panned.ok && panned.x !== first.x,
    JSON.stringify(panned)
  );

  const steps = await evaluate<number>(
    `${STORE()}.getState().history.undo.length`
  );
  await click({ x: panned.x, y: panned.y });
  const fill = (id: string) =>
    evaluate<string | null>(
      `${STORE()}.getState().doc.nodes.find(n => n.id === '${id}')?.style?.fill ?? null`
    );
  check(
    'pressing the star fills the node amber',
    (await fill('sa')) === 'amber'
  );
  check(
    'in one undo step',
    (await evaluate<number>(`${STORE()}.getState().history.undo.length`)) ===
      steps + 1
  );
  await click(await centerOf('sb'));
  await key('s', 'KeyS', 83, 0, { text: 's' });
  await settle();
  check('S stars the node selected', (await fill('sb')) === 'amber');
  const has = (id: string) =>
    evaluate<boolean>(
      `${STORE()}.getState().doc.nodes.some(n => n.id === '${id}')`
    );
  const kept = await evaluate<number>(`${STORE()}.getState().version`);
  await key('Delete', 'Delete', 46);
  await settle();
  check(
    'Delete leaves a starred node and the document as they were',
    (await has('sb')) &&
      (await evaluate<number>(`${STORE()}.getState().version`)) === kept
  );
  check(
    'and opens no text field over it',
    !(await evaluate<boolean>(
      "!!document.querySelector('.drawsmith-text-field')"
    ))
  );
  await key('s', 'KeyS', 83, 0, { text: 's' });
  await settle();
  check('S again takes the star off', (await fill('sb')) === null);
  await shotPair('star-pressed');
  await key('Delete', 'Delete', 46);
  await settle();
  check('Delete takes a node once its star is off', !(await has('sb')));
  await evaluate(`${STORE()}.undo()`);
  await settle();
  check('and Undo brings it back', await has('sb'));
  await evaluate(`${STORE()}.clearSelection()`);
  await settle();
  check('the star goes with the selection', !(await shown()));
  check(
    'no console errors with the plugin',
    errors.length === errorsBefore,
    errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
  );
}

if (import.meta.main) await runAlone(run);
