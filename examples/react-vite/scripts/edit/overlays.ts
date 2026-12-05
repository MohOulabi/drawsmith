// An overlay drawn by the host: the page with `?points=arrow` draws each
// connection point as an arrow of its own, which its stylesheet grows
// under the pointer. The canvas still places it, finds the press on it
// and draws the line, and the keys connect as they did. With `?knob` the
// page floats a resize knob of its own by the selected node, an HTML
// button whose press starts the canvas's own resize: by mouse and by
// finger it leaves the node as the bottom right handle does.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/overlays.ts                 (from examples/react-vite)
//   bun scripts/edit/overlays.ts --engine webkit

import { ALT, type Finger } from '@drawsmith/checks/browser';
import { pageTouch } from '@drawsmith/checks/events';
import type { DiagramDoc, Point } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

/** The page's own connection points, by mouse and by keyboard. */
export async function run(page: EditPage): Promise<void> {
  const { browser, evaluate, settle, ready, ED, STORE, doc, mouse, drag } =
    page;
  const { toScreen, centerOf, ORIGIN, check, shotBoth, key, until } = page;

  console.log('\noverlays');

  type Port = { id: string; port: string; x: number; y: number };
  const ports = () =>
    evaluate<Port[]>(
      `JSON.parse(JSON.stringify(${ED()}.getOverlay().connect?.ports ?? []))`
    );
  const edges = async () => (JSON.parse(await doc()) as DiagramDoc).edges;

  /** Each point as drawn: where its middle is on screen, how wide its
   *  arrow is, and its state words. */
  type Drawn = { x: number; y: number; w: number; state: string | null };
  const drawn = () =>
    evaluate<
      Drawn[]
    >(`[...document.querySelectorAll('[data-drawsmith-overlay="connectPoints"]')].map(g => {
      const r = g.querySelector('path').getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: Math.max(r.width, r.height), state: g.getAttribute('data-drawsmith-state') };
    })`);

  await browser.goto(`${ORIGIN}/edit.html?points=arrow`);
  check('the editor is drawn with connection points of its own', await ready());
  await settle();

  const g = await evaluate<{ id: string; x: number; y: number }[]>(
    `${ED()}.getGeometry().nodes.map(n => ({ id: n.id, x: n.x, y: n.y }))`
  );
  const a = g.find(n => n.id === 'W') ?? g[0];
  const b = g
    .filter(n => n !== a && n.x > (a?.x ?? 0))
    .sort(
      (p, q) => Math.abs(p.y - (a?.y ?? 0)) - Math.abs(q.y - (a?.y ?? 0))
    )[0];
  if (!a || !b) throw new Error('the sample has no two nodes side by side');

  // The points of the node under the pointer are the page's arrows.
  await mouse('mouseMoved', await centerOf(a.id));
  await settle();
  const session = await ports();
  const arrows = await drawn();
  check(
    'each connection point is drawn as the page’s arrow, and none as the library’s',
    session.length > 0 &&
      arrows.length === session.length &&
      (await evaluate<number>(
        `document.querySelectorAll('.drawsmith-connect-point').length`
      )) === 0 &&
      (await evaluate<boolean>(
        `[...document.querySelectorAll('[data-drawsmith-overlay="connectPoints"]')].every(g => g.classList.contains('arrow-point') && g.tagName === 'g')`
      )),
    `${arrows.length} of ${session.length}`
  );

  const right = session.find(p => p.id === a.id && p.port === 'right');
  if (!right) throw new Error('no point on the right side');
  const at = await toScreen({ x: right.x, y: right.y });
  const mine = (list: Drawn[]) =>
    list
      .map(d => ({ d, far: Math.hypot(d.x - at.x, d.y - at.y) }))
      .sort((p, q) => p.far - q.far)[0];
  const resting = mine(arrows);
  check(
    'an arrow stands where the session has its point',
    resting !== undefined && resting.far < 1.5,
    resting ? `${resting.far.toFixed(2)} px off` : 'none'
  );

  // Under the pointer the canvas says so, and the stylesheet grows it.
  await mouse('mouseMoved', at);
  await settle();
  const grew = await until(
    `(() => { const g = document.querySelector('[data-drawsmith-overlay="connectPoints"][data-drawsmith-state~="hovered"]'); if (!g) return false; const r = g.querySelector('path').getBoundingClientRect(); return Math.max(r.width, r.height) > ${((resting?.d.w ?? 0) * 1.5).toFixed(2)}; })()`
  );
  const hovered = mine(await drawn());
  check(
    'the arrow under the pointer is marked hovered and grows by the page’s CSS',
    grew && hovered?.d.state?.split(' ').includes('hovered') === true,
    `${resting?.d.w.toFixed(1)} px to ${hovered?.d.w.toFixed(1)} px, state ${hovered?.d.state}`
  );
  check(
    'and it is still in the middle of its point',
    hovered !== undefined && hovered.far < 1.5,
    hovered ? `${hovered.far.toFixed(2)} px off` : 'none'
  );
  await shotBoth('overlays-arrow-hovered');

  // By mouse: a press on the arrow draws a line from that point.
  {
    const before = await edges();
    await drag(at, await centerOf(b.id), 12);
    await settle();
    const added = (await edges()).filter(e => !before.some(f => f.id === e.id));
    check(
      'a drag from the arrow draws a line from that point',
      added.length === 1 &&
        added[0]?.from === a.id &&
        added[0]?.to === b.id &&
        added[0]?.fromPort === 'right',
      JSON.stringify(added)
    );
    await key('Escape', 'Escape', 27);
    await settle();
  }

  // By keyboard: two nodes selected, then the chord that connects them.
  {
    await evaluate(
      `${STORE()}.select(${JSON.stringify([b.id, a.id])}); document.querySelector('.edit-canvas svg').focus()`
    );
    await settle();
    const before = await edges();
    await key('c', 'KeyC', 67, ALT);
    await settle();
    const added = (await edges()).filter(e => !before.some(f => f.id === e.id));
    check(
      'Alt+C connects the two selected nodes',
      added.length === 1 && added[0]?.from === b.id && added[0]?.to === a.id,
      JSON.stringify(added)
    );
  }

  await knob(page);
}

