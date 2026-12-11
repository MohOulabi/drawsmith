// Frame times at 200 and at 2,000 nodes, and dragging a lifeline of a
// sequence diagram of 10 lifelines and 200 messages.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/timing.ts                  (from examples/react-vite)
//   bun scripts/edit/timing.ts --engine webkit

import { holdFrames } from '@drawsmith/checks/timing';
import type { DiagramDoc, Point, Rect } from '@drawsmith/core';
import { edgesThroughNodes } from '../../../../packages/core/src/routing/test-checks.ts';
import { type EditPage, runAlone } from './page.ts';

/** A sequence diagram of `lifelines` lifelines and `messages` messages,
 *  each message to the next lifeline round, with a few bars. */
function sequenceOf(lifelines: number, messages: number): DiagramDoc {
  const nodes: DiagramDoc['nodes'] = Array.from(
    { length: lifelines },
    (_, i) => ({ id: `l${i}`, label: `Service ${i + 1}`, shape: 'lifeline' })
  );
  for (let i = 0; i < messages; i += 20)
    nodes.push({
      id: `bar${i}`,
      shape: 'rect',
      lifeline: `l${(i + 1) % lifelines}`,
      messageRange: { from: i, to: i + 1 },
    });
  return {
    version: 1,
    kind: 'sequence',
    nodes,
    edges: Array.from({ length: messages }, (_, i) => ({
      id: `m${i}`,
      from: `l${i % lifelines}`,
      to: `l${(i + 1 + (i % 3)) % lifelines}`,
      variant: 'message' as const,
      label: `call ${i + 1}`,
    })),
  };
}

