// Mind maps by keyboard and by drag.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/mindmap.ts                  (from examples/react-vite)
//   bun scripts/edit/mindmap.ts --engine webkit

import type { DiagramDoc } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

/** Mind maps by keyboard and by drag. */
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
    centerOf,
    mouse,
    click,
    drag,
    key,
    check,
  } = page;

  // Mind maps by keyboard and by drag: an empty map built three levels
  // deep with the keyboard alone (type, Tab, type, Tab, type, Enter,
  // Enter, type), a topic dragged under another as one undo step, a
  // branch folded and unfolded with Space, and Escape then Tab leaving
  // the canvas.
  console.log('\nmind maps');
  {
    const errorsBefore = errors.length;
    await evaluate(
      `${STORE()}.load({ version: 1, kind: 'mindmap', nodes: [], edges: [] })`
    );
    await need(`${ED()}.getStatus() === 'ok'`);
    await settle();
    const svgFocus = () =>
      evaluate("document.querySelector('.edit-canvas svg').focus()");
    const fieldUp = () =>
      until("!!document.querySelector('.drawsmith-text-field')");
    const fieldDown = () =>
      until("!document.querySelector('.drawsmith-text-field')");
    const mapDoc = async () => JSON.parse(await doc()) as DiagramDoc;
    const idOf = (d: DiagramDoc, label: string) =>
      d.nodes.find(n => n.label === label)?.id ?? '';
    const childrenOf = (d: DiagramDoc, id: string) =>
      d.edges
        .filter(e => e.from === id)
        .map(e => d.nodes.find(n => n.id === e.to)?.label ?? '');
    const said = () =>
      evaluate<string>(
        "document.querySelector('.edit-canvas [role=status]')?.textContent ?? ''"
      );
    // A page no input has reached yet does not have the window's focus,
    // and its elements get no focus events: a press on the page's title
    // gives it that focus, as a person's first click would, when this
    // file is the first to run on a freshly loaded page.
    await click(
      await evaluate<{ x: number; y: number }>(
        "(() => { const r = document.querySelector('.edit-page h1').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()"
      )
    );
    await evaluate('(document.activeElement)?.blur?.()');
    await svgFocus();
    await settle();
    check(
      'a mind map says once how its keys go when it takes the keyboard',
      /Escape, then Tab/.test(await said()),
      await said()
    );
    await key('P', 'KeyP', 80, 0, { text: 'P' });
    await fieldUp();
    await browser.insertText('lan');
    await key('Tab', 'Tab', 9);
    await need(
      `${STORE()}.getState().doc.nodes.length === 2 && !!document.querySelector('.drawsmith-text-field')`
    );
    await browser.insertText('Build');
    await key('Tab', 'Tab', 9);
    await need(
      `${STORE()}.getState().doc.nodes.length === 3 && !!document.querySelector('.drawsmith-text-field')`
    );
    await browser.insertText('Tests');
    await key('Enter', 'Enter', 13, 0, { text: '\r' });
    await fieldDown();
    await key('Enter', 'Enter', 13, 0, { text: '\r' });
    await need(
      `${STORE()}.getState().doc.nodes.length === 4 && !!document.querySelector('.drawsmith-text-field')`
    );
    await browser.insertText('Docs');
    await key('Enter', 'Enter', 13, 0, { text: '\r' });
    await fieldDown();
    await need(
      `${STORE()}.getState().doc.nodes.some(n => n.label === 'Docs') && ${ED()}.getGeometry().nodes.length === 4`
    );
    await evaluate(`${ED()}.viewport.fit()`);
    await Bun.sleep(300);
    const built = await mapDoc();
    const plan = idOf(built, 'Plan');
    const build = idOf(built, 'Build');
    check(
      'type, Tab, type, Tab, type, Enter, Enter, type builds a three-level map',
      childrenOf(built, plan).join() === 'Build' &&
        childrenOf(built, build).join() === 'Tests,Docs',
      JSON.stringify(built.edges)
    );
    await shotPair('mindmap-built');
    await shot('mindmap-built');

    // Drag Docs onto Plan, the root.
    const stepsBefore = (await evaluate<number>(
      `${STORE()}.getState().history.undo.length`
    )) as number;
    const docs = idOf(built, 'Docs');
    const from = await centerOf(docs);
    const to = await centerOf(plan);
    let outlined = false;
    await drag(from, to, 12, {
      hold: true,
      each: async () => {
        outlined ||= await evaluate<boolean>(
          "!!document.querySelector('.drawsmith-drop') && !!document.querySelector('.drawsmith-insert')"
        );
      },
    });
    await shotPair('mindmap-dragging');
    await mouse('mouseReleased', to);
    await need(
      `${STORE()}.getState().doc.edges.some(e => e.from === '${plan}' && e.to === '${docs}')`
    );
    const moved = await mapDoc();
    check(
      'dragging a topic onto another outlines it and shows where it lands',
      outlined
    );
    check(
      'and the drop moves it under that topic, as one undo step',
      childrenOf(moved, plan).join() === 'Build,Docs' &&
        (await evaluate<number>(
          `${STORE()}.getState().history.undo.length`
        )) ===
          stepsBefore + 1,
      JSON.stringify(moved.edges)
    );
    await evaluate(`${STORE()}.undo()`);
    check(
      'and undo puts it back',
      childrenOf(await mapDoc(), build).join() === 'Tests,Docs'
    );

    // Fold Build with Space, then unfold it.
    await need(`${ED()}.getGeometry().nodes.length === 4`);
    await click(await centerOf(build));
    await key(' ', 'Space', 32, 0, { text: ' ' });
    await need(`${ED()}.getGeometry().nodes.length === 2`);
    const folded = await mapDoc();
    const count = await evaluate<string>(
      `[...document.querySelectorAll('.edit-canvas [data-drawsmith-id="${build}"] text')].map(t => t.textContent).join('|')`
    );
    check(
      'Space folds a branch: what it holds is not drawn and its count is',
      folded.nodes.find(n => n.id === build)?.collapsed === true &&
        count === 'Build|2',
      count
    );
    await shotPair('mindmap-folded');
    await key(' ', 'Space', 32, 0, { text: ' ' });
    await need(`${ED()}.getGeometry().nodes.length === 4`);
    check(
      'and Space again unfolds it',
      (await mapDoc()).nodes.find(n => n.id === build)?.collapsed === undefined
    );

    // Escape, then Tab, leaves the canvas.
    await svgFocus();
    await key('Escape', 'Escape', 27);
    const nodes = (await mapDoc()).nodes.length;
    await key('Tab', 'Tab', 9);
    const left = await evaluate<boolean>(
      "document.activeElement !== document.querySelector('.edit-canvas svg')"
    );
    check(
      'Escape then Tab leaves the canvas and adds nothing',
      left && (await mapDoc()).nodes.length === nodes
    );
    check(
      'no console errors in the mind map',
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
    );
  }
}

if (import.meta.main) await runAlone(run);