/** The page's own resize knob, against the library's handle. */
async function knob(page: EditPage): Promise<void> {
  const { browser, evaluate, settle, ready, need, ED, STORE, drag } = page;
  const { toScreen, check, shotBoth, geometry, ORIGIN } = page;
  await browser.goto(`${ORIGIN}/edit.html?knob`);
  check('the editor is drawn with a resize knob of its own', await ready());
  const KNOB_DOC: DiagramDoc = {
    version: 1,
    kind: 'flowchart',
    nodes: [
      { id: 'ka', label: 'Alpha', x: 0, y: 0, w: 140, h: 60 },
      { id: 'kb', label: 'Beta', x: 400, y: 260, w: 140, h: 60 },
    ],
    edges: [{ id: 'kab', from: 'ka', to: 'kb' }],
  };
  await evaluate(`${STORE()}.load(${JSON.stringify(KNOB_DOC)})`);
  await need(`${ED()}.getGeometry()?.nodes.length === 2`);
  await evaluate(`${ED()}.viewport.set({ x: 200, y: 160, zoom: 1 })`);
  await evaluate(`${STORE()}.select(['ka'])`);
  await settle();
  const KNOB = '.resize-knob';
  await need(
    `(() => { const k = document.querySelector('${KNOB}'); return !!k && getComputedStyle(k).visibility !== 'hidden'; })()`
  );
  const knobAt = () =>
    evaluate<Point>(
      `(() => { const r = document.querySelector('${KNOB}').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`
    );
  const box = async () => {
    const n = (await geometry()).nodes.find(m => m.id === 'ka');
    return n ? { w: n.w, h: n.h } : null;
  };
  const by = { x: 60, y: 40 };
  const plus = (p: Point) => ({ x: p.x + by.x, y: p.y + by.y });
  const undo = async () => {
    await evaluate(`${STORE()}.undo(); ${STORE()}.select(['ka'])`);
    await settle();
  };

  // The library's own handle, for what the knob must match.
  const handle = await evaluate<Point>(
    `(() => { const h = ${ED()}.getOverlay().handles.find(m => m.handle === 'se'); return { x: h.x, y: h.y }; })()`
  );
  const start = await toScreen(handle);
  await drag(start, plus(start), 12);
  await settle();
  const library = await box();
  await undo();

  const k = await knobAt();
  const away = Math.hypot(k.x - start.x, k.y - start.y);
  await drag(k, plus(k), 12);
  await settle();
  const mouseBox = await box();
  const focused = await evaluate<boolean>(
    `document.activeElement === document.querySelector('.edit-canvas svg')`
  );
  check(
    'a drag of the knob, away from the node, resizes it as the handle does',
    library !== null &&
      library.w === 200 &&
      library.h === 100 &&
      JSON.stringify(mouseBox) === JSON.stringify(library) &&
      away > 10,
    `handle ${JSON.stringify(library)}, knob ${JSON.stringify(mouseBox)}, ${away.toFixed(0)} px apart`
  );
  check('and the canvas has the keys after it', focused);
  await shotBoth('overlays-knob');
  await undo();

  // By finger: the same drag, touched.
  const f = await knobAt();
  const touch = async (kind: 'start' | 'move' | 'end', points: Point[]) => {
    const fingers: Finger[] = points.map((p, i) => ({
      x: p.x,
      y: p.y,
      id: 7 + i,
    }));
    if (browser.touch) await browser.touch(kind, fingers);
    else await evaluate(pageTouch(kind, fingers));
  };
  await touch('start', [f]);
  for (let i = 1; i <= 12; i++) {
    await touch('move', [
      { x: f.x + (by.x * i) / 12, y: f.y + (by.y * i) / 12 },
    ]);
    await Bun.sleep(16);
  }
  await touch('end', []);
  await settle();
  const fingerBox = await box();
  check(
    'a finger on the knob resizes it as the handle does',
    JSON.stringify(fingerBox) === JSON.stringify(library),
    `finger ${JSON.stringify(fingerBox)}`
  );
}

if (import.meta.main) await runAlone(run);
