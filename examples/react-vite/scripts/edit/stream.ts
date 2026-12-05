// A flowchart that arrives as text while a person edits it: the replay
// page plays a recorded answer into the editor a little at a time, and a
// person drags, renames and deletes boxes meanwhile. Their edits stay, Undo
// and Redo take back and give back only their own steps, what the text
// takes back goes away, and Stop ends the writing where it is. Then the
// motion: what arrives fades in, boxes that make room glide and none
// jumps, the end lays the boxes nobody touched out once more (or keeps
// them where they grew), Show brings the writing into view, and under
// reduced motion nothing fades or glides. Then a second answer adds to
// the canvas under `extend`. Last, a mind map and a sequence diagram are
// written, each one region from the first piece, and a second answer adds
// to each. Then a class diagram whose rows arrive in the middle of its
// boxes while a person holds a row selected, and a board whose card a
// person deletes and Undo puts back after the card it followed.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/stream.ts                (from examples/react-vite)

import { CTRL, SHIFT } from '@drawsmith/checks/browser';
import type { DiagramDoc, Point } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

/** The writing's state as the page reports it. */
interface Writing {
  status: string;
  streaming: boolean;
  ended?: string;
  added: { nodes: number; edges: number };
}

/** A flowchart written in while a person edits it. */
export async function run(page: EditPage): Promise<void> {
  const {
    browser,
    errors,
    evaluate,
    settle,
    need,
    shot,
    STORE,
    ED,
    ORIGIN,
    centerOf,
    click,
    drag,
    key,
    check,
  } = page;

  console.log('\na flowchart written while a person edits');
  // Two characters every 120 ms: the answer takes about forty seconds, so
  // every edit below happens while the text still arrives.
  await browser.goto(`${ORIGIN}/stream.html?speed=slow&chunk=2`);
  await need('!!window.editPage?.canvases[0]?.getSession()');
  await evaluate('document.fonts.ready.then(() => true)');
  const errorsBefore = errors.length;
  const MOD = (await evaluate<boolean>(
    '/Mac|iPhone|iPad/.test(navigator.platform)'
  ))
    ? 4
    : CTRL;

  const docNow = async () => JSON.parse(await page.doc()) as DiagramDoc;
  const writing = () =>
    evaluate<Writing>('JSON.parse(JSON.stringify(window.streamPage.state()))');
  const steps = () =>
    evaluate<(string | null)[]>(
      `${STORE()}.getState().history.undo.map(s => s.name.command ?? null)`
    );
  const drawn = (id: string) =>
    `!!${ED()}.getGeometry()?.nodes.some(n => n.id === '${id}')`;
  const node = async (id: string) =>
    (await docNow()).nodes.find(n => n.id === id);
  const press = (which: string) =>
    evaluate(`document.querySelector('[data-stream=${which}]').click()`);
  const undo = () => key('z', 'KeyZ', 90, MOD);
  const redo = () => key('z', 'KeyZ', 90, MOD | SHIFT);

  await press('play');
  await need(drawn('Reserve'), 15_000);
  check(
    'Play starts a writing that grows the diagram as one step',
    (await writing()).streaming &&
      (await steps()).join() === 'stream' &&
      (await docNow()).nodes.length >= 3
  );

  // Pause holds the text where it is; Play goes on from there.
  await press('pause');
  await settle();
  const pausedAt = (await docNow()).nodes.length;
  await Bun.sleep(700);
  check(
    'Pause holds the writing where it is',
    (await docNow()).nodes.length === pausedAt && (await writing()).streaming
  );

  // Text written again without a line it had: what that line wrote and
  // nobody touched is taken back.
  const said = await evaluate<string>('window.streamPage.source()');
  const whole = said.slice(0, said.lastIndexOf('\n') + 1);
  await evaluate(
    `window.streamPage.setSource(${JSON.stringify(`${whole}  Check --> Extra[Extra step]\n`)})`
  );
  await need(drawn('Extra'), 15_000);
  await evaluate(`window.streamPage.setSource(${JSON.stringify(whole)})`);
  await need(`!${drawn('Extra')}`, 15_000);
  const takenBack = await docNow();
  check(
    'a box and a line the text takes back go away',
    !takenBack.nodes.some(n => n.id === 'Extra') &&
      !takenBack.edges.some(e => e.to === 'Extra') &&
      takenBack.nodes.length === pausedAt &&
      (await writing()).streaming,
    takenBack.nodes.map(n => n.id).join(' ')
  );
  await press('play');

  // A drag mid-way: the box stays where the person put it.
  const from = await centerOf('Start');
  await drag(from, { x: from.x + 240, y: from.y + 30 }, 10);
  const moved = await node('Start');
  const placed = { x: moved?.x, y: moved?.y };
  await need(drawn('Pay'), 15_000);
  const afterDrag = await node('Start');
  check(
    'a box dragged while text arrives stays where it was put',
    afterDrag?.x === placed.x &&
      afterDrag?.y === placed.y &&
      (await writing()).streaming,
    `${JSON.stringify(placed)} then ${afterDrag?.x},${afterDrag?.y}`
  );

  // A rename: the person's words stay as more text arrives.
  await click(await centerOf('Reserve'));
  await key('Enter', 'Enter', 13, 0, { text: '\r' });
  await need(`${ED()}.getOverlay().field?.id === 'Reserve'`);
  await key('a', 'KeyA', 65, MOD);
  await browser.insertText('Hold the items');
  await key('Enter', 'Enter', 13, 0, { text: '\r' });
  await need(
    `${STORE()}.getState().doc.nodes.some(n => n.id === 'Reserve' && n.label === 'Hold the items')`
  );

  // A delete: the box and its lines do not come back as text arrives.
  await need(drawn('Backorder'), 15_000);
  await click(await centerOf('Backorder'));
  await key('Delete', 'Delete', 46);
  await need(`!${drawn('Backorder')}`);
  await need(drawn('Paid'), 20_000);
  const later = await docNow();
  check(
    'a renamed box keeps its name and a deleted one stays away while text arrives',
    later.nodes.find(n => n.id === 'Reserve')?.label === 'Hold the items' &&
      !later.nodes.some(n => n.id === 'Backorder') &&
      !later.edges.some(e => e.from === 'Backorder' || e.to === 'Backorder') &&
      (await writing()).streaming,
    later.nodes.map(n => `${n.id}:${n.label}`).join(' ')
  );
  const names = await steps();
  check(
    'the person’s three steps lie above the writing’s',
    names.length === 4 && names.at(-1) === 'stream',
    JSON.stringify(names)
  );

  // Undo takes back only the person's steps, newest first; Redo gives
  // them back. The writing goes on meanwhile.
  // A click on empty canvas, near its lower right corner, keeps the
  // keyboard on the canvas.
  const corner = await evaluate<Point>(
    "(() => { const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); return { x: r.right - 30, y: r.bottom - 30 }; })()"
  );
  await click(corner);
  await undo();
  await need(drawn('Backorder'));
  await undo();
  await need(
    `${STORE()}.getState().doc.nodes.some(n => n.id === 'Reserve' && n.label === 'Reserve items')`
  );
  await undo();
  const undone = await docNow();
  const start = undone.nodes.find(n => n.id === 'Start');
  check(
    'Undo takes back the delete, the rename and the drag, and nothing of the writing',
    undone.nodes.some(n => n.id === 'Backorder') &&
      undone.edges.some(e => e.to === 'Backorder') &&
      (start?.x !== placed.x || start?.y !== placed.y) &&
      (await steps()).join() === 'stream' &&
      undone.nodes.some(n => n.id === 'Paid'),
    JSON.stringify(start)
  );
  await redo();
  await redo();
  await redo();
  await settle();
  const redone = await docNow();
  check(
    'Redo gives the three back',
    redone.nodes.find(n => n.id === 'Start')?.x === placed.x &&
      redone.nodes.find(n => n.id === 'Reserve')?.label === 'Hold the items' &&
      !redone.nodes.some(n => n.id === 'Backorder') &&
      (await steps()).length === 4,
    JSON.stringify(await steps())
  );
  await shot('stream-edited');

  // Stop ends the writing where it is: nothing more arrives.
  const before = await writing();
  await press('stop');
  await need('window.streamPage.state().ended === "stopped"');
  const stoppedAt = (await docNow()).nodes.length;
  await Bun.sleep(700);
  const end = await docNow();
  check(
    'Stop ends the writing mid-way, and nothing more arrives',
    before.streaming &&
      !end.nodes.some(n => n.id === 'Done') &&
      end.nodes.length === stoppedAt &&
      !(await evaluate<boolean>(`${STORE()}.getState().streaming`)),
    `${stoppedAt} nodes, ${end.nodes.length} later`
  );
  const kept = await steps();
  check(
    'what was written stays as one step beneath the person’s',
    kept.length === 4 && kept.at(-1) === 'stream',
    JSON.stringify(kept)
  );
  check(
    'no page errors while text arrived',
    errors.length === errorsBefore,
    errors.slice(errorsBefore).join(' | ')
  );

  await calm(page);
  await json(page);
  await more(page);
  await kinds(page);
  await rows(page);
}

