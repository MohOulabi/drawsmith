// Several things of a sequence diagram moved as one: two lifelines
// selected and dragged across together, live and as one undo step, the
// lifeline between them staying where it is, the same two stepped a
// place along by the arrow keys and moved under a finger; two messages
// selected and dragged later together with the fragment that held only
// them, and stepped by the keys; a fragment dragged with the messages
// Select contents picked; each in a whole sequence document and in a
// sequence region beside a box. Then a frame round two lifelines dragged
// by its title, its lifelines going across together on their own rows,
// stepped by the keys and moved under a finger. Then the rows the kind
// adds to the context menu, run as the menu runs them: the selected
// lifelines spaced evenly, their headers put on one row, and the diagram
// tidied, which a second run leaves as it is.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/sequence-several.ts             (from examples/react-vite)
//   bun scripts/edit/sequence-several.ts --engine webkit

import type { Finger } from '@drawsmith/checks/browser';
import { pageTouch } from '@drawsmith/checks/events';
import type { DiagramDoc, Geometry, Point } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

const SEQ: DiagramDoc = {
  version: 1,
  kind: 'sequence',
  nodes: [
    { id: 'a', label: 'Shop', shape: 'lifeline' },
    { id: 'b', label: 'Store', shape: 'lifeline' },
    { id: 'c', label: 'Bank', shape: 'lifeline' },
    { id: 'd', label: 'Courier', shape: 'lifeline' },
    {
      id: 'loop',
      label: 'loop',
      shape: 'fragment',
      messageRange: { from: 0, to: 1 },
    },
  ],
  edges: [
    { id: 'm0', from: 'a', to: 'b', variant: 'message', label: 'Order' },
    { id: 'm1', from: 'b', to: 'c', variant: 'message', label: 'Charge' },
    { id: 'm2', from: 'c', to: 'd', variant: 'message', label: 'Send' },
    { id: 'm3', from: 'd', to: 'a', variant: 'message', label: 'Done' },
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

const framedOf = (d: DiagramDoc, region?: string): DiagramDoc => ({
  ...d,
  groups: [
    ...(d.groups ?? []),
    { id: 'shop', label: 'Back office', ...(region ? { group: region } : {}) },
  ],
  nodes: d.nodes.map(n =>
    n.id === 'b' || n.id === 'c' ? { ...n, group: 'shop' } : n
  ),
});

/** Moves several lifelines and several messages as one, with the
 *  pointer, the keys and a finger. */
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
    drag,
    key,
    EXACT,
    check,
  } = page;

  const read = async () => JSON.parse(await doc()) as DiagramDoc;
  const lifelines = async () =>
    (await read()).nodes
      .filter(n => n.shape === 'lifeline')
      .map(n => n.id)
      .join(' ');
  const messages = async () => (await read()).edges.map(e => e.id).join(' ');
  const range = async (id: string) => {
    const r = (await read()).nodes.find(n => n.id === id)?.messageRange;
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
  const onLine = (g: Geometry, id: string): Point => {
    const points = g.edges.find(e => e.id === id)?.points ?? [];
    const a = points[0];
    const b = points.at(-1);
    if (!a || !b) throw new Error(`${id} is not drawn`);
    return { x: (a.x + b.x) / 2, y: a.y };
  };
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
  /** Waits until the stem of `id` is drawn at `x`. */
  const stemAt = (id: string, x: number) =>
    need(
      `(() => { const b = ${ED()}.getGeometry()?.nodes.find(n => n.id === '${id}'); return !!b && Math.abs(b.x + b.w / 2 - ${x}) <= 1; })()`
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

  for (const [name, d] of [
    ['a sequence document', SEQ],
    ['a sequence region beside a box', CANVAS],
  ] as const) {
    console.log(`\nseveral lifelines and messages as one in ${name}`);
    const errorsBefore = errors.length;
    const tag = d === SEQ ? 'doc' : 'region';
    await load(d);

    // Two lifelines with one between them, dragged a little across.
    let g = await geometry();
    const was = {
      a: stem(g, 'a'),
      b: stem(g, 'b'),
      c: stem(g, 'c'),
      d: stem(g, 'd'),
    };
    await select(['a', 'c']);
    const undo0 = await steps();
    let from = await toScreen(mid(g, 'a'));
    let seen: number | null = null;
    await drag(from, { x: from.x + 60, y: from.y }, 12, {
      modifiers: EXACT,
      each: async i => {
        if (i === 8) seen = stem(await geometry(), 'c');
      },
    });
    await stemAt('a', was.a + 60);
    g = await geometry();
    await shot(`sequence-several-${tag}-1-lifelines`);
    check(
      'the other selected lifeline is drawn moving while one is dragged',
      seen !== null && seen > was.c + 20,
      String(seen)
    );
    check(
      'two selected lifelines dragged across go the same way together',
      Math.abs(stem(g, 'a') - was.a - 60) <= 1 &&
        Math.abs(stem(g, 'c') - was.c - 60) <= 1,
      `${stem(g, 'a') - was.a} ${stem(g, 'c') - was.c}`
    );
    check(
      'the lifelines between and after them stay where they are',
      Math.abs(stem(g, 'b') - was.b) <= 1 &&
        Math.abs(stem(g, 'd') - was.d) <= 1 &&
        (await lifelines()) === 'a b c d',
      `${stem(g, 'b') - was.b} ${stem(g, 'd') - was.d} ${await lifelines()}`
    );
    check(
      'that is one undo step, named for both',
      (await steps()) === undo0 + 1 && (await said()) === 'Moved 2 elements',
      `${await steps()} ${await said()}`
    );
    await undo();
    await stemAt('a', was.a);

    // Two neighbours dragged past the others take the last two turns.
    await select(['a', 'b']);
    g = await geometry();
    from = await toScreen(mid(g, 'b'));
    await drag(from, { x: from.x + (was.d - was.a) + 60, y: from.y }, 16, {
      modifiers: EXACT,
    });
    await need(
      `${STORE()}.getState().doc.nodes.filter(n => n.shape === 'lifeline').map(n => n.id).join(' ') === 'c d a b'`
    );
    check(
      'two neighbours dragged past the rest stand after them, in their order',
      (await lifelines()) === 'c d a b',
      await lifelines()
    );
    await undo();
    await stemAt('a', was.a);

    // The keys step both a place along.
    await select(['a', 'b']);
    const undo1 = await steps();
    await key('ArrowRight', 'ArrowRight', 39);
    await settle();
    check(
      'Right steps two selected lifelines a place along, as one undo step',
      (await lifelines()) === 'c a b d' &&
        (await steps()) === undo1 + 1 &&
        (await said()) === 'Moved 2 elements',
      `${await lifelines()} ${await steps()} ${await said()}`
    );
    await key('ArrowLeft', 'ArrowLeft', 37);
    await settle();
    check(
      'Left steps them back',
      (await lifelines()) === 'a b c d',
      await lifelines()
    );
    await undo();
    await undo();
    await stemAt('a', was.a);

    // Under a finger.
    await select(['a', 'c']);
    g = await geometry();
    from = await toScreen(mid(g, 'a'));
    await fingerDrag(from, { x: from.x + 60, y: from.y });
    await need(
      `(() => { const b = ${ED()}.getGeometry()?.nodes.find(n => n.id === 'c'); return !!b && b.x + b.w / 2 > ${was.c + 30}; })()`
    );
    g = await geometry();
    check(
      'a finger drags two selected lifelines together',
      stem(g, 'a') > was.a + 30 &&
        stem(g, 'c') > was.c + 30 &&
        Math.abs(stem(g, 'c') - was.c - (stem(g, 'a') - was.a)) <= 1 &&
        Math.abs(stem(g, 'b') - was.b) <= 1,
      `${stem(g, 'a') - was.a} ${stem(g, 'c') - was.c} ${stem(g, 'b') - was.b}`
    );
    await undo();
    await stemAt('a', was.a);

    // Two messages, and the fragment that held only them.
    await select(['m0', 'm1']);
    g = await geometry();
    const undo2 = await steps();
    from = await toScreen(onLine(g, 'm0'));
    const down = lineY(g, 'm3') - lineY(g, 'm0') + 40;
    await drag(from, { x: from.x, y: from.y + down }, 16, {
      modifiers: EXACT,
    });
    await need(
      `${STORE()}.getState().doc.edges.map(e => e.id).join(' ') === 'm2 m3 m0 m1'`
    );
    await settle();
    await shot(`sequence-several-${tag}-2-messages`);
    check(
      'two selected messages dragged past the rest come after them, in their order',
      (await messages()) === 'm2 m3 m0 m1',
      await messages()
    );
    check(
      'the fragment that held only them goes with them',
      (await range('loop')) === '2-3',
      await range('loop')
    );
    check(
      'that is one undo step, named for both',
      (await steps()) === undo2 + 1 &&
        (await said()).startsWith('Moved 2 elements'),
      `${await steps()} ${await said()}`
    );
    await undo();
    check(
      'undone, the messages and the fragment are as they were',
      (await messages()) === 'm0 m1 m2 m3' && (await range('loop')) === '0-1',
      `${await messages()} ${await range('loop')}`
    );

    await select(['m0', 'm1']);
    await key('ArrowDown', 'ArrowDown', 40);
    await settle();
    check(
      'Down steps two selected messages a place later, their fragment with them',
      (await messages()) === 'm2 m0 m1 m3' &&
        (await range('loop')) === '1-2' &&
        (await said()) === 'Moved 2 elements',
      `${await messages()} ${await range('loop')} ${await said()}`
    );
    await key('ArrowUp', 'ArrowUp', 38);
    await settle();
    check(
      'Up steps them back',
      (await messages()) === 'm0 m1 m2 m3' && (await range('loop')) === '0-1',
      `${await messages()} ${await range('loop')}`
    );
    await undo();
    await undo();

    // A fragment with the messages Select contents picked.
    await select(['loop']);
    await evaluate(`${ED()}.perform({ type: 'selectContents' })`);
    await settle();
    check(
      'Select contents on a fragment adds the messages it holds',
      (await state()).selection.join(' ') === 'loop m0 m1',
      (await state()).selection.join(' ')
    );
    g = await geometry();
    const frame = box(g, 'loop');
    from = await toScreen({ x: frame.x, y: frame.y + frame.h / 2 });
    await drag(from, { x: from.x, y: from.y + down }, 16, {
      modifiers: EXACT,
    });
    await need(
      `${STORE()}.getState().doc.edges.map(e => e.id).join(' ') === 'm2 m3 m0 m1'`
    );
    check(
      'dragged by its border then, the fragment takes its messages along',
      (await messages()) === 'm2 m3 m0 m1' && (await range('loop')) === '2-3',
      `${await messages()} ${await range('loop')}`
    );
    await undo();

    check('no store gesture is left open', !(await state()).gesture);
    check(
      `nothing was logged while moving several things in ${name}`,
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 3).join(' | ')
    );
  }

  for (const [name, d] of [
    ['a sequence document', framedOf(SEQ)],
    ['a sequence region beside a box', framedOf(CANVAS, 'seq')],
  ] as const) {
    console.log(`\na frame round lifelines moved by its title in ${name}`);
    const errorsBefore = errors.length;
    const tag = d.kind === 'sequence' ? 'doc' : 'region';
    await load(d);
    const titleOf = (g: Geometry): Point => {
      const f = g.groups.find(x => x.id === 'shop');
      if (!f) throw new Error('the frame is not drawn');
      return { x: f.x + 24, y: f.y + 10 };
    };

    let g = await geometry();
    const was = {
      a: stem(g, 'a'),
      b: stem(g, 'b'),
      c: stem(g, 'c'),
      d: stem(g, 'd'),
    };
    const tops = { b: box(g, 'b').y, c: box(g, 'c').y };
    const undo0 = await steps();
    let from = await toScreen(titleOf(g));
    let seen: number | null = null;
    // Across and down: a frame only goes across.
    await drag(from, { x: from.x + 60, y: from.y + 50 }, 12, {
      modifiers: EXACT,
      each: async i => {
        if (i === 8) seen = stem(await geometry(), 'c');
      },
    });
    await stemAt('b', was.b + 60);
    g = await geometry();
    await shot(`sequence-several-${tag}-3-frame`);
    check(
      'the lifelines of a frame are drawn moving while its title is dragged',
      seen !== null && seen > was.c + 20,
      String(seen)
    );
    // The lifeline after it stays, or moves along just enough to stand
    // clear of its headers.
    const clearOfC = box(g, 'd').x - box(g, 'c').x - box(g, 'c').w;
    check(
      'a frame dragged by its title takes its lifelines across together',
      Math.abs(stem(g, 'b') - was.b - 60) <= 1 &&
        Math.abs(stem(g, 'c') - was.c - 60) <= 1 &&
        Math.abs(stem(g, 'a') - was.a) <= 1 &&
        (Math.abs(stem(g, 'd') - was.d) <= 1 ||
          (stem(g, 'd') > was.d && Math.abs(clearOfC - 8) <= 1)),
      `${stem(g, 'b') - was.b} ${stem(g, 'c') - was.c} ${stem(g, 'a') - was.a} ${stem(g, 'd') - was.d}`
    );
    check(
      'they stay on their own rows',
      Math.abs(box(g, 'b').y - tops.b) <= 1 &&
        Math.abs(box(g, 'c').y - tops.c) <= 1,
      `${box(g, 'b').y - tops.b} ${box(g, 'c').y - tops.c}`
    );
    check(
      'that is one undo step, named for the frame',
      (await steps()) === undo0 + 1 && (await said()) === 'Moved Back office',
      `${await steps()} ${await said()}`
    );
    await undo();
    await stemAt('b', was.b);

    // Past the lifeline after it, the two stay side by side.
    g = await geometry();
    from = await toScreen(titleOf(g));
    await drag(from, { x: from.x + (was.d - was.b) + 80, y: from.y }, 16, {
      modifiers: EXACT,
    });
    await need(
      `${STORE()}.getState().doc.nodes.filter(n => n.shape === 'lifeline').map(n => n.id).join(' ') === 'a d b c'`
    );
    const moved = await read();
    check(
      'dragged past the next lifeline, its lifelines stand after it side by side, still in the frame',
      (await lifelines()) === 'a d b c' &&
        moved.nodes.find(n => n.id === 'b')?.group === 'shop' &&
        moved.nodes.find(n => n.id === 'c')?.group === 'shop',
      await lifelines()
    );
    await undo();
    await stemAt('b', was.b);

    // The keys.
    await select(['shop']);
    await key('ArrowRight', 'ArrowRight', 39);
    await settle();
    check(
      'Right steps a selected frame a place along',
      (await lifelines()) === 'a d b c' &&
        (await said()) === 'Moved Back office',
      `${await lifelines()} ${await said()}`
    );
    await undo();
    await stemAt('b', was.b);

    // Under a finger.
    g = await geometry();
    from = await toScreen(titleOf(g));
    await fingerDrag(from, { x: from.x + 60, y: from.y });
    await need(
      `(() => { const b = ${ED()}.getGeometry()?.nodes.find(n => n.id === 'c'); return !!b && b.x + b.w / 2 > ${was.c + 30}; })()`
    );
    g = await geometry();
    check(
      'a finger drags a frame by its title',
      stem(g, 'b') > was.b + 30 &&
        Math.abs(stem(g, 'c') - was.c - (stem(g, 'b') - was.b)) <= 1 &&
        Math.abs(stem(g, 'a') - was.a) <= 1,
      `${stem(g, 'b') - was.b} ${stem(g, 'c') - was.c} ${stem(g, 'a') - was.a}`
    );
    await undo();

    check('no store gesture is left open', !(await state()).gesture);
    check(
      `nothing was logged while moving a frame in ${name}`,
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 3).join(' | ')
    );
  }

  const spaced = (d: DiagramDoc): DiagramDoc => ({
    ...d,
    nodes: d.nodes.map(n =>
      n.id === 'b'
        ? { ...n, room: 60, drop: 3 }
        : n.id === 'c'
          ? { ...n, drop: 40 }
          : n
    ),
  });
  /** Runs the row of the kind's menu that shows the word `word`. */
  const runRow = (word: string) =>
    evaluate<boolean>(
      `(() => { const kind = window.editPage.kinds.sequence; const row = (kind.menu ?? []).find(r => kind.words[r.label] === ${JSON.stringify(word)}); return !!row && ${ED()}.perform({ type: 'command', name: row.command, args: row.args ?? {} }); })()`
    );
  const dropOf = async (id: string) =>
    (await read()).nodes.find(n => n.id === id)?.drop;

  for (const [name, d] of [
    ['a sequence document', spaced(SEQ)],
    ['a sequence region beside a box', spaced(CANVAS)],
  ] as const) {
    console.log(`\nthe sequence menu rows in ${name}`);
    const errorsBefore = errors.length;
    const tag = d.kind === 'sequence' ? 'doc' : 'region';
    await load(d);

    await select(['a', 'b', 'c', 'd']);
    let g = await geometry();
    const gaps = (x: Geometry) => [
      stem(x, 'b') - stem(x, 'a'),
      stem(x, 'c') - stem(x, 'b'),
      stem(x, 'd') - stem(x, 'c'),
    ];
    const uneven = gaps(g);
    const undo0 = await steps();
    const ran = await runRow('Space lifelines evenly');
    await need(
      `(() => { const m = id => { const b = ${ED()}.getGeometry()?.nodes.find(n => n.id === id); return b ? b.x + b.w / 2 : NaN; }; const s = [m('b') - m('a'), m('c') - m('b'), m('d') - m('c')]; return Math.max(...s) - Math.min(...s) <= 1; })()`
    );
    g = await geometry();
    await shot(`sequence-several-${tag}-4-spaced`);
    check(
      'Space lifelines evenly makes the gaps between the selected lifelines equal, as one undo step',
      ran &&
        Math.max(...uneven) - Math.min(...uneven) > 20 &&
        Math.max(...gaps(g)) - Math.min(...gaps(g)) <= 1 &&
        (await steps()) === undo0 + 1 &&
        (await lifelines()) === 'a b c d',
      `${uneven.join(' ')} to ${gaps(g).join(' ')}`
    );
    await undo();

    await select(['a', 'c']);
    const aligned = await runRow('Align lifeline tops');
    await need(
      `(() => { const y = id => ${ED()}.getGeometry()?.nodes.find(n => n.id === id)?.y; return Math.abs(y('a') - y('c')) <= 1; })()`
    );
    g = await geometry();
    check(
      'Align lifeline tops puts the selected headers on one row',
      aligned && Math.abs(box(g, 'a').y - box(g, 'c').y) <= 1,
      `${box(g, 'a').y} ${box(g, 'c').y}`
    );
    await undo();

    await select(['b']);
    const part = await runRow('Tidy up the selection');
    await settle();
    check(
      'Tidy up the selection puts a selected header that is nearly on the top row on it, and leaves the rest',
      part && (await dropOf('b')) === undefined && (await dropOf('c')) === 40,
      `${await dropOf('b')} ${await dropOf('c')}`
    );
    await undo();

    await select([]);
    await select(['a']);
    const undo1 = await steps();
    const whole = await runRow('Tidy up the diagram');
    await settle();
    const tidied = await read();
    check(
      'Tidy up the diagram tidies it as one undo step, keeping the order and the spacing a person gave',
      whole &&
        (await steps()) === undo1 + 1 &&
        (await dropOf('b')) === undefined &&
        (await dropOf('c')) === 40 &&
        tidied.nodes.find(n => n.id === 'b')?.room === 60 &&
        (await lifelines()) === 'a b c d' &&
        (await messages()) === 'm0 m1 m2 m3',
      JSON.stringify(tidied.nodes.filter(n => n.shape === 'lifeline'))
    );
    const again = await runRow('Tidy up the diagram');
    await settle();
    check(
      'a second Tidy up changes nothing',
      !again && (await steps()) === undo1 + 1,
      `${again} ${await steps()}`
    );
    await undo();

    check(
      `nothing was logged while running the menu rows in ${name}`,
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 3).join(' | ')
    );
  }
}

if (import.meta.main) await runAlone(run);
