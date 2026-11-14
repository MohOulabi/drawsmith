// A line's end slid along its node's side.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/ends.ts                  (from examples/react-vite)
//   bun scripts/edit/ends.ts --engine webkit

import type { Finger } from '@drawsmith/checks/browser';
import { pageTouch } from '@drawsmith/checks/events';
import type { DiagramDoc, DiagramEdge, Point, Rect } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

/** A line's end slid along its node's side. */
export async function run(page: EditPage): Promise<void> {
  const {
    browser,
    errors,
    evaluate,
    settle,
    need,
    shotPair,
    ED,
    STORE,
    doc,
    geometry,
    ready,
    toScreen,
    mouse,
    drag,
    ORIGIN,
    check,
  } = page;

  // A line's end slid along its node's side: the drop holds and undo
  // gives it back, the middle mark gives the place back, each end's handle
  // shows how it is held, and a finger slides one too.
  {
    console.log("\na line's end slid along its side");
    await browser.goto(`${ORIGIN}/edit.html`);
    await ready();
    const errorsBefore = errors.length;
    const SLIDE_DOC: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      nodes: [
        { id: 'sa', label: 'Alpha', x: 0, y: 0, w: 160, h: 100 },
        { id: 'sb', label: 'Beta', x: 420, y: 30, w: 160, h: 100 },
        { id: 'sc', label: 'Gamma', x: 0, y: 260, w: 160, h: 100 },
      ],
      edges: [
        { id: 'sab', from: 'sa', to: 'sb' },
        { id: 'sac', from: 'sa', to: 'sc', fromPort: 'bottom' },
        { id: 'scb', from: 'sc', to: 'sb', fromPort: 'right', fromAt: 0.3 },
      ],
    };
    await evaluate(`${STORE()}.load(${JSON.stringify(SLIDE_DOC)})`);
    await need(`${ED()}.getGeometry()?.edges.length === 3`);
    await evaluate(`${ED()}.viewport.set({ x: 200, y: 160, zoom: 1 })`);
    await settle();
    const edgeOf = async (id: string): Promise<DiagramEdge | undefined> =>
      (JSON.parse(await doc()) as DiagramDoc).edges.find(e => e.id === id);
    const boxOf = async (id: string): Promise<Rect> => {
      const b = (await geometry()).nodes.find(n => n.id === id);
      if (!b) throw new Error(`no node ${id}`);
      return b;
    };
    const fromEnd = async (id: string): Promise<Point> => {
      const p = (await geometry()).edges.find(e => e.id === id)?.points[0];
      if (!p) throw new Error(`no route for ${id}`);
      return p;
    };
    const settings = () =>
      evaluate<string[]>(
        "[...document.querySelectorAll('.drawsmith-connect rect[data-drawsmith-end]')].map(r => r.dataset.drawsmithEnd + ':' + r.dataset.drawsmithEndSetting)"
      );

    // The three ways an end is held, drawn on the handles.
    const drawn: string[] = [];
    for (const id of ['sab', 'sac', 'scb']) {
      await evaluate(`${STORE()}.select([${JSON.stringify(id)}])`);
      await settle();
      drawn.push(...(await settings()));
    }
    check(
      "each end's handle shows whether it is automatic, on a side or fixed",
      drawn.join() ===
        'from:automatic,to:automatic,from:side,to:automatic,from:fixed,to:automatic' &&
        (await evaluate<number>(
          "document.querySelectorAll('.drawsmith-connect .drawsmith-end-tick').length"
        )) === 1,
      drawn.join()
    );
    await evaluate(`${STORE()}.select(['sac'])`);
    await settle();
    await shotPair('end-states-side');
    await evaluate(`${STORE()}.select(['scb'])`);
    await settle();
    await shotPair('end-states-fixed');

    // Slid along its side: ticks while sliding, the drop holds, undo.
    const before = await doc();
    await evaluate(`${STORE()}.select(['sab'])`);
    await settle();
    await shotPair('end-states-automatic');
    const a = await boxOf('sa');
    const from = await toScreen(await fromEnd('sab'));
    const along = await toScreen({ x: a.x + a.w, y: a.y + 0.2 * a.h });
    await drag(from, along, 10, { hold: true });
    await settle();
    const sliding = await evaluate<{
      side: string | null;
      ticks: number;
      drawnTicks: number;
    }>(
      `(() => { const s = ${ED()}.getOverlay().connect?.slide; return { side: s?.side ?? null, ticks: s?.ticks.length ?? 0, drawnTicks: document.querySelectorAll('[data-drawsmith-slide-tick]').length }; })()`
    );
    await shotPair('end-slide-ticks');
    await mouse('mouseReleased', along);
    await settle();
    const slid = await edgeOf('sab');
    check(
      'an end slid along its side shows the marks while sliding, and the drop holds that side and place',
      sliding.side === 'right' &&
        sliding.ticks === 2 &&
        sliding.drawnTicks === 2 &&
        slid?.fromPort === 'right' &&
        Math.abs((slid.fromAt ?? -1) - 0.2) < 0.02,
      JSON.stringify({ sliding, slid })
    );
    await need(
      `(() => { const p = ${ED()}.getGeometry().edges.find(e => e.id === 'sab')?.points[0]; return !!p && Math.abs(p.y - ${a.y + 0.2 * a.h}) < 1; })()`
    );
    const shown = await fromEnd('sab');
    check(
      'and the line is drawn from that place',
      Math.abs(shown.x - (a.x + a.w)) < 1 &&
        Math.abs(shown.y - (a.y + 0.2 * a.h)) < 1,
      JSON.stringify(shown)
    );
    await evaluate(`${STORE()}.undo()`);
    await settle();
    check('and undo gives it back', (await doc()) === before);

    // Onto the middle mark: the place goes, the side stays.
    await evaluate(`${STORE()}.select(['scb'])`);
    await settle();
    const c = await boxOf('sc');
    const cFrom = await toScreen(await fromEnd('scb'));
    await drag(
      cFrom,
      await toScreen({ x: c.x + c.w, y: c.y + c.h / 2 + 4 }),
      10
    );
    const middle = await edgeOf('scb');
    check(
      'an end dropped on the middle mark gives its place back and keeps its side',
      middle?.fromPort === 'right' && middle.fromAt === undefined,
      JSON.stringify(middle)
    );

    // Hovering an end names how it is held.
    await evaluate(`${STORE()}.undo()`);
    await evaluate(`${STORE()}.select(['scb'])`);
    await settle();
    await mouse('mouseMoved', await toScreen(await fromEnd('scb')));
    await need(`${ED()}.getOverlay().hint !== null`, 2000);
    const hint = await evaluate<string>(
      "document.querySelector('.drawsmith-hint')?.textContent ?? ''"
    );
    check(
      'hovering an end handle names it with its way back',
      hint.startsWith('Fixed at 30% of the right side'),
      hint
    );
    await shotPair('end-hint');
    await mouse('mouseMoved', { x: 5, y: 5 });
    await settle();

    // A finger slides an end.
    let touchId = 600;
    const touch = async (
      type: 'start' | 'move' | 'end',
      points: Point[]
    ): Promise<void> => {
      const fingers: Finger[] = points.map(p => ({
        x: p.x,
        y: p.y,
        id: touchId,
      }));
      if (browser.touch) await browser.touch(type, fingers);
      else await evaluate(pageTouch(type, fingers));
    };
    await evaluate(`${STORE()}.select(['sab'])`);
    await settle();
    const fFrom = await toScreen(await fromEnd('sab'));
    // Clear of the marks: the middle, and the straight place, which is
    // within the common stretch of the two facing sides.
    const fTo = await toScreen({ x: a.x + a.w, y: a.y + 0.9 * a.h });
    touchId += 2;
    await touch('start', [fFrom]);
    for (let i = 1; i <= 12; i++) {
      await touch('move', [
        {
          x: fFrom.x + ((fTo.x - fFrom.x) * i) / 12,
          y: fFrom.y + ((fTo.y - fFrom.y) * i) / 12,
        },
      ]);
      await Bun.sleep(16);
    }
    await touch('end', []);
    await settle();
    const byFinger = await edgeOf('sab');
    check(
      'a finger slides an end along its side',
      byFinger?.fromPort === 'right' &&
        Math.abs((byFinger.fromAt ?? -1) - 0.9) < 0.02,
      JSON.stringify(byFinger)
    );
    // On shapes that are not boxes the end slides along the drawn
    // outline: a diamond's slanted edges and a circle's curve.
    const SHAPED_DOC: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      nodes: [
        {
          id: 'dd',
          label: 'Diamond',
          shape: 'diamond',
          x: 0,
          y: 0,
          w: 200,
          h: 100,
        },
        {
          id: 'dc',
          label: 'Circle',
          shape: 'circle',
          x: 0,
          y: 260,
          w: 110,
          h: 110,
        },
        { id: 'dz', label: 'Zeta', x: 460, y: 140, w: 140, h: 80 },
      ],
      edges: [
        { id: 'ddz', from: 'dd', to: 'dz' },
        { id: 'dcz', from: 'dc', to: 'dz' },
        { id: 'dds', from: 'dz', to: 'dd', toPort: 'bottom' },
        { id: 'ddf', from: 'dz', to: 'dd', toPort: 'top', toAt: 0.3 },
      ],
    };
    await evaluate(`${STORE()}.load(${JSON.stringify(SHAPED_DOC)})`);
    await need(`${ED()}.getGeometry()?.edges.length === 4`);
    await evaluate(`${ED()}.viewport.set({ x: 240, y: 160, zoom: 1.4 })`);
    await settle();
    // The three states on a diamond.
    for (const [id, name] of [
      ['ddz', 'automatic'],
      ['dds', 'side'],
      ['ddf', 'fixed'],
    ] as const) {
      await evaluate(`${STORE()}.select([${JSON.stringify(id)}])`);
      await settle();
      await shotPair(`end-states-diamond-${name}`);
    }
    const handleNow = () =>
      evaluate<{ x: number; y: number; side: string | null } | null>(
        `(() => { const c = ${ED()}.getOverlay().connect; const h = c?.ends[0]; return h ? { x: h.x, y: h.y, side: c.slide?.side ?? null } : null; })()`
      );
    // Along the diamond's upper right edge, where y = (x - 100) / 2.
    await evaluate(`${STORE()}.select(['ddz'])`);
    await settle();
    const dStart = await toScreen(await fromEnd('ddz'));
    const dPath = (t: number): Point => {
      const x = 196 - t * 60;
      return { x: x + 2, y: (x - 100) / 2 - 3 };
    };
    const onEdge: boolean[] = [];
    const dScreen: Point[] = [];
    for (let i = 0; i <= 10; i++) dScreen.push(await toScreen(dPath(i / 10)));
    await mouse('mouseMoved', dStart);
    await mouse('mousePressed', dStart);
    for (const p of dScreen) {
      await mouse('mouseMoved', p, 0, true);
      await Bun.sleep(16);
      await settle();
      const h = await handleNow();
      onEdge.push(
        !!h && h.side === 'top' && Math.abs(h.y - (h.x - 100) / 2) < 1
      );
    }
    await shotPair('end-slide-diamond');
    await mouse('mouseReleased', dScreen.at(-1) as Point);
    await settle();
    const dSlid = await edgeOf('ddz');
    check(
      "an end slides along a diamond's slanted edge, the handle on the edge all the way, and the drop holds",
      onEdge.every(Boolean) &&
        dSlid?.fromPort === 'top' &&
        Math.abs((dSlid.fromAt ?? -1) - 0.69) < 0.03,
      JSON.stringify({ onEdge, dSlid })
    );
    // Round the circle.
    await evaluate(`${STORE()}.select(['dcz'])`);
    await settle();
    const cStart = await toScreen(await fromEnd('dcz'));
    const cScreen: Point[] = [];
    for (let a = -0.2; a <= 1.25; a += 0.15)
      cScreen.push(
        await toScreen({ x: 55 + 58 * Math.cos(a), y: 315 + 58 * Math.sin(a) })
      );
    const onCircle: boolean[] = [];
    await mouse('mouseMoved', cStart);
    await mouse('mousePressed', cStart);
    for (const p of cScreen) {
      await mouse('mouseMoved', p, 0, true);
      await Bun.sleep(16);
      await settle();
      const h = await handleNow();
      onCircle.push(
        !!h && Math.abs(Math.hypot(h.x - 55, h.y - 315) - 55) < 1.5
      );
    }
    await shotPair('end-slide-circle');
    await mouse('mouseReleased', cScreen.at(-1) as Point);
    await settle();
    const cSlid = await edgeOf('dcz');
    check(
      'an end slides round a circle with its handle on it, and the drop holds',
      onCircle.every(Boolean) &&
        cSlid?.fromPort === 'bottom' &&
        cSlid.fromAt !== undefined,
      JSON.stringify({ onCircle, cSlid })
    );
    check(
      "no console errors while sliding a line's end",
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
    );
  }
}

if (import.meta.main) await runAlone(run);