/** A mind map and a sequence diagram written into the editor: each is one
 *  region from the first piece to the end, in one step, and Add to it
 *  adds to that region only what the second answer has more. */
async function kinds(page: EditPage): Promise<void> {
  const { browser, errors, evaluate, need, shot, STORE, ORIGIN, check } = page;
  const read = () =>
    evaluate<DiagramDoc>(
      `JSON.parse(JSON.stringify(${STORE()}.getState().doc))`
    );
  /** Whether every node lies in the one region, and its id. */
  const regioned = (doc: DiagramDoc) => {
    const groups = doc.groups ?? [];
    const id = groups[0]?.id;
    return (
      groups.length === 1 &&
      doc.nodes.length > 0 &&
      doc.nodes.every(n => n.group === id)
    );
  };
  const said = () =>
    evaluate<{ status: string; codes: string[]; nodes: number }>(
      `(() => { const s = window.streamPage.state(); return { status: s.status, codes: s.warnings.map(w => w.code), nodes: s.added.nodes }; })()`
    );
  const steps = () =>
    evaluate<string>(
      `${STORE()}.getState().history.undo.map(s => s.name.command ?? '').join()`
    );

  for (const [answer, nodes, edges, more] of [
    ['mindmap', 18, 17, 'Help desk'],
    ['sequence', 6, 9, 'Here is your receipt'],
  ] as const) {
    console.log(
      `\na ${answer === 'mindmap' ? 'mind map' : 'sequence diagram'} written while you watch`
    );
    await browser.goto(
      `${ORIGIN}/stream.html?answer=${answer}&speed=normal&chunk=6`
    );
    await need('!!window.editPage?.canvases[0]?.getSession()');
    await evaluate('document.fonts.ready.then(() => true)');
    const errorsBefore = errors.length;
    await evaluate('document.querySelector("[data-stream=play]").click()');
    // Part way: what is there is one region already.
    await need(`${STORE()}.getState().doc.nodes.length >= 4`, 20_000);
    const mid = await read();
    await shot(`kinds-${answer}-mid`);
    await need('window.streamPage.state().ended === "complete"', 60_000);
    await Bun.sleep(700);
    const end = await read();
    await shot(`kinds-${answer}-end`);
    const first = await said();
    const history = await steps();
    check(
      `a ${answer} that arrives is one region from the first piece, in one step`,
      regioned(mid) &&
        regioned(end) &&
        mid.groups?.[0]?.id === end.groups?.[0]?.id &&
        end.nodes.length === nodes &&
        end.edges.length === edges &&
        first.status === 'ok' &&
        // The prose round the fence is said as usual, and nothing else.
        first.codes.every(c => c === 'text-outside-diagram') &&
        history === 'stream' &&
        errors.length === errorsBefore,
      `${JSON.stringify({ mid: mid.nodes.map(n => n.group), groups: end.groups?.map(g => g.id), nodes: end.nodes.length, edges: end.edges.length, first, history })} ${errors.slice(errorsBefore).join(' | ')}`
    );

    await need('!document.querySelector("[data-stream=add]").disabled');
    await evaluate('document.querySelector("[data-stream=add]").click()');
    await need(
      'window.streamPage.state().streaming && !window.streamPage.state().ended',
      10_000
    );
    await need('window.streamPage.state().ended === "complete"', 60_000);
    await Bun.sleep(700);
    await shot(`kinds-${answer}-more`);
    const after = await read();
    const second = await said();
    const added = after.nodes.filter(n => !end.nodes.some(m => m.id === n.id));
    const label =
      answer === 'mindmap'
        ? added.some(n => n.label === more)
        : after.edges.at(-1)?.label === more;
    check(
      `Add to it adds to the ${answer} only what the answer has more, in its region`,
      regioned(after) &&
        after.groups?.[0]?.id === end.groups?.[0]?.id &&
        added.length === (answer === 'mindmap' ? 2 : 0) &&
        after.edges.length === edges + (answer === 'mindmap' ? 2 : 1) &&
        label &&
        end.nodes.every(
          n => after.nodes.find(m => m.id === n.id)?.label === n.label
        ) &&
        second.status === 'ok' &&
        second.codes.every(c => c === 'text-outside-diagram') &&
        errors.length === errorsBefore,
      `${JSON.stringify({ added: added.map(n => n.label), edges: after.edges.length, second })} ${errors.slice(errorsBefore).join(' | ')}`
    );
  }
}

