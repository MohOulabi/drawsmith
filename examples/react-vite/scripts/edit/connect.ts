// Connecting nodes with the pointer, and moving an edge's end.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/connect.ts                  (from examples/react-vite)
//   bun scripts/edit/connect.ts --engine webkit

import { holdFrames } from '@drawsmith/checks/timing';
import type { DiagramDoc, Geometry, Point, Rect } from '@drawsmith/core';
import {
  edgesThroughNodes,
  routingProblems,
} from '../../../../packages/core/src/routing/test-checks.ts';
import { type EditPage, runAlone } from './page.ts';

/** Connecting nodes with the pointer, and moving an edge's end. */
export async function run(page: EditPage): Promise<void> {
  const {
    browser,
    evaluate,
    settle,
    until,
    need,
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
    shotBoth,
    key,
    chooseSample,
    endsOnOutline,
    pace,
    startTiming,
    stopTiming,
    frameTimes,
    ORIGIN,
    check,
  } = page;

  // Connecting nodes with the pointer, and moving an edge's end.
  console.log('\nconnecting');
  {
    await browser.goto(`${ORIGIN}/edit.html`);
    check('the architecture sample is drawn again', await ready());
    await evaluate('document.fonts.ready.then(() => true)');
    await settle();
    /** How far out of a node its connection points are, in pixels. */
    const PORT_OFFSET = 20;
    const EMPTY = { x: 1300, y: 860 };
    type Marks = {
      ports: { id: string; port: string; active: boolean }[];
      ends: { end: string; x: number; y: number }[];
      preview: Point[] | null;
      target: Rect | null;
    } | null;
    const marks = () =>
      evaluate<Marks>(
        `JSON.parse(JSON.stringify(${ED()}.getOverlay().connect))`
      );
    const boxOf = (g: Geometry, id: string) => {
      const b = g.nodes.find(n => n.id === id);
      if (!b) throw new Error(`no node ${id}`);
      return b;
    };
    /** The side of `id` facing node `other`, and where its connection
     *  point is on screen. */
    async function facing(
      id: string,
      other: string
    ): Promise<{ side: string; at: Point }> {
      const g = await geometry();
      const a = boxOf(g, id);
      const b = boxOf(g, other);
      const zoom = await evaluate<number>(`${ED()}.viewport.get().zoom`);
      const o = PORT_OFFSET / zoom;
      const dx = (b.x + b.w / 2 - (a.x + a.w / 2)) / a.w;
      const dy = (b.y + b.h / 2 - (a.y + a.h / 2)) / a.h;
      const cx = a.x + a.w / 2;
      const cy = a.y + a.h / 2;
      const [side, p] =
        Math.abs(dx) >= Math.abs(dy)
          ? dx >= 0
            ? ['right', { x: a.x + a.w + o, y: cy }]
            : ['left', { x: a.x - o, y: cy }]
          : dy >= 0
            ? ['bottom', { x: cx, y: a.y + a.h + o }]
            : ['top', { x: cx, y: a.y - o }];
      return { side, at: await toScreen(p) };
    }
    const undoButton = () =>
      evaluate("document.querySelector('.edit-tools button').click()");

    const g = await geometry();
    const d0 = JSON.parse(await doc()) as DiagramDoc;
    // A source, a target and a third node, all apart from each other.
    const source = 'W';
    const others = g.nodes
      .filter(n => n.id !== source)
      .map(n => ({
        id: n.id,
        d: Math.hypot(n.x - boxOf(g, source).x, n.y - boxOf(g, source).y),
      }))
      .sort((p, q) => p.d - q.d);
    const target = others[Math.floor(others.length / 2)]?.id ?? '';
    const third = others.at(-1)?.id ?? '';

    await click(EMPTY);
    await mouse('mouseMoved', await centerOf(source));
    await settle();
    const hovered = await marks();
    const drawnPoints = await evaluate<number>(
      `document.querySelectorAll('.drawsmith-connect circle[data-drawsmith-port-node="${source}"]').length`
    );
    check(
      'hovering a node shows its connection points',
      (hovered?.ports.filter(p => p.id === source).length ?? 0) >= 4 &&
        drawnPoints >= 4,
      `${hovered?.ports.length ?? 0} in the overlay, ${drawnPoints} drawn`
    );
    await shotBoth('15-connect-points');

    const before = await doc();
    const from = await facing(source, target);
    const to = await facing(target, source);
    await drag(from.at, to.at, 20, { hold: true });
    await settle();
    const mid = await marks();
    check(
      'while dragging, a preview follows and the end snaps to the point in reach',
      (mid?.preview?.length ?? 0) >= 2 &&
        mid?.ports.some(
          p => p.id === target && p.port === to.side && p.active
        ) === true &&
        (await evaluate<number>(
          "document.querySelectorAll('.drawsmith-connect-preview path').length"
        )) === 2,
      JSON.stringify(mid?.ports.filter(p => p.active))
    );
    check(
      'and the document has not changed yet',
      (await doc()) === before && !(await state()).gesture
    );
    await shotBoth('16-connect-mid-drag');
    const released = Date.now();
    await mouse('mouseReleased', to.at);
    const d1 = JSON.parse(await doc()) as DiagramDoc;
    const added = d1.edges.filter(e => !d0.edges.some(f => f.id === e.id));
    const edge = added[0];
    const appeared = await until(
      `${ED()}.getGeometry().edges.some(e => e.id === ${JSON.stringify(edge?.id ?? '')})`
    );
    const latency = Date.now() - released;
    await settle();
    check(
      'dropping on a point of another node adds exactly one edge between them, with both sides recorded',
      added.length === 1 &&
        edge?.from === source &&
        edge.to === target &&
        edge.fromPort === from.side &&
        edge.toPort === to.side,
      JSON.stringify(added)
    );
    check(
      'the new edge is selected and drawn',
      (await state()).selection.join() === edge?.id && appeared,
      `drawn ${latency} ms after the drop`
    );
    console.log(`     drawn ${latency} ms after the drop`);
    {
      const g1 = await geometry();
      const own = (id: string) => {
        const r = endsOnOutline(
          g1,
          { ...d1, edges: d1.edges.filter(e => e.id === edge?.id) },
          id
        );
        return r;
      };
      const a = own(source);
      const b = own(target);
      const problems = routingProblems(d1, g1).filter(p =>
        p.includes(`edge ${edge?.id} `)
      );
      check(
        'its ends are on both outlines and it passes the routing checks',
        a.checked === 1 &&
          b.checked === 1 &&
          a.off.length + b.off.length === 0 &&
          problems.length === 0 &&
          edgesThroughNodes(
            { ...d1, edges: d1.edges.filter(e => e.id === edge?.id) },
            g1
          ).length === 0,
        [...a.off, ...b.off, ...problems].slice(0, 3).join('; ')
      );
    }
    check(
      'the preview is gone once the edge is drawn',
      (await marks())?.preview == null
    );
    await shotBoth('17-connected');
    await undoButton();
    await need(
      `!${ED()}.getGeometry().edges.some(e => e.id === ${JSON.stringify(edge?.id ?? '')})`
    );
    check(
      'one undo removes the edge, byte for byte',
      (await doc()) === before && !(await state()).canUndo
    );

    await mouse('mouseMoved', await centerOf(source));
    await settle();
    await drag(from.at, EMPTY, 12);
    check(
      'a drop on empty canvas changes nothing',
      (await doc()) === before && !(await state()).canUndo
    );
    await mouse('mouseMoved', await centerOf(source));
    await settle();
    await drag(from.at, to.at, 12, { hold: true });
    await key('Escape', 'Escape', 27);
    const escaped = await marks();
    await mouse('mouseReleased', to.at);
    await settle();
    check(
      'Escape mid-drag changes nothing and leaves nothing behind',
      (await doc()) === before &&
        !(await state()).canUndo &&
        escaped?.preview == null
    );

    // The preview is the route the drop gives, ends, sides and corners: on
    // a side's point, on a body, on a point a shape names, and moving the
    // end of a straight line.
    {
      const SIDES = ['top', 'right', 'bottom', 'left'];
      const routeOf = (id: string) =>
        evaluate<Point[] | null>(
          `JSON.parse(JSON.stringify(${ED()}.getGeometry().edges.find(e => e.id === ${JSON.stringify(id)})?.points ?? null))`
        );
      /** Within a unit point by point, as a settled route may slide. */
      const alike = (a: Point[] | null | undefined, b: Point[] | null) =>
        !!a &&
        !!b &&
        a.length === b.length &&
        a.every(
          (p, i) =>
            Math.abs(p.x - (b[i] as Point).x) <= 1 &&
            Math.abs(p.y - (b[i] as Point).y) <= 1
        );
      /** Drags from `at` to `onto`, and gives the preview on the last
       *  frame, the side marked, and the route drawn after the drop. */
      async function dropped(
        at: Point,
        onto: Point,
        moving?: string
      ): Promise<{
        live: Point[] | null;
        side: unknown;
        drawn: Point[] | null;
        id: string;
      }> {
        const d0 = JSON.parse(await doc()) as DiagramDoc;
        const was = moving ? await routeOf(moving) : null;
        await drag(at, onto, 16, { hold: true });
        await settle();
        const live = (await marks())?.preview ?? null;
        const side = await evaluate(
          `JSON.parse(JSON.stringify(${ED()}.getOverlay().connect?.side ?? null))`
        );
        await mouse('mouseReleased', onto);
        const d1 = JSON.parse(await doc()) as DiagramDoc;
        const id =
          moving ??
          d1.edges.find(e => !d0.edges.some(f => f.id === e.id))?.id ??
          '';
        await need(
          `(() => { const p = ${ED()}.getGeometry().edges.find(e => e.id === ${JSON.stringify(id)}); return !!p && JSON.stringify(p.points) !== ${JSON.stringify(JSON.stringify(was))}; })()`
        );
        await settle();
        await Bun.sleep(200);
        return { live, side, drawn: await routeOf(id), id };
      }
      const g2 = await geometry();
      const far = others.at(-1)?.id ?? '';
      const cases: {
        name: string;
        run: () => Promise<Awaited<ReturnType<typeof dropped>>>;
      }[] = [
        {
          name: "a side's point",
          run: async () => {
            await mouse('mouseMoved', await centerOf(source));
            await settle();
            return dropped(
              (await facing(source, far)).at,
              (await facing(far, source)).at
            );
          },
        },
        {
          name: 'a body',
          run: async () => {
            await mouse('mouseMoved', await centerOf(source));
            await settle();
            return dropped((await facing(source, far)).at, await centerOf(far));
          },
        },
      ];
      // A point a shape names besides its sides, where one has one.
      let named: { id: string; at: Point } | null = null;
      for (const n of g2.nodes) {
        if (n.id === source) continue;
        await mouse('mouseMoved', await centerOf(n.id));
        await settle();
        const p = (
          await evaluate<{ id: string; port: string; x: number; y: number }[]>(
            `JSON.parse(JSON.stringify(${ED()}.getOverlay().connect?.ports ?? []))`
          )
        ).find(q => q.id === n.id && !SIDES.includes(q.port));
        if (p) {
          named = { id: n.id, at: await toScreen(p) };
          break;
        }
      }
      if (named) {
        const n = named;
        cases.push({
          name: 'a point the shape names',
          run: async () => {
            await mouse('mouseMoved', await centerOf(source));
            await settle();
            return dropped((await facing(source, n.id)).at, n.at);
          },
        });
      }
      cases.push({
        name: 'the end of a straight line moved to a side point',
        run: async () => {
          const line = d0.edges.find(
            e => e.from === source
          ) as DiagramDoc['edges'][number];
          await evaluate(
            `${STORE()}.apply([{ op: 'update', id: ${JSON.stringify(line.id)}, set: { routing: 'straight' } }])`
          );
          await settle();
          await evaluate(`${STORE()}.select([${JSON.stringify(line.id)}])`);
          await settle();
          const end = (await marks())?.ends.find(e => e.end === 'to');
          if (!end) throw new Error('no end handle');
          return dropped(
            await toScreen(end),
            (await facing(far, source)).at,
            line.id
          );
        },
      });
      for (const c of cases) {
        const before2 = await doc();
        const r = await c.run();
        check(
          `dropping on ${c.name}: the last frame's preview is the route drawn after the drop, its side marked`,
          alike(r.live, r.drawn) && r.side !== null,
          `${JSON.stringify(r.live)} -> ${JSON.stringify(r.drawn)}; side ${JSON.stringify(r.side)}`
        );
        await shot(`17b-preview-${c.name.replace(/[^a-z]+/g, '-')}`);
        while ((await doc()) !== before2 && (await state()).canUndo) {
          await evaluate(`${STORE()}.undo()`);
          await settle();
        }
      }
      // The built-in shapes name no points of their own, so on this page
      // the case runs only for a host's shape; the session's tests hold it.
      if (!named) console.log('     no shape here names a point of its own');
    }

    // The connect tool, from a toolbar button.
    const button = await evaluate<Point>(
      "(() => { const b = [...document.querySelectorAll('button')].find(b => b.textContent === 'Connect'); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()"
    );
    await click(button);
    const pressed = () =>
      evaluate<string | null>(
        "[...document.querySelectorAll('button')].find(b => b.textContent === 'Connect').getAttribute('aria-pressed')"
      );
    check(
      'the Connect button turns the connect tool on',
      (await evaluate<string>(`${ED()}.getTool()`)) === 'connect' &&
        (await pressed()) === 'true'
    );
    await drag(await centerOf(source), await centerOf(target), 16);
    const d2 = JSON.parse(await doc()) as DiagramDoc;
    const byTool = d2.edges.filter(e => !d0.edges.some(f => f.id === e.id));
    await settle();
    check(
      'with the connect tool a drag from a body connects, records no port, and the tool returns to select',
      byTool.length === 1 &&
        byTool[0]?.from === source &&
        byTool[0]?.to === target &&
        byTool[0]?.fromPort === undefined &&
        byTool[0]?.toPort === undefined &&
        (await evaluate<string>(`${ED()}.getTool()`)) === 'select' &&
        (await pressed()) === 'false',
      JSON.stringify(byTool)
    );
    await need(
      `${ED()}.getGeometry().edges.some(e => e.id === ${JSON.stringify(byTool[0]?.id ?? '')})`
    );
    await undoButton();
    await need(
      `!${ED()}.getGeometry().edges.some(e => e.id === ${JSON.stringify(byTool[0]?.id ?? '')})`
    );
    check('and undo takes it away', (await doc()) === before);

    // Moving an edge's end.
    const moved = d0.edges.find(
      e =>
        !e.locked &&
        e.from !== e.to &&
        e.from !== third &&
        e.to !== third &&
        g.edges.some(p => p.id === e.id)
    );
    if (!moved) throw new Error('no edge to move');
    await evaluate(`${STORE()}.select([${JSON.stringify(moved.id)}])`);
    await settle();
    const ends = (await marks())?.ends ?? [];
    const drawnEnds = await evaluate<number>(
      "document.querySelectorAll('.drawsmith-connect rect[data-drawsmith-end]').length"
    );
    const path = (await geometry()).edges.find(p => p.id === moved.id);
    check(
      'a selected edge shows a handle at each end, where it is drawn',
      ends.length === 2 &&
        drawnEnds === 2 &&
        ends[0]?.x === path?.points[0]?.x &&
        ends[1]?.y === path?.points.at(-1)?.y,
      JSON.stringify(ends)
    );
    await shotBoth('18-edge-ends');
    const toEnd = ends.find(e => e.end === 'to');
    if (!toEnd) throw new Error('no to end');
    const endAt = await toScreen(toEnd);
    await drag(endAt, EMPTY, 12);
    check(
      'dropping an end on nothing leaves the edge as it was',
      (await doc()) === before && !(await state()).canUndo
    );
    await evaluate(`${STORE()}.select([${JSON.stringify(moved.id)}])`);
    await settle();
    await drag(endAt, await centerOf(third), 16, { hold: true });
    await settle();
    await shotBoth('19-reconnect-mid-drag');
    await mouse('mouseReleased', await centerOf(third));
    await settle();
    const d3 = JSON.parse(await doc()) as DiagramDoc;
    const re = d3.edges.find(e => e.id === moved.id);
    check(
      'dragging an end to a third node moves it there',
      re?.to === third &&
        re.from === moved.from &&
        d3.edges.length === d0.edges.length,
      JSON.stringify(re)
    );
    await need(
      `${ED()}.getGeometry().edges.find(e => e.id === ${JSON.stringify(moved.id)}) !== undefined`
    );
    await undoButton();
    await settle();
    check(
      'as one undo step',
      (await doc()) === before && !(await state()).canUndo
    );

    // A resize handle and a connection point on the same node.
    await evaluate(`${STORE()}.select([${JSON.stringify(source)}])`);
    await settle();
    const handle = (
      await evaluate<{ handle: string; x: number; y: number }[]>(
        `${ED()}.getOverlay().handles.map(h => ({ handle: h.handle, x: h.x, y: h.y }))`
      )
    ).find(h => h.handle === 'e');
    if (!handle) throw new Error('no e handle');
    const hAt = await toScreen(handle);
    await drag(hAt, { x: hAt.x + 40, y: hAt.y }, 6, { hold: true });
    const resizing =
      (await state()).gesture && (await marks())?.preview == null;
    await key('Escape', 'Escape', 27);
    await mouse('mouseReleased', { x: hAt.x + 40, y: hAt.y });
    await settle();
    const pAt = await evaluate<Point>(
      `(() => { const b = ${ED()}.getGeometry().nodes.find(n => n.id === ${JSON.stringify(source)}); const z = ${ED()}.viewport.get().zoom; const p = ${ED()}.viewport.toClient(b.x + b.w + ${PORT_OFFSET} / z, b.y + b.h / 2); return { x: p.x, y: p.y }; })()`
    );
    await drag(pAt, { x: pAt.x + 40, y: pAt.y + 30 }, 6, { hold: true });
    const connecting =
      !(await state()).gesture && ((await marks())?.preview?.length ?? 0) >= 2;
    await key('Escape', 'Escape', 27);
    await mouse('mouseReleased', { x: pAt.x + 40, y: pAt.y + 30 });
    await settle();
    check(
      'on one node, a press on the resize handle resizes and a press on the connection point beside it connects',
      resizing && connecting && (await doc()) === before,
      `resize started: ${resizing}, connect started: ${connecting}`
    );
    await click(EMPTY);

    // Frame times while drawing an edge at 200 nodes.
    await chooseSample('services-200');
    const ready200 = await until(
      `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().nodes.length === 200`,
      60_000
    );
    check('the 200-node sample is drawn for connecting', ready200);
    if (ready200) {
      await Bun.sleep(300);
      const gs = await geometry();
      const pick = gs.nodes[100];
      if (!pick) throw new Error('no node');
      await evaluate(
        `(() => { const v = ${ED()}.viewport; const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); v.set({ x: r.width / 2 - ${pick.x + pick.w / 2}, y: r.height / 2 - ${pick.y + pick.h / 2}, zoom: 1 }); })()`
      );
      await settle();
      await mouse('mouseMoved', await centerOf(pick.id));
      await settle();
      const start = await toScreen({
        x: pick.x + pick.w + PORT_OFFSET,
        y: pick.y + pick.h / 2,
      });
      // Escape lets the edge go, so a run that missed can be run again.
      const connect = await holdFrames(pace, async () => {
        await mouse('mouseMoved', await centerOf(pick.id));
        await settle();
        await startTiming();
        await drag(start, start, 120, {
          hold: true,
          path: t => ({
            x: start.x + 60 + 260 * Math.sin(t * Math.PI * 2),
            y: start.y + 180 * Math.sin(t * Math.PI * 4),
          }),
        });
        const t = await stopTiming();
        await key('Escape', 'Escape', 27);
        await mouse('mouseReleased', start);
        await settle();
        const busy = t.busy.slice(1);
        console.log(
          `     200 nodes, ${gs.edges.length} edges, drawing an edge from ${pick.id}: ${frameTimes(busy)}`
        );
        return { busy, ok: busy.length > 20 };
      });
      check(
        '60 frames a second drawing an edge at 200 nodes (p95 at or under 16.7 ms)',
        connect.ok,
        connect.detail,
        { timing: connect.rest, starved: connect.starved }
      );
      // A drop at 200 nodes: how long until the new edge is drawn.
      const a200 = gs.nodes[100];
      const b200 = gs.nodes[101];
      if (a200 && b200) {
        await evaluate(`${ED()}.setTool('connect')`);
        const before200 = JSON.parse(await doc()) as DiagramDoc;
        await drag(await centerOf(a200.id), await centerOf(b200.id), 10, {
          hold: true,
        });
        const t0 = Date.now();
        await mouse('mouseReleased', await centerOf(b200.id));
        const after200 = JSON.parse(await doc()) as DiagramDoc;
        const e200 = after200.edges.find(
          e => !before200.edges.some(f => f.id === e.id)
        );
        const shown = await until(
          `${ED()}.getGeometry().edges.some(e => e.id === ${JSON.stringify(e200?.id ?? '')})`
        );
        console.log(
          `     200 nodes: the new edge is drawn ${Date.now() - t0} ms after the drop`
        );
        check('at 200 nodes the dropped edge is drawn', !!e200 && shown);
      }
    }
  }
}

if (import.meta.main) await runAlone(run);
