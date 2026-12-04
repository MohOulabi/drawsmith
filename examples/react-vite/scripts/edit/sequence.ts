// A sequence diagram edited by hand: a message drawn between two
// lifelines at a place in time, a message's end moved, a message moved in
// time, a lifeline moved sideways, and the arrow keys for the last two,
// in a whole sequence document and in a sequence region beside a box. Then
// a fragment: its tab, condition and section words select it, a double
// click on them adds nothing, and it goes with its only message.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/sequence.ts                  (from examples/react-vite)
//   bun scripts/edit/sequence.ts --engine webkit

import type { DiagramDoc, Geometry, Point } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

const SEQ: DiagramDoc = {
  version: 1,
  kind: 'sequence',
  nodes: [
    { id: 'a', label: 'Web app', shape: 'lifeline' },
    { id: 'b', label: 'Orders', shape: 'lifeline' },
    { id: 'c', label: 'Payments', shape: 'lifeline' },
    {
      id: 'bar',
      shape: 'rect',
      lifeline: 'b',
      messageRange: { from: 0, to: 2 },
    },
  ],
  edges: [
    { id: 'm0', from: 'a', to: 'b', variant: 'message', label: 'order' },
    { id: 'm1', from: 'b', to: 'c', variant: 'message', label: 'charge' },
    { id: 'm2', from: 'b', to: 'a', variant: 'message', label: 'placed' },
  ],
};

const CANVAS: DiagramDoc = {
  version: 1,
  groups: [{ id: 'seq', frame: false, layout: { name: 'sequence' } }],
  nodes: [
    { id: 'box', label: 'Box', x: -360, y: 0, w: 120, h: 60 },
    ...SEQ.nodes.map(n => ({ ...n, group: 'seq' })),
  ],
  edges: SEQ.edges,
};

/* A loop with a condition round one message, and an alt with a section
   round the next two. */
const PARTS: DiagramDoc = {
  version: 1,
  kind: 'sequence',
  nodes: [
    { id: 'a', label: 'Web app', shape: 'lifeline' },
    { id: 'b', label: 'Orders', shape: 'lifeline' },
    {
      id: 'loop',
      shape: 'fragment',
      label: 'loop',
      guard: 'every second',
      messageRange: { from: 1, to: 1 },
    },
    {
      id: 'alt',
      shape: 'fragment',
      label: 'alt',
      guard: 'in stock',
      messageRange: { from: 2, to: 3 },
      branches: [{ at: 3, label: 'else sold out' }],
    },
  ],
  edges: [
    { id: 'm0', from: 'a', to: 'b', variant: 'message', label: 'order' },
    { id: 'm1', from: 'a', to: 'b', variant: 'message', label: 'poll' },
    { id: 'm2', from: 'b', to: 'a', variant: 'message', label: 'placed' },
    { id: 'm3', from: 'b', to: 'a', variant: 'message', label: 'refused' },
  ],
};

/** Draws, moves and reorders messages and lifelines with the pointer and
 *  the keys. */