/** A class diagram and a board written into the editor. In the class
 *  diagram a person holds a row of a box selected while rows arrive for
 *  that box: it waits, and takes them once let go. On the board a person
 *  deletes a card while the text goes on, and Undo puts it back after the
 *  card it followed. */
async function rows(page: EditPage): Promise<void> {
  const { browser, errors, evaluate, need, shot, STORE, ORIGIN, check } = page;
  const read = () =>
    evaluate<DiagramDoc>(
      `JSON.parse(JSON.stringify(${STORE()}.getState().doc))`
    );
  const rowsOf = (doc: DiagramDoc, id: string) =>
    JSON.stringify(doc.nodes.find(n => n.id === id)?.compartments ?? null);

  console.log('\na class diagram written while a row is selected');
  await browser.goto(`${ORIGIN}/stream.html?answer=class&speed=normal&chunk=6`);
  await need('!!window.editPage?.canvases[0]?.getSession()');
  await evaluate('document.fonts.ready.then(() => true)');
  let errorsBefore = errors.length;
  await evaluate('document.querySelector("[data-stream=play]").click()');
  // Once the boxes are in, a person selects the second row of Order.
  await need(
    `${STORE()}.getState().doc.nodes.some(n => n.id === 'Product')`,
    30_000
  );
  await evaluate(
    `${STORE()}.select(['Order'], { row: { id: 'Order', compartment: 0, row: 1 } })`
  );
  const held = await read();
  await shot('rows-class-mid');
  await need('window.streamPage.state().ended === "complete"', 60_000);
  await Bun.sleep(500);
  const whileHeld = await read();
  const row = await evaluate<string>(
    `JSON.stringify(${STORE()}.getState().row)`
  );
  // Let go: the rows that waited land.
  await evaluate(`${STORE()}.select([])`);
  await need(
    `${STORE()}.getState().doc.nodes.find(n => n.id === 'Order')?.compartments?.[0]?.length === 3`,
    10_000
  );
  await Bun.sleep(700);
  const end = await read();
  await shot('rows-class-end');
  check(
    'a box with a selected row waits while rows arrive for it, and takes them once let go',
    rowsOf(held, 'Order') === rowsOf(whileHeld, 'Order') &&
      row === '{"id":"Order","compartment":0,"row":1}' &&
      rowsOf(end, 'Order') ===
        JSON.stringify([
          ['+id: string', '+total: number', '+status: string'],
          ['+pay()', '+cancel()', '+ship()'],
        ]) &&
      rowsOf(end, 'Customer') ===
        JSON.stringify([
          ['+name: string', '+email: string', '+address: string'],
          ['+placeOrder()'],
        ]) &&
      end.nodes.length === 4 &&
      end.edges.length === 3 &&
      errors.length === errorsBefore,
    `${rowsOf(whileHeld, 'Order')} ${row} ${rowsOf(end, 'Order')} ${errors.slice(errorsBefore).join(' | ')}`
  );

  console.log('\na board written while a person deletes a card');
  await browser.goto(`${ORIGIN}/stream.html?answer=board&speed=normal&chunk=6`);
  await need('!!window.editPage?.canvases[0]?.getSession()');
  await evaluate('document.fonts.ready.then(() => true)');
  errorsBefore = errors.length;
  await evaluate('document.querySelector("[data-stream=play]").click()');
  await need(
    `${STORE()}.getState().doc.nodes.some(n => n.id === 'd1')`,
    30_000
  );
  // The second card of To do goes while the rest still arrives.
  await evaluate(
    `${STORE()}.apply([{ op: 'remove', id: 't2' }], { source: 'user' })`
  );
  await shot('rows-board-mid');
  await need('window.streamPage.state().ended === "complete"', 60_000);
  await Bun.sleep(700);
  const ended = await read();
  await evaluate(`${STORE()}.undo()`);
  await Bun.sleep(700);
  const back = await read();
  await shot('rows-board-end');
  const cards = (doc: DiagramDoc) => doc.nodes.map(n => n.id).join(' ');
  check(
    'a board arrives as stacks, a deleted card stays deleted, and Undo puts it back after the card it followed',
    !ended.nodes.some(n => n.id === 't2') &&
      cards(back) === 't1 t2 t3 d1 d2 r1 x1 x2' &&
      back.nodes.find(n => n.id === 't2')?.group === 'todo' &&
      (back.groups ?? []).length === 5 &&
      errors.length === errorsBefore,
    `${cards(ended)} | ${cards(back)} ${errors.slice(errorsBefore).join(' | ')}`
  );
}

