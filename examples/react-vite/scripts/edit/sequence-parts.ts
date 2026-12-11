// The parts of a sequence diagram pinned to a lifeline, edited by hand:
// an activation bar's end dragged from message to message, live and as
// one undo step, the bar dragged along its lifeline and onto another, a
// bar stepped by the arrow keys and added by the button beside a
// lifeline, a note dragged over a lifeline and beside another with the
// status line saying where it is, a note sized by its squares and moved
// by the keys, and a bar moved under a finger; then a fragment's bottom
// edge dragged past a message, live and as one undo step, its top edge
// stopped at the bottom one, the fragment slid over other messages by
// its tab, a section's rule dragged and stepped from its grip, a
// fragment stepped by the keys, an edge moved under a finger, and a
// fragment drawn round the messages selected; each in a whole sequence
// document and in a sequence region beside a box.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/sequence-parts.ts             (from examples/react-vite)
//   bun scripts/edit/sequence-parts.ts --engine webkit

import { ALT, type Finger, SHIFT } from '@drawsmith/checks/browser';
import { pageTouch } from '@drawsmith/checks/events';
import type { DiagramDoc, Geometry, Point } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

const SEQ: DiagramDoc = {
  version: 1,
  kind: 'sequence',
  nodes: [
    { id: 'a', label: 'Shop', shape: 'lifeline' },
    { id: 'b', label: 'Store', shape: 'lifeline' },
    { id: 'c', label: 'Courier', shape: 'lifeline' },
    {
      id: 'bar',
      label: '',
      shape: 'rect',
      lifeline: 'b',
      messageRange: { from: 0, to: 1 },
    },
    {
      id: 'note',
      label: 'Check the stock',
      shape: 'note',
      lifeline: 'c',
      noteSide: 'right',
      messageRange: { from: 1, to: 2 },
    },
  ],
  edges: [
    { id: 'm0', from: 'a', to: 'b', variant: 'message', label: 'Order' },
    { id: 'm1', from: 'b', to: 'c', variant: 'message', label: 'Poll' },
    { id: 'm2', from: 'c', to: 'b', variant: 'message', label: 'Answer' },
    { id: 'm3', from: 'b', to: 'a', variant: 'message', label: 'Ship' },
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

const FRAG: DiagramDoc = {
  version: 1,
  kind: 'sequence',
  nodes: [
    { id: 'a', label: 'Shop', shape: 'lifeline' },
    { id: 'b', label: 'Store', shape: 'lifeline' },
    {
      id: 'frag',
      label: 'alt',
      guard: 'in stock',
      shape: 'fragment',
      messageRange: { from: 1, to: 3 },
      branches: [{ at: 3, label: 'else' }],
    },
    {
      id: 'held',
      label: 'Held',
      shape: 'note',
      lifeline: 'a',
      noteSide: 'left',
      messageRange: { from: 3, to: 4 },
    },
  ],
  edges: [
    { id: 'm0', from: 'a', to: 'b', variant: 'message', label: 'Order' },
    { id: 'm1', from: 'b', to: 'a', variant: 'message', label: 'Reserve' },
    { id: 'm2', from: 'a', to: 'b', variant: 'message', label: 'Pay' },
    { id: 'm3', from: 'b', to: 'a', variant: 'message', label: 'Sorry' },
    { id: 'm4', from: 'a', to: 'b', variant: 'message', label: 'Bye' },
  ],
};

const FRAG_CANVAS: DiagramDoc = {
  version: 1,
  groups: [{ id: 'seq', frame: false, layout: { name: 'sequence' } }],
  nodes: [
    { id: 'box', label: 'Box', x: -360, y: 0, w: 120, h: 60 },
    ...FRAG.nodes.map(n => ({ ...n, group: 'seq' })),
  ],
  edges: FRAG.edges,
};

/** Moves bars, notes and fragments with the pointer, the keys and a finger. */
export async function run(page: EditPage): Promise<void> {
  const {
    browser,
    errors,
    evaluate,
    settle,
    need,
    shot,
    ED,
    STORE,
    doc,
    state,
    geometry,
    toScreen,
    click,
    drag,
    key,
    EXACT,
    check,
  } = page;

  const read = async () => JSON.parse(await doc()) as DiagramDoc;
  const node = async (id: string) =>
    (await read()).nodes.find(n => n.id === id);
  const range = async (id: string) => {
    const r = (await node(id))?.messageRange;
    return `${r?.from}-${r?.to}`;
  };
  const box = (g: Geometry, id: string) => {
    const b = g.nodes.find(n => n.id === id);
    if (!b) throw new Error(`${id} is not drawn`);
    return b;
  };
  const mid = (g: Geometry, id: string): Point => {
    const b = box(g, id);
    return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  };
  const stem = (g: Geometry, id: string): number => mid(g, id).x;
  const lineY = (g: Geometry, id: string): number =>
    g.edges.find(e => e.id === id)?.points[0]?.y ?? Number.NaN;
  const said = () => evaluate<string>(`${ED()}.getAnnouncement()`);
  const steps = () =>
    evaluate<number>(`${STORE()}.getState().history.undo.length`);
  const select = async (ids: string[]) => {
    await evaluate(`${STORE()}.select(${JSON.stringify(ids)})`);
    await settle();
  };
  const load = async (d: DiagramDoc) => {
    await evaluate(`${STORE()}.setPolicy({})`);
    await evaluate(`${STORE()}.load(${JSON.stringify(d)})`);
    await need(
      `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry()?.edges.length >= 4`
    );
    await evaluate(`${ED()}.viewport.set({ x: 420, y: 60, zoom: 1 })`);
    await settle();
  };
  /** Waits until the top of `id` is drawn at `y`. */
  const drawnAt = (id: string, y: number) =>
    need(
      `Math.abs((${ED()}.getGeometry()?.nodes.find(n => n.id === '${id}')?.y ?? -1e9) - ${y}) <= 1`
    );
  /** Waits until `id` is drawn `h` tall. */
  const drawnTall = (id: string, h: number) =>
    need(
      `Math.abs((${ED()}.getGeometry()?.nodes.find(n => n.id === '${id}')?.h ?? -1e9) - ${h}) <= 1`
    );
  const undo = async () => {
    await evaluate(`${STORE()}.undo()`);
    await settle();
  };

  let touchId = 0;
  const touch = async (kind: 'start' | 'move' | 'end', points: Point[]) => {
    const fingers: Finger[] = points.map((p, i) => ({
      x: p.x,
      y: p.y,
      id: touchId + i,
    }));
    if (browser.touch) await browser.touch(kind, fingers);
    else await evaluate(pageTouch(kind, fingers));
  };
  const fingerDrag = async (from: Point, to: Point, n = 12) => {
    touchId += 2;
    await touch('start', [from]);
    for (let i = 1; i <= n; i++) {
      await touch('move', [
        {
          x: from.x + ((to.x - from.x) * i) / n,
          y: from.y + ((to.y - from.y) * i) / n,
        },
      ]);
      await Bun.sleep(16);
    }
    await touch('end', []);
    await settle();
  };
  const tap = async (at: Point) => {
    touchId += 2;
    await touch('start', [at]);
    await touch('end', []);
    await settle();
  };

  for (const [name, d] of [
    ['a sequence document', SEQ],
    ['a sequence region beside a box', CANVAS],
  ] as const) {
    console.log(`\nbars and notes by hand in ${name}`);
    const errorsBefore = errors.length;
    const tag = d === SEQ ? 'doc' : 'region';
    await load(d);

    // A bar's bottom end dragged to the last message: live, one step.
    let g = await geometry();
    const bar0 = box(g, 'bar');
    await click(await toScreen(mid(g, 'bar')));
    const handles = await evaluate<{ handle: string; x: number; y: number }[]>(
      `${ED()}.getOverlay().handles ?? []`
    );
    check(
      'a selected bar shows a square at each end',
      handles.map(h => h.handle).join(' ') === 'barTop barBottom',
      JSON.stringify(handles)
    );
    const undo0 = await steps();
    const bottom = { x: bar0.x + bar0.w / 2, y: bar0.y + bar0.h };
    let seen: number | null = null;
    await drag(
      await toScreen(bottom),
      await toScreen({ x: bottom.x, y: lineY(g, 'm3') + 4 }),
      12,
      {
        modifiers: EXACT,
        each: async i => {
          if (i === 8) seen = box(await geometry(), 'bar').h;
        },
      }
    );
    await need(
      `(${ED()}.getGeometry()?.nodes.find(n => n.id === 'bar')?.h ?? 0) > ${bar0.h + 40}`
    );
    await shot(`sequence-parts-${tag}-1-bar-end`);
    check(
      'the bar is drawn longer while its end is dragged',
      seen !== null && seen > bar0.h + 20,
      String(seen)
    );
    check(
      'its bottom end dragged to the last message, it covers all four',
      (await range('bar')) === '0-3',
      await range('bar')
    );
    check(
      'that is one undo step, and the status line says what it covers',
      (await steps()) === undo0 + 1 &&
        (await said()) ===
          'Resized an activation bar. It now covers Order to Ship.',
      `${await steps()} ${await said()}`
    );
    await undo();
    await drawnTall('bar', bar0.h);

    // The body dragged down two messages, then onto another lifeline.
    g = await geometry();
    const down = lineY(g, 'm2') - lineY(g, 'm0');
    let from = await toScreen(mid(g, 'bar'));
    await drag(from, { x: from.x, y: from.y + down }, 12);
    await drawnAt('bar', bar0.y + down);
    check(
      'the bar dragged down two messages covers the last two',
      (await range('bar')) === '2-3' && (await node('bar'))?.lifeline === 'b',
      await range('bar')
    );
    await undo();
    await drawnAt('bar', bar0.y);
    g = await geometry();
    from = await toScreen(mid(g, 'bar'));
    const onto = await toScreen({ x: stem(g, 'c'), y: mid(g, 'bar').y });
    await drag(from, onto, 12);
    await settle();
    check(
      'dragged onto another lifeline, it moves there with its messages',
      (await node('bar'))?.lifeline === 'c' && (await range('bar')) === '0-1',
      JSON.stringify(await node('bar'))
    );
    await shot(`sequence-parts-${tag}-2-bar-moved`);
    await undo();
    await drawnAt('bar', bar0.y);
    g = await geometry();
    from = await toScreen(mid(g, 'bar'));
    const before = await doc();
    const off = await toScreen({
      x: (stem(g, 'b') + stem(g, 'c')) / 2,
      y: mid(g, 'bar').y + down,
    });
    await drag(from, off, 12);
    await settle();
    check(
      'let go off every lifeline, the bar goes back where it was',
      (await doc()) === before
    );

    // The arrow keys.
    await select(['bar']);
    await key('ArrowDown', 'ArrowDown', 40);
    check(
      'Down moves the bar a message later, and it is said',
      (await range('bar')) === '1-2' &&
        (await said()) === 'It now covers Poll to Answer.',
      `${await range('bar')} ${await said()}`
    );
    await key('ArrowDown', 'ArrowDown', 40, SHIFT);
    check(
      'Shift with Down moves its bottom end alone',
      (await range('bar')) === '1-3',
      await range('bar')
    );
    await undo();
    await undo();
    await drawnAt('bar', bar0.y);

    // A note dragged over a lifeline, then beside another.
    g = await geometry();
    const note0 = box(g, 'note');
    const undo1 = await steps();
    from = await toScreen(mid(g, 'note'));
    let to = await toScreen({ x: stem(g, 'b'), y: mid(g, 'note').y });
    await drag(from, to, 12);
    await settle();
    check(
      'a note dragged onto a lifeline is over it, said in the status line',
      (await node('note'))?.lifeline === 'b' &&
        (await node('note'))?.noteSide === undefined &&
        (await said()) === 'Moved Check the stock. It is now over Store.' &&
        (await steps()) === undo1 + 1,
      `${JSON.stringify(await node('note'))} ${await said()}`
    );
    await need(
      `Math.abs((() => { const n = ${ED()}.getGeometry()?.nodes.find(n => n.id === 'note'); return n ? n.x + n.w / 2 : -1e9; })() - ${stem(g, 'b')}) <= 1`
    );
    await shot(`sequence-parts-${tag}-3-note-over`);
    g = await geometry();
    from = await toScreen(mid(g, 'note'));
    to = await toScreen({ x: stem(g, 'a') - 110, y: lineY(g, 'm0') - 24 });
    await drag(from, to, 12);
    await settle();
    const moved = await node('note');
    check(
      'dragged left of the first lifeline and above the first message, it is beside it and first in time',
      moved?.lifeline === 'a' &&
        moved.noteSide === 'left' &&
        moved.messageRange?.to === 0,
      JSON.stringify(moved)
    );
    await undo();
    await undo();
    await drawnAt('note', note0.y);

    // Sized by its corner, and by the keys.
    await click(await toScreen(mid(await geometry(), 'note')));
    g = await geometry();
    const squares = await evaluate<{ handle: string }[]>(
      `${ED()}.getOverlay().handles ?? []`
    );
    check(
      'a selected note beside a lifeline shows the squares of its free sides',
      squares.map(h => h.handle).join(' ') === 'e se s',
      JSON.stringify(squares)
    );
    const corner = { x: note0.x + note0.w, y: note0.y + note0.h };
    const undo2 = await steps();
    await drag(
      await toScreen(corner),
      await toScreen({ x: corner.x + 40, y: corner.y + 30 }),
      12,
      { modifiers: EXACT }
    );
    await drawnTall('note', note0.h + 30);
    g = await geometry();
    const sized = box(g, 'note');
    check(
      'dragged by its corner, the note is 40 wider and 30 taller where it stood',
      sized.x === note0.x &&
        sized.y === note0.y &&
        sized.w === note0.w + 40 &&
        (await steps()) === undo2 + 1,
      JSON.stringify(sized)
    );
    await shot(`sequence-parts-${tag}-4-note-sized`);
    await undo();
    await drawnTall('note', note0.h);
    await select(['note']);
    await key('ArrowLeft', 'ArrowLeft', 37);
    check(
      'Left takes the note over its lifeline, and it is said',
      (await node('note'))?.noteSide === undefined &&
        (await said()) === 'It is now over Courier.',
      `${JSON.stringify(await node('note'))} ${await said()}`
    );
    await key('ArrowUp', 'ArrowUp', 38);
    check(
      'Up takes it a message earlier',
      (await node('note'))?.messageRange?.to === 1 &&
        (await said()) === 'It is now before Poll.',
      `${JSON.stringify(await node('note'))} ${await said()}`
    );
    await undo();
    await undo();
    await drawnAt('note', note0.y);

    // Under a finger: a tap selects the bar, a drag moves it.
    g = await geometry();
    const at = await toScreen(mid(g, 'bar'));
    await tap(at);
    await fingerDrag(at, { x: at.x, y: at.y + down });
    await settle();
    check(
      'a finger drags a selected bar from message to message',
      (await range('bar')) === '2-3',
      await range('bar')
    );
    await undo();

    check('no store gesture is left open', !(await state()).gesture);
    check(
      `nothing was logged while moving bars and notes in ${name}`,
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 3).join(' | ')
    );
  }

  // The button beside a lifeline, where the host gives the kind.
  console.log('\na bar added by the button beside a lifeline');
  await load(SEQ);
  await evaluate(
    `${ED()}.setDefinitions({ kinds: [window.editPage.kinds.sequence] })`
  );
  await select(['a']);
  const plus = await evaluate<{ x: number; y: number; word: string } | null>(
    `(${ED()}.getOverlay().kindHandles ?? []).find(h => h.name === 'addActivation') ?? null`
  );
  check(
    'a selected lifeline shows the button that adds a bar',
    plus?.word === 'Add an activation',
    JSON.stringify(plus)
  );
  if (plus) {
    const count = (await read()).nodes.length;
    await click(await toScreen(plus));
    const after = await read();
    const added = after.nodes.at(-1);
    check(
      'pressed, it adds a bar on that lifeline at its first message and selects it',
      after.nodes.length === count + 1 &&
        added?.lifeline === 'a' &&
        added.messageRange?.from === 0 &&
        (await state()).selection.join() === added.id,
      JSON.stringify(added)
    );
    await shot('sequence-parts-5-bar-added');
  }
  await evaluate(`${ED()}.setDefinitions({ kinds: [] })`);

  const branchAt = async () => (await node('frag'))?.branches?.[0]?.at;

  for (const [name, d] of [
    ['a sequence document', FRAG],
    ['a sequence region beside a box', FRAG_CANVAS],
  ] as const) {
    console.log(`\nfragments by hand in ${name}`);
    const errorsBefore = errors.length;
    const tag = d === FRAG ? 'doc' : 'region';
    await load(d);

    // The bottom edge dragged past the last message: live, one step.
    let g = await geometry();
    const frag0 = box(g, 'frag');
    await select(['frag']);
    const handles = await evaluate<{ handle: string }[]>(
      `${ED()}.getOverlay().handles ?? []`
    );
    check(
      'a selected fragment shows a square on its top and bottom edges',
      handles.map(h => h.handle).join(' ') === 'fragmentTop fragmentBottom',
      JSON.stringify(handles)
    );
    const undo0 = await steps();
    const x = frag0.x + frag0.w / 2;
    let seen: number | null = null;
    await drag(
      await toScreen({ x, y: frag0.y + frag0.h }),
      await toScreen({ x, y: lineY(g, 'm4') + 24 }),
      12,
      {
        modifiers: EXACT,
        each: async i => {
          if (i === 11) seen = box(await geometry(), 'frag').h;
        },
      }
    );
    await need(
      `(${ED()}.getGeometry()?.nodes.find(n => n.id === 'frag')?.h ?? 0) > ${frag0.h + 20}`
    );
    await shot(`sequence-fragments-${tag}-1-edge`);
    check(
      'the fragment is drawn taller while its edge is dragged',
      seen !== null && seen > frag0.h + 20,
      String(seen)
    );
    check(
      'its bottom edge dragged past the last message takes it in',
      (await range('frag')) === '1-4',
      await range('frag')
    );
    check(
      'that is one undo step, and the status line says how many it holds',
      (await steps()) === undo0 + 1 &&
        (await said()).endsWith('alt now holds 4 messages.'),
      `${await steps()} ${await said()}`
    );
    // The top edge past the bottom one stops at it.
    g = await geometry();
    const tall = box(g, 'frag');
    await drag(
      await toScreen({ x, y: tall.y }),
      await toScreen({ x, y: lineY(g, 'm4') + 90 }),
      12,
      { modifiers: EXACT }
    );
    await settle();
    check(
      'its top edge dragged past the bottom one stops, keeping one message',
      (await range('frag')) === '4-4',
      await range('frag')
    );
    await undo();
    await undo();
    await drawnTall('frag', frag0.h);

    // Slid over other messages by its tab.
    g = await geometry();
    const up = lineY(g, 'm0') - lineY(g, 'm1');
    const tab = await toScreen({ x: frag0.x + 8, y: frag0.y + 8 });
    await drag(tab, { x: tab.x, y: tab.y + up }, 12);
    await settle();
    check(
      'dragged by its tab one message up, it holds as many, its section with it',
      (await range('frag')) === '0-2' && (await branchAt()) === 2,
      `${await range('frag')} ${await branchAt()}`
    );
    await shot(`sequence-fragments-${tag}-2-slid`);
    const slid = box(await geometry(), 'frag').y;
    // The note that stood inside it is drawn inside it still.
    const inside = await evaluate<{
      note: number[];
      frag: number[];
    } | null>(`(() => {
      const svg = document.querySelector('.edit-canvas svg');
      const at = id => {
        const el = svg?.querySelector('[data-drawsmith-kind="node"][data-drawsmith-id="' + id + '"]');
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return [r.top, r.bottom];
      };
      const note = at('held');
      const frag = at('frag');
      return note && frag ? { note, frag } : null;
    })()`);
    check(
      'a note that stood inside it goes with it and is drawn inside it',
      (await range('held')) === '2-3' &&
        inside !== null &&
        (inside.note[0] as number) > (inside.frag[0] as number) &&
        (inside.note[1] as number) < (inside.frag[1] as number),
      `${await range('held')} ${JSON.stringify(inside)}`
    );
    await undo();
    await drawnAt('frag', frag0.y);

    // Slid by its border away from the tab, as by the tab: the top edge
    // and the right side, the drawn fragment going where the tab took it.
    const drawnTop = () =>
      evaluate<number>(`(() => {
        const el = document.querySelector('.edit-canvas svg [data-drawsmith-kind="node"][data-drawsmith-id="frag"]');
        return el ? el.getBoundingClientRect().top : Number.NaN;
      })()`);
    for (const [where, at] of [
      ['top edge', { x: frag0.x + frag0.w * 0.75, y: frag0.y }],
      ['right side', { x: frag0.x + frag0.w, y: frag0.y + frag0.h * 0.4 }],
    ] as const) {
      await select([]);
      const top0 = await drawnTop();
      const from = await toScreen(at);
      await drag(from, { x: from.x, y: from.y + up }, 12);
      await drawnAt('frag', slid);
      const top1 = await drawnTop();
      check(
        `dragged by its ${where} one message up, it slides as by its tab`,
        (await range('frag')) === '0-2' &&
          Math.abs(top1 - top0 - (slid - frag0.y)) <= 1,
        `${await range('frag')} ${top0} ${top1}`
      );
      await undo();
      await drawnAt('frag', frag0.y);
    }

    // A section's rule by its grip.
    await select(['frag']);
    const grip = await evaluate<{ x: number; y: number; word: string } | null>(
      `(${ED()}.getOverlay().kindHandles ?? []).find(h => h.name === 'section:0') ?? null`
    );
    check(
      'a selected fragment shows a grip on its section line',
      grip?.word === 'Section line',
      JSON.stringify(grip)
    );
    if (grip) {
      g = await geometry();
      const undo1 = await steps();
      await drag(
        await toScreen(grip),
        await toScreen({ x: grip.x, y: lineY(g, 'm2') - 6 }),
        12
      );
      await settle();
      check(
        'the grip dragged above a message starts the section there, as one step',
        (await branchAt()) === 2 &&
          (await steps()) === undo1 + 1 &&
          (await said()).endsWith('The section now starts at Pay.'),
        `${await branchAt()} ${await said()}`
      );
      await shot(`sequence-fragments-${tag}-3-section`);
      await undo();
      await need(
        `${STORE()}.getState().doc.nodes.find(n => n.id === 'frag').branches[0].at === 3`
      );
      await settle();
      await drag(
        await toScreen(grip),
        await toScreen({ x: grip.x, y: lineY(g, 'm0') - 20 }),
        12
      );
      await settle();
      check(
        'dragged above the fragment it stops, the first section keeping a message',
        (await branchAt()) === 2,
        String(await branchAt())
      );
      await undo();
      await settle();
    }

    // The keys.
    await select(['frag']);
    await key('ArrowUp', 'ArrowUp', 38);
    check(
      'Up slides the fragment a message earlier, and it is said',
      (await range('frag')) === '0-2' &&
        (await said()) === 'It now covers Order to Pay.',
      `${await range('frag')} ${await said()}`
    );
    await key('ArrowDown', 'ArrowDown', 40);
    await key('ArrowDown', 'ArrowDown', 40, SHIFT);
    check(
      'Shift with Down takes a message in at its bottom edge',
      (await range('frag')) === '1-4' &&
        (await said()) === 'alt now holds 4 messages.',
      `${await range('frag')} ${await said()}`
    );
    await key('ArrowUp', 'ArrowUp', 38, SHIFT);
    await key('k', 'KeyK', 75, ALT);
    check(
      'Alt with K takes the keys to the section line',
      (await said()).includes('Section line'),
      await said()
    );
    await key('ArrowUp', 'ArrowUp', 38);
    check(
      'Up then moves the section line a message earlier',
      (await branchAt()) === 2 &&
        (await said()) === 'The section now starts at Pay.',
      `${await branchAt()} ${await said()}`
    );
    await key('Escape', 'Escape', 27);
    await undo();
    await need(
      `${STORE()}.getState().doc.nodes.find(n => n.id === 'frag').branches[0].at === 3`
    );
    await settle();

    // Under a finger: the bottom edge of the selected fragment.
    await select(['frag']);
    await drawnTall('frag', frag0.h);
    g = await geometry();
    const now = box(g, 'frag');
    await fingerDrag(
      await toScreen({ x, y: now.y + now.h }),
      await toScreen({ x, y: lineY(g, 'm4') + 4 })
    );
    await settle();
    check(
      'a finger drags the bottom edge past a message',
      (await range('frag')) === '1-4',
      await range('frag')
    );
    await undo();

    check('no store gesture is left open', !(await state()).gesture);
    check(
      `nothing was logged while moving fragments in ${name}`,
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 3).join(' | ')
    );
  }

  // The button beside the messages selected, where the host gives the kind.
  console.log('\na fragment drawn round the messages selected');
  await load(FRAG);
  await evaluate(
    `${ED()}.setDefinitions({ kinds: [window.editPage.kinds.sequence] })`
  );
  await select(['m0', 'm1']);
  const wrap = await evaluate<{ x: number; y: number; word: string } | null>(
    `(${ED()}.getOverlay().kindHandles ?? []).find(h => h.name === 'wrap') ?? null`
  );
  check(
    'two messages selected show the button that wraps them',
    wrap?.word === 'Wrap in a fragment',
    JSON.stringify(wrap)
  );
  if (wrap) {
    const count = (await read()).nodes.length;
    await click(await toScreen(wrap));
    const after = await read();
    const added = after.nodes.at(-1);
    check(
      'pressed, it draws a fragment round them and selects it',
      after.nodes.length === count + 1 &&
        added?.shape === 'fragment' &&
        added.messageRange?.from === 0 &&
        added.messageRange.to === 1 &&
        (await state()).selection.join() === added.id,
      JSON.stringify(added)
    );
    await shot('sequence-fragments-4-wrapped');
  }
  await evaluate(`${ED()}.setDefinitions({ kinds: [] })`);
}

if (import.meta.main) await runAlone(run);
