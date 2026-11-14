// Editing a large diagram above the routing limit.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/large.ts                  (from examples/react-vite)
//   bun scripts/edit/large.ts --engine webkit

import { CTRL } from '@drawsmith/checks/browser';
import type { DiagramDoc, Geometry } from '@drawsmith/core';
import { edgesThroughNodes } from '../../../../packages/core/src/routing/test-checks.ts';
import { carryPath } from '../../../../packages/react/src/editor/session/carry.ts';
import { type EditPage, runAlone } from './page.ts';

/** Editing a large diagram above the routing limit. */
export async function run(page: EditPage): Promise<void> {
  const {
    evaluate,
    settle,
    until,
    shot,
    ED,
    STORE,
    doc,
    geometry,
    centerOf,
    mouse,
    drag,
    chooseSample,
    timeWork,
    frameTimes,
    check,
  } = page;

  // Editing a large diagram. Above the routing limit, edges are carried
  // with their nodes while they move; once a move ends, the edges of a
  // node that moved are routed round every box. Only what is near the view
  // is kept in the page.
  console.log('\nediting a large diagram');
  await chooseSample('large');
  const bigReady = await until(
    `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().nodes.length === 2000`,
    120_000
  );
  check('the 2,000-node sample is drawn again', bigReady);
  if (bigReady) {
    await Bun.sleep(500);
    const gb = await geometry();
    const one = gb.nodes[1000];
    if (one)
      await evaluate(
        `(() => { const v = ${ED()}.viewport; const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); v.set({ x: r.width / 2 - ${one.x + one.w / 2}, y: r.height / 2 - ${one.y + one.h / 2}, zoom: 1 }); })()`
      );
    await settle();
    const kept = await evaluate<{ drawn: number; items: number }>(
      `({ drawn: document.querySelectorAll('.edit-canvas svg [data-drawsmith-kind]').length, items: ${ED()}.getScene().items.length })`
    );
    check(
      'at 100% the canvas keeps only the items near the view in the page',
      kept.drawn > 0 && kept.drawn < kept.items / 2,
      `${kept.drawn} of ${kept.items} items`
    );

    // A move whose carried edges would run through a node, to a spot with
    // room for the node.
    const LMOD = (await evaluate<boolean>(
      '/Mac|iPhone|iPad/.test(navigator.platform)'
    ))
      ? 4
      : CTRL;
    const bigDoc = JSON.parse(await doc()) as DiagramDoc;
    const id = one?.id ?? '';
    const own = bigDoc.edges.filter(e => e.from === id || e.to === id);
    const mine = (list: string[]) =>
      list.filter(t => own.some(e => t.startsWith(`edge ${e.id} `)));
    const carried = (dx: number, dy: number): string[] => {
      const d = { x: dx, y: dy };
      const moved: Geometry = {
        ...gb,
        nodes: gb.nodes.map(n =>
          n.id === id ? { ...n, x: n.x + dx, y: n.y + dy } : n
        ),
        edges: gb.edges.map(p => {
          const e = own.find(o => o.id === p.id);
          return e
            ? carryPath(p, e.from === id ? d : null, e.to === id ? d : null)
            : p;
        }),
      };
      return mine(edgesThroughNodes(bigDoc, moved));
    };
    const room = (dx: number, dy: number) =>
      !!one &&
      gb.nodes.every(
        n =>
          n.id === id ||
          one.x + dx + one.w + 30 < n.x ||
          n.x + n.w + 30 < one.x + dx ||
          one.y + dy + one.h + 30 < n.y ||
          n.y + n.h + 30 < one.y + dy
      );
    let best: { dx: number; dy: number; through: number } | null = null;
    for (const r of [120, 180, 240, 300, 360, 420])
      for (let a = 0; a < 16; a++) {
        const dx = Math.round(r * Math.cos((a * Math.PI) / 8));
        const dy = Math.round(r * Math.sin((a * Math.PI) / 8));
        if (!room(dx, dy)) continue;
        const through = carried(dx, dy).length;
        if (!best || through > best.through) best = { dx, dy, through };
      }
    if (one && best) {
      const from = await centerOf(id);
      const to = { x: from.x + best.dx, y: from.y + best.dy };
      // Cmd or Ctrl held keeps the node in its frame, so the move is only a
      // move.
      await drag(from, to, 30, { modifiers: LMOD, hold: true });
      const dropped = await timeWork(async () => {
        await mouse('mouseReleased', to, LMOD);
        await Bun.sleep(1000);
      });
      console.log(`     the frames after the drop: ${frameTimes(dropped)}`);
      const after = mine(
        edgesThroughNodes(JSON.parse(await doc()), await geometry())
      );
      const at = (await geometry()).nodes.find(n => n.id === id);
      check(
        'after a drop at 2,000 nodes the moved node’s edges do not run through a node',
        after.length === 0 &&
          !!at &&
          Math.abs(at.x - (one.x + best.dx)) <= 8 &&
          Math.abs(at.y - (one.y + best.dy)) <= 8,
        `${own.length} edges; carried, ${best.through} would run through a node; ${after.slice(0, 2).join('; ')}`
      );
      await shot('16-large-drop');
      // The picture follows an undone move at once, without drawing the
      // document again, which would take a frame or more to arrive.
      const undone = await evaluate<{ ms: number; x?: number; y?: number }>(
        `(() => { const t = performance.now(); ${STORE()}.undo(); const ms = performance.now() - t; const b = ${ED()}.getGeometry().nodes.find(n => n.id === ${JSON.stringify(id)}); return { ms, x: b?.x, y: b?.y }; })()`
      );
      await settle();
      check(
        'and undo puts it back at once, without drawing the diagram again',
        undone.x === one.x && undone.y === one.y,
        `${undone.ms.toFixed(1)} ms`
      );
    } else check('a free spot to move a node of the large diagram to', false);
    // A node added beside another in the large diagram, by key: drawn by
    // the paths a diagram that large uses, with its line, in one step.
    {
      const near = one?.id ?? '';
      const nodesBefore = (JSON.parse(await doc()) as DiagramDoc).nodes.length;
      await evaluate(`${STORE()}.select([${JSON.stringify(near)}])`);
      const steps = await evaluate<number>(
        `${STORE()}.getState().history.undo.length`
      );
      const ran = await evaluate<boolean>(
        `${ED()}.perform({ type: 'command', name: 'addConnectedNode', args: { side: 'bottom' } })`
      );
      const made = await evaluate<string>(
        `${STORE()}.getState().selection[0] ?? ''`
      );
      const t0 = Date.now();
      const drawn = await until(
        `(() => { const line = ${STORE()}.getState().doc.edges.find(e => e.to === ${JSON.stringify(made)}); const g = ${ED()}.getGeometry(); return !!line && g.nodes.some(n => n.id === ${JSON.stringify(made)}) && g.edges.some(e => e.id === line.id); })()`,
        30_000
      );
      const ms = Date.now() - t0;
      const nodesAfter = (JSON.parse(await doc()) as DiagramDoc).nodes.length;
      const stepsAfter = await evaluate<number>(
        `${STORE()}.getState().history.undo.length`
      );
      check(
        'at 2,000 nodes a connected node by key is drawn with its line, in one step',
        ran &&
          drawn &&
          nodesAfter === nodesBefore + 1 &&
          stepsAfter === steps + 1,
        `${made}: ran ${ran}, drawn ${drawn} after ${ms} ms, ${nodesBefore} -> ${nodesAfter} nodes, ${steps} -> ${stepsAfter} steps`
      );
      await evaluate(`${ED()}.perform({ type: 'escape' })`);
      await evaluate(`${STORE()}.undo()`);
      await settle();
    }
  }
}

if (import.meta.main) await runAlone(run);