/** A second answer under `extend`: once the first writing ends, Add to it
 *  sends the canvas as Mermaid and replays an answer that repeats it and
 *  adds four steps. Exactly those four boxes and their five lines are added,
 *  and nothing already there changes. */
async function more(page: EditPage): Promise<void> {
  const { browser, errors, evaluate, need, STORE, ORIGIN, check } = page;
  console.log('\na second answer that adds to the canvas');
  await browser.goto(`${ORIGIN}/stream.html?speed=fast&chunk=12`);
  await need('!!window.editPage?.canvases[0]?.getSession()');
  const errorsBefore = errors.length;
  await evaluate('document.querySelector("[data-stream=play]").click()');
  await need('window.streamPage.state().ended === "complete"', 30_000);
  const read = () =>
    evaluate<DiagramDoc>(
      `JSON.parse(JSON.stringify(${STORE()}.getState().doc))`
    );
  const before = await read();
  await need('!document.querySelector("[data-stream=add]").disabled');
  await evaluate('document.querySelector("[data-stream=add]").click()');
  await need(
    'window.streamPage.state().streaming && !window.streamPage.state().ended',
    10_000
  );
  await need('window.streamPage.state().ended === "complete"', 30_000);
  const after = await read();
  const was = new Map(before.nodes.map(n => [n.id, n.label]));
  const wasEdges = new Set(before.edges.map(e => e.id));
  const kept =
    before.nodes.every(
      n => after.nodes.find(m => m.id === n.id)?.label === n.label
    ) &&
    before.edges.every(e =>
      after.edges.some(f => f.id === e.id && f.from === e.from && f.to === e.to)
    );
  const newNodes = after.nodes.filter(n => !was.has(n.id));
  const newEdges = after.edges.filter(e => !wasEdges.has(e.id));
  const review = newNodes.find(n => n.label === 'Ask for a review')?.id;
  const thanks = newNodes.find(n => n.label === 'Say thank you')?.id;
  const state = await evaluate<{
    status: string;
    warnings: number;
    nodes: number;
    edges: number;
    said: string[];
  }>(
    `(() => { const s = window.streamPage.state(); return { status: s.status, warnings: s.warnings.length, nodes: s.added.nodes, edges: s.added.edges, said: s.warnings.map(w => w.code + ': ' + w.message) }; })()`
  );
  check(
    'Add to it adds exactly the new steps, joined to what was there',
    kept &&
      newNodes.length === 4 &&
      review !== undefined &&
      thanks !== undefined &&
      newEdges.length === 5 &&
      newEdges.some(e => e.from === 'Done' && e.to === review) &&
      newEdges.some(e => e.to === thanks) &&
      state.status === 'ok' &&
      // The prose round the fence is said as usual: no word from extend.
      !state.said.some(w => w.startsWith('extend-')) &&
      state.nodes === 4 &&
      state.edges === 5 &&
      errors.length === errorsBefore,
    `${JSON.stringify({ kept, newNodes: newNodes.map(n => n.id), newEdges: newEdges.map(e => [e.from, e.to]), state })} ${errors.slice(errorsBefore).join(' | ')}`
  );
}

