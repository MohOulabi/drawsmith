// Where things may move: the store's onMove keeping one node to its row
// and another inside its frame, read from what the canvas draws.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/on-move.ts                  (from examples/react-vite)
//   bun scripts/edit/on-move.ts --engine webkit

import type { DiagramDoc, Point, Rect } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

/* a and b in a row; c inside the frame f, which stands at 0, 200 and is
   600 by 300. */
const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  groups: [{ id: 'f', label: 'Yard', x: 0, y: 200, w: 600, h: 300 }],
  nodes: [
    { id: 'a', label: 'Rail car', x: 0, y: 0, w: 120, h: 48 },
    { id: 'b', label: 'Depot', x: 360, y: 0, w: 120, h: 48 },
    { id: 'c', label: 'Crate', x: 40, y: 260, w: 120, h: 48, group: 'f' },
  ],
  edges: [
    { id: 'ab', from: 'a', to: 'b' },
    { id: 'ac', from: 'a', to: 'c' },
  ],
};

/* The rule the page is given: a moves along its row, and c stays inside
   the frame. Written as a host writes it. */
const RULE = `q => {
  let { x, y } = q.to;
  if (q.ids.includes('a')) y = q.from.y;
  if (q.ids.includes('c')) {
    x = Math.min(Math.max(x, 0), 600 - q.to.w);
    y = Math.min(Math.max(y, 200), 500 - q.to.h);
  }
  window.__asked.push(q.via);
  return { x, y };
}`;

/** The store's onMove holding a node to an axis and another inside a
 *  frame, by a drag and by the arrow keys. */
export async function run(page: EditPage): Promise<void> {
  const {
    browser,
    errors,
    evaluate,
    settle,
    need,
    shot,
    ED,
    STORE,
    doc,
    ready,
    centerOf,
    drag,
    mouse,
    key,
    ORIGIN,
    check,
  } = page;

  console.log('\nwhere things may move');
  await browser.goto(`${ORIGIN}/edit.html`);
  check('the editor draws the page for onMove', await ready());
  await evaluate('document.fonts.ready.then(() => true)');
  await evaluate(`${STORE()}.load(${JSON.stringify(DOC)})`);
  await need(`${ED()}.getGeometry()?.nodes.length === 3`);
  await evaluate(`${ED()}.viewport.set({ x: 60, y: 60, zoom: 1 })`);
  await settle();
  const errorsBefore = errors.length;
  await evaluate(
    `(window.__asked = [], ${STORE()}.setPolicy({ onMove: ${RULE} }))`
  );

  /** The box the canvas draws node `id` in, in canvas units, read from
   *  its drawn outline on screen. */
  const drawn = (id: string) =>
    evaluate<Rect>(`(() => {
      const ed = ${ED()};
      const items = [...document.querySelectorAll('.edit-canvas svg [data-drawsmith-kind="node"][data-drawsmith-id="${id}"]')];
      const r = items.map(e => e.getBoundingClientRect()).filter(r => r.width > 0);
      const left = Math.min(...r.map(b => b.left));
      const top = Math.min(...r.map(b => b.top));
      const a = ed.viewport.toCanvas(left, top);
      const b = ed.viewport.toCanvas(Math.max(...r.map(b => b.right)), Math.max(...r.map(b => b.bottom)));
      return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
    })()`);
  const near = (a: number, b: number) => Math.abs(a - b) <= 1.5;
  const at = (r: Rect, x: number, y: number) =>
    near(r.x, x) && near(r.y, y) && near(r.w, 120) && near(r.h, 48);
  const said = (r: Rect) =>
    `${r.x.toFixed(1)}, ${r.y.toFixed(1)}, ${r.w.toFixed(1)} by ${r.h.toFixed(1)}`;
  const placeOf = async (id: string) => {
    const n = (JSON.parse(await doc()) as DiagramDoc).nodes.find(
      m => m.id === id
    );
    return { x: n?.x, y: n?.y, group: n?.group };
  };
  /** The first point of line `id` as drawn. */
  const lineStart = (id: string) =>
    evaluate<Point>(
      `(() => { const p = ${ED()}.getGeometry().edges.find(e => e.id === '${id}').points[0]; return { x: p.x, y: p.y }; })()`
    );

  // An axis lock: a dragged down and right goes right only, drawn there
  // while it is held, and stored there when it is let go.
  const from = await centerOf('a');
  const to = { x: from.x + 160, y: from.y + 90 };
  await drag(from, to, 10, { hold: true });
  await settle();
  const held = await drawn('a');
  await mouse('mouseReleased', to);
  await settle();
  const stored = await placeOf('a');
  const start = await lineStart('ab');
  check(
    'a held on its row is drawn on its row, right of where it was',
    at(held, 160, 0),
    said(held)
  );
  check(
    'and let go it is stored there, with its line starting from it',
    stored.x === 160 &&
      stored.y === 0 &&
      at(await drawn('a'), 160, 0) &&
      start.x >= 160 &&
      start.x <= 280,
    `${JSON.stringify(stored)}, line from ${start.x}, ${start.y}`
  );
  check(
    'the drag asked as a pointer',
    (await evaluate<string[]>('window.__asked')).every(v => v === 'pointer')
  );
  await shot('on-move-axis');

  // A keep-inside rule: c dragged far out of its frame stops at its
  // corner, is drawn there, and stays the frame's.
  const fromC = await centerOf('c');
  const toC = { x: fromC.x + 700, y: fromC.y + 400 };
  await drag(fromC, toC, 12, { hold: true });
  await settle();
  const heldC = await drawn('c');
  await shot('on-move-inside');
  await mouse('mouseReleased', toC);
  await settle();
  const storedC = await placeOf('c');
  check(
    'c dragged out of its frame is drawn at the frame corner while held',
    at(heldC, 480, 452),
    said(heldC)
  );
  check(
    'and let go it is stored there, still in the frame',
    storedC.x === 480 && storedC.y === 452 && storedC.group === 'f',
    JSON.stringify(storedC)
  );

  // The arrow keys: a goes right and not down, and c not past the frame.
  await evaluate(`${STORE()}.select(['a'])`);
  await evaluate("document.querySelector('.edit-canvas svg').focus()");
  await evaluate('window.__asked = []');
  await key('ArrowDown', 'ArrowDown', 40);
  await key('ArrowRight', 'ArrowRight', 39);
  await key('ArrowRight', 'ArrowRight', 39);
  await Bun.sleep(700);
  await settle();
  const keyed = await placeOf('a');
  check(
    'the arrows move a along its row only, drawn where it is stored',
    keyed.x === 162 && keyed.y === 0 && at(await drawn('a'), 162, 0),
    JSON.stringify(keyed)
  );
  check(
    'and each press asked as keys',
    (await evaluate<string[]>('window.__asked')).every(v => v === 'keys')
  );
  await evaluate(`${STORE()}.select(['c'])`);
  await evaluate("document.querySelector('.edit-canvas svg').focus()");
  await key('ArrowRight', 'ArrowRight', 39);
  await key('ArrowDown', 'ArrowDown', 40);
  await Bun.sleep(700);
  await settle();
  check(
    'and c stays in its corner of the frame',
    at(await drawn('c'), 480, 452),
    JSON.stringify(await placeOf('c'))
  );

  await evaluate(`${STORE()}.setPolicy({})`);
  check(
    'no console errors from onMove',
    errors.length === errorsBefore,
    errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
  );
}

if (import.meta.main) await runAlone(run);
