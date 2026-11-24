// Editing a large diagram above the routing limit.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/large.ts                  (from examples/react-vite)
//   bun scripts/edit/large.ts --engine webkit

import { CTRL } from '@drawsmith/checks/browser';
import { pngIntoPage } from '@drawsmith/checks/pictures';
import type { DiagramDoc, Geometry } from '@drawsmith/core';
import { edgesThroughNodes } from '../../../../packages/core/src/routing/test-checks.ts';
import { carryPath } from '../../../../packages/dom/src/session/carry.ts';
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
    // A shadowed node, dragged, in the canvas's own writer of items: the
    // one that moves an item by a transform on its group. Safari's engine
    // draws nothing for an item whose filter is not in the page, so the
    // node's filter must be there at every step, and its body drawn.
    if (one && best) {
      await evaluate(`${STORE()}.select([${JSON.stringify(id)}])`);
      await evaluate(
        `${ED()}.perform({ type: 'command', name: 'styleSelection', args: { style: { shadow: 'high' } } })`
      );
      await settle();
      const NODE = `document.querySelector('.edit-canvas svg [data-drawsmith-kind="node"][data-drawsmith-id=${JSON.stringify(id)}]')`;
      const state = `(() => {
        const g = ${NODE};
        if (!g) return { drawn: false };
        const ref = /^url\\(#(.+)\\)$/.exec(g.getAttribute('filter') ?? '')?.[1];
        const f = ref ? document.getElementById(ref) : null;
        const r = g.querySelector('.drawsmith-shape path').getBoundingClientRect();
        const svg = g.closest('svg').getBoundingClientRect();
        // Whether what is on top at a point of the node's body is the node.
        const inside = document.elementFromPoint(r.left + r.width / 2, r.top + 3);
        return {
          drawn: true,
          shadow: g.getAttribute('data-drawsmith-shadow'),
          resolves: !!f && f.localName === 'filter' && f.closest('svg') === g.closest('svg'),
          moved: g.hasAttribute('transform'),
          filters: g.closest('svg').querySelectorAll('filter').length,
          shows: getComputedStyle(g).filter !== 'none',
          box: { x: r.left, y: r.top, width: r.width, height: r.height },
          onScreen: r.right > svg.left && r.left < svg.right && r.bottom > svg.top && r.top < svg.bottom,
          hit: !!inside && g.contains(inside),
        };
      })()`;
      interface Cast {
        drawn: boolean;
        shadow?: string | null;
        resolves?: boolean;
        moved?: boolean;
        filters?: number;
        shows?: boolean;
        box?: { x: number; y: number; width: number; height: number };
        onScreen?: boolean;
        hit?: boolean;
      }
      const still = await evaluate<Cast>(state);
      check(
        'at 2,000 nodes a node given a shadow names a filter that is in its svg',
        still.drawn &&
          still.shadow === 'high' &&
          still.resolves === true &&
          still.shows === true,
        JSON.stringify(still)
      );
      const from = await centerOf(id);
      const to = { x: from.x + 60, y: from.y + 40 };
      const during: Cast[] = [];
      await drag(from, to, 12, {
        modifiers: LMOD,
        hold: true,
        each: async () => {
          during.push(await evaluate<Cast>(state));
        },
      });
      const held = await evaluate<Cast>(state);
      // The node's own body, read from the page while it is held: the
      // outline's colour along its top edge, which the ground does not have.
      let body: number[] = [];
      let ground: number[] = [];
      if (held.box) {
        const clip = {
          x: Math.floor(held.box.x) - 12,
          y: Math.floor(held.box.y) - 12,
          width: Math.ceil(held.box.width) + 24,
          height: Math.ceil(held.box.height) + 24,
        };
        await pngIntoPage(
          evaluate,
          'heldPixels',
          await page.browser.screenshot(clip, 1)
        );
        const read = await evaluate<{
          body: number[];
          ground: number[];
        }>(`(() => {
          const image = window.heldPixels;
          const k = image.width / ${clip.width};
          const at = (x, y) => [...image.data.slice((Math.round(y * k) * image.width + Math.round(x * k)) * 4, (Math.round(y * k) * image.width + Math.round(x * k)) * 4 + 3)];
          return { body: at(12 + ${held.box.width / 2}, 12 + ${Math.min(8, held.box.height / 4)}), ground: at(1, 1) };
        })()`);
        body = read.body;
        ground = read.ground;
      }
      await mouse('mouseReleased', to, LMOD);
      await Bun.sleep(600);
      await settle();
      const dropped = await evaluate<Cast>(state);
      const steps = [...during, held];
      check(
        'a shadowed node dragged at 2,000 nodes keeps a filter that is in its svg at every step, and after the drop',
        steps.length > 3 &&
          steps.every(
            s => s.drawn && s.resolves === true && s.shadow === 'high'
          ) &&
          steps.some(s => s.moved === true) &&
          dropped.resolves === true,
        `${steps.length} steps, ${steps.filter(s => !s.resolves).length} unresolved, moved by a transform in ${steps.filter(s => s.moved).length}; after: ${JSON.stringify(dropped)}`
      );
      check(
        'and the dragged node itself is drawn: its body is not the ground',
        body.length === 3 &&
          Math.max(...body.map((v, i) => Math.abs(v - (ground[i] ?? 0)))) >= 4,
        `body ${body.join(' ')}, ground ${ground.join(' ')}`
      );
      await shot('16-large-shadow');
      await evaluate(`${STORE()}.undo(); ${STORE()}.undo();`);
      await settle();
    }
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