/** The same flowchart written as a document in JSON: each box and line is
 *  written once it is whole, so the writing grows one piece at a time and
 *  ends with every box, in one step. */
async function json(page: EditPage): Promise<void> {
  const { browser, errors, evaluate, need, STORE, ORIGIN, check } = page;
  console.log('\na flowchart written as JSON');
  await browser.goto(`${ORIGIN}/stream.html?answer=json&speed=fast&chunk=8`);
  await need('!!window.editPage?.canvases[0]?.getSession()');
  const errorsBefore = errors.length;
  await evaluate('document.querySelector("[data-stream=play]").click()');
  await need('window.streamPage.state().ended === "complete"', 30_000);
  const end = await evaluate<{
    status: string;
    warnings: number;
    nodes: number;
    edges: number;
    steps: (string | null)[];
    counts: number[];
  }>(`(() => {
    const s = window.streamPage.state();
    const doc = ${STORE()}.getState().doc;
    return {
      status: s.status,
      warnings: s.warnings.length,
      nodes: doc.nodes.length,
      edges: doc.edges.length,
      steps: ${STORE()}.getState().history.undo.map(s => s.name.command ?? null),
      counts: [...new Set(window.streamPage.counts())],
    };
  })()`);
  check(
    'JSON text that arrives is written a box at a time, in one step',
    end.status === 'ok' &&
      end.warnings === 0 &&
      end.nodes === 12 &&
      end.edges === 13 &&
      end.steps.join() === 'stream' &&
      end.counts.length >= 6 &&
      errors.length === errorsBefore,
    `${JSON.stringify(end)} ${errors.slice(errorsBefore).join(' | ')}`
  );
}

