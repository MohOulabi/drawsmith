// Editing by touch.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/touch.ts                  (from examples/react-vite)
//   bun scripts/edit/touch.ts --engine webkit

import type { Finger } from '@drawsmith/checks/browser';
import { pageTouch } from '@drawsmith/checks/events';
import type { DiagramDoc, Point } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

/** Editing by touch. */
export async function run(page: EditPage): Promise<void> {
  const {
    browser,
    errors,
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
    drag,
    key,
    ORIGIN,
    check,
    checks,
  } = page;

  // Editing by touch.
  {
    console.log('\nediting by touch');
    await browser.goto(`${ORIGIN}/edit.html`);
    await ready();
    const errorsBefore = errors.length;
    const TOUCH_DOC: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      nodes: [
        { id: 'ta', label: 'Alpha', x: 0, y: 0 },
        { id: 'tb', label: 'Beta', x: 320, y: 0 },
        { id: 'tc', label: 'Gamma', x: 0, y: 220 },
        { id: 'td', label: 'Delta', x: 320, y: 220 },
      ],
      edges: [{ id: 'tab', from: 'ta', to: 'tb' }],
    };
    await evaluate(`${STORE()}.load(${JSON.stringify(TOUCH_DOC)})`);
    await need(`${ED()}.getGeometry()?.nodes.length === 4`);
    await evaluate(`${ED()}.viewport.set({ x: 300, y: 250, zoom: 1 })`);
    await settle();
    if (!browser.touch)
      console.log(
        "     fingers here are pointer events made by the page: Playwright's WebKit only taps"
      );
    let touchId = 0;
    /** Fingers down, moved or lifted: the points still down, in client
     *  pixels; none lifts them all. */
    const touch = async (
      type: 'touchStart' | 'touchMove' | 'touchEnd',
      points: Point[]
    ) => {
      const fingers: Finger[] = points.map((p, i) => ({
        x: p.x,
        y: p.y,
        id: touchId + i,
      }));
      const kind = (
        { touchStart: 'start', touchMove: 'move', touchEnd: 'end' } as const
      )[type];
      if (browser.touch) await browser.touch(kind, fingers);
      else await evaluate(pageTouch(kind, fingers));
    };
    async function touchTap(at: Point): Promise<void> {
      touchId += 2;
      await touch('touchStart', [at]);
      await touch('touchEnd', []);
      await settle();
    }
    /** One finger from `from` to `to`, after resting `rest` ms. */
    async function touchDrag(
      from: Point,
      to: Point,
      { steps = 12, rest = 0 } = {}
    ): Promise<void> {
      touchId += 2;
      await touch('touchStart', [from]);
      if (rest) await Bun.sleep(rest);
      for (let i = 1; i <= steps; i++) {
        await touch('touchMove', [
          {
            x: from.x + ((to.x - from.x) * i) / steps,
            y: from.y + ((to.y - from.y) * i) / steps,
          },
        ]);
        await Bun.sleep(16);
      }
      await touch('touchEnd', []);
      await settle();
    }
    const view = () =>
      evaluate<{ x: number; y: number; zoom: number }>(
        `(() => { const v = ${ED()}.viewport.get(); return { x: v.x, y: v.y, zoom: v.zoom }; })()`
      );
    const nodeAt = (id: string) =>
      evaluate<{ x: number; y: number }>(
        `(() => { const n = ${STORE()}.getState().doc.nodes.find(n => n.id === '${id}'); return { x: n.x, y: n.y }; })()`
      );
    const widthOf = async (id: string) =>
      (await geometry()).nodes.find(n => n.id === id)?.w ?? 0;
    /** Nothing pressed or drawn by a gesture, no store gesture open. */
    const atRest = async () =>
      !(await state()).gesture &&
      (await evaluate<boolean>(
        `(() => { const o = ${ED()}.getOverlay(); return o.marquee === null && !o.connect?.preview && o.ghost === null && o.guides.length === 0; })()`
      ));
    const rests: string[] = [];
    async function rested(name: string): Promise<void> {
      if (!(await atRest())) rests.push(name);
    }

    // A tap selects.
    await touchTap(await centerOf('ta'));
    check(
      'a tap selects the node under the finger',
      (await state()).selection.join() === 'ta' &&
        (await evaluate<string>(`${ED()}.getPointerType()`)) === 'touch'
    );
    await rested('tap');

    // One finger on a node drags it, and one undo puts it back.
    const ta0 = await nodeAt('ta');
    const a = await centerOf('ta');
    await touchDrag(a, { x: a.x + 40, y: a.y + 90 });
    const ta1 = await nodeAt('ta');
    check(
      'one finger drags a node',
      ta1.x === ta0.x + 40 && ta1.y === ta0.y + 90,
      JSON.stringify({ ta0, ta1 })
    );
    await shot('40-touch-drag');
    await evaluate(`${STORE()}.undo()`);
    await settle();
    const ta2 = await nodeAt('ta');
    check(
      'and one undo puts it back',
      ta2.x === ta0.x && ta2.y === ta0.y,
      JSON.stringify(ta2)
    );
    await rested('drag');

    // One finger on empty canvas pans and selects nothing.
    await evaluate(`${STORE()}.clearSelection()`);
    const v0 = await view();
    const open = await toScreen({ x: 160, y: 380 });
    await touchDrag(open, { x: open.x + 70, y: open.y - 50 });
    const v1 = await view();
    check(
      'one finger on empty canvas pans the view and selects nothing',
      Math.abs(v1.x - v0.x - 70) <= 1 &&
        Math.abs(v1.y - v0.y + 50) <= 1 &&
        v1.zoom === v0.zoom &&
        (await state()).selection.length === 0 &&
        (await evaluate<boolean>(
          "!document.querySelector('.drawsmith-marquee')"
        )),
      JSON.stringify({ v0, v1 })
    );
    await rested('pan');

    // Two fingers zoom about their middle.
    const mid = await toScreen({ x: 160, y: 120 });
    const under = await evaluate<Point>(
      `(() => { const p = ${ED()}.viewport.toCanvas(${mid.x}, ${mid.y}); return { x: p.x, y: p.y }; })()`
    );
    touchId += 2;
    await touch('touchStart', [
      { x: mid.x - 60, y: mid.y },
      { x: mid.x + 60, y: mid.y },
    ]);
    for (let i = 1; i <= 10; i++) {
      await touch('touchMove', [
        { x: mid.x - 60 - 6 * i, y: mid.y },
        { x: mid.x + 60 + 6 * i, y: mid.y },
      ]);
      await Bun.sleep(16);
    }
    await touch('touchEnd', []);
    await settle();
    const v2 = await view();
    const still = await evaluate<Point>(
      `(() => { const p = ${ED()}.viewport.toClient(${under.x}, ${under.y}); return { x: p.x, y: p.y }; })()`
    );
    check(
      'two fingers zoom about the point between them',
      v2.zoom > v1.zoom * 1.4 &&
        Math.abs(still.x - mid.x) <= 2 &&
        Math.abs(still.y - mid.y) <= 2,
      `zoom ${v1.zoom.toFixed(2)} -> ${v2.zoom.toFixed(2)}, middle moved ${(still.x - mid.x).toFixed(1)}, ${(still.y - mid.y).toFixed(1)}`
    );
    await shot('41-touch-pinch');
    await rested('pinch');
    await evaluate(`${ED()}.viewport.set({ x: 300, y: 250, zoom: 1 })`);
    await settle();

    // A long press on a node asks for the menu, selecting the node.
    const b = await centerOf('tb');
    touchId += 2;
    await touch('touchStart', [b]);
    await Bun.sleep(700);
    const asked = await evaluate<{
      input: string;
      selection: string[];
    } | null>(
      `(() => { const m = ${ED()}.getContextMenu(); return m && { input: m.input, selection: [...m.selection] }; })()`
    );
    const marked = await evaluate<boolean>(
      `${ED()}.getOverlay().hold !== null && !!document.querySelector('.drawsmith-hold')`
    );
    await shot('42-touch-long-press');
    await touch('touchEnd', []);
    await settle();
    check(
      'a long press on a node asks for the menu as touch, with the node selected',
      asked?.input === 'touch' &&
        asked.selection.join() === 'tb' &&
        (await state()).selection.join() === 'tb' &&
        marked,
      JSON.stringify({ asked, marked })
    );
    if (browser.touch)
      check(
        'the browser shows no menu or selection of its own',
        (await evaluate<string>('String(window.getSelection())')) === ''
      );
    else
      checks.notDriven(
        'the browser shows no menu or selection of its own',
        'with fingers made by the page the browser has no long press of its own'
      );
    await shot('43-touch-menu');
    await evaluate(`${ED()}.closeContextMenu()`);
    await rested('long press');

    // A long press on empty canvas, then a drag, selects by rectangle.
    const r0 = await toScreen({ x: -30, y: -30 });
    const g = await geometry();
    const tbBox = g.nodes.find(n => n.id === 'tb');
    const r1 = await toScreen({
      x: (tbBox?.x ?? 0) + (tbBox?.w ?? 0) + 30,
      y: (tbBox?.y ?? 0) + (tbBox?.h ?? 0) + 30,
    });
    const v3 = await view();
    touchId += 2;
    await touch('touchStart', [r0]);
    await Bun.sleep(700);
    for (let i = 1; i <= 12; i++) {
      await touch('touchMove', [
        {
          x: r0.x + ((r1.x - r0.x) * i) / 12,
          y: r0.y + ((r1.y - r0.y) * i) / 12,
        },
      ]);
      await Bun.sleep(16);
    }
    const drawn = await evaluate<boolean>(
      "!!document.querySelector('.drawsmith-marquee')"
    );
    await shot('44-touch-marquee');
    await touch('touchEnd', []);
    await settle();
    const boxed = (await state()).selection.slice().sort();
    const v4 = await view();
    check(
      'a long press on empty canvas, then a drag, selects by rectangle',
      drawn && boxed.join() === 'ta,tab,tb' && v4.x === v3.x && v4.y === v3.y,
      JSON.stringify(boxed)
    );
    await rested('rectangle');

    // A drag from a connection point of the one selected node connects.
    await evaluate(`${STORE()}.select(['tc'])`);
    await settle();
    const port = await evaluate<{ x: number; y: number } | null>(
      `(() => { const p = ${ED()}.getOverlay().connect?.ports.find(p => p.id === 'tc' && p.port === 'right'); return p ? { x: p.x, y: p.y } : null; })()`
    );
    await shot('45-touch-ports');
    const edges0 = (JSON.parse(await doc()) as DiagramDoc).edges.length;
    if (port) {
      const p = await toScreen(port);
      await touchDrag({ x: p.x + 6, y: p.y - 6 }, await centerOf('td'), {
        steps: 16,
      });
    }
    const made = (JSON.parse(await doc()) as DiagramDoc).edges;
    check(
      "a drag from the selected node's connection point to another node connects them",
      !!port &&
        made.length === edges0 + 1 &&
        made.at(-1)?.from === 'tc' &&
        made.at(-1)?.to === 'td',
      JSON.stringify(made.at(-1))
    );
    await need(`${ED()}.getGeometry()?.edges.length === ${edges0 + 1}`, 5000);
    await rested('connect');

    // A resize handle is found 20 pixels off its middle by a finger, not
    // by a mouse.
    await evaluate(`${STORE()}.select(['ta'])`);
    await settle();
    const handle = await evaluate<{ x: number; y: number } | null>(
      `(() => { const h = ${ED()}.getOverlay().handles.find(h => h.handle === 'se'); return h ? { x: h.x, y: h.y } : null; })()`
    );
    const hs = handle ? await toScreen(handle) : { x: 0, y: 0 };
    const off = { x: hs.x + 20, y: hs.y };
    const w0 = await widthOf('ta');
    const undoable = (await state()).canUndo;
    await drag(off, { x: off.x + 50, y: off.y + 20 }, 8);
    const byMouse = await widthOf('ta');
    const mouseKept = byMouse === w0 && (await state()).canUndo === undoable;
    await evaluate(`${STORE()}.select(['ta'])`);
    await settle();
    await shot('46-touch-handles');
    await touchDrag(off, { x: off.x + 50, y: off.y + 20 });
    const byTouch = await widthOf('ta');
    check(
      'a resize handle is hit 20 pixels off its middle by a finger and not by a mouse',
      !!handle && mouseKept && byTouch >= w0 + 40,
      `width ${w0}, by mouse ${byMouse}, by finger ${byTouch}`
    );
    await evaluate(`${STORE()}.undo()`);
    await settle();
    await rested('resize');

    // A double tap opens the text field.
    await evaluate(`${STORE()}.clearSelection()`);
    const d = await centerOf('td');
    await touchTap(d);
    await Bun.sleep(60);
    await touchTap(d);
    const field = await until(
      "document.activeElement?.classList.contains('drawsmith-text-field') === true",
      3000
    );
    await shot('47-touch-text');
    check(
      'a double tap on a node opens its text field',
      field &&
        (await evaluate<string | null>(
          `${ED()}.getOverlay().field?.id ?? null`
        )) === 'td'
    );
    await key('Escape', 'Escape', 27);
    await rested('double tap');

    // A finger drags a lifeline's tail longer by the handle at its end,
    // found 15 pixels below its middle.
    const SEQ_DOC: DiagramDoc = {
      version: 1,
      kind: 'sequence',
      nodes: [
        { id: 'sa', label: 'Web app', shape: 'lifeline' },
        { id: 'sb', label: 'API', shape: 'lifeline' },
      ],
      edges: [
        { id: 'sm', from: 'sa', to: 'sb', variant: 'message', label: 'ask' },
      ],
    };
    await evaluate(`${STORE()}.load(${JSON.stringify(SEQ_DOC)})`);
    await need(`${ED()}.getGeometry()?.edges.length === 1`);
    await evaluate(`${STORE()}.select(['sb'])`);
    await settle();
    const tailAt = await evaluate<{ x: number; y: number } | null>(
      `(() => { const h = ${ED()}.getOverlay().handles.find(h => h.handle === 'tail'); return h ? { x: h.x, y: h.y } : null; })()`
    );
    const stemOf = () =>
      evaluate<number | null>(
        `${STORE()}.getState().doc.nodes.find(n => n.id === 'sb')?.stem ?? null`
      );
    const drawnStem = (await geometry()).nodes.find(n => n.id === 'sb')?.stem;
    if (tailAt) {
      const p = await toScreen(tailAt);
      await touchDrag({ x: p.x, y: p.y + 15 }, { x: p.x, y: p.y + 95 });
    }
    const grown = await stemOf();
    check(
      "a finger drags a lifeline's tail longer by its handle",
      !!tailAt &&
        drawnStem !== undefined &&
        grown !== null &&
        Math.abs(grown - (drawnStem + 80)) <= 1,
      `drawn ${drawnStem}, now ${grown}`
    );
    await rested('tail');

    check(
      'after every touch sequence the session is at rest',
      rests.length === 0,
      rests.join(', ')
    );
    check(
      'no console errors while editing by touch',
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
    );
    await browser.stopTouch?.();
  }
}

if (import.meta.main) await runAlone(run);