export async function run(page: EditPage): Promise<void> {
  const {
    errors,
    evaluate,
    settle,
    need,
    shot,
    ED,
    STORE,
    doc,
    geometry,
    toScreen,
    drag,
    key,
    check,
  } = page;

  const read = async () => JSON.parse(await doc()) as DiagramDoc;
  const messages = async () =>
    (await read()).edges.filter(e => e.variant === 'message').map(e => e.id);
  const lifelines = async () =>
    (await read()).nodes.filter(n => n.shape === 'lifeline').map(n => n.id);
  const stem = (g: Geometry, id: string): number => {
    const b = g.nodes.find(n => n.id === id);
    return b ? b.x + b.w / 2 : Number.NaN;
  };
  const lineY = (g: Geometry, id: string): number =>
    g.edges.find(e => e.id === id)?.points[0]?.y ?? Number.NaN;
  const said = () => evaluate<string>(`${ED()}.getAnnouncement()`);
  const load = async (d: DiagramDoc) => {
    await evaluate(`${STORE()}.load(${JSON.stringify(d)})`);
    await need(
      `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry()?.edges.length >= 3`
    );
    await evaluate(`${ED()}.viewport.set({ x: 420, y: 60, zoom: 1 })`);
    await settle();
  };
  const undo = async () => {
    await evaluate(`${STORE()}.undo()`);
    await settle();
  };

  for (const [name, d] of [
    ['a sequence document', SEQ],
    ['a sequence region beside a box', CANVAS],
  ] as const) {
    console.log(`\nediting ${name} by hand`);
    const errorsBefore = errors.length;
    await load(d);
    const tag = d === SEQ ? 'doc' : 'region';

    // A drag from one stem to another adds a message where it is let go.
    let g = await geometry();
    const y = (lineY(g, 'm0') + lineY(g, 'm1')) / 2;
    const from = await toScreen({ x: stem(g, 'a'), y });
    const to = await toScreen({ x: stem(g, 'c'), y });
    await drag(from, to, 12, {
      each: async step => {
        if (step === 8) await shot(`sequence-${tag}-1-drawing`);
      },
    });
    await need(`${ED()}.getGeometry()?.edges.filter(e => e.id).length >= 4`);
    const order = await messages();
    const added = order[1] ?? '';
    const made = (await read()).edges.find(e => e.id === added);
    check(
      'a drag from a stem to another lifeline adds a message at the place in time it is let go',
      order.length === 4 && made?.from === 'a' && made?.to === 'c',
      JSON.stringify(order)
    );
    check(
      'the step is said in words',
      (await said()) === 'Added a message from Web app to Payments',
      await said()
    );
    await shot(`sequence-${tag}-2-drawn`);
    await undo();
    check(
      'one undo takes the message away',
      JSON.stringify(await messages()) === JSON.stringify(['m0', 'm1', 'm2'])
    );

    // The selected message's end handles, and one moved to another lifeline.
    await evaluate(`${STORE()}.select(['m0'])`);
    await settle();
    const ends = await evaluate<{ end: string; x: number; y: number }[]>(
      `${ED()}.getOverlay().connect?.ends ?? []`
    );
    check(
      'a selected message shows a handle at each end',
      ends.length === 2,
      JSON.stringify(ends)
    );
    await shot(`sequence-${tag}-3-ends`);
    const end = ends.find(e => e.end === 'to');
    if (end) {
      g = await geometry();
      await drag(
        await toScreen(end),
        await toScreen({ x: stem(g, 'c'), y: end.y }),
        10
      );
      check(
        "dragging a message's end onto another lifeline moves it there",
        (await read()).edges.find(e => e.id === 'm0')?.to === 'c'
      );
      await undo();
    }

    // A drag on a message's line moves it in time.
    g = await geometry();
    const mx = (stem(g, 'a') + stem(g, 'b')) / 2;
    await drag(
      await toScreen({ x: mx, y: lineY(g, 'm2') }),
      await toScreen({ x: mx, y: lineY(g, 'm0') - 10 }),
      12
    );
    check(
      'a message dragged up takes the place it is let go at',
      JSON.stringify(await messages()) === JSON.stringify(['m2', 'm0', 'm1']),
      JSON.stringify(await messages())
    );
    await shot(`sequence-${tag}-4-moved-in-time`);
    await undo();

    // A header dragged sideways moves the lifeline.
    g = await geometry();
    const c = g.nodes.find(n => n.id === 'c');
    const a = g.nodes.find(n => n.id === 'a');
    if (c && a) {
      const at: Point = { x: c.x + c.w / 2, y: c.y + c.h / 2 };
      await drag(
        await toScreen(at),
        await toScreen({ x: a.x - 40, y: at.y }),
        12
      );
    }
    check(
      'a header dragged to the left of the first lifeline takes its place',
      JSON.stringify(await lifelines()) === JSON.stringify(['c', 'a', 'b']),
      JSON.stringify(await lifelines())
    );
    await shot(`sequence-${tag}-5-lifeline-moved`);
    await undo();

    // The arrow keys.
    await evaluate(`${STORE()}.select(['m2'])`);
    await evaluate(
      "document.querySelector('.edit-canvas svg').focus({ preventScroll: true })"
    );
    await key('ArrowUp', 'ArrowUp', 38);
    check(
      'Up moves the selected message a place earlier',
      JSON.stringify(await messages()) === JSON.stringify(['m0', 'm2', 'm1']),
      JSON.stringify(await messages())
    );
    await evaluate(`${STORE()}.select(['a'])`);
    await key('ArrowRight', 'ArrowRight', 39);
    check(
      'Right moves the selected lifeline a place along',
      JSON.stringify(await lifelines()) === JSON.stringify(['b', 'a', 'c']),
      JSON.stringify(await lifelines())
    );

    check(
      `nothing was logged while editing ${name}`,
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 3).join(' | ')
    );
  }

  console.log('\na fragment by its words');
  {
    const errorsBefore = errors.length;
    await load(PARTS);
    const { mouse } = page;
    const dbl = async (at: Point) => {
      await mouse('mouseMoved', at);
      for (const clickCount of [1, 2])
        for (const type of ['mousePressed', 'mouseReleased'] as const)
          await mouse(type, at, 0, false, { clickCount });
      await settle();
    };
    // The middle of each word the fragment draws, on the page.
    const words = (id: string) =>
      evaluate<{ text: string; x: number; y: number }[]>(
        `[...document.querySelectorAll('.edit-canvas svg [data-drawsmith-kind="node"][data-drawsmith-id=${JSON.stringify(id)}] text')].map(t => { const r = t.getBoundingClientRect(); return { text: t.textContent, x: r.x + r.width / 2, y: r.y + r.height / 2 }; })`
      );
    const selection = () =>
      evaluate<string[]>(`[...${STORE()}.getState().selection]`);
    const found = await words('alt');
    check(
      'the alt draws its tab, its condition and its section words',
      found.length === 3,
      JSON.stringify(found)
    );
    for (const w of found) {
      await evaluate(`${STORE()}.select([])`);
      await page.click(w);
      check(
        `a click on the words ${w.text} selects the fragment`,
        JSON.stringify(await selection()) === '["alt"]',
        JSON.stringify(await selection())
      );
    }
    const tab = found[0];
    if (tab) {
      const nodes = (await read()).nodes.length;
      await dbl(tab);
      const field = await evaluate<boolean>(
        "!!document.querySelector('.drawsmith-text-field')"
      );
      await key('Escape', 'Escape', 27);
      check(
        'a double click on the tab adds no lifeline and edits the fragment',
        (await read()).nodes.length === nodes &&
          field &&
          JSON.stringify(await selection()) === '["alt"]',
        JSON.stringify({ nodes, field, selection: await selection() })
      );
    }
    await shot('sequence-fragment-words');

    // The loop holds poll alone: deleting poll takes the loop with it.
    await evaluate(`${STORE()}.select(['m1'])`);
    await evaluate(
      "document.querySelector('.edit-canvas svg').focus({ preventScroll: true })"
    );
    await key('Delete', 'Delete', 46);
    const after = await read();
    check(
      'deleting the only message of a loop takes the loop, and the alt stays on its messages',
      !after.nodes.some(n => n.id === 'loop') &&
        JSON.stringify(after.nodes.find(n => n.id === 'alt')?.messageRange) ===
          '{"from":1,"to":2}',
      JSON.stringify(after.nodes.map(n => [n.id, n.messageRange]))
    );
    await undo();
    check(
      'one undo brings the message and the loop back',
      (await read()).nodes.some(n => n.id === 'loop') &&
        (await messages()).length === 4
    );
    check(
      'nothing was logged while editing a fragment',
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 3).join(' | ')
    );
  }
}

if (import.meta.main) await runAlone(run);
