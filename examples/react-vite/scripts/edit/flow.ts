// Building a flow from connection points.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/flow.ts                  (from examples/react-vite)
//   bun scripts/edit/flow.ts --engine webkit

import type { Finger } from '@drawsmith/checks/browser';
import { pageTouch } from '@drawsmith/checks/events';
import type { DiagramDoc, Point } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

/** Building a flow from connection points. */
export async function run(page: EditPage): Promise<void> {
  const {
    browser,
    errors,
    evaluate,
    settle,
    until,
    need,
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
    ORIGIN,
    check,
  } = page;

  // Building a flow from connection points: a click on one makes a
  // connected copy on that side with its text field open, a line dropped
  // on empty canvas offers a choice of what to make there, and a finger
  // taps a point as a mouse clicks it.
  {
    console.log('\nbuilding a flow from connection points');
    await browser.goto(`${ORIGIN}/edit.html`);
    await ready();
    const errorsBefore = errors.length;
    const FLOW_DOC: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      nodes: [{ id: 'fs', label: 'Start', x: 0, y: 0 }],
      edges: [],
    };
    const load = async () => {
      await evaluate(`${STORE()}.load(${JSON.stringify(FLOW_DOC)})`);
      await need(
        `${ED()}.getGeometry()?.nodes.length === 1 && ${ED()}.getGeometry().nodes[0].id === 'fs'`
      );
      // Start at natural size near the left of the view.
      await evaluate(`(() => {
        const r = document.querySelector('.edit-canvas svg').getBoundingClientRect();
        ${ED()}.viewport.set({ x: 120, y: r.height / 2 - 30, zoom: 1 });
      })()`);
      await settle();
    };
    await load();
    const flowDoc = async () => JSON.parse(await doc()) as DiagramDoc;
    const steps = () =>
      evaluate<number>(`${STORE()}.getState().history.undo.length`);
    const fieldFor = () =>
      evaluate<string | null>(`${ED()}.getOverlay().field?.id ?? null`);
    /** Hovers node `id`, then its connection point on `side`, and gives
     *  where that point is on screen. */
    async function pointOf(id: string, side: string): Promise<Point> {
      await mouse('mouseMoved', await centerOf(id));
      await settle();
      const p = await evaluate<Point | null>(
        `(() => { const p = ${ED()}.getOverlay().connect?.ports.find(p => p.id === ${JSON.stringify(id)} && p.port === ${JSON.stringify(side)}); return p ? { x: p.x, y: p.y } : null; })()`
      );
      if (!p) throw new Error(`no ${side} point on ${id}`);
      const at = await toScreen(p);
      await mouse('mouseMoved', at);
      await settle();
      return at;
    }
    /** Waits for the text field of a node that is new since `before`. */
    async function namedNew(before: string[]): Promise<string> {
      await need(
        `(() => { const f = ${ED()}.getOverlay().field; return !!f && !${JSON.stringify(before)}.includes(f.id); })()`,
        5000
      );
      return (await fieldFor()) ?? '';
    }

    // The ghost while the pointer is on a point.
    const start = await pointOf('fs', 'right');
    const ghost = await evaluate<{ x: number; y: number } | null>(
      `${ED()}.getOverlay().ghost?.box ?? null`
    );
    const startBox = (await geometry()).nodes[0];
    check(
      'the pointer on a connection point shows a still outline where a click puts the node',
      !!ghost &&
        !!startBox &&
        ghost.x > startBox.x + startBox.w &&
        (await evaluate<number>(
          "document.querySelectorAll('.drawsmith-ghost').length"
        )) === 1,
      JSON.stringify(ghost)
    );
    await shotBoth('flow-1-ghost');

    // Click, name, click the new node's point, name: three nodes, two
    // lines.
    const ids0 = (await flowDoc()).nodes.map(n => n.id);
    const steps0 = await steps();
    await click(start);
    const second = await namedNew(ids0);
    const d1 = await flowDoc();
    check(
      'a click on a point adds a connected copy, one undo step, with its field open',
      d1.nodes.length === 2 &&
        d1.edges.length === 1 &&
        d1.edges[0]?.from === 'fs' &&
        d1.edges[0]?.to === second &&
        d1.edges[0]?.fromPort === 'right' &&
        d1.edges[0]?.toPort === 'left' &&
        (await steps()) === steps0 + 1 &&
        (await state()).selection.join() === second,
      JSON.stringify(d1.edges)
    );
    await browser.insertText('Check stock');
    await key('Enter', 'Enter', 13, 0, { text: '\r' });
    await need(
      `${STORE()}.getState().doc.nodes.some(n => n.label === 'Check stock')`
    );
    await settle();
    const ids1 = (await flowDoc()).nodes.map(n => n.id);
    await click(await pointOf(second, 'right'));
    const third = await namedNew(ids1);
    await browser.insertText('Ship');
    await key('Enter', 'Enter', 13, 0, { text: '\r' });
    await need(`${STORE()}.getState().doc.nodes.some(n => n.label === 'Ship')`);
    await settle();
    const d2 = await flowDoc();
    const flowSteps = (await steps()) - steps0;
    check(
      'naming it and clicking its point again gives a flow of three nodes and two lines',
      d2.nodes.length === 3 &&
        d2.edges.map(e => `${e.from}>${e.to}`).join() ===
          `fs>${second},${second}>${third}` &&
        d2.nodes.find(n => n.id === third)?.label === 'Ship',
      JSON.stringify(d2.nodes.map(n => [n.id, n.label, n.x, n.y]))
    );
    await shotBoth('flow-2-three-clicks');
    // Each click and each name is a step of its own.
    await evaluate(`${STORE()}.undo()`);
    await evaluate(`${STORE()}.undo()`);
    await settle();
    const undone = await flowDoc();
    check(
      'each node with its line, and each name, is one undo step',
      flowSteps === 4 && undone.nodes.length === 2 && undone.edges.length === 1,
      `${flowSteps} steps`
    );
    await evaluate(`${STORE()}.redo()`);
    await evaluate(`${STORE()}.redo()`);
    await settle();

    // A line dropped on empty canvas: the choice, by keys.
    const ids2 = (await flowDoc()).nodes.map(n => n.id);
    const from = await pointOf(third, 'bottom');
    const drop = { x: from.x + 60, y: from.y + 220 };
    await drag(from, drop, 16);
    const asked = await until(
      "!!document.querySelector('.edit-choices')",
      3000
    );
    const held = await evaluate<boolean>(
      `!!${ED()}.getOverlay().connect?.preview && !!${ED()}.getNewNodeRequest()`
    );
    check(
      'a line dropped on empty canvas offers a choice there and stays drawn',
      asked && held
    );
    await shotBoth('flow-3-choice');
    await key('ArrowRight', 'ArrowRight', 39);
    const chosen = await evaluate<string>(
      "document.activeElement?.getAttribute('data-shape') ?? ''"
    );
    await key('Enter', 'Enter', 13, 0, { text: '\r' });
    const fourth = await namedNew(ids2);
    const d3 = await flowDoc();
    const made = d3.nodes.find(n => n.id === fourth);
    check(
      'a shape picked by keys is made at the drop point, connected',
      !!chosen &&
        made?.shape === chosen &&
        d3.edges.some(
          e => e.from === third && e.to === fourth && e.fromPort === 'bottom'
        ) &&
        !(await evaluate<boolean>("!!document.querySelector('.edit-choices')")),
      `${chosen} ${JSON.stringify(made)}`
    );
    // Escape leaves it empty and selected.
    await key('Escape', 'Escape', 27);
    check(
      'Escape in its field leaves it empty and selected',
      !(await fieldFor()) &&
        (await state()).selection.join() === fourth &&
        (await flowDoc()).nodes.find(n => n.id === fourth)?.label === undefined
    );

    // Escape at the choice makes nothing, and the canvas has the keys.
    const before = await doc();
    const again = await pointOf(third, 'right');
    await drag(again, { x: again.x + 260, y: again.y - 40 }, 16);
    const offered = await until(
      "!!document.querySelector('.edit-choices')",
      3000
    );
    await key('Escape', 'Escape', 27);
    check(
      'Escape at the choice makes nothing, the line goes and the canvas has the keys',
      offered &&
        (await doc()) === before &&
        !(await evaluate<boolean>(
          `!!document.querySelector('.edit-choices') || !!${ED()}.getOverlay().connect?.preview`
        )) &&
        (await evaluate<boolean>(
          "document.activeElement === document.querySelector('.edit-canvas svg')"
        ))
    );

    // A finger: a tap on a point of the selected node makes the copy.
    await load();
    await evaluate(`${STORE()}.select(['fs'])`);
    await settle();
    if (!browser.touch)
      console.log(
        "     fingers here are pointer events made by the page: Playwright's WebKit only taps"
      );
    const tapPoint = await evaluate<Point | null>(
      `(() => { const p = ${ED()}.getOverlay().connect?.ports.find(p => p.id === 'fs' && p.port === 'bottom'); return p ? { x: p.x, y: p.y } : null; })()`
    );
    if (tapPoint) {
      const at = await toScreen(tapPoint);
      const finger: Finger[] = [{ x: at.x, y: at.y, id: 41 }];
      if (browser.touch) {
        await browser.touch('start', finger);
        await browser.touch('end', []);
      } else {
        await evaluate(pageTouch('start', finger));
        await evaluate(pageTouch('end', []));
      }
      await settle();
    }
    const tapped = await flowDoc();
    check(
      'a tap on a connection point makes the connected copy',
      tapped.nodes.length === 2 &&
        tapped.edges[0]?.fromPort === 'bottom' &&
        (await evaluate<string>(`${ED()}.getPointerType()`)) === 'touch',
      JSON.stringify(tapped.edges)
    );

    // With the connected copy taken off the running session, as a host
    // without it has the editor: no ghost, a click makes nothing, a drag
    // from the point still draws a line. The selection, the history and
    // the view stay as they were.
    await load();
    await evaluate(
      `${STORE()}.load(${JSON.stringify({
        ...FLOW_DOC,
        nodes: [...FLOW_DOC.nodes, { id: 'ft', label: 'Target', x: 0, y: 220 }],
      })})`
    );
    await need(`${ED()}.getGeometry()?.nodes.length === 2`);
    await settle();
    await evaluate(`${STORE()}.select(['ft'])`);
    const viewOn = await evaluate<string>(
      `JSON.stringify(${ED()}.viewport.get())`
    );
    await evaluate(`${ED()}.setDefinitions({ extensions: [] })`);
    await settle();
    const kept =
      (await state()).selection.join() === 'ft' &&
      (await evaluate<string>(`JSON.stringify(${ED()}.viewport.get())`)) ===
        viewOn;
    const off = await pointOf('fs', 'right');
    const offGhost = await evaluate<boolean>(
      `${ED()}.getOverlay().ghost === null && document.querySelectorAll('.drawsmith-ghost').length === 0 && !!${ED()}.getOverlay().connect?.ports.some(p => p.hovered)`
    );
    const offBefore = await doc();
    const offSteps = await steps();
    await click(off);
    await settle();
    const clickedOff =
      (await doc()) === offBefore && (await steps()) === offSteps;
    const target = await centerOf('ft');
    await drag(await pointOf('fs', 'bottom'), target, 16);
    await need(`${STORE()}.getState().doc.edges.length === 1`, 3000);
    const lined = await flowDoc();
    check(
      'without the connected copy, the point is drawn larger under the pointer with no ghost, a click makes nothing and a drag still draws a line',
      kept &&
        offGhost &&
        clickedOff &&
        lined.nodes.length === 2 &&
        lined.edges[0]?.from === 'fs' &&
        lined.edges[0]?.to === 'ft' &&
        lined.edges[0]?.fromPort === 'bottom',
      JSON.stringify({ kept, offGhost, clickedOff, edges: lined.edges })
    );
    await shotBoth('flow-4-without-copy');
    check(
      'no console errors while building a flow',
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
    );
  }
}

if (import.meta.main) await runAlone(run);
