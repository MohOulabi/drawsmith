// Resizing several together with one box of handles.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/resize-many.ts                  (from examples/react-vite)
//   bun scripts/edit/resize-many.ts --engine webkit

import { join } from 'node:path';
import { ALT, type Finger, SHIFT } from '@drawsmith/checks/browser';
import { pageTouch } from '@drawsmith/checks/events';
import type { DiagramDoc, Point, Rect } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

/** Resizing several together with one box of handles. */
export async function run(page: EditPage): Promise<void> {
  const {
    browser,
    errors,
    evaluate,
    settle,
    need,
    ED,
    STORE,
    doc,
    geometry,
    ready,
    toScreen,
    centerOf,
    mouse,
    drag,
    key,
    endsOnOutline,
    holds,
    ENGINE,
    pictures,
    EXACT,
    ORIGIN,
    check,
  } = page;

  // Resizing several together: one box of eight handles round what is
  // selected, a corner drag scaling places and sizes, the modifiers, the
  // least size, Escape, one undo step and a finger.
  console.log('\nresizing several together');
  {
    await browser.goto(`${ORIGIN}/edit.html`);
    await ready();
    const errorsBefore = errors.length;
    /* Four nodes in a square, a frame fitted round a fifth, and a node
       further off that stays; the box round the five selected runs from
       p's top left corner to the frame's bottom right. */
    const MANY: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      groups: [{ id: 'F', label: 'Frame' }],
      nodes: [
        { id: 'p', label: 'Plan', x: 0, y: 0, w: 120, h: 60 },
        { id: 'q', label: 'Build', x: 200, y: 0, w: 120, h: 60 },
        { id: 'r', label: 'Test', x: 0, y: 140, w: 120, h: 60 },
        { id: 's', label: 'Ship', x: 200, y: 140, w: 120, h: 60 },
        { id: 'u', label: 'Inside', x: 420, y: 70, w: 120, h: 60, group: 'F' },
        { id: 'far', label: 'Far', x: 900, y: 0, w: 120, h: 60 },
      ],
      edges: [
        { id: 'pq', from: 'p', to: 'q' },
        { id: 'rs', from: 'r', to: 's' },
        { id: 'qu', from: 'q', to: 'u' },
        { id: 'sfar', from: 's', to: 'far' },
      ],
    };
    const SELECTED = ['p', 'q', 'r', 's', 'F'];
    const load = async () => {
      await evaluate(`${STORE()}.load(${JSON.stringify(MANY)})`);
      await need(
        `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry()?.nodes.length === ${MANY.nodes.length}`
      );
      await evaluate(`${ED()}.viewport.set({ x: 160, y: 200, zoom: 1 })`);
      await evaluate(`${STORE()}.select(${JSON.stringify(SELECTED)})`);
      await settle();
    };
    await load();
    const start = await doc();
    const current = async () => JSON.parse(await doc()) as DiagramDoc;
    const nodeOf = async (id: string) =>
      (await current()).nodes.find(n => n.id === id);
    const steps = () =>
      evaluate<number>(`${STORE()}.getState().history.undo.length`);
    const box = () =>
      evaluate<Rect | null>(
        `(() => { const b = ${ED()}.getOverlay().resizeBox; return b ? { x: b.x, y: b.y, w: b.w, h: b.h } : null; })()`
      );
    const handle = async (h: string) => {
      const p = await evaluate<Point | null>(
        `(() => { const x = ${ED()}.getOverlay().handles.find(m => m.handle === '${h}'); return x ? { x: x.x, y: x.y } : null; })()`
      );
      return p ? toScreen(p) : null;
    };
    const zoomNow = () => evaluate<number>(`${ED()}.viewport.get().zoom`);
    /** Undoes, and waits for the picture to show the document. */
    const undo = async () => {
      await evaluate(`${STORE()}.undo()`);
      await need(
        `${ED()}.getStatus() === 'ok' && ${STORE()}.getState().doc.nodes.every(n => { const b = ${ED()}.getGeometry().nodes.find(g => g.id === n.id); return b && b.x === n.x && b.y === n.y && b.w === n.w && b.h === n.h; })`
      );
      await settle();
    };
    const unhold = async (p: Point) => {
      await mouse('mouseMoved', p, 0);
      await settle();
    };
    async function pictureBoth(name: string): Promise<void> {
      if (!pictures) return;
      await settle();
      await Bun.write(
        join(pictures, `${name}-light.${ENGINE}.png`),
        await browser.screenshot()
      );
      await evaluate(
        "document.documentElement.classList.add('dark'); document.documentElement.classList.remove('light')"
      );
      await settle();
      await Bun.write(
        join(pictures, `${name}-dark.${ENGINE}.png`),
        await browser.screenshot()
      );
      await evaluate(
        "document.documentElement.classList.remove('dark'); document.documentElement.classList.add('light')"
      );
      await settle();
    }

    const b0 = await box();
    const drawn = await evaluate<{
      handles: number;
      boxes: number;
      outlines: number;
    }>(
      `({ handles: document.querySelectorAll('.drawsmith-handles rect').length, boxes: document.querySelectorAll('.drawsmith-resize-box').length, outlines: ${ED()}.getOverlay().selection.length })`
    );
    check(
      'several selected show one box of eight handles round them, and each keeps its own outline',
      !!b0 &&
        b0.x === 0 &&
        b0.y === 0 &&
        drawn.handles === 8 &&
        drawn.boxes === 1 &&
        drawn.outlines === SELECTED.length,
      `${JSON.stringify(b0)}; ${JSON.stringify(drawn)}`
    );
    await pictureBoth('resize-many-1-before');
    const seCursor = await handle('se');
    if (seCursor) await mouse('mouseMoved', seCursor);
    await settle();
    check(
      'its corner handle shows the resize cursor',
      (await evaluate<string>(
        "getComputedStyle(document.querySelector('.edit-canvas svg')).cursor"
      )) === 'nwse-resize'
    );

    // A corner drag half as far again as the box: everything half as
    // large again, about the opposite corner.
    const se = await handle('se');
    if (se && b0) {
      const z = await zoomNow();
      const stepsBefore = await steps();
      const to = { x: se.x + (b0.w / 2) * z, y: se.y + (b0.h / 2) * z };
      await drag(se, to, 12, { modifiers: EXACT });
      await unhold(to);
      const d = await current();
      const at = (id: string) => d.nodes.find(n => n.id === id);
      const near = (a: number | undefined, b: number) =>
        a !== undefined && Math.abs(a - b) <= 1;
      const p = at('p');
      const q = at('q');
      const s = at('s');
      const u = at('u');
      check(
        'a corner drag scales places and sizes together about the opposite corner',
        p?.x === 0 &&
          p.y === 0 &&
          near(p.w, 180) &&
          near(p.h, 90) &&
          near(q?.x, 300) &&
          near(s?.x, 300) &&
          near(s?.y, 210) &&
          near(u?.x, 630) &&
          near(u?.w, 180),
        JSON.stringify([p, q, s, u].map(n => n && [n.x, n.y, n.w, n.h]))
      );
      check(
        'the node outside the box stays, and the frame is fitted round its member again',
        JSON.stringify(at('far')) ===
          JSON.stringify(MANY.nodes.find(n => n.id === 'far')) &&
          JSON.stringify(d.groups) === JSON.stringify(MANY.groups),
        JSON.stringify(d.groups)
      );
      const g = await geometry();
      const fb = g.groups.find(f => f.id === 'F');
      const ub = g.nodes.find(n => n.id === 'u');
      check(
        'the lines follow and the frame holds what it holds',
        holds(fb, ub) && endsOnOutline(g, d, 'q').off.length === 0
      );
      const step = await evaluate<{ command?: string; ids?: string[] }>(
        `(() => { const s = ${STORE()}.getState().history.undo[0].name; return { command: s.command, ids: s.ids && [...s.ids] }; })()`
      );
      check(
        'the drop is one undo step named for the elements it resized',
        (await steps()) === stepsBefore + 1 &&
          step.command === 'resizeSelection' &&
          step.ids?.length === SELECTED.length,
        JSON.stringify(step)
      );
      await pictureBoth('resize-many-2-after');
      await undo();
      check('undo puts the document back', (await doc()) === start);
    } else check('a corner handle round several', false);

    // Shift keeps the box's proportions; Alt sizes from its centre.
    const e = await handle('e');
    if (e && b0) {
      const z = await zoomNow();
      await drag(e, { x: e.x + (b0.w / 2) * z, y: e.y }, 10, {
        modifiers: SHIFT,
      });
      await unhold(e);
      const p = await nodeOf('p');
      check(
        'Shift on a side handle keeps the proportions, growing the other way about the middle',
        p !== undefined &&
          Math.abs((p.w ?? 0) - 180) <= 1 &&
          Math.abs((p.h ?? 0) - 90) <= 1 &&
          (p.y ?? 0) < 0,
        JSON.stringify(p)
      );
      await undo();
      const e2 = await handle('e');
      if (e2) {
        await drag(e2, { x: e2.x + 60 * z, y: e2.y }, 10, {
          modifiers: ALT,
        });
        await unhold(e2);
        const pa = await nodeOf('p');
        const right = (await current()).nodes.find(n => n.id === 's');
        check(
          'Alt sizes from the centre of the box, and copies nothing',
          pa?.x !== undefined &&
            pa.x < 0 &&
            Math.abs(pa.x + 60) <= 1 &&
            pa.y === 0 &&
            pa.h === 60 &&
            (await current()).nodes.length === MANY.nodes.length &&
            Math.abs((right?.x ?? 0) - (-60 + (200 * (b0.w + 120)) / b0.w)) <=
              1,
          JSON.stringify(pa)
        );
        await undo();
      }
    } else check('a side handle round several', false);

    // The moving edge snaps to what stays, with guides; Cmd or Ctrl puts
    // it exactly.
    const e3 = await handle('e');
    if (e3) {
      const z = await zoomNow();
      // Toward far's left edge at 900, the box's right edge comes within
      // the snapping reach of it.
      const b = (await box()) as Rect;
      const reach = { x: e3.x + (900 - 3 - (b.x + b.w)) * z, y: e3.y };
      await drag(e3, reach, 10, { hold: true });
      const guides = await evaluate<number>(
        `${ED()}.getOverlay().guides.length`
      );
      await mouse('mouseReleased', reach);
      await settle();
      const snapped = await nodeOf('u');
      await undo();
      const e4 = (await handle('e')) as Point;
      await drag(e4, reach, 10, { modifiers: EXACT, hold: true });
      const exactGuides = await evaluate<number>(
        `${ED()}.getOverlay().guides.length`
      );
      await mouse('mouseReleased', reach, EXACT);
      await settle();
      await unhold(reach);
      const exact = await nodeOf('u');
      check(
        'the moving edge snaps to a box that stays, with a guide, and with Cmd or Ctrl goes exactly where it is put',
        guides > 0 &&
          exactGuides === 0 &&
          JSON.stringify(snapped) !== JSON.stringify(exact),
        `${guides} guides then ${exactGuides}; ${JSON.stringify(snapped)} then ${JSON.stringify(exact)}`
      );
      await undo();
    }

    // Never below a part's least size: the whole box stops.
    const nw = await handle('nw');
    const se2 = await handle('se');
    if (se2 && nw) {
      const far = { x: nw.x - 40, y: nw.y - 40 };
      await drag(se2, far, 14, { modifiers: EXACT });
      await unhold(far);
      const d = await current();
      const sizes = ['p', 'q', 'r', 's'].map(id => {
        const n = d.nodes.find(m => m.id === id);
        return { w: n?.w ?? 0, h: n?.h ?? 0 };
      });
      const scene = await evaluate<string>(
        `JSON.stringify(${ED()}.getScene().items.filter(i => i.part === 'node'))`
      );
      const ws = sizes.map(z => z.w);
      check(
        'shrunk past nothing, the box stops at the first least size and the arrangement keeps its shape',
        Math.max(...ws) - Math.min(...ws) <= 1 &&
          ws.every(w => w > 1 && w < 120) &&
          !scene.includes('…'),
        JSON.stringify(sizes)
      );
      await undo();
    }

    // Escape puts everything back.
    const se3 = await handle('se');
    if (se3) {
      await drag(se3, { x: se3.x + 120, y: se3.y + 80 }, 10, { hold: true });
      const mid = await doc();
      await key('Escape', 'Escape', 27);
      await mouse('mouseReleased', { x: se3.x + 120, y: se3.y + 80 });
      await settle();
      check(
        'Escape mid-drag puts everything back',
        mid !== start && (await doc()) === start
      );
    }

    // By finger: the handle is hit off its middle, outward from the box.
    let fingerId = 300;
    const finger = async (kind: 'start' | 'move' | 'end', points: Point[]) => {
      const fingers: Finger[] = points.map((p, i) => ({
        x: p.x,
        y: p.y,
        id: fingerId + i,
      }));
      if (browser.touch) await browser.touch(kind, fingers);
      else await evaluate(pageTouch(kind, fingers));
    };
    const se4 = await handle('se');
    if (se4) {
      const stepsBefore = await steps();
      const from = { x: se4.x + 12, y: se4.y + 12 };
      fingerId += 2;
      await finger('start', [from]);
      for (let i = 1; i <= 10; i++) {
        await finger('move', [{ x: from.x + 12 * i, y: from.y + 6 * i }]);
        await Bun.sleep(16);
      }
      await finger('end', []);
      await settle();
      const p = await nodeOf('p');
      check(
        'a finger on a corner handle scales them together, as one undo step',
        (p?.w ?? 0) > 120 && (await steps()) === stepsBefore + 1,
        JSON.stringify(p)
      );
      await undo();
      await mouse('mouseMoved', { x: 1300, y: 860 });
    }

    // From far away: the same box, the same size on screen; a box too thin
    // for its handles moves when pressed inside.
    await evaluate(`${ED()}.viewport.set({ x: 400, y: 300, zoom: 0.25 })`);
    await settle();
    const farHandles = await evaluate<number>(
      "document.querySelectorAll('.drawsmith-handles rect').length"
    );
    const side = await evaluate<number>(
      "document.querySelector('.drawsmith-handles rect').getBoundingClientRect().width"
    );
    // Larger while the last press was a finger's.
    const expected = (await evaluate<boolean>(`${ED()}.getOverlay().touch`))
      ? 12
      : 8;
    check(
      'at a far zoom the box keeps its eight handles, the same size on screen',
      farHandles === 8 && Math.abs(side - expected) < 1.5,
      `${farHandles} handles, ${side.toFixed(1)} px`
    );
    await pictureBoth('resize-many-3-far');
    // A row of two at a tenth: 32 by 6 pixels on screen.
    await evaluate(`${STORE()}.select(['p', 'q'])`);
    await evaluate(`${ED()}.viewport.set({ x: 600, y: 400, zoom: 0.1 })`);
    await settle();
    const names = await evaluate<string[]>(
      `${ED()}.getOverlay().handles.map(h => h.handle)`
    );
    const pMid = await centerOf('p');
    await drag(pMid, { x: pMid.x + 20, y: pMid.y + 10 }, 6, {
      modifiers: EXACT,
    });
    await unhold(pMid);
    const moved = await nodeOf('p');
    check(
      'a box too thin on screen for its handles moves when pressed inside, and leaves out the handles that would overlap',
      moved?.w === 120 &&
        (moved.x ?? 0) > 0 &&
        !names.includes('e') &&
        !names.includes('w'),
      `${JSON.stringify(moved)}; ${names.join(' ')}`
    );
    check(
      'no errors on the page',
      errors.length === errorsBefore,
      errors.slice(errorsBefore).join(' | ')
    );
  }
}

if (import.meta.main) await runAlone(run);
