// A line's middle label placed by hand.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/label.ts                  (from examples/react-vite)
//   bun scripts/edit/label.ts --engine webkit

import { CTRL, type Finger, META } from '@drawsmith/checks/browser';
import { pageTouch } from '@drawsmith/checks/events';
import type { DiagramDoc, Point, Rect } from '@drawsmith/core';
import { labelCentre, labelPlaceAt } from '@drawsmith/core/routing/edit';
import { type EditPage, runAlone } from './page.ts';

/** A line's middle label placed by hand. */
export async function run(page: EditPage): Promise<void> {
  const {
    browser,
    errors,
    evaluate,
    settle,
    until,
    need,
    shotPair,
    ED,
    STORE,
    geometry,
    ready,
    toScreen,
    centerOf,
    mouse,
    drag,
    key,
    ORIGIN,
    check,
  } = page;

  // A line's middle label placed by hand: dragged along its line and off
  // it, held through a move of a node and through undo and redo, given
  // back by a drop on its automatic spot, put back by Escape, and dragged
  // by a finger.
  console.log("\nplacing a line's label");
  {
    await browser.goto(`${ORIGIN}/edit.html`);
    check('the page is drawn for placing labels', await ready());
    await evaluate('document.fonts.ready.then(() => true)');
    const errorsBefore = errors.length;
    const LABEL_DOC: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      nodes: [
        { id: 'la', label: 'Order', x: 0, y: 0 },
        { id: 'lb', label: 'Ship', x: 460, y: 0 },
        { id: 'lc', label: 'Bill', x: 460, y: 240 },
      ],
      edges: [
        { id: 'lab', from: 'la', to: 'lb', label: 'when paid' },
        { id: 'lbc', from: 'lb', to: 'lc', label: 'invoice' },
      ],
    };
    await evaluate(`${STORE()}.load(${JSON.stringify(LABEL_DOC)})`);
    await need(`${ED()}.getGeometry()?.nodes.length === 3`);
    await evaluate(`${ED()}.viewport.set({ x: 360, y: 300, zoom: 1 })`);
    await settle();
    await Bun.sleep(100);
    const labelOf = (id: string) =>
      evaluate<Rect | null>(
        `JSON.parse(JSON.stringify(${ED()}.getGeometry().edges.find(e => e.id === ${JSON.stringify(id)})?.label ?? null))`
      );
    const pathOf = (id: string) =>
      evaluate<Point[]>(
        `JSON.parse(JSON.stringify(${ED()}.getGeometry().edges.find(e => e.id === ${JSON.stringify(id)})?.points ?? []))`
      );
    const edgeOf = (id: string) =>
      evaluate<DiagramDoc['edges'][0]>(
        `JSON.parse(JSON.stringify(${STORE()}.getState().doc.edges.find(e => e.id === ${JSON.stringify(id)})))`
      );
    const markOf = () =>
      evaluate<{
        at: Point;
        auto: Rect | null;
        onAuto: boolean;
      } | null>(
        `JSON.parse(JSON.stringify(${ED()}.getOverlay().labelPlace ?? null))`
      );
    const centre = (r: Rect): Point => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
    const close = (p: Point, q: Point, by: number) =>
      Math.abs(p.x - q.x) <= by && Math.abs(p.y - q.y) <= by;
    const steps = () =>
      evaluate<number>(`${STORE()}.getState().history.undo.length`);
    const MOD_KEY = (await evaluate<boolean>(
      '/Mac|iPhone|iPad/.test(navigator.platform)'
    ))
      ? META
      : CTRL;

    const l0 = await labelOf('lab');
    check('the line has a label to drag', !!l0);
    if (l0) {
      const from = await toScreen(centre(l0));
      const to = { x: from.x + 110, y: from.y - 36 };
      const stepsBefore = await steps();
      await drag(from, to, 12, { hold: true });
      const dragging = await markOf();
      check(
        'while dragging, the label follows the pointer and its automatic spot is marked',
        !!dragging?.auto &&
          (await evaluate<number>(
            "document.querySelectorAll('.drawsmith-label-place [data-drawsmith-label-place=automatic]').length"
          )) === 1 &&
          close(await toScreen(centre((await labelOf('lab')) as Rect)), to, 2),
        JSON.stringify(dragging)
      );
      check(
        'nothing else moves while the label is dragged',
        JSON.stringify(await pathOf('lab')) !== '[]' &&
          JSON.stringify(await labelOf('lbc')) !== 'null'
      );
      await shotPair('label-dragging');
      await mouse('mouseReleased', to);
      await settle();
      await need(
        `${STORE()}.getState().doc.edges.find(e => e.id === 'lab')?.labelAt !== undefined`
      );
      await Bun.sleep(150);
      await settle();
      const e1 = await edgeOf('lab');
      const placed = (await labelOf('lab')) as Rect;
      check(
        'the drop sets its place along the line and its offset, as one undo step',
        e1.labelAt !== undefined &&
          e1.labelAt > 0 &&
          e1.labelAt < 1 &&
          e1.labelOffset === 36 &&
          (await steps()) === stepsBefore + 1,
        JSON.stringify(e1)
      );
      check(
        'and the label stays where it was dropped',
        close(await toScreen(centre(placed)), to, 2),
        JSON.stringify(placed)
      );
      await evaluate(`${STORE()}.select(['lab'])`);
      await settle();
      check(
        'a selected line whose label is set shows the mark at the label',
        (await evaluate<number>(
          "document.querySelectorAll('.drawsmith-label-place [data-drawsmith-label-place=set]').length"
        )) === 1
      );
      await shotPair('label-placed');

      // Through a move of the node at its end: the same fraction of the
      // new line, the same offset.
      const b = await centerOf('lb');
      await drag(b, { x: b.x + 70, y: b.y + 90 }, 12);
      await need(
        `JSON.stringify(${ED()}.getGeometry().edges.find(e => e.id === 'lab')?.label) !== ${JSON.stringify(JSON.stringify(placed))}`
      );
      await Bun.sleep(200);
      await settle();
      const moved = (await labelOf('lab')) as Rect;
      // Where the one rule puts it on the new line, beside the moved node
      // if it would cover it.
      const g2 = await geometry();
      const want = labelCentre(
        await pathOf('lab'),
        'orthogonal',
        { at: e1.labelAt ?? 0, offset: e1.labelOffset ?? 0 },
        { w: moved.w, h: moved.h },
        g2.nodes
      );
      const back = labelPlaceAt(await pathOf('lab'), 'orthogonal', want);
      check(
        'a node moved: the label keeps its fraction of the line and its offset, by the one rule',
        close(centre(moved), want, 0.05) &&
          Math.abs(back.at - (e1.labelAt ?? -1)) < 0.01,
        `${JSON.stringify(centre(moved))} ${JSON.stringify(want)}`
      );
      await evaluate(`${STORE()}.select(['lab'])`);
      await settle();
      await shotPair('label-after-move');
      // Undo the move, then the place; redo the place.
      await evaluate(`${STORE()}.undo()`);
      await need(
        `JSON.stringify(${ED()}.getGeometry().edges.find(e => e.id === 'lab')?.label) === ${JSON.stringify(JSON.stringify(placed))}`
      );
      check(
        'undoing the move puts the label back where it was dropped',
        JSON.stringify(await labelOf('lab')) === JSON.stringify(placed)
      );
      await evaluate(`${STORE()}.undo()`);
      await need(
        `JSON.stringify(${ED()}.getGeometry().edges.find(e => e.id === 'lab')?.label) === ${JSON.stringify(JSON.stringify(l0))}`
      );
      check(
        'undoing the place gives the label back to the placer, where it was',
        JSON.stringify(await labelOf('lab')) === JSON.stringify(l0) &&
          (await edgeOf('lab')).labelAt === undefined
      );
      await evaluate(`${STORE()}.redo()`);
      check(
        'redo places it again',
        await until(
          `JSON.stringify(${ED()}.getGeometry().edges.find(e => e.id === 'lab')?.label) === ${JSON.stringify(JSON.stringify(placed))}`
        )
      );

      // A drop on the automatic spot gives the label back.
      await Bun.sleep(100);
      const now = await toScreen(centre((await labelOf('lab')) as Rect));
      await drag(now, { x: now.x - 20, y: now.y + 10 }, 6, { hold: true });
      const spot = (await markOf())?.auto;
      check('the automatic spot is known while dragging', !!spot);
      if (spot) {
        const s = await toScreen(centre(spot));
        await mouse('mouseMoved', { x: s.x + 3, y: s.y - 2 }, 0, true);
        await settle();
        check(
          'near the automatic spot the label snaps onto it',
          (await markOf())?.onAuto === true &&
            JSON.stringify(await labelOf('lab')) === JSON.stringify(spot)
        );
        await shotPair('label-on-automatic-spot');
        await mouse('mouseReleased', { x: s.x + 3, y: s.y - 2 });
        await settle();
        check(
          'a drop there gives the label back',
          (await until(
            `${STORE()}.getState().doc.edges.find(e => e.id === 'lab')?.labelAt === undefined`
          )) && (await edgeOf('lab')).labelOffset === undefined
        );
      }

      // Cmd or Ctrl turns the snap onto the line off.
      await Bun.sleep(150);
      const near = await toScreen(centre((await labelOf('lab')) as Rect));
      await drag(near, { x: near.x + 60, y: near.y + 4 }, 8, {
        modifiers: MOD_KEY,
      });
      await need(
        `${STORE()}.getState().doc.edges.find(e => e.id === 'lab')?.labelAt !== undefined`
      );
      check(
        'with Cmd or Ctrl held a label just off its line stays off it',
        (await edgeOf('lab')).labelOffset === -4,
        JSON.stringify(await edgeOf('lab'))
      );
      await Bun.sleep(150);
      const near2 = await toScreen(centre((await labelOf('lab')) as Rect));
      await drag(near2, { x: near2.x + 30, y: near2.y + 4 }, 8);
      await need(
        `${STORE()}.getState().doc.edges.find(e => e.id === 'lab')?.labelOffset === undefined`
      );
      check(
        'without it, it snaps onto the line',
        (await edgeOf('lab')).labelOffset === undefined &&
          (await edgeOf('lab')).labelAt !== undefined
      );

      // Escape.
      await Bun.sleep(150);
      const was = await labelOf('lab');
      const e2 = await edgeOf('lab');
      const at = await toScreen(centre(was as Rect));
      await drag(at, { x: at.x - 70, y: at.y + 50 }, 8, { hold: true });
      const mid = await labelOf('lab');
      await key('Escape', 'Escape', 27);
      await mouse('mouseReleased', { x: at.x - 70, y: at.y + 50 });
      await settle();
      check(
        'Escape mid-drag puts the label back and changes nothing',
        JSON.stringify(mid) !== JSON.stringify(was) &&
          JSON.stringify(await labelOf('lab')) === JSON.stringify(was) &&
          JSON.stringify(await edgeOf('lab')) === JSON.stringify(e2)
      );

      // A finger drags it as a pointer does.
      let touchId = 100;
      const touch = async (type: 'start' | 'move' | 'end', points: Point[]) => {
        const fingers: Finger[] = points.map((p, i) => ({
          x: p.x,
          y: p.y,
          id: touchId + i,
        }));
        if (browser.touch) await browser.touch(type, fingers);
        else await evaluate(pageTouch(type, fingers));
      };
      const f0 = await toScreen(centre((await labelOf('lbc')) as Rect));
      const f1 = { x: f0.x + 40, y: f0.y + 50 };
      touchId += 2;
      await touch('start', [f0]);
      for (let i = 1; i <= 12; i++) {
        await touch('move', [
          {
            x: f0.x + ((f1.x - f0.x) * i) / 12,
            y: f0.y + ((f1.y - f0.y) * i) / 12,
          },
        ]);
        await Bun.sleep(16);
      }
      await touch('end', []);
      await settle();
      check(
        'a finger drags a label along and off its line',
        (await until(
          `${STORE()}.getState().doc.edges.find(e => e.id === 'lbc')?.labelAt !== undefined`
        )) && (await edgeOf('lbc')).labelOffset !== undefined,
        JSON.stringify(await edgeOf('lbc'))
      );
    }
    check(
      'no console errors while placing labels',
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
    );
  }
}

if (import.meta.main) await runAlone(run);
