// A sequence diagram's messages placed by hand: a message dragged down to
// any height while the others stay, live and as one undo step, a message
// dragged level with another keeping its place in time and past it taking
// another, a message dragged into a loop's box joining it and out again
// leaving it with the status line saying so, two selected messages moved
// together, a message drawn at the height it is let go, a self message
// drawn to the side the pointer went, and the menu row that selects what
// follows, in a whole sequence document and in a sequence region beside a
// box. A message walked a unit at a time past other lines and a loop's
// edges and back changes its turn once at each, never goes back while the
// pointer goes on, and moves nothing else.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/sequence-messages.ts             (from examples/react-vite)
//   bun scripts/edit/sequence-messages.ts --engine webkit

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
      id: 'loop',
      label: 'loop',
      shape: 'fragment',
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

/** Moves and draws messages with the pointer and reads the document. */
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
    state,
    geometry,
    toScreen,
    drag,
    mouse,
    EXACT,
    check,
  } = page;

  const read = async () => JSON.parse(await doc()) as DiagramDoc;
  const order = async () =>
    (await read()).edges.filter(e => e.variant === 'message').map(e => e.id);
  const lineY = (g: Geometry, id: string): number =>
    g.edges.find(e => e.id === id)?.points[0]?.y ?? Number.NaN;
  const lines = (g: Geometry) =>
    Object.fromEntries(['m0', 'm1', 'm2', 'm3'].map(id => [id, lineY(g, id)]));
  /** A point on a message's line, between its ends. */
  const on = (g: Geometry, id: string): Point => {
    const p = g.edges.find(e => e.id === id)?.points ?? [];
    const a = p[0] ?? { x: 0, y: 0 };
    const b = p.at(-1) ?? a;
    return { x: (a.x + b.x) / 2, y: a.y };
  };
  const stem = (g: Geometry, id: string): number => {
    const b = g.nodes.find(n => n.id === id);
    return b ? b.x + b.w / 2 : Number.NaN;
  };
  const said = () => evaluate<string>(`${ED()}.getAnnouncement()`);
  const steps = () =>
    evaluate<number>(`${STORE()}.getState().history.undo.length`);
  const range = async () =>
    (await read()).nodes.find(n => n.id === 'loop')?.messageRange;
  const load = async (d: DiagramDoc) => {
    await evaluate(`${STORE()}.setPolicy({})`);
    await evaluate(`${STORE()}.load(${JSON.stringify(d)})`);
    await need(
      `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry()?.edges.length >= 4`
    );
    await evaluate(`${ED()}.viewport.set({ x: 420, y: 60, zoom: 1 })`);
    await settle();
  };
  const drawn = (id: string, y: number) =>
    need(
      `Math.abs((${ED()}.getGeometry()?.edges.find(e => e.id === '${id}')?.points[0]?.y ?? -1e9) - ${y}) <= 1`
    );

  for (const [name, d] of [
    ['a sequence document', SEQ],
    ['a sequence region beside a box', CANVAS],
  ] as const) {
    console.log(`\nplacing messages by hand in ${name}`);
    const errorsBefore = errors.length;
    const tag = d === SEQ ? 'doc' : 'region';
    await load(d);

    // Dragged down to any height: live, the others staying.
    let g = await geometry();
    const was = lines(g);
    const box0 = g.nodes.find(n => n.id === 'box');
    const undo0 = await steps();
    let from = await toScreen(on(g, 'm3'));
    let mid: Geometry | null = null;
    await drag(from, { x: from.x + 40, y: from.y + 60 }, 12, {
      modifiers: EXACT,
      each: async i => {
        if (i === 6) mid = await geometry();
      },
    });
    await drawn('m3', was.m3 + 60);
    await settle();
    await shot(`sequence-messages-${tag}-1-down`);
    g = await geometry();
    const midLine = mid ? lineY(mid, 'm3') : Number.NaN;
    check(
      'the message is drawn under the pointer while it is dragged',
      midLine > was.m3 + 10 && midLine < was.m3 + 60,
      String(midLine)
    );
    check(
      'dragged 60 down and 40 across, its line lands 60 lower and the rest stay',
      JSON.stringify(lines(g)) ===
        JSON.stringify({ ...was, m3: was.m3 + 60 }) &&
        (box0 === undefined ||
          JSON.stringify(g.nodes.find(n => n.id === 'box')) ===
            JSON.stringify(box0)),
      JSON.stringify({ was, now: lines(g) })
    );
    check(
      'it is one undo step named for the message',
      (await steps()) === undo0 + 1 && (await said()) === 'Moved Ship',
      `${await steps()} ${await said()}`
    );
    await evaluate(`${STORE()}.undo()`);
    await drawn('m3', was.m3);

    // Walked a unit at a time past other lines and the loop's edges and
    // back: the turn changes once at each, the dragged line never goes
    // back while the pointer goes on, and the others stay.
    for (const [id, toY, mods, how] of [
      ['m0', was.m2 + 40, 0, 'with snapping'],
      ['m3', was.m1 - 40, EXACT, 'with snapping off'],
    ] as const) {
      g = await geometry();
      const start = on(g, id);
      const far = Math.abs(toY - start.y);
      const sign = Math.sign(toY - start.y);
      const seen: string[] = [];
      const problems: string[] = [];
      let last: number | null = null;
      const startAt = await toScreen(start);
      const stepsBefore = await steps();
      await drag(startAt, startAt, 2 * far, {
        modifiers: mods,
        hold: true,
        path: t => ({
          x: startAt.x,
          y: startAt.y + sign * far * (t <= 0.5 ? 2 * t : 2 - 2 * t),
        }),
        each: async i => {
          const going = i <= far ? sign : -sign;
          if (i === far + 1) {
            last = null;
            seen.length = 0;
          }
          const now = await geometry();
          const r = (await read()).nodes.find(
            n => n.id === 'loop'
          )?.messageRange;
          const turn = `${(await order()).join(' ')} ${r?.from}-${r?.to}`;
          if (seen.at(-1) !== turn) {
            if (seen.includes(turn)) problems.push(`turn back at ${i}`);
            seen.push(turn);
          }
          const y = lineY(now, id);
          if (last !== null && going * (y - last) < -0.5)
            problems.push(`${id} back at ${i}: ${last} to ${y}`);
          last = y;
          for (const [k, v] of Object.entries(was))
            if (k !== id && Math.abs(lineY(now, k) - v) > 1)
              problems.push(`${k} moved at ${i}: ${lineY(now, k)}`);
        },
      });
      await mouse('mouseReleased', startAt, mods);
      await settle();
      check(
        `${id} walked past other lines and the loop's edges and back ${how} turns once at each and nothing else moves`,
        problems.length === 0,
        problems.slice(0, 4).join(' | ')
      );
      if ((await steps()) > stepsBefore) await evaluate(`${STORE()}.undo()`);
      await drawn(id, was[id]);
    }

    // Dragged into the loop's box from above, the first message joins it.
    g = await geometry();
    from = await toScreen(on(g, 'm0'));
    await drag(from, { x: from.x, y: from.y + 60 }, 10, { modifiers: EXACT });
    await need(
      `${STORE()}.getState().doc.nodes.find(n => n.id === 'loop')?.messageRange?.from === 0`
    );
    check(
      'a message dragged down into the top of a loop joins it',
      (await said()) === 'Moved Order. It joined loop.',
      await said()
    );
    await evaluate(`${STORE()}.undo()`);
    await drawn('m0', was.m0);

    // Level with another keeps its turn, past it takes another.
    g = await geometry();
    from = await toScreen(on(g, 'm3'));
    let to = await toScreen({ x: on(g, 'm3').x, y: was.m2 });
    await drag(from, to, 10);
    await drawn('m3', was.m2);
    check(
      'a message dragged level with the one before keeps its place in time',
      JSON.stringify(await order()) === '["m0","m1","m2","m3"]',
      JSON.stringify(await order())
    );
    await evaluate(`${STORE()}.undo()`);
    await drawn('m3', was.m3);
    g = await geometry();
    from = await toScreen(on(g, 'm1'));
    to = await toScreen({ x: on(g, 'm1').x, y: was.m0 - 12 });
    await drag(from, to, 10, { modifiers: EXACT });
    await need(`${STORE()}.getState().doc.edges[0]?.id === 'm1'`);
    check(
      'dragged past the one before, it takes another place in time and says so',
      (await said()) === 'Moved Poll to another place in time',
      await said()
    );
    await evaluate(`${STORE()}.undo()`);
    await drawn('m1', was.m1);

    // Into the loop's box it joins the loop, below it it leaves.
    g = await geometry();
    const loop = g.nodes.find(n => n.id === 'loop');
    if (loop) {
      const bottom = loop.y + loop.h;
      const into = Math.round((was.m2 + bottom) / 2);
      from = await toScreen(on(g, 'm3'));
      to = await toScreen({ x: on(g, 'm3').x, y: into });
      await drag(from, to, 10, { modifiers: EXACT });
      await need(
        `${STORE()}.getState().doc.nodes.find(n => n.id === 'loop')?.messageRange?.to === 3`
      );
      await settle();
      await shot(`sequence-messages-${tag}-2-joined`);
      check(
        'dragged into the loop, the message joins it and the status line says so',
        JSON.stringify(await range()) === '{"from":1,"to":3}' &&
          (await said()) === 'Moved Ship. It joined loop.',
        `${JSON.stringify(await range())} ${await said()}`
      );
      g = await geometry();
      from = await toScreen(on(g, 'm3'));
      to = await toScreen({ x: on(g, 'm3').x, y: bottom + 50 });
      await drag(from, to, 10, { modifiers: EXACT });
      await need(
        `${STORE()}.getState().doc.nodes.find(n => n.id === 'loop')?.messageRange?.to === 2`
      );
      check(
        'dragged below it, it leaves the loop and the status line says so',
        (await said()) === 'Moved Ship. It left loop.',
        await said()
      );
    } else check('the loop is drawn', false);
    await load(d);

    // Two selected messages move together.
    await evaluate(`${STORE()}.select(['m0', 'm1'])`);
    await settle();
    g = await geometry();
    from = await toScreen(on(g, 'm0'));
    await drag(from, { x: from.x, y: from.y + 30 }, 10, { modifiers: EXACT });
    await drawn('m0', was.m0 + 30);
    g = await geometry();
    check(
      'two selected messages move together, the others staying',
      lineY(g, 'm1') === was.m1 + 30 &&
        lineY(g, 'm2') === was.m2 &&
        lineY(g, 'm3') === was.m3 &&
        (await said()) === 'Moved 2 elements',
      `${JSON.stringify(lines(g))} ${await said()}`
    );
    await load(d);

    // Drawn at the height it is let go, with room made below first.
    g = await geometry();
    from = await toScreen(on(g, 'm3'));
    await drag(from, { x: from.x, y: from.y + 150 }, 10, { modifiers: EXACT });
    await drawn('m3', was.m3 + 150);
    g = await geometry();
    const y = was.m3 + 70;
    from = await toScreen({ x: stem(g, 'a'), y });
    to = await toScreen({ x: stem(g, 'c'), y });
    await drag(from, to, 10);
    await need(`${STORE()}.getState().doc.edges.length === 5`);
    const added = (await order())[3] ?? '';
    await drawn(added, y);
    g = await geometry();
    check(
      'a message drawn in a gap lands at the height it is let go, the rest staying',
      Math.abs(lineY(g, added) - y) <= 1 &&
        lineY(g, 'm3') === was.m3 + 150 &&
        lineY(g, 'm2') === was.m2,
      JSON.stringify({ added: lineY(g, added), y, m3: lineY(g, 'm3') })
    );
    await shot(`sequence-messages-${tag}-3-drawn`);

    // A self message to the left.
    const x = stem(g, 'b');
    const sy = (was.m0 + was.m1) / 2;
    const start = await toScreen({ x, y: sy });
    // Off the tail to the left and back onto it.
    await drag(start, start, 12, {
      path: t => ({
        x: start.x - 90 * (t < 0.5 ? 2 * t : 2 - 2 * t),
        y: start.y,
      }),
    });
    await need(`${STORE()}.getState().doc.edges.length === 6`);
    const self = (await read()).edges.find(e => e.from === 'b' && e.to === 'b');
    check(
      'a self message is drawn to the side the pointer went',
      self?.loopSide === 'left',
      JSON.stringify(self)
    );

    // The menu row that selects what follows.
    await evaluate(`${STORE()}.select(['m1'])`);
    await settle();
    await evaluate(`${ED()}.perform({ type: 'selectFollowing' })`);
    await settle();
    const sel = (await state()).selection;
    check(
      'select this and what follows takes in the messages after it',
      ['m1', 'm2', 'm3'].every(id => sel.includes(id)) && !sel.includes('m0'),
      JSON.stringify(sel)
    );
    check('no store gesture is left open', !(await state()).gesture);
    check(
      `nothing was logged while placing messages in ${name}`,
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 3).join(' | ')
    );
  }
}

if (import.meta.main) await runAlone(run);