/** Watches every node drawn on the canvas each frame: where it is in the
 *  canvas's units, the moves and fades running on it, and how far it went
 *  between two frames. Read back with `window.streamWatch()`. */
const WATCH = `(() => {
  const seen = new Map();
  let fades = 0, firstFaded = 0, firsts = 0, animations = 0, biggest = 0, worst = '';
  let on = true;
  const frame = () => {
    if (!on) return;
    const svg = document.querySelector('.edit-canvas svg');
    for (const el of svg ? svg.querySelectorAll('g[data-drawsmith-kind="node"]') : []) {
      const id = el.getAttribute('data-drawsmith-id');
      const layer = el.parentElement;
      const ctm = layer && layer.getScreenCTM && layer.getScreenCTM();
      if (!ctm) continue;
      const r = el.getBoundingClientRect();
      const p = new DOMPoint(r.x + r.width / 2, r.y + r.height / 2).matrixTransform(ctm.inverse());
      const was = seen.get(id);
      if (!was) {
        firsts++;
        if (Number(getComputedStyle(el).opacity) < 0.99) firstFaded++;
      } else {
        const d = Math.hypot(p.x - was.x, p.y - was.y);
        if (d > biggest) { biggest = d; worst = id; }
      }
      seen.set(id, p);
    }
    animations += document.getAnimations().length;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  window.streamWatch = () => ({ firsts, firstFaded, animations, biggest, worst, stop: (on = false) });
  return true;
})()`;

