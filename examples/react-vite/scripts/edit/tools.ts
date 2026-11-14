// Text a person places, the pan tool, Space, the tools' keys against typing, and a double click a host answers.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/tools.ts                  (from examples/react-vite)
//   bun scripts/edit/tools.ts --engine webkit

import type { Key } from '@drawsmith/checks/browser';
import type { DiagramDoc } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

/** Text a person places, the pan tool, Space, the tools' keys against typing, and a double click a host answers. */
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

  // Text a person places, the pan tool, Space, the tools' keys against
  // typing, and a double click on empty canvas a host answers. T and a
  // click place a text element with its field open, typing and Escape
  // leave it, and an empty one goes again with no undo step; H and a drag
  // over a node pans and selects nothing; Space and a drag does the same
  // from the select tool; V gives the pointer back, and over one selected
  // node a letter types instead.
  console.log('\ntext and the tools');
  {
    const TOOLS_DOC: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      groups: [{ id: 'tf', label: 'Billing' }],
      nodes: [
        { id: 'ta', label: 'Orders', x: 0, y: 0 },
        { id: 'tb', label: 'Invoices', x: 260, y: 0 },
        { id: 'tc', label: 'Ledger', x: 520, y: 220, group: 'tf' },
      ],
      edges: [{ id: 'tab', from: 'ta', to: 'tb', label: 'bills' }],
    };
    await browser.goto(`${ORIGIN}/edit.html`);
    check('the editor draws the sample for the tools', await ready());
    await evaluate('document.fonts.ready.then(() => true)');
    await evaluate(`${STORE()}.load(${JSON.stringify(TOOLS_DOC)})`);
    await need(`${ED()}.getGeometry()?.nodes.some(n => n.id === 'tc')`);
    await evaluate(`${ED()}.viewport.fit()`);
    await settle();
    await Bun.sleep(400);
    const errorsBefore = errors.length;
    const focusCanvas = () =>
      evaluate("document.querySelector('.edit-canvas svg').focus()");
    const fieldOpen = () =>
      evaluate<boolean>("!!document.querySelector('.drawsmith-text-field')");
    const tool = () => evaluate<string>(`${ED()}.getTool()`);
    const nodes = async () => (JSON.parse(await doc()) as DiagramDoc).nodes;
    const steps = () =>
      evaluate<number>(`${STORE()}.getState().history.undo.length`);
    const view = () =>
      evaluate<{ x: number; y: number }>(
        `(() => { const v = ${ED()}.viewport.get(); return { x: v.x, y: v.y }; })()`
      );
    // Open canvas below the nodes, left of the frame, inside the view.
    const open = await toScreen({ x: 40, y: 170 });
    const press = (k: string, code: string, vk: number) =>
      key(k, code, vk, 0, { text: k });

    await evaluate(`${STORE()}.select([])`);
    await focusCanvas();
    await press('t', 'KeyT', 84);
    const toolT = await tool();
    const before = await steps();
    await click(open);
    await need(`!!document.querySelector('.drawsmith-text-field')`);
    const field = await evaluate<{ x: number; y: number; h: number }>(
      `(() => { const r = document.querySelector('.drawsmith-text-field').getBoundingClientRect(); return { x: r.left, y: r.top, h: r.height }; })()`
    );
    await browser.insertText('Quarterly review');
    await key('Escape', 'Escape', 27);
    await need(
      `${STORE()}.getState().doc.nodes.some(n => n.label === 'Quarterly review')`
    );
    await settle();
    const placed = (await nodes()).find(n => n.label === 'Quarterly review');
    check(
      'T and a click on empty canvas open a field where the pointer is',
      toolT === 'text' &&
        Math.abs(field.x - open.x) <= 8 &&
        Math.abs(field.y + field.h / 2 - open.y) <= 8,
      `${JSON.stringify(field)} at ${JSON.stringify(open)}`
    );
    check(
      'typing and Escape leave a text element, as one undo step, and the tool goes back to select',
      placed?.shape === 'text' &&
        (await steps()) === before + 1 &&
        (await tool()) === 'select' &&
        !(await fieldOpen()),
      JSON.stringify(placed)
    );
    check(
      'it is drawn as words with no outline',
      await evaluate<boolean>(
        `(() => { const g = document.querySelector('.edit-canvas [data-drawsmith-id="${placed?.id}"]'); return !!g && g.textContent.includes('Quarterly review') && [...g.querySelectorAll('path')].every(p => p.getAttribute('fill') === 'none' || p.getAttribute('stroke') === 'none'); })()`
      )
    );
    await shotPair('text-element');

    // An empty one goes again, leaving no step.
    const count = (await nodes()).length;
    const stepsEmpty = await steps();
    // The new text element is selected, and T over it would type: clear
    // the selection first.
    await evaluate(`${STORE()}.select([])`);
    await focusCanvas();
    await press('t', 'KeyT', 84);
    await click(await toScreen({ x: 40, y: 250 }));
    await need(`!!document.querySelector('.drawsmith-text-field')`);
    await key('Escape', 'Escape', 27);
    await settle();
    check(
      'a text element left empty is removed, leaving no undo step',
      (await nodes()).length === count &&
        (await steps()) === stepsEmpty &&
        !(await evaluate<boolean>(`${STORE()}.getState().canRedo`))
    );

    // H and a drag over a node pans and selects nothing.
    await focusCanvas();
    await press('h', 'KeyH', 72);
    const toolH = await tool();
    const cursor = await evaluate<string>(
      "getComputedStyle(document.querySelector('.edit-canvas svg')).cursor"
    );
    const docBefore = await doc();
    const viewBefore = await view();
    const over = await centerOf('ta');
    await drag(over, { x: over.x + 120, y: over.y + 80 }, 10);
    const viewAfter = await view();
    check(
      'H and a drag over a node pan the view and select nothing',
      toolH === 'pan' &&
        cursor.includes('grab') &&
        viewAfter.x !== viewBefore.x &&
        (await state()).selection.length === 0 &&
        (await doc()) === docBefore,
      `${toolH} ${cursor} ${JSON.stringify(viewBefore)} -> ${JSON.stringify(viewAfter)}`
    );
    await focusCanvas();
    await key('Escape', 'Escape', 27);
    check(
      'Escape gives the pointer back to select',
      (await tool()) === 'select'
    );

    // Space held and a drag, with a node selected: a pan, no space typed.
    await evaluate(`${STORE()}.select(['tb'])`);
    await focusCanvas();
    const spaceKey: Key = { key: ' ', code: 'Space', keyCode: 32 };
    const viewSpace = await view();
    await browser.key('down', spaceKey, 0, { text: ' ' });
    const from = await centerOf('ta');
    await drag(from, { x: from.x - 90, y: from.y + 60 }, 10);
    await browser.key('up', spaceKey, 0);
    await settle();
    check(
      'Space and a drag pan the view, move nothing and type no space',
      (await view()).x !== viewSpace.x &&
        (await doc()) === docBefore &&
        !(await fieldOpen()),
      JSON.stringify(await view())
    );

    // The tool keys, and typing over one selected node.
    await evaluate(`${STORE()}.select([])`);
    await focusCanvas();
    await press('l', 'KeyL', 76);
    const toolL = await tool();
    await press('r', 'KeyR', 82);
    const armed = await evaluate<string | undefined>(
      `${ED()}.place.get()?.shape`
    );
    await press('v', 'KeyV', 86);
    check(
      'L chooses connect, R arms a rectangle and V gives the pointer back',
      toolL === 'connect' && armed === 'rect' && (await tool()) === 'select',
      `${toolL} ${armed}`
    );
    await evaluate(`${STORE()}.select(['ta'])`);
    await focusCanvas();
    await press('v', 'KeyV', 86);
    const typed = await evaluate<string>(
      "document.querySelector('.drawsmith-text-field')?.value ?? ''"
    );
    check(
      'with one node selected a tool letter types into it',
      (await tool()) === 'select' && typed === 'v',
      typed
    );
    await key('Escape', 'Escape', 27);
    await settle();

    // A double click with a listener: a host places a node there.
    await evaluate(`(() => {
      window.__doubles = [];
      window.__offDouble = ${ED()}.onDoubleClick(r => {
        window.__doubles.push({ at: r.at, frame: r.frame ?? null });
        ${ED()}.place.add({ shape: 'ellipse' }, { at: r.at, field: true });
      });
    })()`);
    const stepsDouble = await steps();
    const dbl = await toScreen({ x: 250, y: 180 });
    await mouse('mouseMoved', dbl);
    for (const n of [1, 2])
      for (const type of ['mousePressed', 'mouseReleased'] as const)
        await mouse(type, dbl, 0, false, { clickCount: n });
    await need(`!!document.querySelector('.drawsmith-text-field')`);
    await browser.insertText('Ship');
    await key('Enter', 'Enter', 13, 0, { text: '\r' });
    await need(`${STORE()}.getState().doc.nodes.some(n => n.label === 'Ship')`);
    await settle();
    const ship = (await nodes()).find(n => n.label === 'Ship');
    const shipBox = (await geometry()).nodes.find(n => n.id === ship?.id);
    check(
      'a double click with a listener places its node there with the field open, as one step',
      ship?.shape === 'ellipse' &&
        !!shipBox &&
        Math.abs(shipBox.x + shipBox.w / 2 - 250) <= 2 &&
        Math.abs(shipBox.y + shipBox.h / 2 - 180) <= 2 &&
        (await steps()) === stepsDouble + 1 &&
        (await evaluate<number>('window.__doubles.length')) === 1,
      JSON.stringify(shipBox)
    );
    await evaluate('window.__offDouble()');
    const without = await doc();
    const dbl2 = await toScreen({ x: 250, y: 260 });
    await mouse('mouseMoved', dbl2);
    for (const n of [1, 2])
      for (const type of ['mousePressed', 'mouseReleased'] as const)
        await mouse(type, dbl2, 0, false, { clickCount: n });
    await settle();
    check(
      'and with nobody listening a double click on empty canvas changes nothing',
      (await doc()) === without && !(await fieldOpen())
    );
    // A diagram with a title and a caption as text elements, to look at
    // in light and dark.
    await evaluate(
      `${STORE()}.load(${JSON.stringify({
        ...TOOLS_DOC,
        nodes: [
          ...TOOLS_DOC.nodes,
          {
            id: 'title',
            shape: 'text',
            label: 'Billing, end to end',
            x: 0,
            y: -90,
            style: { fontSize: 22, fontWeight: 700 },
          },
          {
            id: 'caption',
            shape: 'text',
            label:
              'Orders become invoices once a day; the ledger keeps every one of them.',
            x: 0,
            y: 110,
            w: 220,
          },
        ],
      })})`
    );
    await need(`${ED()}.getGeometry()?.nodes.some(n => n.id === 'caption')`);
    await evaluate(`${ED()}.viewport.fit()`);
    await Bun.sleep(400);
    await shotBoth('text-title-caption');
    check(
      'no console errors from text and the tools',
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
    );
  }
}

if (import.meta.main) await runAlone(run);
