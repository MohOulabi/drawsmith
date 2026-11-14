// Loading a Mermaid import, selecting, and dragging a node with its edges and frame following.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/select.ts                  (from examples/react-vite)
//   bun scripts/edit/select.ts --engine webkit

import { SHIFT } from '@drawsmith/checks/browser';
import type { DiagramDoc, Rect } from '@drawsmith/core';
import {
  edgesThroughNodes,
  routingProblems,
} from '../../../../packages/core/src/routing/test-checks.ts';
import { type EditPage, runAlone } from './page.ts';

/** Loading a Mermaid import, selecting, and dragging a node with its edges and frame following. */
export async function run(page: EditPage): Promise<void> {
  const {
    browser,
    evaluate,
    settle,
    need,
    shot,
    ED,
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
    endsOnOutline,
    frameOf,
    holds,
    ORIGIN,
    check,
  } = page;

  // Load.
  console.log('\nloading');
  await browser.goto(`${ORIGIN}/edit.html`);
  check('the editor draws the architecture sample', await ready());
  await evaluate('document.fonts.ready.then(() => true)');
  await settle();
  const loadedDoc = JSON.parse(await doc()) as DiagramDoc;
  const firstGeometry = await geometry();
  check(
    'every node of the Mermaid import has a position after the first layout',
    loadedDoc.nodes.every(
      n => n.hidden || (n.x !== undefined && n.y !== undefined)
    ),
    `${loadedDoc.nodes.filter(n => n.x !== undefined).length} of ${loadedDoc.nodes.length}`
  );
  check(
    'the positions are where the nodes are drawn',
    firstGeometry.nodes.every(b => {
      const n = loadedDoc.nodes.find(m => m.id === b.id);
      return n?.x === b.x && n?.y === b.y;
    })
  );
  check(
    'that first layout is not an undo step',
    !(await state()).canUndo &&
      (await evaluate<boolean>(
        "document.querySelector('.edit-tools button').disabled"
      ))
  );
  await shot('01-loaded');

  // Selecting.
  console.log('\nselecting');
  // Every node of this sample sits in a subgraph, drawn as a frame: a
  // frame is a container, so a click on a node selects the node, and a
  // click on the frame's title selects the frame.
  await click(await centerOf('W'));
  const one = (await state()).selection;
  check(
    'a click on a node inside a frame selects the node',
    one.join() === 'W',
    JSON.stringify(one)
  );
  await click(await centerOf('CDN'), SHIFT);
  const two = (await state()).selection;
  check('Shift-click adds', two.join() === 'W,CDN', JSON.stringify(two));
  const readout = await evaluate<string>(
    "document.querySelector('.edit-selection').textContent"
  );
  const told = await evaluate<string>(
    "document.querySelector('.drawsmith-canvas [role=status]').textContent"
  );
  check(
    'the readout and the status region say what is selected',
    readout === '2 nodes selected' && told === readout,
    `${readout} / ${told}`
  );
  await shot('02-selection');
  await click(await centerOf('CDN'), SHIFT);
  check(
    'Shift-click on a selected element takes it out',
    (await state()).selection.join() === 'W'
  );
  const client = (await geometry()).groups.find(g => g.id === 'Client');
  if (!client) throw new Error('no Client frame');
  await click(await toScreen({ x: client.x + 20, y: client.y + 14 }));
  const titled = (await state()).selection;
  check(
    "a click on a frame's title selects the frame",
    titled.join() === 'Client',
    JSON.stringify(titled)
  );
  await click(await centerOf('PAY'));
  check(
    'a click on a node in another frame selects that node',
    (await state()).selection.join() === 'PAY'
  );
  await click({ x: 1300, y: 860 });
  check(
    'a click on empty canvas clears',
    (await state()).selection.length === 0
  );

  // The selection rectangle, round the whole Data group.
  const g0 = await geometry();
  const dataFrame = g0.groups.find(g => g.id === 'Data');
  if (!dataFrame) throw new Error('no Data frame');
  const m0 = await toScreen({ x: dataFrame.x - 14, y: dataFrame.y - 14 });
  const m1 = await toScreen({
    x: dataFrame.x + dataFrame.w + 14,
    y: dataFrame.y + dataFrame.h + 14,
  });
  await drag(m0, m1, 10, { hold: true });
  check(
    'the selection rectangle is drawn while the pointer moves',
    await evaluate<boolean>("!!document.querySelector('.drawsmith-marquee')")
  );
  await shot('03-marquee');
  await mouse('mouseReleased', m1);
  await settle();
  const boxed = (await state()).selection;
  const dataDoc = JSON.parse(await doc()) as DiagramDoc;
  check(
    'it selects the frame that lies inside, and not its members as well',
    boxed.includes('Data') &&
      !boxed.includes('Services') &&
      !boxed.some(id => dataDoc.nodes.find(n => n.id === id)?.group === 'Data'),
    JSON.stringify(boxed)
  );
  await click({ x: 1300, y: 860 });

  // Dragging a node in a frame, with its edges and its frame following.
  console.log('\ndragging');
  const before = await doc();
  const beforeGeometry = JSON.stringify(await geometry());
  const from = await centerOf('ORD');
  // Down past the bottom of its group, into open canvas.
  const to = { x: from.x + 20, y: from.y + 290 };
  const mid: string[] = [];
  let midChecked = 0;
  let framesHeld = true;
  let letGo = false;
  let movedMid = false;
  await drag(from, to, 24, {
    hold: true,
    each: async step => {
      if (step % 6 !== 0) return;
      const g = await geometry();
      const d = JSON.parse(await doc()) as DiagramDoc;
      const ends = endsOnOutline(g, d, 'ORD');
      midChecked += ends.checked;
      mid.push(...ends.off.map(o => `step ${step}: ${o}`));
      const box = g.nodes.find(n => n.id === 'ORD');
      // Its frame follows it while its centre is within 24 units of where
      // the frame was, and lets it go after that.
      const was = frameOf(
        JSON.parse(beforeGeometry),
        JSON.parse(before),
        'ORD'
      );
      const inside =
        !!box &&
        !!was &&
        box.x + box.w / 2 <= was.x + was.w + 24 &&
        box.y + box.h / 2 <= was.y + was.h + 24;
      const held = holds(frameOf(g, d, 'ORD'), box);
      if (inside !== held) framesHeld = false;
      if (!inside) letGo = true;
      if (
        box &&
        JSON.stringify(box) !==
          JSON.stringify(
            JSON.parse(beforeGeometry).nodes.find(
              (n: Rect & { id: string }) => n.id === 'ORD'
            )
          )
      )
        movedMid = true;
    },
  });
  await shot('04-mid-drag');
  check('the node moves while it is dragged', movedMid);
  check(
    'its edges end on its outline in frames sampled mid-drag',
    midChecked > 0 && mid.length === 0,
    `${midChecked} ends checked${mid.length ? `; off: ${mid.slice(0, 4).join(', ')}` : ''}`
  );
  check(
    'its frame grows to hold it until it has left, then lets it go',
    framesHeld && letGo
  );
  await mouse('mouseReleased', to);
  await settle();
  await shot('05-after-drop');
  const after = await doc();
  const dropped = await geometry();
  const droppedDoc = JSON.parse(after) as DiagramDoc;
  check('the drop changed the document', after !== before);
  const through = edgesThroughNodes(droppedDoc, dropped);
  const touched = new Set(
    droppedDoc.edges
      .filter(e => e.from === 'ORD' || e.to === 'ORD')
      .map(e => e.id)
  );
  const problems = routingProblems(droppedDoc, dropped).filter(p =>
    [...touched].some(id => p.includes(`edge ${id} `))
  );
  check(
    'on drop no edge runs through a node',
    through.length === 0,
    through.slice(0, 3).join('; ')
  );
  check(
    "on drop the dragged node's edges pass the routing checks",
    problems.length === 0,
    problems.slice(0, 3).join('; ')
  );
  check(
    'dropped on open canvas it belongs to no frame',
    droppedDoc.nodes.find(n => n.id === 'ORD')?.group === undefined
  );
  const afterDrop = await state();
  check('one drag is one undo step', afterDrop.canUndo && !afterDrop.gesture);
  await evaluate("document.querySelector('.edit-tools button').click()");
  await need(
    `${ED()}.getGeometry().nodes.find(n => n.id === 'ORD').y === ${JSON.stringify(JSON.parse(before).nodes.find((n: { id: string }) => n.id === 'ORD').y)}`
  );
  check('Undo puts the document back byte for byte', (await doc()) === before);
  check('and that was the only step', !(await state()).canUndo);
  check(
    'and the picture with it',
    JSON.stringify((await geometry()).nodes) ===
      JSON.stringify(JSON.parse(beforeGeometry).nodes)
  );
  await evaluate("document.querySelectorAll('.edit-tools button')[1].click()");
  await settle();
  check('Redo brings the drag back', (await doc()) === after);
  await evaluate("document.querySelector('.edit-tools button').click()");
  await settle();

  // Escape mid-drag.
  const beforeEscape = await doc();
  await ready();
  const escapeGeometry = JSON.stringify(await geometry());
  const pay = await centerOf('PAY');
  await drag(pay, { x: pay.x + 90, y: pay.y - 60 }, 12, { hold: true });
  const moving = await doc();
  await key('Escape', 'Escape', 27);
  await mouse('mouseReleased', { x: pay.x + 90, y: pay.y - 60 });
  await settle();
  const escaped = await doc();
  const escapedGeometry = JSON.stringify(await geometry());
  check(
    'Escape mid-drag is as if the drag never happened',
    moving !== beforeEscape &&
      escaped === beforeEscape &&
      escapedGeometry === escapeGeometry &&
      !(await state()).canUndo,
    `moved mid-drag: ${moving !== beforeEscape}, document back: ${escaped === beforeEscape}, picture back: ${escapedGeometry === escapeGeometry}`
  );
}

if (import.meta.main) await runAlone(run);
