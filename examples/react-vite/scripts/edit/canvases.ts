// Two canvases on one page, and keys bound to commands and the clipboard in the canvas with focus.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/canvases.ts                  (from examples/react-vite)
//   bun scripts/edit/canvases.ts --engine webkit

import { CTRL } from '@drawsmith/checks/browser';
import { type EditPage, runAlone } from './page.ts';

/** Two canvases on one page, and keys bound to commands and the clipboard in the canvas with focus. */
export async function run(page: EditPage): Promise<void> {
  const {
    browser,
    evaluate,
    settle,
    shot,
    STORE,
    state,
    ready,
    key,
    ORIGIN,
    check,
  } = page;

  // Two canvases on one page.
  console.log('\ntwo canvases');
  await browser.goto(`${ORIGIN}/edit.html?two`);
  check('both canvases draw', (await ready(0)) && (await ready(1)));
  await settle();
  await evaluate(`${STORE(0)}.select(['GW']); ${STORE(1)}.select(['GW'])`);
  await evaluate("document.querySelectorAll('.edit-canvas svg')[0].focus()");
  await key('Delete', 'Delete', 46);
  const has = (i: number) =>
    evaluate<boolean>(
      `${STORE(i)}.getState().doc.nodes.some(n => n.id === 'GW')`
    );
  check(
    'Delete in the focused canvas reaches only its store',
    !(await has(0)) && (await has(1))
  );
  await evaluate("document.querySelectorAll('.edit-canvas svg')[1].focus()");
  await key('a', 'KeyA', 65, CTRL);
  check(
    'and Ctrl+A in the other only that one',
    (await state(1)).selection.length > 5 &&
      (await state(0)).selection.length === 0
  );
  await shot('10-two-canvases');

  // Keys bound to commands, and the clipboard, in the canvas with focus.
  // The clipboard events are made here with their own data, which proves
  // the wiring; the system clipboard itself is not reached from a script.
  console.log('\nkeys and clipboard');
  const MOD = (await evaluate<boolean>(
    '/Mac|iPhone|iPad/.test(navigator.platform)'
  ))
    ? 4
    : CTRL;
  const nodes = (i: number) =>
    evaluate<number>(`${STORE(i)}.getState().doc.nodes.length`);
  await evaluate(`${STORE(1)}.select(['GW'])`);
  const had = await nodes(1);
  await key('d', 'KeyD', 68, MOD);
  check(
    'the duplicate chord adds a copy of the selection',
    (await nodes(1)) === had + 1,
    `${had} -> ${await nodes(1)}`
  );
  await key('z', 'KeyZ', 90, MOD);
  check('and one undo takes it away', (await nodes(1)) === had);

  await evaluate(`${STORE(1)}.select(['GW'])`);
  const copied = await evaluate<{ types: string[]; nodes: number }>(`(() => {
    const svg = document.querySelectorAll('.edit-canvas svg')[1];
    const data = new DataTransfer();
    const event = type =>
      new ClipboardEvent(type, { clipboardData: data, bubbles: true, cancelable: true });
    svg.dispatchEvent(event('copy'));
    const types = [...data.types];
    svg.dispatchEvent(event('paste'));
    return { types, nodes: ${STORE(1)}.getState().doc.nodes.length };
  })()`);
  check(
    'copy writes the selection in our own form and as text',
    copied.types.includes('application/vnd.drawsmith.fragment+json') &&
      copied.types.includes('text/plain'),
    copied.types.join(', ')
  );
  check(
    'and paste adds it as a new node',
    copied.nodes === had + 1,
    `${had} -> ${copied.nodes}`
  );
  await evaluate(`(() => {
    const svg = document.querySelectorAll('.edit-canvas svg')[1];
    const data = new DataTransfer();
    data.setData('text/plain', 'flowchart LR\\n  P1[Pasted one] --> P2[Pasted two]');
    svg.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })
    );
  })()`);
  let withMermaid = copied.nodes;
  for (let i = 0; i < 100 && withMermaid === copied.nodes; i++) {
    await Bun.sleep(100);
    withMermaid = await nodes(1);
  }
  const placed = await evaluate<boolean>(
    `${STORE(1)}.getState().doc.nodes.filter(n => n.id === 'P1' || n.id === 'P2').every(n => Number.isFinite(n.x) && Number.isFinite(n.y))`
  );
  check(
    'pasted Mermaid text adds its nodes, each with a place',
    withMermaid === copied.nodes + 2 && placed,
    `${copied.nodes} -> ${withMermaid}`
  );
  await settle();
  await shot('14-pasted');

  // A canvas whose host gives it no height: hidden first, as in a closed
  // tab, it waits with no size and nothing said; shown, it is drawn at its
  // own height from the first paint; and a height given later wins.
  console.log('\na canvas with no height');
  const bare = await evaluate<{
    hidden: number;
    painted: number;
    nodes: number;
    later: number;
  }>(`(async () => {
    const c = document.querySelectorAll('.drawsmith-canvas')[1];
    const frame = () => new Promise(r => requestAnimationFrame(r));
    const box = document.createElement('div');
    box.style.cssText = 'display:none;align-self:start;min-width:0';
    c.parentElement.insertBefore(box, c);
    c.classList.remove('edit-canvas');
    box.appendChild(c);
    await frame();
    await frame();
    const hidden = c.getBoundingClientRect().height;
    // Read after the canvas has answered its new size, before the paint.
    const painted = await new Promise(r => {
      const watch = new ResizeObserver(() => {
        watch.disconnect();
        r(c.getBoundingClientRect().height);
      });
      box.style.display = '';
      watch.observe(box);
    });
    await frame();
    await frame();
    const b = c.getBoundingClientRect();
    const nodes = [...c.querySelectorAll('[data-drawsmith-kind="node"]')].filter(n => {
      const r = n.getBoundingClientRect();
      return r.width > 0 && r.top < b.bottom && r.bottom > b.top;
    }).length;
    c.style.height = '300px';
    await frame();
    const later = c.getBoundingClientRect().height;
    return { hidden, painted, nodes, later };
  })()`);
  check(
    'a canvas with no height waits unseen while hidden, then is 480 pixels tall from its first paint',
    bare.hidden === 0 && bare.painted === 480 && bare.nodes > 5,
    `hidden ${bare.hidden}, shown ${bare.painted}, ${bare.nodes} nodes in view`
  );
  check(
    'and a height its host gives later wins',
    bare.later === 300,
    String(bare.later)
  );
}

if (import.meta.main) await runAlone(run);
