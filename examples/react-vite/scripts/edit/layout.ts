// Auto layout, the grid, selecting connected, copying style, and Tidy up keeping the arrangement.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/layout.ts                  (from examples/react-vite)
//   bun scripts/edit/layout.ts --engine webkit

import { ALT, CTRL, SHIFT } from '@drawsmith/checks/browser';
import { holdFrames } from '@drawsmith/checks/timing';
import type { DiagramDoc, Geometry, Point, Rect } from '@drawsmith/core';
import { edgesThroughNodes } from '../../../../packages/core/src/routing/test-checks.ts';
import { type EditPage, runAlone } from './page.ts';

/** Auto layout, the grid, selecting connected, copying style, and Tidy up keeping the arrangement. */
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
    centerOf,
    click,
    drag,
    shotBoth,
    key,
    chooseSample,
    pace,
    timeDrag,
    EXACT,
    ORIGIN,
    check,
  } = page;

  // Auto layout, the grid, selecting connected and copying style.
  console.log('\nauto layout, the grid, selecting connected and copying style');
  {
    const errorsBefore = errors.length;
    const MODT = (await evaluate<boolean>(
      '/Mac|iPhone|iPad/.test(navigator.platform)'
    ))
      ? 4
      : CTRL;
    const canvasSel = '.edit-canvas svg';
    /** Pairs of nodes whose boxes overlap. */
    const overlapping = (g: Geometry): string[] => {
      const out: string[] = [];
      g.nodes.forEach((p, i) => {
        for (const q of g.nodes.slice(i + 1))
          if (
            p.x < q.x + q.w &&
            q.x < p.x + p.w &&
            p.y < q.y + q.h &&
            q.y < p.y + p.h
          )
            out.push(`${p.id}/${q.id}`);
      });
      return out;
    };
    const boxOf = (g: Geometry, id: string): Rect | undefined =>
      g.nodes.find(n => n.id === id);
    const pictureOf = (g: Geometry): string =>
      JSON.stringify({ nodes: g.nodes, groups: g.groups, edges: g.edges });
    /** Runs a command through the session, as a palette entry would, and
     *  waits for the layout to finish: how long it took, the longest gap
     *  between frames meanwhile, and how many items were moving on screen
     *  just after the new picture was shown. */
    async function layOutBy(
      name: string,
      args?: unknown
    ): Promise<{ ran: boolean; ms: number; longest: number; moving: number }> {
      return evaluate(`(async () => {
        const ed = ${ED()};
        const t0 = performance.now();
        let last = t0, longest = 0, run = true;
        const loop = now => {
          if (!run) return;
          longest = Math.max(longest, now - last);
          last = now;
          requestAnimationFrame(loop);
        };
        requestAnimationFrame(loop);
        const ran = ed.perform({ type: 'command', name: '${name}'${args ? `, args: ${JSON.stringify(args)}` : ''} });
        while (ed.isBusy()) await new Promise(r => setTimeout(r, 5));
        const ms = performance.now() - t0;
        await new Promise(r => requestAnimationFrame(r));
        const moving = [...document.querySelectorAll('${canvasSel} [data-drawsmith-kind]')]
          .filter(el => el.getAnimations().some(a => a.playState === 'running')).length;
        await new Promise(r => setTimeout(r, 450));
        run = false;
        return { ran, ms, longest, moving };
      })()`);
    }
    const perform = (action: object) =>
      evaluate<boolean>(`${ED()}.perform(${JSON.stringify(action)})`);
    const selection = async () => (await state()).selection;

    await browser.goto(`${ORIGIN}/edit.html`);
    check('the architecture sample is drawn for auto layout', await ready());
    await evaluate('document.fonts.ready.then(() => true)');
    await settle();

    // Lock AUTH with its key, then pile two nodes onto others by hand.
    await click(await centerOf('AUTH'));
    await key('L', 'KeyL', 76, MODT | SHIFT);
    const lockedNow = await evaluate<boolean>(
      `${STORE()}.getState().doc.nodes.find(n => n.id === 'AUTH').locked === true`
    );
    check('Shift+Mod+L locks the node to keep in place', lockedNow);
    const authBox = boxOf(await geometry(), 'AUTH');
    for (const [from, onto] of [
      ['PAY', 'ORD'],
      ['NOTIF', 'Q'],
    ] as const) {
      const a = await centerOf(from);
      const b = await centerOf(onto);
      await drag(a, { x: b.x + 12, y: b.y + 9 }, 12, { modifiers: EXACT });
      await Bun.sleep(150);
    }
    const messy = await geometry();
    check(
      'two nodes were dropped onto others',
      overlapping(messy).length >= 2,
      overlapping(messy).join(', ')
    );
    const messyDoc = await doc();
    const messyPicture = pictureOf(messy);

    // Lay everything out again.
    const all = await layOutBy('autoLayout');
    await Bun.sleep(200);
    const tidied = await geometry();
    const tidiedDoc = JSON.parse(await doc()) as DiagramDoc;
    console.log(
      `     auto layout of the architecture sample: ${all.ms.toFixed(0)} ms, longest frame ${all.longest.toFixed(0)} ms, ${all.moving} items gliding`
    );
    check('auto layout runs and finishes', all.ran);
    check(
      'after auto layout no nodes overlap',
      overlapping(tidied).length === 0,
      overlapping(tidied).join(', ')
    );
    const through = edgesThroughNodes(tidiedDoc, tidied);
    check(
      'and no edge runs through a node',
      through.length === 0,
      through.slice(0, 3).join('; ')
    );
    check(
      'the locked node did not move',
      JSON.stringify(boxOf(tidied, 'AUTH')) === JSON.stringify(authBox),
      `${JSON.stringify(authBox)} -> ${JSON.stringify(boxOf(tidied, 'AUTH'))}`
    );
    check(
      'nodes glide to their places',
      all.moving > 0,
      `${all.moving} items moving`
    );
    await shot('50-tidied');
    await key('z', 'KeyZ', 90, MODT);
    await Bun.sleep(400);
    check(
      'one undo gives back the document from before the auto layout',
      (await doc()) === messyDoc
    );
    const undone = pictureOf(await geometry());
    check(
      'and the picture from before, point for point',
      undone === messyPicture
    );
    await key('z', 'KeyZ', 90, MODT | SHIFT);
    await Bun.sleep(400);
    check(
      'redo gives back the laid-out picture',
      pictureOf(await geometry()) === pictureOf(tidied)
    );

    // Lay the Services and Data frames' members out again, top to
    // bottom, and only them.
    const chosen = ['ORD', 'PAY', 'NOTIF', 'PG', 'RD', 'Q'];
    await evaluate(`${STORE()}.select(${JSON.stringify(chosen)})`);
    await settle();
    const beforePart = await geometry();
    const part = await layOutBy('autoLayoutSelection', { direction: 'TB' });
    await Bun.sleep(200);
    const afterPart = await geometry();
    console.log(
      `     auto layout of six selected nodes: ${part.ms.toFixed(0)} ms, longest frame ${part.longest.toFixed(0)} ms`
    );
    const movedOutside = beforePart.nodes
      .filter(n => !chosen.includes(n.id))
      .filter(n => JSON.stringify(n) !== JSON.stringify(boxOf(afterPart, n.id)))
      .map(n => n.id);
    check(
      'auto layout of a selection moves nothing outside it',
      part.ran && movedOutside.length === 0,
      movedOutside.join(', ')
    );
    const inside = {
      ...afterPart,
      nodes: afterPart.nodes.filter(n => chosen.includes(n.id)),
    };
    check(
      'and leaves its nodes clear of each other',
      overlapping(inside).length === 0 &&
        chosen.some(
          id =>
            JSON.stringify(boxOf(beforePart, id)) !==
            JSON.stringify(boxOf(afterPart, id))
        ),
      overlapping(inside).join(', ')
    );
    await key('z', 'KeyZ', 90, MODT);
    await Bun.sleep(300);

    // Auto layout is a new layout over the lines: bends, places along
    // sides and label places set by hand are given back, and its history
    // step says how many.
    {
      const dg = JSON.parse(await doc()) as DiagramDoc;
      const gg = await geometry();
      const free = dg.edges.filter(e => {
        const a = dg.nodes.find(n => n.id === e.from);
        const b = dg.nodes.find(n => n.id === e.to);
        return a && b && !a.locked && !b.locked && e.from !== e.to;
      });
      const [bentLine, placedLine] = free;
      check('the sample has two lines to set by hand', !!placedLine);
      if (bentLine && placedLine) {
        const route = gg.edges.find(p => p.id === bentLine.id)?.points ?? [];
        const mid = route[Math.floor(route.length / 2)] as Point;
        const wps = [
          { x: Math.round(mid.x) + 40, y: Math.round(mid.y) },
          { x: Math.round(mid.x) + 40, y: Math.round(mid.y) + 60 },
        ];
        await perform({
          type: 'command',
          name: 'setWaypoints',
          args: { id: bentLine.id, waypoints: wps },
        });
        await perform({
          type: 'command',
          name: 'reconnect',
          args: {
            id: placedLine.id,
            end: 'from',
            target: placedLine.from,
            port: 'right',
            at: 0.25,
          },
        });
        await Bun.sleep(300);
        await shot('52-set-by-hand');
        await shotPair('auto-layout-before');
        const set = await doc();
        const given = await layOutBy('autoLayout');
        await Bun.sleep(300);
        const after = JSON.parse(await doc()) as DiagramDoc;
        const b2 = after.edges.find(e => e.id === bentLine.id);
        const p2 = after.edges.find(e => e.id === placedLine.id);
        check(
          'auto layout gives back the bends and the places set by hand, keeping the side',
          given.ran &&
            b2?.waypoints === undefined &&
            p2?.fromAt === undefined &&
            p2?.fromPort === 'right',
          JSON.stringify({ b2, p2 })
        );
        const step = await evaluate<{ bends?: number; places?: number }>(
          `JSON.parse(JSON.stringify(${STORE()}.getState().history.undo[0].name))`
        );
        const title = await evaluate<string>(
          "document.querySelector('.edit-tools button')?.title ?? ''"
        );
        check(
          'and its history step names how many bends and places it gave back',
          step.bends === 2 &&
            step.places === 1 &&
            title.includes('2 bends and 1 place given back'),
          `${JSON.stringify(step)} ${title}`
        );
        await shot('53-laid-out-given-back');
        await shotPair('auto-layout-after');
        await key('z', 'KeyZ', 90, MODT);
        await Bun.sleep(400);
        check(
          'one undo gives them all back',
          (await doc()) === set,
          'the document differs'
        );
        await key('z', 'KeyZ', 90, MODT);
        await key('z', 'KeyZ', 90, MODT);
        await Bun.sleep(300);
      }
    }

    // Selecting what is connected.
    await evaluate(`${STORE()}.select(['GW'])`);
    await perform({ type: 'selectConnected' });
    const one = await selection();
    check(
      'select connected adds the edges at the selection and their ends',
      ['CDN', 'M', 'AUTH', 'ORD', 'PAY'].every(id => one.includes(id)) &&
        !one.includes('W'),
      one.join(' ')
    );
    await perform({ type: 'selectReachable' });
    const reach = await selection();
    const nodeCount = (JSON.parse(await doc()) as DiagramDoc).nodes.length;
    check(
      'and select everything connected reaches every node',
      reach.filter(id => !id.startsWith('link:')).length >= nodeCount,
      `${reach.length} selected`
    );

    // Copying a style from one node and pasting it onto two.
    await evaluate(
      `${STORE()}.apply([{ op: 'update', id: 'W', set: { style: { fill: 'rose', color: 'indigo', strokeWidth: 3 } } }])`
    );
    await Bun.sleep(300);
    await click(await centerOf('W'));
    await key('c', 'KeyC', 67, ALT | MODT);
    await click(await centerOf('M'));
    await click(await centerOf('CDN'), SHIFT);
    const styledBefore = await doc();
    await key('v', 'KeyV', 86, ALT | MODT);
    const styled = JSON.parse(await doc()) as DiagramDoc;
    const styleOf = (id: string) => {
      const st = (styled.nodes.find(n => n.id === id)?.style ?? {}) as Record<
        string,
        unknown
      >;
      return JSON.stringify(
        Object.keys(st)
          .sort()
          .map(k => [k, st[k]])
      );
    };
    check(
      'Alt+Mod+C and Alt+Mod+V give two nodes the style of a third',
      styleOf('M') === styleOf('W') && styleOf('CDN') === styleOf('W'),
      `${styleOf('W')} ${styleOf('M')} ${styleOf('CDN')}`
    );
    await Bun.sleep(300);
    await shot('51-style-pasted');
    await key('z', 'KeyZ', 90, MODT);
    check('and one undo takes it off both', (await doc()) === styledBefore);

    // The align keys on a Mermaid import, whose sizes layout decides.
    const lined = ['W', 'GW', 'ORD'];
    await evaluate(`${STORE()}.select(${JSON.stringify(lined)})`);
    await settle();
    const lefts = async () => {
      const g = await geometry();
      return lined.map(id => boxOf(g, id)?.x);
    };
    const leftsBefore = await lefts();
    await key('a', 'KeyA', 65, ALT);
    await Bun.sleep(300);
    const leftsAfter = await lefts();
    check(
      'Alt+A lines up the left edges of nodes from a Mermaid import',
      new Set(leftsAfter).size === 1 &&
        new Set(leftsBefore).size > 1 &&
        (JSON.parse(await doc()) as DiagramDoc).nodes.every(
          n => n.w === undefined
        ),
      `${leftsBefore.join(', ')} -> ${leftsAfter.join(', ')}`
    );
    await key('z', 'KeyZ', 90, MODT);
    await Bun.sleep(300);

    // The grid.
    await evaluate(`${STORE()}.clearSelection()`);
    await perform({ type: 'command', name: 'toggleGrid' });
    await settle();
    const drawn = await evaluate<{ grid: string | null; pattern: number }>(
      `(() => { const svg = document.querySelector('${canvasSel}'); return { grid: svg.getAttribute('data-drawsmith-grid'), pattern: svg.querySelectorAll('.drawsmith-grid pattern').length }; })()`
    );
    check(
      'switching the grid on draws it behind the diagram',
      drawn.grid === 'dots' && drawn.pattern === 1,
      JSON.stringify(drawn)
    );
    const exported = await evaluate<string>(
      `JSON.stringify(${ED()}.getScene())`
    );
    check(
      'and it is not part of the scene an export draws',
      !exported.includes('pattern') && !exported.includes('drawsmith-grid')
    );
    await evaluate(`${ED()}.viewport.zoomTo(1)`);
    await settle();
    // A free spot in view: no node within 40 units of the box W would
    // have there, and no node's lines within 10 of its own, so only the
    // grid is in reach.
    const spot = await evaluate<Point | null>(`(() => {
      const ed = ${ED()};
      const g = ed.getGeometry();
      const w = g.nodes.find(n => n.id === 'W');
      const r = ed.viewport.visibleRect();
      const lines = (n, a) => a === 'x' ? [n.x, n.x + n.w / 2, n.x + n.w] : [n.y, n.y + n.h / 2, n.y + n.h];
      const near = (v, a) => g.nodes.some(n => n.id !== 'W' && lines(n, a).some(l => Math.abs(l - v) < 10));
      for (let y = Math.ceil(r.y / 10) * 10 + 60; y < r.y + r.h - w.h - 60; y += 10)
        for (let x = Math.ceil(r.x / 10) * 10 + 60; x < r.x + r.w - w.w - 60; x += 10) {
          const clear = !g.nodes.some(n => n.id !== 'W' && x - 40 < n.x + n.w && n.x < x + w.w + 40 && y - 40 < n.y + n.h && n.y < y + w.h + 40)
            && !g.groups.some(f => x - 40 < f.x + f.w && f.x < x + w.w + 40 && y - 40 < f.y + f.h && f.y < y + w.h + 40);
          if (clear && !lines({ x, y, w: w.w, h: w.h }, 'x').some(v => near(v, 'x')) && !lines({ x, y, w: w.w, h: w.h }, 'y').some(v => near(v, 'y')))
            return { x, y };
        }
      return null;
    })()`);
    check('a free spot in view to drop a node on', spot !== null);
    if (spot) {
      const w = boxOf(await geometry(), 'W') as Rect;
      const from = await centerOf('W');
      const to = await toScreen({
        x: spot.x + 3 + w.w / 2,
        y: spot.y + 4 + w.h / 2,
      });
      await drag(from, to, 12);
      await Bun.sleep(200);
      const landed = boxOf(await geometry(), 'W') as Rect;
      check(
        'with the grid on a drag lands on grid points',
        landed.x === spot.x && landed.y === spot.y,
        `(${landed.x}, ${landed.y}) for (${spot.x}, ${spot.y})`
      );
      await key('ArrowRight', 'ArrowRight', 39);
      const stepped = boxOf(await geometry(), 'W') as Rect;
      check(
        'and an arrow key moves the selection one grid step',
        stepped.x === spot.x + 10 && stepped.y === spot.y,
        `(${stepped.x}, ${stepped.y})`
      );
      await shotBoth('52-grid');
      await key('z', 'KeyZ', 90, MODT);
      await key('z', 'KeyZ', 90, MODT);
      await Bun.sleep(300);
      const back = await centerOf('W');
      await drag(back, to, 12, { modifiers: EXACT });
      await Bun.sleep(200);
      const free = boxOf(await geometry(), 'W') as Rect;
      check(
        'and Alt held does not snap',
        free.x === spot.x + 3 && free.y === spot.y + 4,
        `(${free.x}, ${free.y})`
      );
      await key('z', 'KeyZ', 90, MODT);
    }
    await perform({
      type: 'command',
      name: 'setGrid',
      args: { grid: 'lines' },
    });
    await settle();
    await shotBoth('53-grid-lines');
    await evaluate(`${ED()}.viewport.zoomTo(0.25)`);
    await settle();
    const faded = await evaluate<string | null>(
      `document.querySelector('${canvasSel} .drawsmith-grid rect')?.getAttribute('opacity') ?? null`
    );
    check(
      'the grid fades out when its cells get small on screen',
      faded === '0',
      String(faded)
    );

    // Frame times dragging with the grid on, and auto layout, at 200
    // nodes.
    await chooseSample('services-200');
    const ready200 = await until(
      `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().nodes.length === 200`,
      60_000
    );
    check('the 200-node sample is drawn for the grid', ready200);
    if (ready200) {
      await Bun.sleep(300);
      await perform({ type: 'command', name: 'toggleGrid' });
      await settle();
      const g = await geometry();
      const target = g.nodes.find(n => n.id === 's4_10') ?? g.nodes[90];
      if (target)
        await evaluate(
          `(() => { const v = ${ED()}.viewport; const r = document.querySelector('${canvasSel}').getBoundingClientRect(); v.set({ x: r.width / 2 - ${target.x + target.w / 2}, y: r.height / 2 - ${target.y + target.h / 2}, zoom: 1 }); })()`
        );
      await settle();
      const t = await holdFrames(pace, async () => {
        const run = await timeDrag(
          `200 nodes with the grid on, dragging ${target?.id}`,
          target?.id ?? 's4_10'
        );
        await evaluate(`${STORE()}.undo()`);
        await Bun.sleep(300);
        return { busy: run.busy };
      });
      check(
        '60 frames a second dragging at 200 nodes with the grid on (p95 at or under 16.7 ms)',
        t.ok,
        t.detail,
        { timing: t.rest, starved: t.starved }
      );
      const t200 = await layOutBy('autoLayout');
      console.log(
        `     auto layout of 200 nodes: ${t200.ms.toFixed(0)} ms, longest frame ${t200.longest.toFixed(0)} ms`
      );
      const g200 = await geometry();
      check(
        'auto layout of 200 nodes leaves none overlapping',
        t200.ran && overlapping(g200).length === 0,
        overlapping(g200).slice(0, 5).join(', ')
      );
    }

    // Auto layout of 2,000 nodes runs in the layout worker and keeps
    // the page drawing frames.
    await chooseSample('large');
    const ready2000 = await until(
      `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().nodes.length === 2000`,
      120_000
    );
    check('the 2,000-node sample is drawn for auto layout', ready2000);
    if (ready2000) {
      await Bun.sleep(500);
      const big = await layOutBy('autoLayout');
      console.log(
        `     auto layout of 2,000 nodes: ${big.ms.toFixed(0)} ms, longest frame ${big.longest.toFixed(0)} ms`
      );
      check(
        'auto layout of 2,000 nodes finishes without freezing the page (no frame over a second)',
        big.ran && big.longest < 1000,
        `${big.ms.toFixed(0)} ms, longest frame ${big.longest.toFixed(0)} ms`,
        { timing: big.ran }
      );
    }

    check(
      'no console errors from auto layout, the grid, selecting and styling',
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
    );
  }

  // Tidy up keeps the arrangement: on the Architecture and Nested groups
  // samples, a node dragged out of its group and the diagram tidied moves
  // only a few nodes and swaps no pair nobody touched; tidying again moves
  // nothing; Auto layout still lays everything out afresh. Each step is
  // pictured before and after.
  console.log('\ntidy up and auto layout on the samples');
  {
    const errorsBefore = errors.length;
    type Box = Rect & { id: string };
    const all = (g: Geometry): Box[] => [...g.nodes, ...g.groups];
    const parentsOf = (d: DiagramDoc): Map<string, string | undefined> => {
      const up = new Map<string, string | undefined>();
      for (const g of d.groups ?? []) up.set(g.id, g.group);
      for (const n of d.nodes) up.set(n.id, n.group);
      return up;
    };
    const meet = (a: Rect, b: Rect) =>
      a.x < b.x + b.w - 0.5 &&
      b.x < a.x + a.w - 0.5 &&
      a.y < b.y + b.h - 0.5 &&
      b.y < a.y + a.h - 0.5;
    /** Pairs of siblings that overlap, and frames over what is not
     *  theirs. */
    function overlapsIn(g: Geometry, d: DiagramDoc): string[] {
      const up = parentsOf(d);
      const within = (a: string, b: string) => {
        for (let p = up.get(a), k = 0; p && k < 100; p = up.get(p), k++)
          if (p === b) return true;
        return false;
      };
      const out: string[] = [];
      const boxes = all(g);
      boxes.forEach((a, i) => {
        for (const b of boxes.slice(i + 1))
          if (meet(a, b) && !within(a.id, b.id) && !within(b.id, a.id))
            out.push(`${a.id}/${b.id}`);
      });
      return out;
    }
    /** Sibling pairs, neither of them in `skip`, where one was wholly left
     *  of or above the other in `was` and is not in `now`. */
    function swapped(
      was: Geometry,
      now: Geometry,
      d: DiagramDoc,
      skip: string
    ): string[] {
      const up = parentsOf(d);
      const at = new Map(all(now).map(b => [b.id, b]));
      const out: string[] = [];
      const boxes = all(was).filter(b => b.id !== skip);
      boxes.forEach((a, i) => {
        for (const b of boxes.slice(i + 1)) {
          if (up.get(a.id) !== up.get(b.id)) continue;
          const A = at.get(a.id);
          const B = at.get(b.id);
          if (!A || !B) continue;
          if (a.x + a.w <= b.x && A.x + A.w > B.x + 0.5)
            out.push(`${a.id}<${b.id}`);
          if (b.x + b.w <= a.x && B.x + B.w > A.x + 0.5)
            out.push(`${b.id}<${a.id}`);
          if (a.y + a.h <= b.y && A.y + A.h > B.y + 0.5)
            out.push(`${a.id}^${b.id}`);
          if (b.y + b.h <= a.y && B.y + B.h > A.y + 0.5)
            out.push(`${b.id}^${a.id}`);
        }
      });
      return out;
    }
    const movedNodes = (was: Geometry, now: Geometry): string[] =>
      now.nodes
        .filter(n => {
          const b = was.nodes.find(x => x.id === n.id);
          return !b || b.x !== n.x || b.y !== n.y;
        })
        .map(n => n.id);
    /** The picture once it shows the document and nothing glides. */
    const shown = async (): Promise<Geometry> => {
      await need(
        `(() => { const g = ${ED()}.getGeometry(); const d = ${STORE()}.getState().doc; return d.nodes.every(n => n.x === undefined || g.nodes.some(b => b.id === n.id && b.x === n.x && b.y === n.y)); })()`
      );
      await Bun.sleep(450);
      await settle();
      return geometry();
    };
    const run = (name: string, args?: object) =>
      evaluate<{ ran: boolean; ms: number; busy: boolean }>(`(() => {
        const t0 = performance.now();
        const ran = ${ED()}.perform({ type: 'command', name: '${name}'${args ? `, args: ${JSON.stringify(args)}` : ''} });
        return { ran, ms: performance.now() - t0, busy: ${ED()}.isBusy() };
      })()`);
    const fit = async () => {
      await evaluate(`${ED()}.viewport.fit()`);
      await Bun.sleep(400);
      await settle();
    };

    // Each sample with the node dragged out of its group: dropped just
    // below the group, on open canvas or in the frame round it.
    const samples: [string, string][] = [
      ['architecture', 'NOTIF'],
      ['k8s', 'prom'],
    ];
    // A taller page for the tall sample, so its pictures can be read.
    const page = (height: number) =>
      browser.setScreen({ width: 1400, height, scale: 1, mobile: false });
    for (const [sample, dragged] of samples) {
      await page(sample === 'k8s' ? 1900 : 900);
      await browser.goto(`${ORIGIN}/edit.html`);
      check(`the ${sample} sample is drawn for tidying`, await ready());
      await evaluate('document.fonts.ready.then(() => true)');
      if (sample !== 'architecture') {
        await chooseSample(sample);
        await need(
          `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().nodes.some(n => n.id === '${dragged}')`
        );
      }
      await fit();
      const start = await shown();
      const startDoc = await doc();

      // (a) One node dragged out of its group to open canvas, then Tidy up.
      const group = (JSON.parse(startDoc) as DiagramDoc).nodes.find(
        n => n.id === dragged
      )?.group;
      const own = start.groups.find(f => f.id === group) as Rect;
      const target = { x: own.x + own.w / 2, y: own.y + own.h + 70 };
      await drag(await centerOf(dragged), await toScreen(target), 14, {
        modifiers: 0,
      });
      const outDoc = JSON.parse(await doc()) as DiagramDoc;
      const nowIn = outDoc.nodes.find(n => n.id === dragged)?.group;
      check(
        `${sample}: ${dragged} dragged out of its group`,
        group !== undefined && nowIn !== group,
        `from ${group} to ${nowIn ?? 'open canvas'}`
      );
      const before = await shown();
      await shot(`tidy-${sample}-a-dragged-out-1-before`);
      const tidied = await run('tidy');
      const after = await shown();
      await shot(`tidy-${sample}-a-dragged-out-2-tidied`);
      const afterDoc = JSON.parse(await doc()) as DiagramDoc;
      const moved = movedNodes(before, after);
      console.log(
        `     ${sample}: Tidy up took ${tidied.ms.toFixed(1)} ms in the page and moved ${moved.length} nodes: ${moved.join(', ')}`
      );
      check(`${sample}: Tidy up runs at once, never busy`, !tidied.busy);
      const swaps = swapped(before, after, afterDoc, dragged);
      check(
        `${sample}: no pair nobody touched swapped sides`,
        swaps.length === 0,
        swaps.join(' ')
      );
      const over = overlapsIn(after, afterDoc);
      check(`${sample}: nothing overlaps`, over.length === 0, over.join(' '));
      check(
        `${sample}: only a few nodes moved`,
        moved.length <= 5,
        moved.join(', ')
      );
      check(
        `${sample}: nothing changed groups`,
        afterDoc.nodes.every(
          n => n.group === outDoc.nodes.find(m => m.id === n.id)?.group
        )
      );
      const again = await run('tidy');
      await Bun.sleep(300);
      check(
        `${sample}: tidying again moves nothing`,
        !again.ran && movedNodes(after, await geometry()).length === 0
      );
      if (tidied.ran) {
        await evaluate(`${STORE()}.undo()`);
        check(
          `${sample}: one undo gives back the picture from before Tidy up`,
          movedNodes(before, await shown()).length === 0
        );
      }

      // (b) Several nodes nudged crooked, then Tidy up.
      await evaluate(`${STORE()}.load(${startDoc})`);
      await ready();
      await fit();
      await shown();
      await evaluate(`(() => {
        const s = ${STORE()};
        const nodes = s.getState().doc.nodes.filter(n => n.x !== undefined);
        const ops = nodes.filter((_, i) => i % 3 === 0).map((n, i) => ({
          op: 'update', id: n.id,
          set: { x: n.x + (i % 2 ? 7 : -6), y: n.y + (i % 2 ? -8 : 6) },
        }));
        s.apply(ops, { source: 'user' });
      })()`);
      const crooked = await shown();
      const crookedDoc = await doc();
      await shot(`tidy-${sample}-b-nudged-1-before`);
      await run('tidy');
      const straight = await shown();
      await shot(`tidy-${sample}-b-nudged-2-tidied`);
      const straightDoc = JSON.parse(await doc()) as DiagramDoc;
      const swapsB = swapped(crooked, straight, straightDoc, '');
      const overB = overlapsIn(straight, straightDoc);
      check(
        `${sample}: nudged nodes come back in line with nothing swapped or overlapping`,
        swapsB.length === 0 && overB.length === 0,
        [...swapsB, ...overB].join(' ')
      );

      // (c) The same nudged picture, then Auto layout.
      await evaluate(`${STORE()}.load(${crookedDoc})`);
      await ready();
      await fit();
      await shown();
      await shot(`tidy-${sample}-c-nudged-1-before`);
      const laid = await run('autoLayout');
      await need(`!${ED()}.isBusy()`, 20_000);
      const fresh = await shown();
      await fit();
      await shot(`tidy-${sample}-c-nudged-2-auto-layout`);
      const freshDoc = JSON.parse(await doc()) as DiagramDoc;
      const overC = overlapsIn(fresh, freshDoc);
      check(
        `${sample}: Auto layout still lays the diagram out afresh`,
        laid.ran &&
          laid.busy &&
          movedNodes(crooked, fresh).length > 0 &&
          overC.length === 0,
        overC.join(' ')
      );
    }

    await page(900);

    // Time in the page at 200 and 2,000 nodes, for the record: the
    // command itself, with no layout to wait for.
    for (const [sample, count] of [
      ['services-200', 200],
      ['large', 2000],
    ] as const) {
      await chooseSample(sample);
      const ok = await until(
        `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().nodes.length === ${count}`,
        120_000
      );
      if (!ok) continue;
      await Bun.sleep(500);
      await evaluate(`(() => {
        const s = ${STORE()};
        const nodes = s.getState().doc.nodes.filter(n => n.x !== undefined);
        s.apply(nodes.filter((_, i) => i % 7 === 0).map(n => ({ op: 'update', id: n.id, set: { x: n.x + 5, y: n.y - 4 } })), { source: 'user' });
      })()`);
      await shown();
      const t = await run('tidy');
      console.log(
        `     Tidy up at ${count} nodes: ${t.ms.toFixed(1)} ms in the page`
      );
      check(`Tidy up runs at ${count} nodes`, t.ran && !t.busy);
    }

    check(
      'no console errors from tidying up and auto layout on the samples',
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
    );
  }
}

if (import.meta.main) await runAlone(run);
