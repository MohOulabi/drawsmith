// Resizing one node with a handle.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/resize.ts                  (from examples/react-vite)
//   bun scripts/edit/resize.ts --engine webkit

import type { DiagramDoc, Point } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

/** Resizing one node with a handle. */
export async function run(page: EditPage): Promise<void> {
  const {
    evaluate,
    settle,
    need,
    ED,
    STORE,
    doc,
    state,
    geometry,
    toScreen,
    mouse,
    click,
    drag,
    shotBoth,
    endsOnOutline,
    frameOf,
    holds,
    EXACT,
    check,
  } = page;

  // Resizing with a handle.
  console.log('\nresizing');
  {
    await evaluate(`${STORE()}.select(['W'])`);
    await settle();
    const handles = await evaluate<{ handle: string; x: number; y: number }[]>(
      `${ED()}.getOverlay().handles.map(h => ({ handle: h.handle, x: h.x, y: h.y }))`
    );
    const drawn = await evaluate<number>(
      "document.querySelectorAll('.drawsmith-handles rect').length"
    );
    check(
      'a selected node shows eight handles',
      handles.length === 8 && drawn === 8,
      `${handles.length} in the overlay, ${drawn} drawn`
    );
    await shotBoth('12-handles');
    const se = handles.find(h => h.handle === 'se');
    if (!se) throw new Error('no se handle');
    const cursor = async (at: Point) => {
      await mouse('mouseMoved', at);
      await settle();
      return evaluate<string>(
        "getComputedStyle(document.querySelector('.edit-canvas svg')).cursor"
      );
    };
    const seAt = await toScreen(se);
    check(
      'the handle shows the resize cursor',
      (await cursor(seAt)) === 'nwse-resize'
    );
    const beforeResize = await doc();
    const box0 = (await geometry()).nodes.find(n => n.id === 'W');
    if (!box0) throw new Error('no W');
    const zoom = await evaluate<number>(`${ED()}.viewport.get().zoom`);
    const to = { x: seAt.x + 80 * zoom, y: seAt.y + 40 * zoom };
    const off: string[] = [];
    let checked = 0;
    await drag(seAt, to, 10, {
      hold: true,
      modifiers: EXACT,
      each: async step => {
        if (step % 5 !== 0) return;
        const g = await geometry();
        const d = JSON.parse(await doc()) as DiagramDoc;
        const ends = endsOnOutline(g, d, 'W');
        checked += ends.checked;
        off.push(...ends.off.map(o => `step ${step}: ${o}`));
      },
    });
    await shotBoth('13-mid-resize');
    await mouse('mouseReleased', to, EXACT);
    await settle();
    const resized = (JSON.parse(await doc()) as DiagramDoc).nodes.find(
      n => n.id === 'W'
    );
    const g1 = await geometry();
    const box1 = g1.nodes.find(n => n.id === 'W');
    check(
      'a handle drag resizes the node',
      resized?.w === Math.round(box0.w + 80) &&
        resized?.h === Math.round(box0.h + 40) &&
        resized?.x === box0.x &&
        resized?.y === box0.y &&
        box1?.w === resized?.w,
      JSON.stringify(
        resized && { x: resized.x, y: resized.y, w: resized.w, h: resized.h }
      )
    );
    const ends = endsOnOutline(g1, JSON.parse(await doc()) as DiagramDoc, 'W');
    check(
      'its edges stay on its outline while it is resized and after',
      checked > 0 &&
        off.length === 0 &&
        ends.checked > 0 &&
        ends.off.length === 0,
      `${checked + ends.checked} ends checked${off.length + ends.off.length ? `; off: ${[...off, ...ends.off].slice(0, 4).join(', ')}` : ''}`
    );
    check(
      'its frame still holds it',
      holds(frameOf(g1, JSON.parse(await doc()) as DiagramDoc, 'W'), box1)
    );
    check('the resize is one undo step', (await state()).canUndo);
    await evaluate("document.querySelector('.edit-tools button').click()");
    await need(
      `${ED()}.getGeometry().nodes.find(n => n.id === 'W').w === ${box0.w}`
    );
    check(
      'Undo puts the document back byte for byte',
      (await doc()) === beforeResize && !(await state()).canUndo
    );
    await click({ x: 1300, y: 860 });
  }
}

if (import.meta.main) await runAlone(run);
