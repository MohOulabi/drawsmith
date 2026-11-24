// A frame moved by its body and sized by its handles.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/frame-body.ts                  (from examples/react-vite)
//   bun scripts/edit/frame-body.ts --engine webkit

import type { DiagramDoc, Point, Rect } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

/* A frame fitted round two nodes with room between them, and a loose
   node beside it. */
const FRAMED: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  groups: [{ id: 'F', label: 'Intake' }],
  nodes: [
    { id: 'a', label: 'Receive', x: 0, y: 0, group: 'F' },
    { id: 'b', label: 'Check', x: 320, y: 0, group: 'F' },
    { id: 'c', label: 'Notify', x: 0, y: 260 },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
};

/** A frame moved by its body and sized by its handles. */
export async function run(page: EditPage): Promise<void> {
  const {
    errors,
    evaluate,
    settle,
    need,
    shot,
    ED,
    STORE,
    doc,
    state,
    geometry,
    toScreen,
    click,
    drag,
    EXACT,
    check,
  } = page;

  console.log("\na frame's body and handles");
  {
    const errorsBefore = errors.length;
    await evaluate(`${STORE()}.load(${JSON.stringify(FRAMED)})`);
    await need(
      `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry()?.groups.length === 1`
    );
    await evaluate(`${ED()}.viewport.set({ x: 200, y: 200, zoom: 1 })`);
    await settle();
    const read = async () => JSON.parse(await doc()) as DiagramDoc;
    const frame = async (): Promise<Rect> => {
      const b = (await geometry()).groups.find(g => g.id === 'F');
      if (!b) throw new Error('no frame');
      return b;
    };
    const node = async (id: string) =>
      (await read()).nodes.find(n => n.id === id);
    /** A point of the frame's body between its two nodes, where the
     *  line between them is not. */
    const body = async (): Promise<Point> => {
      const g = await geometry();
      const a = g.nodes.find(n => n.id === 'a');
      const b = g.nodes.find(n => n.id === 'b');
      if (!a || !b) throw new Error('no nodes');
      return { x: (a.x + a.w + b.x) / 2, y: a.y + a.h + 6 };
    };
    const marquee = () =>
      evaluate<boolean>(`${ED()}.getOverlay().marquee !== null`);

    // Not selected: a drag from the body draws the rectangle and moves
    // nothing, and a click there selects the frame.
    const from = await body();
    const first = await toScreen(from);
    let drew = false;
    await drag(first, { x: first.x + 60, y: first.y + 40 }, 6, {
      each: async () => {
        drew = drew || (await marquee());
      },
    });
    check(
      'a drag from the body of a frame that is not selected draws the selection rectangle',
      drew &&
        JSON.stringify(await read()) === JSON.stringify(FRAMED) &&
        !(await state()).canUndo
    );
    await click(first);
    check(
      'a click on the body selects the frame',
      JSON.stringify((await state()).selection) === '["F"]'
    );
    await shot('frame-body-1-selected');

    // Selected: the same drag moves the frame with what it holds.
    const was = await frame();
    drew = false;
    await drag(first, { x: first.x + 60, y: first.y + 40 }, 6, {
      modifiers: EXACT,
      each: async () => {
        drew = drew || (await marquee());
      },
    });
    await need(`${ED()}.getStatus() === 'ok'`);
    await settle();
    const moved = await frame();
    const a = await node('a');
    const b = await node('b');
    check(
      'a drag from the body of a selected frame moves it with everything in it',
      !drew &&
        a?.x === 60 &&
        a.y === 40 &&
        b?.x === 380 &&
        b.y === 40 &&
        Math.abs(moved.x - was.x - 60) < 0.5 &&
        Math.abs(moved.y - was.y - 40) < 0.5 &&
        JSON.stringify((await state()).selection) === '["F"]',
      `${JSON.stringify(a)} ${JSON.stringify(moved)}`
    );
    await evaluate(`${STORE()}.undo()`);
    await need(`${ED()}.getStatus() === 'ok'`);
    await settle();
    check(
      'and one undo puts it all back',
      JSON.stringify(await read()) === JSON.stringify(FRAMED)
    );

    // Fitted, it has its handles, and the first drag of one gives it
    // bounds of its own, never smaller than what it holds.
    type Handle = { handle: string; x: number; y: number };
    const handles = () =>
      evaluate<Handle[]>(
        `JSON.parse(JSON.stringify(${ED()}.getOverlay().handles))`
      );
    const shown = await handles();
    const se = shown.find(h => h.handle === 'se');
    check(
      'a frame fitted round its members shows its eight handles',
      shown.length === 8 && !!se,
      `${shown.length} handles`
    );
    if (!se) return;
    const fitted = await frame();
    const grip = await toScreen(se);
    await drag(grip, { x: grip.x + 70, y: grip.y + 50 }, 8, {
      modifiers: EXACT,
    });
    await need(`${ED()}.getStatus() === 'ok'`);
    await settle();
    const sized = (await read()).groups?.[0];
    const drawn = await frame();
    check(
      'dragging a handle gives the frame bounds of its own, and it is drawn by them',
      sized?.w !== undefined &&
        sized.h !== undefined &&
        Math.abs(sized.w - fitted.w - 70) <= 1 &&
        Math.abs(sized.h - fitted.h - 50) <= 1 &&
        drawn.w === sized.w &&
        drawn.h === sized.h &&
        (await handles()).length === 8,
      `${JSON.stringify(sized)} from ${JSON.stringify(fitted)}`
    );
    await shot('frame-body-2-sized');
    const nw = (await handles()).find(h => h.handle === 'nw');
    if (!nw) return;
    const corner = await toScreen(nw);
    await drag(corner, { x: corner.x + 400, y: corner.y + 300 }, 8, {
      modifiers: EXACT,
    });
    await need(`${ED()}.getStatus() === 'ok'`);
    await settle();
    const small = await frame();
    check(
      'and it never becomes smaller than what it holds',
      small.x <= fitted.x + 1 &&
        small.y <= fitted.y + 1 &&
        small.x + small.w >= fitted.x + fitted.w - 1 &&
        small.y + small.h >= fitted.y + fitted.h - 1,
      `${JSON.stringify(small)} holds ${JSON.stringify(fitted)}`
    );
    check(
      'nothing was logged while moving and sizing a frame by its body and handles',
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 3).join(' | ')
    );
  }
}

if (import.meta.main) await runAlone(run);
