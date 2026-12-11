// How things may be sized: the store's onResize holding a node between a
// least and a most width in whole steps, read from what the canvas draws
// while a handle is held and after, and a refusal said once.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/on-resize.ts                  (from examples/react-vite)
//   bun scripts/edit/on-resize.ts --engine webkit

import type { DiagramDoc, Rect } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

/* a and b in a row, 120 by 48. */
const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  nodes: [
    { id: 'a', label: 'Rail car', x: 0, y: 0, w: 120, h: 48 },
    { id: 'b', label: 'Depot', x: 360, y: 0, w: 120, h: 48 },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
};

/* The rule the page is given: every node 80 to 200 wide in whole steps
   of 40, and b may not be resized at all. Written as a host writes it. */
const RULE = `q => {
  window.__asked.push(q.via);
  if (q.ids.includes('b')) return false;
  const out = {};
  for (const id of q.ids) {
    const box = q.to[id];
    const w = Math.min(200, Math.max(80, Math.round(box.w / 40) * 40));
    out[id] = { ...box, w };
  }
  return out;
}`;

/** The store's onResize holding a node to its sizes by a handle drag,
 *  and refusing another's, said in the status region. */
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
    toScreen,
    drag,
    mouse,
    ORIGIN,
    EXACT,
    check,
  } = page;

  console.log('\nhow things may be sized');
  await browser.goto(`${ORIGIN}/edit.html`);
  check('the editor draws the page for onResize', await ready());
  await evaluate('document.fonts.ready.then(() => true)');
  await evaluate(`${STORE()}.load(${JSON.stringify(DOC)})`);
  await need(`${ED()}.getGeometry()?.nodes.length === 2`);
  await evaluate(`${ED()}.viewport.set({ x: 60, y: 60, zoom: 1 })`);
  await settle();
  const errorsBefore = errors.length;
  await evaluate(
    `(window.__asked = [], ${STORE()}.setPolicy({ onResize: ${RULE} }))`
  );

  /** The box the canvas draws node `id` in, in canvas units, read from
   *  its drawn outline on screen. */
  const drawn = (id: string) =>
    evaluate<Rect>(`(() => {
      const ed = ${ED()};
      const items = [...document.querySelectorAll('.edit-canvas svg [data-drawsmith-kind="node"][data-drawsmith-id="${id}"]')];
      const r = items.map(e => e.getBoundingClientRect()).filter(r => r.width > 0);
      const a = ed.viewport.toCanvas(Math.min(...r.map(b => b.left)), Math.min(...r.map(b => b.top)));
      const b = ed.viewport.toCanvas(Math.max(...r.map(b => b.right)), Math.max(...r.map(b => b.bottom)));
      return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
    })()`);
  const near = (a: number, b: number) => Math.abs(a - b) <= 1.5;
  const said = (r: Rect) =>
    `${r.x.toFixed(1)}, ${r.y.toFixed(1)}, ${r.w.toFixed(1)} by ${r.h.toFixed(1)}`;
  const sizeOf = async (id: string) => {
    const n = (JSON.parse(await doc()) as DiagramDoc).nodes.find(
      m => m.id === id
    );
    return { x: n?.x, y: n?.y, w: n?.w, h: n?.h };
  };
  /** Where handle `name` of the one node selected is drawn on screen. */
  const handle = async (name: string) => {
    const at = await evaluate<{ x: number; y: number } | null>(
      `(() => { const h = ${ED()}.getOverlay().handles.find(h => h.handle === '${name}'); return h ? { x: h.x, y: h.y } : null; })()`
    );
    if (!at) throw new Error(`no ${name} handle`);
    return toScreen(at);
  };
  const status = () =>
    evaluate<string>(
      "document.querySelector('.edit-canvas [role=status]')?.textContent ?? ''"
    );

  // A most width in steps: a's right handle dragged 300 to the right is
  // held at 200 while the pointer is still down, the handle drawn there,
  // and stored at 200 when let go.
  await evaluate(`${STORE()}.select(['a'])`);
  await settle();
  const from = await handle('e');
  const to = { x: from.x + 300, y: from.y };
  await drag(from, to, 10, { hold: true, modifiers: EXACT });
  await settle();
  const held = await drawn('a');
  const heldHandle = await handle('e');
  await shot('on-resize-held');
  await mouse('mouseReleased', to, EXACT);
  await settle();
  const stored = await sizeOf('a');
  check(
    'a held far wider is drawn at the most width the rule keeps',
    near(held.x, 0) && near(held.w, 200) && near(held.h, 48),
    said(held)
  );
  check(
    'and its handle is drawn on that edge, not under the pointer',
    near(heldHandle.x, from.x + 80) && heldHandle.x < to.x - 50,
    `${heldHandle.x} against ${from.x + 80}`
  );
  check(
    'let go, it is stored at that width, drawn where it is stored',
    stored.x === 0 &&
      stored.w === 200 &&
      stored.h === 48 &&
      near((await drawn('a')).w, 200),
    JSON.stringify(stored)
  );
  check(
    'the drag asked as a pointer',
    (await evaluate<string[]>('window.__asked')).every(v => v === 'pointer')
  );

  // A step: dragged 70 back to the left, it takes the nearest step, 120.
  const back = await handle('e');
  await drag(back, { x: back.x - 70, y: back.y }, 8, { modifiers: EXACT });
  await settle();
  const stepped = await sizeOf('a');
  check(
    'dragged back it lands on a whole step of the rule',
    stepped.w === 120,
    JSON.stringify(stepped)
  );

  // A refusal: b keeps its size, and the status region says why once.
  await evaluate(`${STORE()}.select(['b'])`);
  await settle();
  const before = await sizeOf('b');
  const fromB = await handle('e');
  await drag(fromB, { x: fromB.x + 120, y: fromB.y }, 8, { modifiers: EXACT });
  await settle();
  await shot('on-resize-refused');
  check(
    'b, which the rule refuses, keeps its size',
    JSON.stringify(await sizeOf('b')) === JSON.stringify(before) &&
      near((await drawn('b')).w, 120),
    JSON.stringify(await sizeOf('b'))
  );
  check(
    'and the status region says the size is not allowed',
    (await status()).includes('not allowed'),
    await status()
  );

  await evaluate(`${STORE()}.setPolicy({})`);
  check(
    'no console errors from onResize',
    errors.length === errorsBefore,
    errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
  );
}

if (import.meta.main) await runAlone(run);
