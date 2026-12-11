// Bending an edge by hand.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/bends.ts                  (from examples/react-vite)
//   bun scripts/edit/bends.ts --engine webkit

import { holdFrames } from '@drawsmith/checks/timing';
import type { DiagramDoc, Geometry, Point, Rect } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

/** Bending an edge by hand. */
export async function run(page: EditPage): Promise<void> {
  const {
    browser,
    errors,
    evaluate,
    settle,
    until,
    need,
    shot,
    shotPair,
    ED,
    STORE,
    doc,
    state,
    geometry,
    ready,
    toScreen,
    mouse,
    drag,
    shotBoth,
    key,
    chooseSample,
    pace,
    startTiming,
    stopTiming,
    frameTimes,
    EXACT,
    ORIGIN,
    check,
  } = page;

  // Bending an edge by hand.
  console.log('\nbending edges');
  {
    await browser.goto(`${ORIGIN}/edit.html`);
    check('the architecture sample is drawn for bending', await ready());
    await evaluate('document.fonts.ready.then(() => true)');
    await settle();
    const errorsBefore = errors.length;
    type Bend = { index: number; middle: boolean; x: number; y: number };
    const bendMarks = () =>
      evaluate<Bend[]>(
        `JSON.parse(JSON.stringify(${ED()}.getOverlay().bends))`
      );
    const routeOf = (id: string) =>
      evaluate<Point[]>(
        `JSON.parse(JSON.stringify(${ED()}.getGeometry().edges.find(e => e.id === ${JSON.stringify(id)})?.points ?? []))`
      );
    const waypointsOf = (id: string) =>
      evaluate<Point[] | null>(
        `JSON.parse(JSON.stringify(${STORE()}.getState().doc.edges.find(e => e.id === ${JSON.stringify(id)})?.waypoints ?? null))`
      );
    const same = (a: Point[], b: Point[]) =>
      JSON.stringify(a) === JSON.stringify(b);
    const square = (pts: Point[]) =>
      pts.every((p, i) => {
        const q = pts[i + 1];
        return !q || Math.abs(p.x - q.x) < 0.01 || Math.abs(p.y - q.y) < 0.01;
      });
    /** Whether a point lies on the box of node `id`, within a unit. */
    const onNode = (g: Geometry, id: string, p: Point | undefined) => {
      const b = g.nodes.find(n => n.id === id);
      if (!b || !p) return false;
      const near = (v: number, w: number) => Math.abs(v - w) <= 1;
      const within = (v: number, lo: number, hi: number) =>
        v >= lo - 1 && v <= hi + 1;
      return (
        ((near(p.x, b.x) || near(p.x, b.x + b.w)) &&
          within(p.y, b.y, b.y + b.h)) ||
        ((near(p.y, b.y) || near(p.y, b.y + b.h)) &&
          within(p.x, b.x, b.x + b.w))
      );
    };
    /** A double click with real presses, as a person makes one. */
    async function doubleClick(at: Point): Promise<void> {
      await mouse('mouseMoved', at);
      for (const clickCount of [1, 2])
        for (const type of ['mousePressed', 'mouseReleased'] as const)
          await mouse(type, at, 0, false, { clickCount });
      await settle();
    }

    // An orthogonal edge with a bend, the one with the longest segment
    // between two bends if there is one.
    const d0 = JSON.parse(await doc()) as DiagramDoc;
    const g0 = await geometry();
    const candidates = g0.edges
      .filter(p => {
        const e = d0.edges.find(x => x.id === p.id);
        return e && !e.routing && e.from !== e.to && p.points.length >= 3;
      })
      .sort((a, b) => b.points.length - a.points.length);
    const edge = candidates[0];
    check('the sample has an orthogonal edge with a bend', !!edge);
    if (edge) {
      const id = edge.id;
      const e0 = d0.edges.find(x => x.id === id) as DiagramDoc['edges'][0];
      // Close enough to see the handles.
      const mid = edge.points[Math.floor(edge.points.length / 2)] as Point;
      await evaluate(
        `(() => { const v = ${ED()}.viewport; const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); v.set({ x: r.width / 2 - ${mid.x} * 1.6, y: r.height / 2 - ${mid.y} * 1.6, zoom: 1.6 }); })()`
      );
      await evaluate(`${STORE()}.select([${JSON.stringify(id)}])`);
      await settle();
      const marks = await bendMarks();
      check(
        'one selected edge shows a handle at each bend and the middle of its segments',
        marks.some(m => !m.middle) && marks.some(m => m.middle),
        JSON.stringify(marks)
      );
      const drawnHandles = await evaluate<{ bends: number; middles: number }>(
        `({ bends: document.querySelectorAll('.drawsmith-bends [data-drawsmith-bend=bend]').length, middles: document.querySelectorAll('.drawsmith-bends [data-drawsmith-bend=middle]').length })`
      );
      check(
        'the canvas draws them',
        drawnHandles.bends === marks.filter(m => !m.middle).length &&
          drawnHandles.middles === marks.filter(m => m.middle).length,
        JSON.stringify(drawnHandles)
      );
      await shotBoth('15-bend-handles');

      // The first drawing has the import's routes; after one bend and its
      // undo the edge is drawn from the document by the router, which is
      // what an undo is compared with.
      const ms = await toScreen(marks.find(m => m.middle) as Bend);
      await drag(ms, { x: ms.x + 30, y: ms.y + 30 }, 8);
      const warm = await routeOf(id);
      await evaluate(`${STORE()}.undo()`);
      await need(
        `JSON.stringify(${ED()}.getGeometry().edges.find(e => e.id === ${JSON.stringify(id)})?.points) !== ${JSON.stringify(JSON.stringify(warm))}`
      );
      await Bun.sleep(200);
      await evaluate(`${STORE()}.select([${JSON.stringify(id)}])`);
      await settle();
      const was = await routeOf(id);
      const middle = (await bendMarks()).find(m => m.middle) as Bend;
      // Only the part of the movement square to the segment slides it.
      const from = await toScreen(middle);
      const to = await toScreen({ x: middle.x + 36, y: middle.y + 36 });
      const before = await state();
      await drag(from, to, 12);
      const g1 = await geometry();
      const now = await routeOf(id);
      check(
        'dragging a middle handle slides its segment, and the route stays orthogonal',
        !same(now, was) && square(now),
        JSON.stringify(now)
      );
      check(
        'both ends stay on their nodes',
        onNode(g1, e0.from, now[0]) && onNode(g1, e0.to, now.at(-1)),
        `${JSON.stringify(now[0])} ${JSON.stringify(now.at(-1))}`
      );
      const wps = (await waypointsOf(id)) ?? [];
      // Within a unit: the router may slide an end a little along a side
      // it shares with other edges, and the first bend with it.
      check(
        'the drop writes the bends as waypoints, and the route passes through them',
        wps.length > 0 &&
          wps.every(w =>
            now.some((p, i) => {
              const q = now[i + 1];
              if (!q) return false;
              const inX =
                Math.min(p.x, q.x) - 1 <= w.x && w.x <= Math.max(p.x, q.x) + 1;
              const inY =
                Math.min(p.y, q.y) - 1 <= w.y && w.y <= Math.max(p.y, q.y) + 1;
              return inX && inY;
            })
          ),
        JSON.stringify(wps)
      );
      await shot('16-bent');
      await evaluate(`${STORE()}.undo()`);
      check(
        'one undo puts the old route back',
        (await until(
          `JSON.stringify(${ED()}.getGeometry().edges.find(e => e.id === ${JSON.stringify(id)})?.points) === ${JSON.stringify(JSON.stringify(was))}`
        )) &&
          (await waypointsOf(id)) === null &&
          (await state()).canUndo === before.canUndo
      );

      // Escape in the middle of a drag.
      await evaluate(`${STORE()}.select([${JSON.stringify(id)}])`);
      await settle();
      const bend = (await bendMarks()).find(m => !m.middle) as Bend;
      const bf = await toScreen(bend);
      await drag(bf, { x: bf.x + 50, y: bf.y + 40 }, 8, { hold: true });
      const midDrag = await routeOf(id);
      await key('Escape', 'Escape', 27);
      await mouse('mouseReleased', { x: bf.x + 50, y: bf.y + 40 });
      await settle();
      check(
        'Escape mid-drag puts the route back and changes nothing',
        !same(midDrag, was) &&
          same(await routeOf(id), was) &&
          (await waypointsOf(id)) === null,
        JSON.stringify(midDrag)
      );

      // A bend dragged, then taken away by a double click.
      await evaluate(`${STORE()}.select([${JSON.stringify(id)}])`);
      await settle();
      const b2 = (await bendMarks()).find(m => !m.middle) as Bend;
      const b2s = await toScreen(b2);
      await drag(b2s, { x: b2s.x + 30, y: b2s.y + 30 }, 8);
      const bent = (await waypointsOf(id)) ?? [];
      await evaluate(`${STORE()}.select([${JSON.stringify(id)}])`);
      await settle();
      const b3 = (await bendMarks()).find(m => !m.middle) as Bend;
      await doubleClick(await toScreen(b3));
      const after = await waypointsOf(id);
      check(
        'a double click on a bend removes it',
        bent.length > 0 && (after?.length ?? 0) === bent.length - 1,
        `${bent.length} -> ${after?.length ?? 0}`
      );
    }

    // A line drawn as one straight segment: its middle handle slides it
    // and its ends along their nodes, and the drop keeps it there by the
    // places of its two ends on their sides, with no bend. The line taken
    // is the one with the most room to slide while both its ends stay on
    // the facing sides of their nodes, and it is slid that way: past a
    // side's end the line rightly gains a step.
    {
      await evaluate(`${STORE()}.select([])`);
      await settle();
      const d1 = JSON.parse(await doc()) as DiagramDoc;
      const g1 = await geometry();
      const SLIDE = 8;
      const CORNER = 14;
      const lines = g1.edges.flatMap(p => {
        const e = d1.edges.find(x => x.id === p.id);
        const a = e && g1.nodes.find(n => n.id === e.from);
        const b = e && g1.nodes.find(n => n.id === e.to);
        if (!e || !a || !b || e.routing || e.waypoints) return [];
        if (p.points.length !== 2) return [];
        const [p0, p1] = p.points as [Point, Point];
        if (Math.abs(p0.y - p1.y) >= 0.01 || Math.abs(p0.x - p1.x) <= 120)
          return [];
        const lo = Math.max(a.y, b.y) + CORNER;
        const hi = Math.min(a.y + a.h, b.y + b.h) - CORNER;
        const up = p0.y - lo;
        const down = hi - p0.y;
        return [{ path: p, room: Math.max(up, down), by: up >= down ? -1 : 1 }];
      });
      const best = lines.sort((x, y) => y.room - x.room)[0];
      const one = best && best.room >= SLIDE + 1 ? best.path : undefined;
      check('the sample has a line of one straight segment', !!one);
      if (one) {
        const id = one.id;
        const mid = one.points[0] as Point;
        await evaluate(
          `(() => { const v = ${ED()}.viewport; const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); v.set({ x: r.width / 2 - ${mid.x} * 1.6, y: r.height / 2 - ${mid.y} * 1.6, zoom: 1.6 }); })()`
        );
        await evaluate(`${STORE()}.select([${JSON.stringify(id)}])`);
        await settle();
        const marks = await bendMarks();
        const middle = marks.find(m => m.middle);
        check(
          'it shows one handle, at the middle of its segment',
          marks.length === 1 && !!middle,
          JSON.stringify(marks)
        );
        if (middle) {
          const from = await toScreen(middle);
          const by = (best?.by ?? -1) * SLIDE;
          await drag(from, { x: from.x, y: from.y + by * 1.6 }, 8);
          await Bun.sleep(300);
          await settle();
          const now = await routeOf(id);
          const was = (one.points[0] as Point).y;
          const held = await evaluate<{
            fromPort?: string;
            fromAt?: number;
            toPort?: string;
            toAt?: number;
            waypoints?: Point[];
          }>(
            `JSON.parse(JSON.stringify(${STORE()}.getState().doc.edges.find(e => e.id === ${JSON.stringify(id)})))`
          );
          check(
            'dragging it moves the line and the drop keeps it there, straight',
            now.length === 2 &&
              Math.abs((now[0] as Point).y - (now[1] as Point).y) < 0.01 &&
              ((now[0] as Point).y - was) * Math.sign(by) > 4,
            JSON.stringify({ now, was, by })
          );
          // Each end at the fraction of its side the drop shows, and no
          // made-up bend in the middle.
          const box = (nid: string) => g1.nodes.find(n => n.id === nid) as Rect;
          const e1 = d1.edges.find(x => x.id === id) as DiagramDoc['edges'][0];
          const fa = box(e1.from);
          const ta = box(e1.to);
          const y = (now[0] as Point).y;
          check(
            "the drop sets both ends' places on their sides and writes no bend",
            held.waypoints === undefined &&
              (held.fromPort === 'left' || held.fromPort === 'right') &&
              (held.toPort === 'left' || held.toPort === 'right') &&
              Math.abs((held.fromAt ?? -1) * fa.h + fa.y - y) <= 0.5 &&
              Math.abs((held.toAt ?? -1) * ta.h + ta.y - y) <= 0.5,
            JSON.stringify(held)
          );
          await evaluate(`${STORE()}.undo()`);
          await settle();
          const back = await evaluate<boolean>(
            `(() => { const e = ${STORE()}.getState().doc.edges.find(e => e.id === ${JSON.stringify(id)}); return e.fromAt === undefined && e.toAt === undefined && e.waypoints === undefined; })()`
          );
          check('one undo gives the ends back their automatic places', back);
        }
      }
    }

    // A line bent by hand keeps its bends when one of its nodes moves: only
    // the stretch next to the moved end is routed again. Moved over its
    // nearest bend, the line drops it in the same undo step and the status
    // region says so; undo and redo give back each picture.
    {
      const boxIn = (g: Geometry, nid: string): Rect | undefined =>
        g.nodes.find(n => n.id === nid);
      await chooseSample('architecture');
      await need(`${ED()}.getStatus() === 'ok'`);
      await settle();
      await Bun.sleep(300);
      await evaluate(`${STORE()}.select([])`);
      const d4 = JSON.parse(await doc()) as DiagramDoc;
      const g4 = await geometry();
      const pick = g4.edges.find(p => {
        const e = d4.edges.find(x => x.id === p.id);
        const from = e && d4.nodes.find(n => n.id === e.from);
        return (
          e &&
          from &&
          !from.locked &&
          !e.routing &&
          !e.waypoints &&
          e.from !== e.to &&
          p.points.length >= 4
        );
      });
      check('the sample has a line with two bends to keep', !!pick);
      if (pick) {
        const id = pick.id;
        const e4 = d4.edges.find(x => x.id === id) as DiagramDoc['edges'][0];
        const bent = pick.points
          .slice(1, -1)
          .map(p => ({ x: Math.round(p.x), y: Math.round(p.y) }));
        await evaluate(
          `${ED()}.perform({ type: 'command', name: 'setWaypoints', args: { id: ${JSON.stringify(id)}, waypoints: ${JSON.stringify(bent)} } })`
        );
        await Bun.sleep(300);
        await settle();
        const fb = boxIn(await geometry(), e4.from) as Rect;
        const c = { x: fb.x + fb.w / 2, y: fb.y + fb.h / 2 };
        await evaluate(
          `(() => { const v = ${ED()}.viewport; const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); v.set({ x: r.width / 2 - ${c.x}, y: r.height / 2 - ${c.y}, zoom: 1 }); })()`
        );
        await evaluate(`${STORE()}.select([${JSON.stringify(id)}])`);
        await settle();
        await shot('17-bent-before-move');
        await shotPair('bends-kept-before');
        await evaluate(`${STORE()}.select([])`);
        // A little, away from the nearest bend.
        const w1 = bent[0] as Point;
        const away = (v: number, lo: number, hi: number) =>
          v > hi ? -6 : v < lo ? 6 : 0;
        const by = {
          x: away(w1.x, fb.x, fb.x + fb.w),
          y: away(w1.y, fb.y, fb.y + fb.h),
        };
        await drag(
          await toScreen(c),
          await toScreen({ x: c.x + by.x, y: c.y + by.y }),
          8,
          { modifiers: EXACT }
        );
        await Bun.sleep(300);
        await settle();
        const kept = (await waypointsOf(id)) ?? [];
        const moved = await routeOf(id);
        const through = (w: Point) =>
          moved.some((p, i) => {
            const q = moved[i + 1];
            return (
              !!q &&
              Math.min(p.x, q.x) - 1 <= w.x &&
              w.x <= Math.max(p.x, q.x) + 1 &&
              Math.min(p.y, q.y) - 1 <= w.y &&
              w.y <= Math.max(p.y, q.y) + 1
            );
          });
        // The nearest bend belongs to the stretch routed again, which the
        // router may draw a step short of it; the others are passed
        // through as they were.
        check(
          "a node moved a little keeps its line's bends where they were",
          JSON.stringify(kept) === JSON.stringify(bent) &&
            bent.slice(1).every(through),
          JSON.stringify({ kept, bent, moved })
        );
        check(
          'and the stretch next to it is routed to its new place',
          onNode(await geometry(), e4.from, moved[0]) && square(moved),
          JSON.stringify(moved[0])
        );
        await evaluate(`${STORE()}.select([${JSON.stringify(id)}])`);
        await settle();
        await shot('18-bent-moved-a-little');
        await shotPair('bends-kept-moved');
        await evaluate(`${STORE()}.select([])`);
        await settle();

        // Over its nearest bend: the bend goes, in the same step.
        const docBefore = await doc();
        const routeBefore = await routeOf(id);
        const fb2 = boxIn(await geometry(), e4.from) as Rect;
        const c2 = { x: fb2.x + fb2.w / 2, y: fb2.y + fb2.h / 2 };
        await drag(await toScreen(c2), await toScreen(w1), 12, {
          modifiers: EXACT,
        });
        await Bun.sleep(300);
        await settle();
        const left = (await waypointsOf(id)) ?? [];
        const said = await evaluate<string>(
          "document.querySelector('.edit-canvas [role=status]')?.textContent ?? ''"
        );
        check(
          'moved over its nearest bend, the line drops it and keeps the rest',
          left.length < bent.length &&
            JSON.stringify(left) ===
              JSON.stringify(bent.slice(bent.length - left.length)),
          JSON.stringify({ left, bent })
        );
        check(
          'and the status region says how many bends went',
          /^\d+ bends? removed from (a line|\d+ lines)$/.test(said),
          said
        );
        await evaluate(`${STORE()}.select([${JSON.stringify(id)}])`);
        await settle();
        await shot('19-bent-pruned');
        await shotPair('bends-pruned');
        await evaluate(`${STORE()}.select([])`);
        const routeAfter = await routeOf(id);
        const docAfter = await doc();
        await evaluate(`${STORE()}.undo()`);
        await Bun.sleep(300);
        await settle();
        check(
          'one undo gives back the move and the bends, and the picture',
          (await doc()) === docBefore &&
            JSON.stringify(await routeOf(id)) === JSON.stringify(routeBefore),
          JSON.stringify(await routeOf(id))
        );
        await evaluate(`${STORE()}.redo()`);
        await Bun.sleep(300);
        await settle();
        check(
          'and redo the picture after',
          (await doc()) === docAfter &&
            JSON.stringify(await routeOf(id)) === JSON.stringify(routeAfter),
          JSON.stringify(await routeOf(id))
        );
      }

      // A labelled line keeps its label's centre through a move of one of
      // its nodes while that spot is still on the line, and else is put on
      // the line at the free spot nearest it. Each labelled line is tried
      // in turn: the router may move a whole stretch when the move spreads
      // the other ends of a side again.
      const d5 = JSON.parse(await doc()) as DiagramDoc;
      const onLine = (pts: Point[], c: Point) =>
        pts.some((p, i) => {
          const q = pts[i + 1];
          return (
            !!q &&
            Math.min(p.x, q.x) - 0.5 <= c.x &&
            c.x <= Math.max(p.x, q.x) + 0.5 &&
            Math.min(p.y, q.y) - 0.5 <= c.y &&
            c.y <= Math.max(p.y, q.y) + 0.5
          );
        });
      let kept = 0;
      const wrong: string[] = [];
      for (const e5 of d5.edges) {
        const to = d5.nodes.find(n => n.id === e5.to);
        if (!e5.label || !to || to.locked || e5.from === e5.to) continue;
        const g5 = await geometry();
        const was = g5.edges.find(p => p.id === e5.id);
        const tb = boxIn(g5, e5.to);
        if (!was?.label || !tb) continue;
        const lc = {
          x: was.label.x + was.label.w / 2,
          y: was.label.y + was.label.h / 2,
        };
        const tc = { x: tb.x + tb.w / 2, y: tb.y + tb.h / 2 };
        await drag(
          await toScreen(tc),
          await toScreen({ x: tc.x + 6, y: tc.y }),
          8,
          { modifiers: EXACT }
        );
        await Bun.sleep(300);
        await settle();
        const now = (await geometry()).edges.find(p => p.id === e5.id);
        const nc = now?.label && {
          x: now.label.x + now.label.w / 2,
          y: now.label.y + now.label.h / 2,
        };
        if (now && nc) {
          if (onLine(now.points, lc)) {
            kept++;
            if (Math.abs(nc.x - lc.x) > 0.01 || Math.abs(nc.y - lc.y) > 0.01)
              wrong.push(`${e5.id} left ${JSON.stringify(lc)}`);
          } else if (!onLine(now.points, nc))
            wrong.push(`${e5.id} off its line at ${JSON.stringify(nc)}`);
        }
        await evaluate(`${STORE()}.undo()`);
        await Bun.sleep(200);
        await settle();
      }
      check(
        'a label keeps its centre through a move while that spot is on its line, and is on its line otherwise',
        kept > 0 && wrong.length === 0,
        `${kept} kept; ${wrong.join('; ')}`
      );
    }

    // A labelled line's labels stay on the last frame of a drag where they
    // are after the drop: a middle and a bend handle, on a plain line and
    // on a line leaving a decision.
    for (const sample of ['architecture', 'checkout']) {
      await chooseSample(sample);
      await need(`${ED()}.getStatus() === 'ok'`);
      await settle();
      await Bun.sleep(300);
      const d2 = JSON.parse(await doc()) as DiagramDoc;
      const out = new Map<string, number>();
      for (const e of d2.edges)
        if (e.label) out.set(e.from, (out.get(e.from) ?? 0) + 1);
      const line = d2.edges.find(e =>
        e.label && sample === 'checkout'
          ? (out.get(e.from) ?? 0) > 1
          : e.label === 'order.created'
      );
      check(`the ${sample} sample has the labelled line to bend`, !!line);
      if (!line) continue;
      const id = line.id;
      const labelNow = () =>
        evaluate<Rect | null>(
          `JSON.parse(JSON.stringify(${ED()}.getGeometry().edges.find(e => e.id === ${JSON.stringify(id)})?.label ?? null))`
        );
      for (const middle of [true, false]) {
        const g3 = await geometry();
        const p0 = g3.edges.find(e => e.id === id)?.points ?? [];
        const c = p0[Math.floor(p0.length / 2)] as Point;
        await evaluate(
          `(() => { const v = ${ED()}.viewport; const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); v.set({ x: r.width / 2 - ${c.x} * 1.4, y: r.height / 2 - ${c.y} * 1.4, zoom: 1.4 }); })()`
        );
        await evaluate(`${STORE()}.select([${JSON.stringify(id)}])`);
        await settle();
        const handle = (await bendMarks()).find(m => m.middle === middle);
        if (!handle) {
          check(
            `the ${sample} line has a ${middle ? 'middle' : 'bend'} handle`,
            false
          );
          continue;
        }
        const from = await toScreen(handle);
        const to = { x: from.x + 50, y: from.y + 40 };
        await drag(from, to, 10, { hold: true });
        await settle();
        const live = await labelNow();
        if (middle && sample === 'checkout') await shot('16b-label-dragging');
        await mouse('mouseReleased', to);
        await settle();
        await Bun.sleep(300);
        await settle();
        const after = await labelNow();
        if (middle && sample === 'checkout') await shot('16c-label-dropped');
        check(
          `on the ${sample} line, a ${middle ? 'middle' : 'bend'} handle dragged: the label on the last frame is where it is after the drop`,
          !!live && JSON.stringify(live) === JSON.stringify(after),
          `${JSON.stringify(live)} -> ${JSON.stringify(after)}`
        );
        // The bend the middle handle made stays for the bend handle to
        // drag; both are undone after it.
        if (!middle) {
          await evaluate(`${STORE()}.undo()`);
          await settle();
          await evaluate(`${STORE()}.undo()`);
          await settle();
        }
      }
    }
    await chooseSample('architecture');
    await need(`${ED()}.getStatus() === 'ok'`);
    await settle();

    // Frame times while bending at 200 nodes.
    await chooseSample('services-200');
    check(
      'the 200-node sample is drawn for bending',
      await until(
        `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().nodes.length === 200`,
        60_000
      )
    );
    await Bun.sleep(300);
    const g2 = await geometry();
    const d2 = JSON.parse(await doc()) as DiagramDoc;
    const long = g2.edges
      .filter(p => !d2.edges.find(x => x.id === p.id)?.routing)
      .map(p => ({
        p,
        len: Math.max(
          ...p.points.slice(1).map((q, i) => {
            const a = p.points[i] as Point;
            return Math.abs(q.x - a.x) + Math.abs(q.y - a.y);
          })
        ),
      }))
      .sort((a, b) => b.len - a.len)[0]?.p;
    if (long) {
      const c = long.points[Math.floor(long.points.length / 2)] as Point;
      await evaluate(
        `(() => { const v = ${ED()}.viewport; const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); v.set({ x: r.width / 2 - ${c.x}, y: r.height / 2 - ${c.y}, zoom: 1 }); })()`
      );
      await evaluate(`${STORE()}.select([${JSON.stringify(long.id)}])`);
      await settle();
      const m = (await bendMarks()).find(k => k.middle);
      if (m) {
        const at = await toScreen(m);
        let runs = 0;
        const bend = await holdFrames(pace, async () => {
          // A run that missed starts again from the edge as it was.
          if (runs++ > 0) {
            await evaluate(`${STORE()}.undo()`);
            await evaluate(`${STORE()}.select([${JSON.stringify(long.id)}])`);
            await settle();
          }
          await startTiming();
          await drag(at, at, 120, {
            path: t => ({
              x: at.x + 90 * Math.sin(t * Math.PI * 2),
              y: at.y + 60 * Math.sin(t * Math.PI * 4),
            }),
          });
          const t = await stopTiming();
          const busy = t.busy.slice(1);
          console.log(
            `     bending ${long.id} at 200 nodes: ${frameTimes(busy)}`
          );
          return { busy, ok: busy.length > 20 };
        });
        check(
          'bending an edge at 200 nodes takes under 16.7 ms a frame (p95)',
          bend.ok,
          bend.detail,
          { timing: bend.rest, starved: bend.starved }
        );
        await shot('17-bent-200');
      } else check('the long edge at 200 nodes has a middle handle', false);
    }
    check(
      'no console errors while bending',
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
    );
  }
}

if (import.meta.main) await runAlone(run);
