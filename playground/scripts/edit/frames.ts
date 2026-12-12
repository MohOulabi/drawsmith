// Frames by hand.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/frames.ts                  (from playground)
//   bun scripts/edit/frames.ts --engine webkit

import { CTRL, SHIFT } from '@drawsmith/checks/browser';
import type { DiagramDoc, Point, Rect } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

/** Frames by hand. */
export async function run(page: EditPage): Promise<void> {
  const {
    browser,
    evaluate,
    settle,
    until,
    need,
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
    shotBoth,
    key,
    holds,
    EXACT,
    ORIGIN,
    check,
  } = page;

  // Frames by hand: dropping into and out of them, Cmd or Ctrl to keep
  // membership, nesting, an emptied frame, locks and one step in paint
  // order by key, collapsing, what a drag draws on top, and snapping like
  // lines only.
  console.log('\nframes by hand');
  {
    const META = 4;
    const FMOD = (await evaluate<boolean>(
      '/Mac|iPhone|iPad/.test(navigator.platform)'
    ))
      ? META
      : CTRL;
    const FRAMES: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      groups: [
        { id: 'F1', label: 'Intake' },
        { id: 'F2', label: 'Billing' },
        { id: 'F4', label: 'Archive', x: 0, y: 420, w: 1000, h: 420 },
      ],
      nodes: [
        { id: 'n1', label: 'Receive', x: 0, y: 0, group: 'F1' },
        { id: 'n2', label: 'Check', x: 200, y: 0, group: 'F1' },
        { id: 'n4', label: 'Notify', x: 340, y: 240 },
        { id: 'n3', label: 'Invoice', x: 520, y: 0, group: 'F2' },
        { id: 'n5', label: 'Charge', x: 820, y: 0, group: 'F2' },
        { id: 'n6', label: 'Store', x: 60, y: 520, group: 'F4' },
      ],
      edges: [
        { id: 'e12', from: 'n1', to: 'n2' },
        { id: 'e23', from: 'n2', to: 'n3' },
        { id: 'e35', from: 'n3', to: 'n5' },
        { id: 'e41', from: 'n4', to: 'n1' },
        { id: 'e64', from: 'n6', to: 'n4' },
        { id: 'e43', from: 'n4', to: 'n3' },
      ],
    };
    await browser.goto(`${ORIGIN}/edit.html`);
    await ready();
    const load = async (d: DiagramDoc) => {
      await evaluate(`${STORE()}.load(${JSON.stringify(d)})`);
      await need(
        `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().nodes.length === ${d.nodes.length} && ${ED()}.getGeometry().nodes.every(n => n.id !== 'GW')`
      );
      await evaluate(`${ED()}.viewport.fit()`);
      await settle();
    };
    await load(FRAMES);
    const groupOf = async (id: string) =>
      (JSON.parse(await doc()) as DiagramDoc).nodes.find(n => n.id === id)
        ?.group;
    const parentOf = async (id: string) =>
      (JSON.parse(await doc()) as DiagramDoc).groups?.find(g => g.id === id)
        ?.group;
    const frameBox = async (id: string) =>
      (await geometry()).groups.find(g => g.id === id);
    const nodeBox = async (id: string) =>
      (await geometry()).nodes.find(n => n.id === id);
    const dropId = () =>
      evaluate<string | null>(`${ED()}.getOverlay().drop?.id ?? null`);
    /** Waits until the picture is drawn again from the document. */
    const redrawn = (test: string) =>
      until(`${ED()}.getStatus() === 'ok' && (${test})`);

    // A node from one frame dropped on another.
    const f2 = await frameBox('F2');
    const n3 = await nodeBox('n3');
    if (!f2 || !n3) throw new Error('no F2');
    // Open space inside Billing, between its two nodes.
    const intoF2 = await toScreen({ x: n3.x + n3.w + 40, y: n3.y + n3.h / 2 });
    const beforeMove = await doc();
    const beforeMoveGeometry = JSON.stringify(await geometry());
    const n2From = await centerOf('n2');
    await drag(n2From, intoF2, 16, { hold: true });
    const aimedWhileHeld = await dropId();
    await key('Escape', 'Escape', 27);
    await mouse('mouseReleased', intoF2);
    await settle();
    check(
      'Escape mid-drag over another frame puts positions and membership back byte for byte',
      aimedWhileHeld === 'F2' &&
        (await doc()) === beforeMove &&
        JSON.stringify(await geometry()) === beforeMoveGeometry &&
        !(await state()).canUndo,
      `aimed at ${aimedWhileHeld}`
    );
    let aimed: string | null = null;
    await drag(n2From, intoF2, 16, {
      hold: true,
      each: async step => {
        if (step === 16) aimed = await dropId();
      },
    });
    const f1Mid = await frameBox('F1');
    const n2Mid = await nodeBox('n2');
    const outlined = await evaluate<number>(
      "document.querySelectorAll('.drawsmith-overlay .drawsmith-drop').length"
    );
    await shotBoth('15-drop-target');
    await mouse('mouseReleased', intoF2);
    await settle();
    check(
      'the frame under the pointer is outlined mid-drag',
      aimed === 'F2' && outlined === 1,
      `aimed at ${aimed}, ${outlined} outlines drawn`
    );
    check(
      'the frame the node left no longer stretches after it mid-drag',
      !!f1Mid && !!n2Mid && f1Mid.x + f1Mid.w < n2Mid.x,
      `F1 ${JSON.stringify(f1Mid)}, n2 ${JSON.stringify(n2Mid)}`
    );
    await redrawn(
      `${STORE()}.getState().doc.nodes.find(n => n.id === 'n2').group === 'F2' && ${ED()}.getGeometry().groups.find(g => g.id === 'F2').x <= ${ED()}.getGeometry().nodes.find(n => n.id === 'n2').x`
    );
    await Bun.sleep(100);
    const movedDoc = await doc();
    const f1After = await frameBox('F1');
    const n2After = await nodeBox('n2');
    check(
      'a node dropped on another frame belongs to it, and its old frame does not reach it',
      (await groupOf('n2')) === 'F2' &&
        !!f1After &&
        !!n2After &&
        !holds(f1After, n2After) &&
        holds(await frameBox('F2'), n2After),
      `n2 in ${await groupOf('n2')}`
    );
    await shotBoth('16-after-drop');
    await evaluate("document.querySelector('.edit-tools button').click()");
    await redrawn(
      `JSON.stringify(${STORE()}.getState().doc) === ${JSON.stringify(beforeMove)}`
    );
    check(
      'one undo puts positions and membership back byte for byte',
      (await doc()) === beforeMove && !(await state()).canUndo
    );
    await evaluate(
      "document.querySelectorAll('.edit-tools button')[1].click()"
    );
    await redrawn(`${STORE()}.getState().canUndo`);
    check('and redo brings the drop back', (await doc()) === movedDoc);
    await Bun.sleep(100);

    // A small move inside a frame keeps the node there.
    const n3c = await centerOf('n3');
    await drag(n3c, { x: n3c.x + 12, y: n3c.y + 10 }, 6);
    check(
      'a small move inside its frame keeps the node in it',
      (await groupOf('n3')) === 'F2'
    );

    // Out onto open canvas: no frame. Intake is left empty and stays.
    const f1Before = await frameBox('F1');
    const n1c = await centerOf('n1');
    const openSpot = await toScreen({ x: 1300, y: 200 });
    await drag(n1c, openSpot, 16);
    await redrawn(
      `${STORE()}.getState().doc.groups.find(g => g.id === 'F1').w !== undefined && ${ED()}.getGeometry().groups.some(g => g.id === 'F1' && g.w === ${STORE()}.getState().doc.groups.find(g => g.id === 'F1').w)`
    );
    await Bun.sleep(200);
    const emptied = (JSON.parse(await doc()) as DiagramDoc).groups?.find(
      g => g.id === 'F1'
    );
    check(
      'a node dropped on open canvas belongs to no frame',
      (await groupOf('n1')) === undefined
    );
    check(
      'the frame it left empty stays, where it was, with a box of its own',
      !!emptied &&
        !!f1Before &&
        emptied.x === Math.round(f1Before.x) &&
        emptied.y === Math.round(f1Before.y) &&
        (emptied.w ?? 0) >= 160 &&
        !!(await frameBox('F1')),
      JSON.stringify(emptied)
    );

    // With Cmd or Ctrl held, over a frame, membership stays.
    const n4c = await centerOf('n4');
    await drag(n4c, intoF2, 16, {
      modifiers: FMOD,
      hold: true,
    });
    const aimedWithMod = await dropId();
    await mouse('mouseReleased', intoF2, FMOD);
    await settle();
    check(
      'with Cmd or Ctrl held a node dropped over a frame keeps its parent, and no frame is outlined',
      (await groupOf('n4')) === undefined && aimedWithMod === null,
      `n4 in ${await groupOf('n4')}, aimed at ${aimedWithMod}`
    );
    await evaluate("document.querySelector('.edit-tools button').click()");
    await redrawn(
      `${STORE()}.getState().doc.nodes.find(n => n.id === 'n4').x === 340`
    );

    // A frame dragged into another nests, and never into itself.
    const f1Now = await frameBox('F1');
    const f4 = await frameBox('F4');
    if (!f1Now || !f4) throw new Error('no F1 or F4');
    const title = await toScreen({ x: f1Now.x + 14, y: f1Now.y + 10 });
    await click(title);
    const pickedFrame = (await state()).selection.join(',');
    const selfAims: (string | null)[] = [];
    await drag(title, { x: title.x + 20, y: title.y + 14 }, 6, {
      each: async () => {
        selfAims.push(await dropId());
      },
    });
    await settle();
    check(
      'a frame dragged over itself is never its own drop target',
      pickedFrame === 'F1' &&
        !selfAims.includes('F1') &&
        (await parentOf('F1')) === undefined,
      `selected ${pickedFrame}; aimed at ${selfAims.join(',')}`
    );
    const titleNow = { x: title.x + 20, y: title.y + 14 };
    const intoF4 = await toScreen({ x: f4.x + f4.w - 260, y: f4.y + 120 });
    await drag(titleNow, intoF4, 16);
    await redrawn(
      `${STORE()}.getState().doc.groups.find(g => g.id === 'F1').group === 'F4'`
    );
    check(
      'a frame dropped into another nests in it',
      (await parentOf('F1')) === 'F4'
    );

    // Lock by key: it can be selected, not dragged or deleted.
    await evaluate("document.querySelector('.edit-canvas svg').focus()");
    await evaluate(`${STORE()}.select(['n3'])`);
    await key('L', 'KeyL', 76, SHIFT | FMOD);
    const lockedNow = (JSON.parse(await doc()) as DiagramDoc).nodes.find(
      n => n.id === 'n3'
    )?.locked;
    await evaluate(`${STORE()}.clearSelection()`);
    const n3Locked = await centerOf('n3');
    await click(n3Locked);
    const pickedLocked = (await state()).selection.join(',');
    const n3Before = await nodeBox('n3');
    // A drag on a locked node draws the selection rectangle instead.
    let rectangle = false;
    await drag(n3Locked, { x: n3Locked.x + 80, y: n3Locked.y + 60 }, 8, {
      each: async () => {
        rectangle ||= await evaluate<boolean>(`!!${ED()}.getOverlay().marquee`);
      },
    });
    await evaluate(`${STORE()}.select(['n3'])`);
    await key('Delete', 'Delete', 46);
    const n3After = await nodeBox('n3');
    const stillThere = (JSON.parse(await doc()) as DiagramDoc).nodes.some(
      n => n.id === 'n3'
    );
    check(
      'the lock chord locks the selection: still selectable, not dragged (a drag on it draws the selection rectangle) or deleted',
      lockedNow === true &&
        pickedLocked === 'n3' &&
        rectangle &&
        n3Before?.x === n3After?.x &&
        n3Before?.y === n3After?.y &&
        stillThere,
      `locked ${lockedNow}, selected ${pickedLocked}, rectangle ${rectangle}`
    );
    await key('L', 'KeyL', 76, SHIFT | FMOD);
    check(
      'and the chord unlocks it',
      (JSON.parse(await doc()) as DiagramDoc).nodes.find(n => n.id === 'n3')
        ?.locked === undefined
    );

    // One step in paint order.
    const order = async () =>
      (JSON.parse(await doc()) as DiagramDoc).nodes.map(n => n.id);
    await evaluate(`${STORE()}.select(['n4'])`);
    const o0 = await order();
    await key(']', 'BracketRight', 221, FMOD);
    const o1 = await order();
    await key('[', 'BracketLeft', 219, FMOD);
    const o2 = await order();
    const behind = (JSON.parse(await doc()) as DiagramDoc).nodes.find(
      n => n.id === 'n4'
    )?.backdrop;
    // n4 overlaps nothing: no step forward has anything to pass, and the
    // step back finds it at the edge and takes it behind the lines.
    check(
      'with nothing overlapping, the one-step chords pass nothing, and the step back crosses the lines at once',
      o1.join() === o0.join() &&
        o2.join() === o0.join() &&
        behind === true &&
        (await evaluate<string>('location.pathname')) === '/edit.html',
      `${o0.join()} -> ${o1.join()} -> ${o2.join()}, behind ${behind}`
    );
    await evaluate(`${STORE()}.undo()`);
    await need(
      `${ED()}.getStatus() === 'ok' && !${STORE()}.getState().doc.nodes.find(n => n.id === 'n4').backdrop`
    );
    await settle();

    // A dragged node is drawn above the node it passes over.
    const n6 = await centerOf('n6');
    const n4At = await centerOf('n4');
    const drawnOrder = () =>
      evaluate<string[]>(
        "[...document.querySelectorAll('.edit-canvas [data-drawsmith-kind=node]')].map(e => e.getAttribute('data-drawsmith-id'))"
      );
    await drag(n4At, n6, 12, { hold: true, modifiers: EXACT });
    const midOrder = await drawnOrder();
    const onTop = await evaluate<string | null>(
      `document.elementFromPoint(${n6.x}, ${n6.y})?.closest('[data-drawsmith-kind]')?.getAttribute('data-drawsmith-id') ?? null`
    );
    await shotBoth('17-dragged-on-top');
    await key('Escape', 'Escape', 27);
    await mouse('mouseReleased', n6, 1);
    await settle();
    const afterOrder = await drawnOrder();
    check(
      'a dragged node is drawn above the node it passes over',
      midOrder.indexOf('n4') > midOrder.indexOf('n6') && onTop === 'n4',
      `${midOrder.join()}; on top at n6: ${onTop}`
    );
    check(
      'and is back in document order afterwards',
      afterOrder.join() === (await order()).join(),
      afterOrder.join()
    );

    // Collapsing a frame by key, moving it, opening it by a double click.
    const f2Open = await frameBox('F2');
    const members = ['n2', 'n3', 'n5'];
    const relative = async (frame: Rect | undefined) => {
      const g = await geometry();
      return members.map(id => {
        const b = g.nodes.find(n => n.id === id);
        return b && frame ? [b.x - frame.x, b.y - frame.y] : null;
      });
    };
    const relBefore = JSON.stringify(await relative(f2Open));
    if (!f2Open) throw new Error('no F2');
    await click(await toScreen({ x: f2Open.x + 14, y: f2Open.y + 10 }));
    await key('l', 'KeyL', 76, 1);
    await redrawn(
      `!!document.querySelector('.edit-canvas [data-drawsmith-part=collapsed][data-drawsmith-id=F2]')`
    );
    const folded = await frameBox('F2');
    const foldedDoc = JSON.parse(await doc()) as DiagramDoc;
    const g = await geometry();
    // n2, n3 and n5 are all in Billing now: only the edge from Notify is
    // drawn, to the box.
    const attached = ['e43', 'e23', 'e35'].map(id =>
      g.edges.find(e => e.id === id)
    );
    const onFold = (p: Point | undefined) =>
      !!p &&
      !!folded &&
      p.x >= folded.x - 1 &&
      p.x <= folded.x + folded.w + 1 &&
      p.y >= folded.y - 1 &&
      p.y <= folded.y + folded.h + 1;
    const e43 = attached[0]?.points.at(-1);
    const shownNodes = await evaluate<string[]>(
      "[...document.querySelectorAll('.edit-canvas [data-drawsmith-kind=node]')].map(e => e.getAttribute('data-drawsmith-id'))"
    );
    check(
      'a collapsed frame draws as one box with its edges attached',
      foldedDoc.groups?.find(x => x.id === 'F2')?.collapsed === true &&
        !shownNodes.includes('n3') &&
        onFold(e43) &&
        attached[1] === undefined &&
        attached[2] === undefined,
      `edge e43 ends at ${JSON.stringify(e43)}, box ${JSON.stringify(folded)}`
    );
    await shotBoth('18-collapsed');
    if (!folded) throw new Error('no folded box');
    const grip = await toScreen({
      x: folded.x + folded.w / 2,
      y: folded.y + folded.h / 2,
    });
    const zoomF = await evaluate<number>(`${ED()}.viewport.get().zoom`);
    await drag(grip, { x: grip.x + 60 * zoomF, y: grip.y + 40 * zoomF }, 8, {
      modifiers: EXACT,
    });
    await redrawn(
      `${ED()}.getGeometry().groups.find(g => g.id === 'F2').x !== ${folded.x}`
    );
    const movedFold = await frameBox('F2');
    const movedDocF = JSON.parse(await doc()) as DiagramDoc;
    const dx =
      (movedDocF.nodes.find(n => n.id === 'n3')?.x ?? 0) -
      (foldedDoc.nodes.find(n => n.id === 'n3')?.x ?? 0);
    check(
      'and moves as one, members with it',
      !!movedFold &&
        movedFold.x - folded.x === dx &&
        members.every(id => {
          const a = movedDocF.nodes.find(n => n.id === id);
          const b = foldedDoc.nodes.find(n => n.id === id);
          return (
            (a?.x ?? 0) - (b?.x ?? 0) === dx &&
            (a?.y ?? 0) - (b?.y ?? 0) === movedFold.y - folded.y
          );
        }),
      `box moved ${movedFold ? movedFold.x - folded.x : '?'}, members ${dx}`
    );
    const dbl = await toScreen({
      x: (movedFold?.x ?? 0) + 20,
      y: (movedFold?.y ?? 0) + 20,
    });
    for (const type of ['mousePressed', 'mouseReleased'] as const)
      await mouse(type, dbl, 0, false, { clickCount: 2 });
    await redrawn(
      `${ED()}.getGeometry().nodes.length > 0 && !!document.querySelector('.edit-canvas [data-drawsmith-kind=node][data-drawsmith-id=n3]')`
    );
    await Bun.sleep(100);
    const opened = await frameBox('F2');
    check(
      'a double click expands it with every member where it was relative to the frame',
      (JSON.parse(await doc()) as DiagramDoc).groups?.find(x => x.id === 'F2')
        ?.collapsed === undefined &&
        JSON.stringify(await relative(opened)) === relBefore,
      `${relBefore} -> ${JSON.stringify(await relative(opened))}`
    );

    // Snapping pairs edges with edges and centres with centres.
    await load({
      version: 1,
      kind: 'flowchart',
      nodes: [
        { id: 'p', label: 'P', x: 0, y: 0, w: 160, h: 60 },
        { id: 'q', label: 'Q', x: 400, y: 200, w: 160, h: 100 },
      ],
      edges: [],
    });
    const zs = await evaluate<number>(`${ED()}.viewport.get().zoom`);
    const qFrom = await centerOf('q');
    const qy = async (askTop: number) => {
      const to = { x: qFrom.x + 30, y: qFrom.y + (askTop - 200) * zs };
      await drag(qFrom, to, 8, { hold: true });
      await settle();
      const y = (JSON.parse(await doc()) as DiagramDoc).nodes.find(
        n => n.id === 'q'
      )?.y;
      const lines = await evaluate<string[]>(
        `${ED()}.getOverlay().guides.filter(g => g.type === 'align' && g.axis === 'y').map(g => g.side + '@' + g.at)`
      );
      await key('Escape', 'Escape', 27);
      await mouse('mouseReleased', to);
      await settle();
      return { y, lines };
    };
    const off = 3 / zs;
    // P's middle is at 30: a top asked 3 px below it stays put.
    const topToMiddle = await qy(30 + off);
    // A top asked 3 px below P's top lines up with it.
    const topToTop = await qy(off);
    // Q's middle asked 3 px below P's middle (Q's top at -20) lines up.
    const middleToMiddle = await qy(-20 + off);
    check(
      "a node's top never snaps to a neighbour's centre line",
      topToMiddle.y === Math.round(30 + off) && topToMiddle.lines.length === 0,
      JSON.stringify(topToMiddle)
    );
    check(
      'top to top and centre to centre still snap',
      topToTop.y === 0 &&
        topToTop.lines.includes('start@0') &&
        middleToMiddle.y === -20 &&
        middleToMiddle.lines.includes('center@30'),
      `${JSON.stringify(topToTop)} ${JSON.stringify(middleToMiddle)}`
    );
  }
}

if (import.meta.main) await runAlone(run);
