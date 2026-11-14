// Adding nodes, the view and the menu from outside the canvas.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/place.ts                  (from examples/react-vite)
//   bun scripts/edit/place.ts --engine webkit

import { SHIFT } from '@drawsmith/checks/browser';
import type { DiagramDoc, Point, Rect } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

/** Adding nodes, the view and the menu from outside the canvas. */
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
    state,
    geometry,
    ready,
    toScreen,
    centerOf,
    mouse,
    click,
    drag,
    key,
    EXACT,
    ORIGIN,
    check,
  } = page;

  // Adding nodes, the view and the menu from outside the canvas.
  {
    console.log('\nadding nodes, the view and the menu');
    await browser.goto(`${ORIGIN}/edit.html`);
    await ready();
    const PLACE_DOC: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      groups: [{ id: 'PF', label: 'Frame', x: 600, y: 200, w: 400, h: 300 }],
      nodes: [
        { id: 'pa', label: 'Alpha', x: 0, y: 0 },
        { id: 'pb', label: 'Beta', x: 300, y: 0 },
        { id: 'pc', label: 'Gamma', x: 660, y: 260, group: 'PF' },
      ],
      edges: [{ id: 'pab', from: 'pa', to: 'pb' }],
    };
    await evaluate(`${STORE()}.load(${JSON.stringify(PLACE_DOC)})`);
    await need(
      `${ED()}.getGeometry()?.nodes.some(n => n.id === 'pc') && ${ED()}.getGeometry().nodes.length === 3`
    );
    await settle();
    const ids = () =>
      evaluate<string[]>(`${STORE()}.getState().doc.nodes.map(n => n.id)`);
    const nodeOf = (id: string) =>
      evaluate<DiagramDoc['nodes'][number] | undefined>(
        `${STORE()}.getState().doc.nodes.find(n => n.id === ${JSON.stringify(id)})`
      );
    const centerOfSel = (selector: string) =>
      evaluate<Point>(
        `(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`
      );
    const zoomNow = () => evaluate<number>(`${ED()}.viewport.get().zoom`);
    const readout = () =>
      evaluate<string>("document.querySelector('.edit-zoom').textContent");
    /** The node that is new since `before`, once it is drawn. */
    async function newNode(before: string[]) {
      await need(
        `${STORE()}.getState().doc.nodes.length > ${before.length}`,
        5000
      );
      const id = (await ids()).find(i => !before.includes(i)) ?? '';
      await need(
        `${ED()}.getGeometry().nodes.some(n => n.id === ${JSON.stringify(id)})`,
        5000
      );
      await settle();
      const g = await geometry();
      return {
        id,
        box: g.nodes.find(n => n.id === id),
        node: await nodeOf(id),
      };
    }
    async function rightClick(at: Point): Promise<void> {
      for (const type of [
        'mouseMoved',
        'mousePressed',
        'mouseReleased',
      ] as const)
        await mouse(type, at, 0, false, { button: 'right' });
      await settle();
    }

    // The zoom buttons, outside the canvas.
    const z0 = await zoomNow();
    const r0 = await readout();
    await click(await centerOfSel('button[aria-label="Zoom out"]'));
    await need(`${ED()}.viewport.get().zoom < ${z0 - 0.01}`, 3000);
    await settle();
    const z1 = await zoomNow();
    check(
      'the zoom out button zooms out, and the readout follows',
      z1 < z0 && (await readout()) === `${Math.round(z1 * 100)}%`,
      `${z0} (${r0}) -> ${z1} (${await readout()})`
    );
    await click(await centerOfSel('button[aria-label="Zoom in"]'));
    await need(`${ED()}.viewport.get().zoom > ${z1 + 0.01}`, 3000);
    await settle();
    check('and zoom in zooms in', (await zoomNow()) > z1);
    await click(await centerOfSel('button[aria-label="Zoom out"]'));
    await need(`${ED()}.viewport.get().zoom < ${z1 + 0.01}`, 3000);
    await settle();

    // Click to place, under the pointer, and one undo. The pointer is at
    // a whole pixel, as a mouse gives it and as WebKit takes it.
    const emptyAt = await toScreen({ x: 150, y: 350 });
    const empty = { x: Math.round(emptyAt.x), y: Math.round(emptyAt.y) };
    const before1 = await ids();
    await click(
      await centerOfSel('.edit-palette button[data-shape="diamond"]')
    );
    check(
      'a shape button arms the canvas',
      (await evaluate<string>(`${ED()}.getTool()`)) === 'place'
    );
    // Alt held, so nothing snaps and the middle is exactly the pointer.
    await mouse('mouseMoved', empty, EXACT);
    await settle();
    const ghost = await evaluate<{ box: Rect } | null>(
      `${ED()}.getOverlay().ghost`
    );
    check('a ghost follows the pointer', ghost !== null);
    await shot('30-place-ghost');
    await click(empty, EXACT);
    const placed = await newNode(before1);
    const at = await evaluate<Point>(
      `(() => { const p = ${ED()}.viewport.toCanvas(${empty.x}, ${empty.y}); return { x: p.x, y: p.y }; })()`
    );
    check(
      'a click places the node centred under the pointer, selected, and the tool goes back',
      placed.node?.shape === 'diamond' &&
        !!placed.box &&
        Math.abs(placed.box.x + placed.box.w / 2 - at.x) <= 1 &&
        Math.abs(placed.box.y + placed.box.h / 2 - at.y) <= 1 &&
        (await state()).selection.join() === placed.id &&
        (await evaluate<string>(`${ED()}.getTool()`)) === 'select',
      JSON.stringify({ box: placed.box, at })
    );
    await shot('31-placed');
    await evaluate("document.querySelector('.edit-tools button').click()");
    await settle();
    check(
      'one undo takes it away',
      (await ids()).join() === before1.join(),
      (await ids()).join()
    );

    // Dragging in from the palette.
    const before2 = await ids();
    const from = await centerOfSel(
      '.edit-palette button[data-shape="ellipse"]'
    );
    await drag(from, empty, 12, { hold: true });
    await settle();
    check(
      'a drag from the palette shows a ghost over the canvas',
      (await evaluate<boolean>(`${ED()}.getOverlay().ghost !== null`)) &&
        (await evaluate<boolean>(`${ED()}.place.get()?.shape === 'ellipse'`))
    );
    await shot('32-drag-in');
    await mouse('mouseReleased', empty);
    await settle();
    const dropped = await newNode(before2);
    check(
      'and letting go places it, with nothing left armed',
      dropped.node?.shape === 'ellipse' &&
        (await evaluate<boolean>(`${ED()}.place.get() === null`)) &&
        (await evaluate<string>(`${ED()}.getTool()`)) === 'select'
    );

    // Let go outside the canvas.
    const before3 = await ids();
    const rectButton = await centerOfSel(
      '.edit-palette button[data-shape="rect"]'
    );
    await drag(rectButton, empty, 8, { hold: true });
    const shown = await evaluate<boolean>(
      `${ED()}.getOverlay().ghost !== null`
    );
    // Back out over the bar, still pressed, and let go there.
    const away = { x: rectButton.x, y: 20 };
    for (let i = 1; i <= 8; i++) {
      await mouse(
        'mouseMoved',
        {
          x: empty.x + ((away.x - empty.x) * i) / 8,
          y: empty.y + ((away.y - empty.y) * i) / 8,
        },
        0,
        true
      );
      await Bun.sleep(16);
    }
    await mouse('mouseReleased', away);
    await settle();
    await Bun.sleep(150);
    check(
      'letting go outside the canvas adds nothing',
      shown &&
        (await ids()).join() === before3.join() &&
        (await evaluate<boolean>(`${ED()}.getOverlay().ghost === null`))
    );

    // Into a frame.
    const inFrame = await toScreen({ x: 900, y: 450 });
    const before4 = await ids();
    await drag(
      await centerOfSel('.edit-palette button[data-shape="cylinder"]'),
      inFrame,
      12,
      { hold: true }
    );
    await settle();
    const outlined = await evaluate<string | undefined>(
      `${ED()}.getOverlay().drop?.id`
    );
    await shot('33-into-frame');
    await mouse('mouseReleased', inFrame);
    await settle();
    const framed = await newNode(before4);
    check(
      'a node placed over a frame joins it, outlined beforehand',
      outlined === 'PF' && framed.node?.group === 'PF',
      `${outlined} ${framed.node?.group}`
    );

    // The context menu, by right click and by Shift+F10.
    await evaluate(`${STORE()}.clearSelection()`);
    await rightClick(await centerOf('pa'));
    const menu = await evaluate<{
      input: string;
      target: { kind: string; hit?: { id: string } };
      selection: string[];
    } | null>(`${ED()}.getContextMenu()`);
    check(
      'a right click on a node asks for a menu and selects the node',
      menu?.input === 'pointer' &&
        menu.target.hit?.id === 'pa' &&
        (await state()).selection.join() === 'pa' &&
        (await evaluate<boolean>("!!document.querySelector('.edit-menu')")),
      JSON.stringify(menu)
    );
    await shot('34-context-menu');
    await key('Escape', 'Escape', 27);
    check(
      'Escape closes it',
      !(await evaluate<boolean>("!!document.querySelector('.edit-menu')"))
    );
    await evaluate(`${STORE()}.select(['pb'])`);
    await evaluate("document.querySelector('.edit-canvas svg').focus()");
    await key('F10', 'F10', 121, SHIFT);
    const keyed = await evaluate<{ input: string; at: Point } | null>(
      `${ED()}.getContextMenu()`
    );
    const pb = (await geometry()).nodes.find(n => n.id === 'pb');
    check(
      'Shift+F10 asks for one at the selection',
      keyed?.input === 'keyboard' &&
        !!pb &&
        Math.abs(keyed.at.x - (pb.x + pb.w / 2)) < 0.5 &&
        Math.abs(keyed.at.y - (pb.y + pb.h / 2)) < 0.5,
      JSON.stringify(keyed)
    );
    await shot('35-context-menu-keys');
    await key('Escape', 'Escape', 27);
    check(
      'no console errors while adding nodes and using the menu',
      errors.length === 0,
      errors.slice(0, 5).join(' | ')
    );
  }
}

if (import.meta.main) await runAlone(run);