/** The motion of a writing, and its end. */
async function calm(page: EditPage): Promise<void> {
  const {
    browser,
    evaluate,
    need,
    settle,
    shotPair,
    STORE,
    ED,
    ORIGIN,
    click,
    check,
  } = page;
  console.log('\ncalm growth and the settle');
  interface Watched {
    firsts: number;
    firstFaded: number;
    animations: number;
    biggest: number;
    worst: string;
  }
  const watch = () =>
    evaluate<Watched>(
      '(() => { const w = window.streamWatch(); return { firsts: w.firsts, firstFaded: w.firstFaded, animations: w.animations, biggest: w.biggest, worst: w.worst }; })()'
    );
  const places = () =>
    evaluate<Record<string, [number, number]>>(
      `Object.fromEntries(${STORE()}.getState().doc.nodes.map(n => [n.id, [n.x, n.y]]))`
    );
  const overlapping = () =>
    evaluate<string[]>(
      `(() => { const g = ${ED()}.getGeometry()?.nodes ?? []; const out = []; for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) { const a = g[i], b = g[j]; if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) out.push(a.id + ' ' + b.id); } return out; })()`
    );
  const steps = () =>
    evaluate<(string | null)[]>(
      `${STORE()}.getState().history.undo.map(s => s.name.command ?? null)`
    );
  const press = (which: string) =>
    evaluate(`document.querySelector('[data-stream=${which}]').click()`);

  async function open(query: string): Promise<void> {
    await browser.goto(`${ORIGIN}/stream.html?${query}`);
    await need('!!window.editPage?.canvases[0]?.getSession()');
    await evaluate('document.fonts.ready.then(() => true)');
    await evaluate(WATCH);
  }

  // What arrives fades in, what makes room glides, and nothing jumps.
  await browser.emulateMedia({ reducedMotion: 'no-preference' });
  await open('speed=normal&chunk=6');
  await press('play');
  await need(
    `${ED()}.getGeometry()?.nodes.some(n => n.id === 'Retry')`,
    20_000
  );
  await press('pause');
  await settle();
  await shotPair('settle-midway');
  await press('play');
  await need('window.streamPage.state().ended === "complete"', 30_000);
  // The settle glides for a third of a second.
  await Bun.sleep(600);
  const grew = await watch();
  check(
    'what arrives fades in',
    grew.firsts >= 8 && grew.firstFaded >= grew.firsts - 2,
    `${grew.firstFaded} of ${grew.firsts} first seen fading`
  );
  check(
    'no box jumps while the diagram grows and settles',
    grew.biggest < 90,
    `largest step between two frames ${grew.biggest.toFixed(1)} units, by ${grew.worst}`
  );
  check(
    'the end lays out what grew in the writing’s one step, overlapping nothing',
    (await steps()).join() === 'stream' && (await overlapping()).length === 0,
    `${JSON.stringify(await steps())} ${(await overlapping()).join(', ')}`
  );
  await shotPair('settle-fresh');

  // With keep, nothing moves at the end.
  await open('speed=fast&chunk=40&settle=keep');
  await press('play');
  await need(`${ED()}.getGeometry()?.nodes.some(n => n.id === 'Done')`, 20_000);
  await need('window.streamPage.state().ended === "complete"', 20_000);
  const kept = await places();
  await Bun.sleep(600);
  check(
    'with keep, nothing moves once the text is complete',
    JSON.stringify(await places()) === JSON.stringify(kept)
  );
  await shotPair('settle-keep');

  // Show, on a writing that is still open.
  await open('speed=slow&chunk=6');
  await press('play');
  await need(`${ED()}.getGeometry()?.nodes.some(n => n.id === 'Check')`);
  // A press lets go of the fitted view, which otherwise follows the
  // writing; then the view is taken far away.
  await click(
    await evaluate<Point>(
      "(() => { const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); return { x: r.right - 30, y: r.bottom - 30 }; })()"
    )
  );
  await evaluate(`${ED()}.viewport.zoomTo(4)`);
  await evaluate(`${ED()}.viewport.panBy(3000, 3000)`);
  await settle();
  const middle = (b: string) =>
    `(() => { const b = window.streamPage.state().bounds; const v = ${ED()}.viewport.visibleRect(); const x = b.x + b.w / 2, y = b.y + b.h / 2; return ${b}(x > v.x && x < v.x + v.w && y > v.y && y < v.y + v.h); })()`;
  const away = await evaluate<boolean>(middle('!'));
  await press('show');
  await settle();
  const shown = await evaluate<boolean>(middle(''));
  check(
    'Show brings what is being written into view',
    away && shown,
    `out of view after a pan: ${away}, in view after Show: ${shown}`
  );
  await press('stop');

  // Under reduced motion nothing fades and nothing glides.
  await browser.emulateMedia({ reducedMotion: 'reduce' });
  await open('speed=fast&chunk=20');
  await press('play');
  await need('window.streamPage.state().ended === "complete"', 30_000);
  await Bun.sleep(600);
  const still = await watch();
  check(
    'under reduced motion nothing fades or glides',
    still.animations === 0 && still.firstFaded === 0,
    `${still.animations} animations, ${still.firstFaded} fading`
  );
  await browser.emulateMedia({ reducedMotion: null });
}

if (import.meta.main) await runAlone(run);