/** Frame times at 200 and at 2,000 nodes. */
export async function run(page: EditPage): Promise<void> {
  const {
    browser,
    evaluate,
    settle,
    until,
    shot,
    ED,
    STORE,
    doc,
    state,
    geometry,
    centerOf,
    mouse,
    click,
    drag,
    chooseSample,
    pace,
    startTiming,
    stopTiming,
    timeDrag,
    timeWork,
    frameTimes,
    nearest,
    emptyPoint,
    EXACT,
    check,
  } = page;

  // A lifeline of a sequence diagram of 10 lifelines and 200 messages
  // dragged round a loop: each frame lays out the one region and draws
  // what changed.
  {
    console.log('\ndragging a lifeline of 10 lifelines and 200 messages');
    const seq = sequenceOf(10, 200);
    await evaluate(`${STORE()}.load(${JSON.stringify(seq)})`);
    check(
      'the sequence diagram of 10 lifelines and 200 messages is drawn',
      await until(
        `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry()?.edges.length === 200`,
        60_000
      )
    );
    await Bun.sleep(300);
    await settle();
    const gs = await geometry();
    const l4 = gs.nodes.find(n => n.id === 'l4');
    if (l4)
      await evaluate(
        `(() => { const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); ${ED()}.viewport.set({ x: r.width / 2 - ${l4.x + l4.w / 2}, y: 120 - ${l4.y}, zoom: 1 }); })()`
      );
    await settle();
    const tSeq = await holdFrames(pace, async () => {
      const t = await timeDrag('10 lifelines, 200 messages, dragging l4', 'l4');
      await evaluate(`${STORE()}.undo()`);
      await settle();
      return { busy: t.busy, intervals: t.intervals };
    });
    check(
      '60 frames a second dragging a lifeline of 10 lifelines and 200 messages (p95 at or under 16.7 ms)',
      tSeq.ok,
      tSeq.detail,
      { timing: tSeq.rest, starved: tSeq.starved }
    );
    // With the processor slowed four times, said and not held: the bar
    // above is stretched by the page's own pace.
    if (browser.send) {
      await browser.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      const slow = await timeDrag(
        '10 lifelines, 200 messages, dragging l4, the processor slowed four times',
        'l4'
      );
      await browser.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      await evaluate(`${STORE()}.undo()`);
      await settle();
      console.log(`     slowed four times: ${frameTimes(slow.busy)}`);
    }
    await shot('08-sequence-lifeline-drag');
  }

  // Frame times.
  console.log('\nframe times');
  await chooseSample('services-200');
  check(
    'the 200-node sample is drawn',
    await until(
      `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().nodes.length === 200`,
      60_000
    )
  );
  await Bun.sleep(300);
  await evaluate(`${ED()}.viewport.zoomTo(1)`);
  await settle();
  const g200 = await geometry();
  const visible = g200.nodes.filter(
    n => n.id.startsWith('s4_') || n.id.startsWith('s5_')
  );
  const target200 = visible[Math.floor(visible.length / 2)]?.id ?? 's4_10';
  // Bring the node to the middle of the view.
  const g200c = g200.nodes.find(n => n.id === target200);
  if (g200c)
    await evaluate(
      `(() => { const v = ${ED()}.viewport; const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); v.set({ x: r.width / 2 - ${g200c.x + g200c.w / 2}, y: r.height / 2 - ${g200c.y + g200c.h / 2}, zoom: 1 }); })()`
    );
  await settle();
  // The drag goes round a loop back to where it started, so a run that
  // missed can be run again from the same place.
  await pace.sample(30);
  let snapped200 = 0;
  const t200 = await holdFrames(pace, async () => {
    const t = await timeDrag(
      `200 nodes, ${g200.edges.length} edges routed, dragging ${target200}`,
      target200
    );
    snapped200 = t.snapped;
    return { busy: t.busy, ok: t.snapped > 0, intervals: t.intervals };
  });
  check(
    '60 frames a second dragging one node at 200 nodes with routing and snapping (p95 at or under 16.7 ms)',
    t200.ok,
    `${t200.detail}, snapped in ${snapped200} updates`,
    { timing: t200.rest, starved: t200.starved }
  );
  const d200 = JSON.parse(await doc()) as DiagramDoc;
  const g200after = await geometry();
  const through200 = edgesThroughNodes(d200, g200after);
  check(
    'at 200 nodes no edge runs through a node after the drop',
    through200.length === 0,
    through200.slice(0, 3).join('; ')
  );
  await shot('08-200-nodes');

  // Scaling all 200 together by a corner of the box round them: each
  // frame runs one command over 200 nodes, measures them again and routes
  // their edges within the frame's budget.
  {
    const ids = g200.nodes.map(n => n.id);
    await evaluate(`${STORE()}.select(${JSON.stringify(ids)})`);
    await settle();
    const all = await evaluate<Rect | null>(
      `(() => { const b = ${ED()}.getOverlay().resizeBox; return b && { x: b.x, y: b.y, w: b.w, h: b.h }; })()`
    );
    // The whole box in the canvas, with room past its corner to drag.
    if (all)
      await evaluate(
        `(() => { const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); const zoom = Math.min(1, (r.width - 240) / ${all.w}, (r.height - 200) / ${all.h}); ${ED()}.viewport.set({ x: 40 - ${all.x} * zoom, y: 40 - ${all.y} * zoom, zoom }); })()`
      );
    await settle();
    const corner = await evaluate<Point | null>(
      `(() => { const m = ${ED()}.getOverlay().handles.find(h => h.handle === 'se'); if (!m) return null; const p = ${ED()}.viewport.toClient(m.x, m.y); return { x: p.x, y: p.y }; })()`
    );
    const tScale = await holdFrames(pace, async () => {
      if (!corner || !Number.isFinite(corner.x)) return { busy: [], ok: false };
      await startTiming();
      // In to three quarters of the size and out again, and back.
      await drag(corner, corner, 120, {
        modifiers: EXACT,
        path: t => ({
          x: corner.x - 160 * Math.sin(t * Math.PI * 2),
          y: corner.y - 100 * Math.sin(t * Math.PI * 2),
        }),
      });
      const t = await stopTiming();
      const busy = t.busy.slice(1);
      console.log(
        `     200 nodes, ${g200.edges.length} edges routed, scaling all 200 by a corner: ${frameTimes(busy)}`
      );
      await evaluate(`${STORE()}.undo()`);
      await settle();
      return { busy, ok: busy.length > 30 };
    });
    check(
      '60 frames a second scaling 200 nodes together by a corner of their box (p95 at or under 16.7 ms)',
      tScale.ok,
      tScale.detail,
      { timing: tScale.rest, starved: tScale.starved }
    );
    await evaluate(`${STORE()}.clearSelection()`);
    await settle();
  }

  await chooseSample('large');
  const largeReady = await until(
    `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().nodes.length === 2000`,
    120_000
  );
  check('the 2,000-node sample is drawn', largeReady);
  if (largeReady) {
    await Bun.sleep(500);
    const gl = await geometry();
    const pick = gl.nodes[1000]?.id ?? '';
    const b = gl.nodes[1000];
    if (b)
      await evaluate(
        `(() => { const v = ${ED()}.viewport; const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); v.set({ x: r.width / 2 - ${b.x + b.w / 2}, y: r.height / 2 - ${b.y + b.h / 2}, zoom: 1 }); })()`
      );
    await settle();
    // At 100%, with the node in the middle of the view. Edges are carried,
    // not routed, while things move at this size; what only moves is
    // drawn moved by a transform, and only what is near the view is in
    // the page.
    let shotTaken = false;
    const tl = await holdFrames(pace, async () => {
      const t = await timeDrag(
        `2,000 nodes, ${gl.edges.length} edges carried, not routed, dragging ${pick}`,
        pick
      );
      if (!shotTaken) await shot('09-2000-nodes');
      shotTaken = true;
      await evaluate(`${STORE()}.undo()`);
      await settle();
      return { busy: t.busy, intervals: t.intervals };
    });
    check(
      '60 frames a second dragging one node at 2,000 nodes without routing (p95 at or under 16.7 ms)',
      tl.ok,
      tl.detail,
      { timing: tl.rest, starved: tl.starved }
    );

    const many = nearest(gl, pick, 200);
    const t200l = await holdFrames(pace, async () => {
      await evaluate(`${STORE()}.select(${JSON.stringify(many)})`);
      await settle();
      const t = await timeDrag(
        `2,000 nodes, dragging ${many.length} selected nodes`,
        pick
      );
      await evaluate(`${STORE()}.undo()`);
      await settle();
      return { busy: t.busy, ok: many.length === 200, intervals: t.intervals };
    });
    check(
      '60 frames a second dragging 200 nodes at 2,000 nodes (p95 at or under 16.7 ms)',
      t200l.ok,
      t200l.detail,
      { timing: t200l.rest, starved: t200l.starved }
    );
    await evaluate(`${STORE()}.clearSelection()`);
    await settle();

    const sweepFrom = await emptyPoint();
    if (sweepFrom) {
      const sweepTo = { x: sweepFrom.x + 700, y: sweepFrom.y + 450 };
      const sweep = await holdFrames(pace, async () => {
        await evaluate(`${STORE()}.clearSelection()`);
        await settle();
        const busy = await timeWork(() => drag(sweepFrom, sweepTo, 90));
        console.log(
          `     selection rectangle at 2,000 nodes: ${frameTimes(busy)}`
        );
        return { busy, ok: (await state()).selection.length > 0 };
      });
      check(
        '60 frames a second drawing a selection rectangle at 2,000 nodes (p95 at or under 16.7 ms)',
        sweep.ok,
        `${sweep.detail}, ${(await state()).selection.length} selected`,
        { timing: sweep.rest, starved: sweep.starved }
      );
    } else check('an empty point to start a selection rectangle from', false);
    await evaluate(`${STORE()}.clearSelection()`);
    await settle();

    const middle = await centerOf(pick);
    await mouse('mouseMoved', middle);
    // Out and back by the same wheel steps, so a run that missed starts
    // again from the same view.
    const pan = await holdFrames(pace, async () => {
      const busy = await timeWork(async () => {
        for (let i = 0; i < 120; i++) {
          await browser.wheel(middle, i < 60 ? 25 : -25, 10 * Math.sin(i / 10));
          await Bun.sleep(16);
        }
      });
      console.log(`     panning at 2,000 nodes: ${frameTimes(busy)}`);
      return { busy, ok: busy.length > 30 };
    });
    check(
      '60 frames a second panning at 2,000 nodes (p95 at or under 16.7 ms)',
      pan.ok,
      pan.detail,
      { timing: pan.rest, starved: pan.starved }
    );

    // From far away (see far.ts in the React package) the canvas draws the
    // diagram merged into a few paths, without text or arrowheads, once
    // nodes are under 5 px on screen. Selecting, dragging and the selection
    // rectangle go through the diagram index as at any zoom, and fitted, a
    // frame's work stays within the bar.
    console.log('\n2,000 nodes from far away');
    {
      const farLevel = () =>
        evaluate<string | null>(
          `document.querySelector('.edit-canvas svg').getAttribute('data-drawsmith-far')`
        );
      // The services are 56 units tall: 3 px on screen, merged and still
      // large enough to press.
      const zoom = 3 / 56;
      const node = gl.nodes[1000];
      if (node)
        await evaluate(
          `(() => { const v = ${ED()}.viewport; const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); v.set({ x: r.width / 2 - ${node.x + node.w / 2} * ${zoom}, y: r.height / 2 - ${node.y + node.h / 2} * ${zoom}, zoom: ${zoom} }); })()`
        );
      await settle();
      await evaluate(`${STORE()}.clearSelection()`);
      await settle();
      const at = await centerOf(pick);
      check(
        'nodes 3 px tall are drawn merged',
        (await farLevel()) === '2' &&
          (await evaluate<number>(
            `document.querySelectorAll('.edit-canvas .drawsmith-far path').length`
          )) > 0
      );
      await click(at);
      check(
        'merged, a click selects the node under it',
        JSON.stringify((await state()).selection) === JSON.stringify([pick]),
        (await state()).selection.join(' ')
      );
      const was = (await geometry()).nodes.find(n => n.id === pick);
      // Alt held, so snapping leaves the move as the pointer made it.
      await drag(at, { x: at.x + 60, y: at.y + 40 }, 20, { modifiers: EXACT });
      const now = (await geometry()).nodes.find(n => n.id === pick);
      const dx = (now?.x ?? 0) - (was?.x ?? 0);
      const dy = (now?.y ?? 0) - (was?.y ?? 0);
      check(
        'merged, a drag moves the node under the pointer',
        Math.abs(dx - 60 / zoom) <= 1 / zoom &&
          Math.abs(dy - 40 / zoom) <= 1 / zoom &&
          (await farLevel()) === '2',
        `moved ${dx.toFixed(0)}, ${dy.toFixed(0)} for ${(60 / zoom).toFixed(0)}, ${(40 / zoom).toFixed(0)}`
      );
      await evaluate(`${STORE()}.undo()`);
      await evaluate(`${STORE()}.clearSelection()`);
      await settle();
      // A point near the node clear of everything by more than the
      // pointer's reach, which from this far covers a hundred units; the
      // rectangle runs from there past the node.
      const mid = await centerOf(pick);
      const from = await evaluate<Point | null>(`(() => {
        const ed = ${ED()};
        const g = ed.getGeometry();
        const m = 12 / ed.viewport.get().zoom;
        const near = (a, lo, hi) => a > lo - m && a < hi + m;
        for (let d = 30; d < 300; d += 5)
          for (let k = 0; k < 16; k++) {
            const x = ${mid.x} - d * Math.cos((k * Math.PI) / 32);
            const y = ${mid.y} - d * Math.sin((k * Math.PI) / 32);
            const q = ed.viewport.toCanvas(x, y);
            const box = g.nodes.some(n => near(q.x, n.x, n.x + n.w) && near(q.y, n.y, n.y + n.h));
            const frame = g.groups.some(f => near(q.x, f.x, f.x + f.w) && near(q.y, f.y, f.y + f.h) &&
              (Math.abs(q.x - f.x) < m || Math.abs(q.x - f.x - f.w) < m || Math.abs(q.y - f.y - f.h) < m || q.y - f.y < 32 + m));
            const edge = g.edges.some(e => e.points.some((a, i) => {
              const b = e.points[i + 1];
              return !!b && near(q.x, Math.min(a.x, b.x), Math.max(a.x, b.x)) && near(q.y, Math.min(a.y, b.y), Math.max(a.y, b.y));
            }));
            if (!box && !frame && !edge) return { x, y };
          }
        return null;
      })()`);
      if (from) {
        const to = {
          x: mid.x + (mid.x - from.x) * 1.5,
          y: mid.y + (mid.y - from.y) * 1.5,
        };
        await drag(from, to, 30);
        const sel = await evaluate<{
          selected: string[];
          inside: string[];
          met: string[];
        }>(`(() => {
          const ed = ${ED()};
          const p = ed.viewport.toCanvas(${from.x}, ${from.y});
          const q = ed.viewport.toCanvas(${to.x}, ${to.y});
          const a = { x: Math.min(p.x, q.x), y: Math.min(p.y, q.y) };
          const b = { x: Math.max(p.x, q.x), y: Math.max(p.y, q.y) };
          const inside = ed.getGeometry().nodes
            .filter(n => n.x >= a.x && n.y >= a.y && n.x + n.w <= b.x && n.y + n.h <= b.y)
            .map(n => n.id).sort();
          const met = ed.getGeometry().nodes
            .filter(n => n.x <= b.x && n.y <= b.y && n.x + n.w >= a.x && n.y + n.h >= a.y)
            .map(n => n.id).sort();
          const nodes = new Set(ed.getGeometry().nodes.map(n => n.id));
          const selected = [...${STORE()}.getState().selection].filter(id => nodes.has(id)).sort();
          return { selected, inside, met };
        })()`);
        // It takes the nodes it touches: every node wholly inside, and
        // none whose box it does not meet.
        check(
          'merged, the selection rectangle selects the nodes it touches',
          sel.selected.includes(pick) &&
            sel.inside.every(id => sel.selected.includes(id)) &&
            sel.selected.every(id => sel.met.includes(id)),
          `${sel.selected.length} selected, ${sel.inside.length} inside, ${sel.met.length} met`
        );
        await shot('09b-2000-merged-selection');
      } else check('an empty point to start a far selection from', false);
      await evaluate(`${STORE()}.clearSelection()`);

      // Fitted: the whole diagram, a node under a pixel tall.
      await evaluate(`${ED()}.viewport.fit()`);
      await settle();
      check('fitted, the diagram is drawn merged', (await farLevel()) === '2');
      const fitPan = await holdFrames(pace, async () => {
        const mid = await centerOf(pick);
        await mouse('mouseMoved', mid);
        const busy = await timeWork(async () => {
          for (let i = 0; i < 120; i++) {
            await browser.wheel(mid, i < 60 ? 25 : -25, 10 * Math.sin(i / 10));
            await Bun.sleep(16);
          }
        });
        console.log(`     panning 2,000 nodes fitted: ${frameTimes(busy)}`);
        return { busy, ok: busy.length > 30 };
      });
      check(
        '60 frames a second panning 2,000 nodes fitted (p95 at or under 16.7 ms)',
        fitPan.ok,
        fitPan.detail,
        { timing: fitPan.rest, starved: fitPan.starved }
      );
      await evaluate(`${ED()}.viewport.fit()`);
      await settle();
      const fitOne = await holdFrames(pace, async () => {
        const t = await timeDrag(`2,000 nodes fitted, dragging ${pick}`, pick);
        // Fitted, a node is under a pixel tall: the press takes whichever
        // node is under the pointer's pixel, and drags it.
        const chosen = (await state()).selection;
        const moved =
          chosen.length === 1 && gl.nodes.some(n => n.id === chosen[0]);
        console.log(`     the press took ${chosen.join(' ')}`);
        await evaluate(`${STORE()}.undo()`);
        await evaluate(`${STORE()}.clearSelection()`);
        await settle();
        return { busy: t.busy, ok: moved, intervals: t.intervals };
      });
      check(
        '60 frames a second dragging one node at 2,000 nodes fitted (p95 at or under 16.7 ms)',
        fitOne.ok,
        fitOne.detail,
        { timing: fitOne.rest, starved: fitOne.starved }
      );
      const fitMany = await holdFrames(pace, async () => {
        await evaluate(`${STORE()}.select(${JSON.stringify(many)})`);
        await settle();
        const t = await timeDrag(
          `2,000 nodes fitted, dragging ${many.length} selected nodes`,
          pick
        );
        await evaluate(`${STORE()}.undo()`);
        await evaluate(`${STORE()}.clearSelection()`);
        await settle();
        return {
          busy: t.busy,
          ok: many.length === 200,
          intervals: t.intervals,
        };
      });
      check(
        '60 frames a second dragging 200 nodes at 2,000 nodes fitted (p95 at or under 16.7 ms)',
        fitMany.ok,
        fitMany.detail,
        { timing: fitMany.rest, starved: fitMany.starved }
      );
      const fitFrom = await emptyPoint();
      if (fitFrom) {
        // Fitted, the pointer reaches far in canvas units; the point is
        // clear by that reach, so a click there lands on nothing.
        await evaluate(`${STORE()}.select(['${pick}'])`);
        await click(fitFrom);
        check(
          'a point found empty at a low zoom is clear of the pointer’s reach',
          (await state()).selection.length === 0,
          `zoom ${await evaluate<number>(`${ED()}.viewport.get().zoom`)}, ${(await state()).selection.join(' ')}`
        );
        const fitTo = { x: fitFrom.x + 700, y: fitFrom.y + 450 };
        const fitSweep = await holdFrames(pace, async () => {
          await evaluate(`${STORE()}.clearSelection()`);
          await settle();
          const busy = await timeWork(() => drag(fitFrom, fitTo, 90));
          console.log(
            `     selection rectangle at 2,000 nodes fitted: ${frameTimes(busy)}`
          );
          return { busy, ok: (await state()).selection.length > 0 };
        });
        check(
          '60 frames a second drawing a selection rectangle at 2,000 nodes fitted (p95 at or under 16.7 ms)',
          fitSweep.ok,
          `${fitSweep.detail}, ${(await state()).selection.length} selected`,
          { timing: fitSweep.rest, starved: fitSweep.starved }
        );
      } else check('an empty point to start a fitted selection from', false);
      await evaluate(`${STORE()}.clearSelection()`);
      await settle();
    }
  }
}

if (import.meta.main) await runAlone(run);
