// What a person may do: each switch, and read-only.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/policy.ts                  (from examples/react-vite)
//   bun scripts/edit/policy.ts --engine webkit

import { CTRL, META, SHIFT } from '@drawsmith/checks/browser';
import type { DiagramDoc, Point, Rect } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

/** What a person may do: each switch, and read-only. */
export async function run(page: EditPage): Promise<void> {
  const {
    browser,
    errors,
    evaluate,
    settle,
    shot,
    ED,
    STORE,
    doc,
    state,
    geometry,
    ready,
    toScreen,
    centerOf,
    mouse,
    click,
    drag,
    key,
    ORIGIN,
    check,
  } = page;

  // What a person may do: each switch, and read-only, as the store holds
  // them. Each keeps its gesture and keys from starting; selecting and the
  // view keep working, and the status region says nothing that did not
  // happen.
  console.log('\nwhat a person may do');
  {
    await browser.goto(`${ORIGIN}/edit.html`);
    check('the editor draws the sample for the switches', await ready());
    await evaluate('document.fonts.ready.then(() => true)');
    await settle();
    const errorsBefore = errors.length;
    const status = () =>
      evaluate<string>(
        "document.querySelector('.drawsmith-canvas [role=status]').textContent"
      );
    const policy = (json: string) =>
      evaluate(`${STORE()}.setPolicy(${json})`).then(settle);
    const focusCanvas = () =>
      evaluate("document.querySelector('.edit-canvas svg').focus()");
    const g = await geometry();
    const [first, second] = g.nodes;
    if (!first || !second) throw new Error('too few nodes');
    /** The right connection point of node `id` on screen. */
    async function rightOf(id: string): Promise<Point> {
      const b = (await geometry()).nodes.find(n => n.id === id) as Rect;
      const zoom = await evaluate<number>(`${ED()}.viewport.get().zoom`);
      return toScreen({ x: b.x + b.w + 20 / zoom, y: b.y + b.h / 2 });
    }
    const drawnHandles = () =>
      evaluate<number>(
        "document.querySelectorAll('.drawsmith-handles rect').length"
      );
    const drawnPoints = () =>
      evaluate<number>(
        "document.querySelectorAll('.drawsmith-connect circle').length"
      );
    const fieldOpen = () =>
      evaluate<boolean>("!!document.querySelector('.drawsmith-text-field')");
    /** Selects `id` by a click, so the status region says it. */
    async function pick(id: string): Promise<string> {
      await click(await centerOf(id));
      await focusCanvas();
      await settle();
      return status();
    }

    // Resize off: a selected node shows no handles.
    await policy('{ abilities: { resize: false } }');
    await pick(first.id);
    check(
      'with resize off a selected node shows no resize handles',
      (await drawnHandles()) === 0 &&
        (await evaluate<number>(`${ED()}.getOverlay().handles.length`)) === 0
    );
    await policy('{}');
    await evaluate(`${STORE()}.select([])`);
    await pick(first.id);
    check(
      'and turned back on in place they are drawn again',
      (await drawnHandles()) === 8
    );

    // Connect off: no points, and a drag from where one was adds no edge.
    await pick(first.id);
    const pointsOn = await drawnPoints();
    await policy('{ abilities: { connect: false } }');
    await pick(first.id);
    const edges = (JSON.parse(await doc()) as DiagramDoc).edges.length;
    const pointsShown = await drawnPoints();
    await drag(await rightOf(first.id), await centerOf(second.id), 10);
    check(
      'with connect off no connection points are drawn and a drag draws no edge',
      pointsOn > 0 &&
        pointsShown === 0 &&
        (JSON.parse(await doc()) as DiagramDoc).edges.length === edges,
      `${pointsOn} points on, ${pointsShown} off`
    );

    // Move off: a drag only selects; arrows move nothing.
    await policy('{ abilities: { move: false } }');
    await evaluate(`${STORE()}.select([])`);
    const before = await doc();
    const from = await centerOf(second.id);
    await drag(from, { x: from.x + 120, y: from.y + 60 }, 10);
    const afterDrag = await state();
    await focusCanvas();
    await key('ArrowRight', 'ArrowRight', 39);
    await key('ArrowDown', 'ArrowDown', 40, SHIFT);
    await Bun.sleep(700);
    check(
      'with move off a drag only selects, and the arrows move nothing',
      (await doc()) === before &&
        afterDrag.selection.join() === second.id &&
        !afterDrag.canUndo,
      JSON.stringify(afterDrag)
    );

    // Edit text off: no field by double click, Enter or typing.
    await policy('{ abilities: { editText: false } }');
    const said = await pick(first.id);
    await mouse('mousePressed', await centerOf(first.id), 0, false, {
      clickCount: 2,
    });
    await mouse('mouseReleased', await centerOf(first.id), 0, false, {
      clickCount: 2,
    });
    await settle();
    const byDouble = await fieldOpen();
    await focusCanvas();
    await key('Enter', 'Enter', 13);
    await key('x', 'KeyX', 88, 0, { text: 'x' });
    check(
      'with editText off no text field opens, by double click, Enter or typing',
      !byDouble && !(await fieldOpen()) && (await doc()) === before
    );

    // Delete off: Delete and Backspace leave the selection where it is.
    await policy('{ abilities: { delete: false } }');
    const selected = await pick(first.id);
    await key('Delete', 'Delete', 46);
    await key('Backspace', 'Backspace', 8);
    check(
      'with delete off Delete and Backspace change nothing',
      (await doc()) === before && (await state()).selection.join() === first.id
    );
    check(
      'and the status region says only the selection',
      (await status()) === selected && said === selected,
      `${await status()} / ${selected}`
    );

    // Read-only: everything above, paste and undo too, while selecting
    // and the view still answer.
    await focusCanvas();
    await evaluate(`${STORE()}.setPolicy({})`);
    await evaluate(`${STORE()}.select(['${second.id}'])`);
    await key('ArrowRight', 'ArrowRight', 39);
    await Bun.sleep(700);
    await key('Escape', 'Escape', 27);
    const edited = await doc();
    await policy('{ readOnly: true }');
    await pick(first.id);
    const ro = {
      handles: await drawnHandles(),
      points: await drawnPoints(),
      canUndo: (await state()).canUndo,
    };
    const at = await centerOf(second.id);
    await drag(at, { x: at.x + 100, y: at.y + 50 }, 10);
    const roSelection = (await state()).selection.join();
    await focusCanvas();
    for (const [k, code, vk] of [
      ['Delete', 'Delete', 46],
      ['ArrowLeft', 'ArrowLeft', 37],
      ['Enter', 'Enter', 13],
      ['x', 'KeyX', 88],
    ] as const)
      await key(k, code, vk, 0, k === 'x' ? { text: 'x' } : {});
    const apple = await evaluate<boolean>(
      '/Mac|iPhone|iPad/.test(navigator.platform)'
    );
    await key('z', 'KeyZ', 90, apple ? META : CTRL);
    await key('d', 'KeyD', 68, apple ? META : CTRL);
    await evaluate(`(() => {
      const svg = document.querySelector('.edit-canvas svg');
      const data = new DataTransfer();
      data.setData('text/plain', JSON.stringify({ version: 1, nodes: [{ id: 'pasted', label: 'Pasted', x: 0, y: 0 }], edges: [] }));
      svg.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
      const mermaid = new DataTransfer();
      mermaid.setData('text/plain', 'flowchart LR\\n  R1 --> R2');
      svg.dispatchEvent(new ClipboardEvent('paste', { clipboardData: mermaid, bubbles: true, cancelable: true }));
    })()`);
    await Bun.sleep(500);
    check(
      'read-only draws no handles or points and keeps undo off',
      ro.handles === 0 && ro.points === 0 && !ro.canUndo,
      JSON.stringify(ro)
    );
    check(
      'and no drag, key, undo, duplicate or paste changes the document',
      (await doc()) === edited && !(await fieldOpen())
    );
    check('while a press still selects', roSelection === second.id);
    await evaluate(`${STORE()}.selectAll()`);
    const view = await evaluate<{ x: number; y: number }>(
      `(() => { const v = ${ED()}.viewport.get(); return { x: v.x, y: v.y }; })()`
    );
    await mouse('mouseMoved', at);
    for (let i = 0; i < 5; i++) {
      await browser.wheel(at, 0, 40);
      await Bun.sleep(16);
    }
    await settle();
    const moved = await evaluate<{ x: number; y: number }>(
      `(() => { const v = ${ED()}.viewport.get(); return { x: v.x, y: v.y }; })()`
    );
    check(
      'and selecting everything and panning still work',
      (await state()).selection.length > 2 &&
        (moved.x !== view.x || moved.y !== view.y),
      `${JSON.stringify(view)} -> ${JSON.stringify(moved)}`
    );
    const words = await status();
    check(
      'and the status region says nothing was done',
      !/deleted|moved|pasted|added|connected|undone/i.test(words),
      words
    );
    await shot('abilities-read-only');
    await policy('{}');
    check(
      'and turned off in place the editor edits again',
      (await state()).canUndo
    );
    check(
      'no console errors from the switches',
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
    );
  }
}

if (import.meta.main) await runAlone(run);
