// Snapping and its guides: each kind of guide while moving, resizing,
// placing and bending, at three zooms, in frames and groups, along a
// side, on a right to left page, by touch, and switched off.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/snap.ts                  (from examples/react-vite)
//   bun scripts/edit/snap.ts --engine webkit
//
// Every case runs in both engines but the one by touch, which needs
// several fingers the WebKit build cannot make.

import { join } from 'node:path';
import type { Finger } from '@drawsmith/checks/browser';
import type { DiagramDoc, Point } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

/* A document made for the guides: `top` with `move` to set under it (the
   same width), `a` and `b` a row to continue, `size` to resize with `wide`
   below it in its column and `tall` beside it in its row, and a straight
   line from `p` to `q` to bend. No two boxes share a line by accident. */
const GUIDES: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  nodes: [
    { id: 'top', label: 'Top', x: 0, y: 0, w: 160, h: 60 },
    { id: 'move', label: 'Move', x: 300, y: 170, w: 160, h: 60 },
    { id: 'a', label: 'A', x: 0, y: 400, w: 100, h: 60 },
    { id: 'b', label: 'B', x: 160, y: 400, w: 100, h: 60 },
    { id: 'size', label: 'Size', x: 600, y: 0, w: 100, h: 60 },
    { id: 'wide', label: 'Wide', x: 570, y: 210, w: 160, h: 50 },
    { id: 'tall', label: 'Tall', x: 900, y: -22, w: 80, h: 100 },
    { id: 'p', label: 'P', x: 620, y: 500, w: 100, h: 60 },
    { id: 'q', label: 'Q', x: 980, y: 500, w: 100, h: 60 },
  ],
  edges: [{ id: 'pq', from: 'p', to: 'q', routing: 'straight' }],
};

/* Frames and groups: `sized` has bounds of its own round `m1` and `m2`;
   `fitted` is fitted round `f1` and `f2`, with `k` outside it to line its
   left edge up with; `hidden` is a group that is not drawn round `h1` and
   `h2`, with `n` to line `h1` up with. A line runs from `s1` down to `s2`,
   for its first end to slide along `s1`'s bottom. No two boxes share a line by
   accident. */
const PLACES: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  groups: [
    { id: 'sized', label: 'Sized', x: 0, y: 0, w: 500, h: 200 },
    { id: 'fitted', label: 'Fitted' },
    { id: 'hidden', frame: false },
  ],
  nodes: [
    { id: 'm1', label: 'M1', x: 30, y: 70, w: 110, h: 50, group: 'sized' },
    { id: 'm2', label: 'M2', x: 310, y: 70, w: 100, h: 50, group: 'sized' },
    { id: 'f1', label: 'F1', x: 700, y: 50, w: 120, h: 60, group: 'fitted' },
    { id: 'f2', label: 'F2', x: 870, y: 50, w: 90, h: 60, group: 'fitted' },
    { id: 'k', label: 'K', x: 630, y: 290, w: 130, h: 70 },
    { id: 's1', label: 'S1', x: 900, y: 420, w: 120, h: 50 },
    { id: 's2', label: 'S2', x: 920, y: 540, w: 160, h: 60 },
    { id: 'h1', label: 'H1', x: 90, y: 420, w: 100, h: 40, group: 'hidden' },
    { id: 'h2', label: 'H2', x: 245, y: 500, w: 100, h: 40, group: 'hidden' },
    { id: 'n', label: 'N', x: 395, y: 290, w: 140, h: 44 },
  ],
  edges: [
    { id: 'st', from: 's1', to: 's2', fromPort: 'bottom', toPort: 'top' },
  ],
};

interface Shown {
  /** `kind axis` of each guide in the overlay, in order. */
  guides: string[];
  /** The kind of each path drawn, with how many strokes it starts. */
  paths: { kind: string | null; moves: number }[];
}

/** Snapping and its guides. */
export async function run(page: EditPage): Promise<void> {
  const {
    browser,
    evaluate,
    settle,
    need,
    ready,
    ED,
    STORE,
    doc,
    geometry,
    centerOf,
    toScreen,
    mouse,
    drag,
    shot,
    shots,
    shotBoth,
    key,
    EXACT,
    ORIGIN,
    check,
  } = page;

  /** What the session says it shows, and what the canvas drew of it. */
  const shown = () =>
    evaluate<Shown>(`(() => ({
      guides: ${ED()}.getOverlay().guides.map(g => g.type + ' ' + g.axis),
      paths: [...document.querySelectorAll('.drawsmith-guides path')].map(p => ({
        kind: p.getAttribute('data-drawsmith-guide'),
        moves: (p.getAttribute('d').match(/M/g) ?? []).length,
      })),
    }))()`);
  const nodeOf = async (id: string) => {
    const n = (JSON.parse(await doc()) as DiagramDoc).nodes.find(
      x => x.id === id
    );
    if (!n) throw new Error(`no ${id}`);
    return { x: n.x ?? 0, y: n.y ?? 0, w: n.w ?? 0, h: n.h ?? 0 };
  };
  const none = (s: Shown) => s.guides.length === 0 && s.paths.length === 0;
  const kinds = (s: Shown) => s.paths.map(p => p.kind).join();
  const say = (s: Shown) => JSON.stringify(s);
  const letGo = () => key('Escape', 'Escape', 27);

  /** The guides document on a freshly loaded page, at `zoom`, with the
   *  canvas point `corner` near the top left of the canvas. */
  async function load(
    zoom = 1,
    query = '',
    corner: Point = { x: 0, y: -30 },
    which: DiagramDoc = GUIDES
  ): Promise<void> {
    await browser.goto(`${ORIGIN}/edit.html${query}`);
    await ready();
    await evaluate(`${STORE()}.load(${JSON.stringify(which)})`);
    await need(`${ED()}.getGeometry()?.nodes.length === ${which.nodes.length}`);
    await evaluate(
      `${ED()}.viewport.set({ x: ${80 - corner.x * zoom}, y: ${80 - corner.y * zoom}, zoom: ${zoom} })`
    );
    await settle();
  }

  /** A picture of the part of the canvas between two canvas points. */
  async function shotOf(name: string, from: Point, to: Point): Promise<void> {
    await settle();
    const a = await toScreen(from);
    const b = await toScreen(to);
    await Bun.write(
      join(shots, `${name}.png`),
      await browser.screenshot({
        x: a.x,
        y: a.y,
        width: b.x - a.x,
        height: b.y - a.y,
      })
    );
  }

  /** Where a handle of the one selected node is on screen. */
  const handleAt = async (handle: string) =>
    toScreen(
      await evaluate<Point>(
        `(() => { const h = ${ED()}.getOverlay().handles.find(h => h.handle === '${handle}'); return { x: h.x, y: h.y }; })()`
      )
    );

  /** A drag of node `id` by `by` canvas units, held. */
  async function dragNode(id: string, by: Point, modifiers = 0) {
    const zoom = await evaluate<number>(`${ED()}.viewport.get().zoom`);
    const from = await centerOf(id);
    const to = { x: from.x + by.x * zoom, y: from.y + by.y * zoom };
    await drag(from, to, 8, { hold: true, modifiers });
    await settle();
    return to;
  }

  // The sample the page opens with, as a person meets it.
  console.log('\nsnapping');
  {
    const g = await geometry();
    const a = g.nodes.find(n => n.id === 'ORD');
    if (!a) throw new Error('no ORD');
    // A neighbour well above or below, so the drag is a real one.
    const b = g.nodes
      .filter(n => n.id !== a.id && Math.abs(n.y - a.y) > 40)
      .sort((p, q) => Math.abs(p.y - a.y) - Math.abs(q.y - a.y))[0];
    if (!b) throw new Error('no neighbour');
    const zoom = await evaluate<number>(`${ED()}.viewport.get().zoom`);
    // Three screen pixels short of lining up with its top.
    const dy = b.y - a.y + 3 / zoom;
    const from = await centerOf('ORD');
    const to = { x: from.x + 24, y: from.y + dy * zoom };
    const beforeSnap = await doc();
    const yOf = async () => (await nodeOf('ORD')).y;
    await drag(from, to, 8, { hold: true });
    await settle();
    const snapped = await yOf();
    const guide = await evaluate<number>(
      "document.querySelectorAll('.drawsmith-guides path').length"
    );
    // The line it snapped to: the top of that neighbour, or another line
    // even nearer.
    const lines = await evaluate<{ at: number; boxes: string[] }[]>(
      `${ED()}.getOverlay().guides.filter(g => g.type === 'align' && g.axis === 'y').map(g => ({ at: g.at, boxes: g.boxes.map(r => r.id) }))`
    );
    const ord = (await geometry()).nodes.find(n => n.id === 'ORD');
    const onLine =
      !!ord &&
      lines.some(l =>
        [ord.y, ord.y + ord.h / 2, ord.y + ord.h].some(
          v => Math.abs(v - l.at) <= 0.5
        )
      );
    check(
      'a dragged node snaps into line with a neighbour, and a guide is drawn',
      snapped !== a.y + Math.round(dy) && onLine && guide > 0,
      `y ${snapped} (asked ${a.y + Math.round(dy)}), on ${JSON.stringify(lines)}, ${guide} guides drawn`
    );
    await shotBoth('11-snap-guide');
    await letGo();
    await mouse('mouseReleased', to);
    await settle();
    await drag(from, to, 8, { hold: true, modifiers: EXACT });
    await settle();
    const free = await yOf();
    const noGuide = await evaluate<number>(
      "document.querySelectorAll('.drawsmith-guides path').length"
    );
    check(
      'with Cmd or Ctrl held it does not snap, and no guide is drawn',
      free === a.y + Math.round(dy) && noGuide === 0,
      `y ${free}, raw ${a.y + Math.round(dy)}, ${noGuide} guides`
    );
    await letGo();
    await mouse('mouseReleased', to, EXACT);
    await settle();
    check(
      'and Escape leaves the document as it was',
      (await doc()) === beforeSnap
    );
  }

  // Lines: a box as wide as another, set under it.
  console.log('\nevery line that holds');
  {
    await load();
    // Three units right of standing under top, level with nothing.
    const by = { x: -297, y: -50 };
    const to = await dragNode('move', by);
    const held = await shown();
    const at = await nodeOf('move');
    check(
      'a box as wide as its neighbour, set under it, shows its left edge, centre and right edge in line',
      held.guides.join() === 'align x,align x,align x' &&
        kinds(held) === 'align' &&
        held.paths[0]?.moves === 3,
      say(held)
    );
    check('and lands on them', at.x === 0 && at.y === 120, JSON.stringify(at));
    await shot('12-three-lines');
    await mouse('mouseReleased', to);
    await settle();
    check('and they go on release', none(await shown()));
    await evaluate(`${STORE()}.undo()`);
    await settle();
    const free = await dragNode('move', by, EXACT);
    const exact = await nodeOf('move');
    check(
      'and with Cmd or Ctrl held nothing snaps and none is drawn',
      exact.x === 3 && exact.y === 120 && none(await shown()),
      `${JSON.stringify(exact)} ${say(await shown())}`
    );
    await letGo();
    await mouse('mouseReleased', free, EXACT);
    await settle();
  }

  // Gaps, with the lines of the row they continue.
  console.log('\nequal gaps');
  {
    await load();
    // After b, two short of the row's gap and three below the row.
    const by = { x: 18, y: 233 };
    const to = await dragNode('move', by);
    const held = await shown();
    const at = await nodeOf('move');
    check(
      'a box continuing a row shows the equal gaps, and the lines of the row with them',
      held.guides.join() === 'gap x,align y,align y,align y' &&
        kinds(held) === 'align,gap' &&
        // A line and two ticks for each of the two gaps.
        held.paths[1]?.moves === 6,
      say(held)
    );
    check(
      'and lands on them',
      at.x === 320 && at.y === 400,
      JSON.stringify(at)
    );
    await shot('13-line-and-gaps');
    await shotOf(
      '13-line-and-gaps-close',
      { x: -20, y: 370 },
      { x: 520, y: 490 }
    );
    await mouse('mouseReleased', to);
    await settle();
    check('and they go on release', none(await shown()));
    await evaluate(`${STORE()}.undo()`);
    await settle();
    const free = await dragNode('move', by, EXACT);
    const exact = await nodeOf('move');
    check(
      'and with Cmd or Ctrl held nothing snaps and none is drawn',
      exact.x === 318 && exact.y === 403 && none(await shown()),
      `${JSON.stringify(exact)} ${say(await shown())}`
    );
    await letGo();
    await mouse('mouseReleased', free, EXACT);
    await settle();
  }

  // Sizes, by a resize handle.
  console.log('\nthe same size');
  for (const [name, handle, by, want, others] of [
    // top, beside it, is as wide as wide, below it.
    ['width', 'e', { x: 57, y: 0 }, { w: 160, h: 60 }, ['top', 'wide']],
    ['height', 's', { x: 0, y: 37 }, { w: 100, h: 100 }, ['tall']],
  ] as const) {
    await load();
    await evaluate(`${STORE()}.select(['size'])`);
    await settle();
    const from = await handleAt(handle);
    const to = { x: from.x + by.x, y: from.y + by.y };
    await drag(from, to, 8, { hold: true });
    await settle();
    const held = await shown();
    const at = await nodeOf('size');
    const marked = await evaluate<(string | null)[]>(
      `${ED()}.getOverlay().guides.flatMap(g => g.type === 'size' ? g.boxes.map(b => b.id) : [])`
    );
    const axis = name === 'width' ? 'x' : 'y';
    check(
      `a resized box takes the ${name} of a box in line with it, and each is marked`,
      held.guides.join() === `size ${axis}` &&
        kinds(held) === 'size' &&
        // A line and three ticks for each box, the resized one first.
        held.paths[0]?.moves === 4 * (others.length + 1) &&
        marked.join() === ['', ...others].join(),
      `${say(held)} ${JSON.stringify(marked)}`
    );
    check(
      'and lands on it',
      at.w === want.w && at.h === want.h,
      JSON.stringify(at)
    );
    await shotBoth(`14-same-${name}`);
    await shotOf(
      `14-same-${name}-close`,
      { x: 540, y: -50 },
      name === 'width' ? { x: 800, y: 300 } : { x: 1040, y: 140 }
    );
    await mouse('mouseReleased', to);
    await settle();
    check('and the markers go on release', none(await shown()));
    await evaluate(`${STORE()}.undo()`);
    await settle();
    const again = await handleAt(handle);
    const free = { x: again.x + by.x, y: again.y + by.y };
    await drag(again, free, 8, { hold: true, modifiers: EXACT });
    await settle();
    const exact = await nodeOf('size');
    check(
      'and with Cmd or Ctrl held nothing snaps and none is drawn',
      exact.w === 100 + by.x && exact.h === 60 + by.y && none(await shown()),
      `${JSON.stringify(exact)} ${say(await shown())}`
    );
    await letGo();
    await mouse('mouseReleased', free, EXACT);
    await settle();
  }

  // A new shape, placed.
  console.log('\nplacing');
  {
    await load();
    const arm = () =>
      evaluate(
        `${ED()}.place.arm({ shape: 'rect', label: 'New', w: 160, h: 60 })`
      );
    await arm();
    // Its middle three units right of top's, below it.
    const at = await toScreen({ x: 83, y: 220 });
    await mouse('mouseMoved', at);
    await settle();
    const held = await shown();
    const ghost = await evaluate<{ x: number; y: number } | null>(
      `(() => { const g = ${ED()}.getOverlay().ghost; return g ? { x: g.box.x, y: g.box.y } : null; })()`
    );
    check(
      'a shape about to be placed shows the lines it would stand on',
      held.guides.join() === 'align x,align x,align x' &&
        kinds(held) === 'align',
      say(held)
    );
    check(
      'and its ghost stands on them',
      ghost?.x === 0 && ghost.y === 190,
      JSON.stringify(ghost)
    );
    await shot('15-placing');
    await mouse('mousePressed', at);
    await mouse('mouseReleased', at);
    await settle();
    await need(
      `${ED()}.getGeometry()?.nodes.length === ${GUIDES.nodes.length + 1}`
    );
    const placed = (JSON.parse(await doc()) as DiagramDoc).nodes.find(
      n => n.label === 'New'
    );
    check(
      'where it is then placed, the lines gone',
      placed?.x === 0 && placed.y === 190 && none(await shown()),
      `${JSON.stringify(placed)} ${say(await shown())}`
    );
    await arm();
    const next = await toScreen({ x: 683, y: 320 });
    await mouse('mouseMoved', next, EXACT);
    await mouse('mousePressed', next, EXACT);
    await mouse('mouseReleased', next, EXACT);
    await settle();
    await need(
      `${ED()}.getGeometry()?.nodes.length === ${GUIDES.nodes.length + 2}`
    );
    const free = (JSON.parse(await doc()) as DiagramDoc).nodes
      .filter(n => n.label === 'New')
      .at(-1);
    check(
      'and with Cmd or Ctrl held it is placed where the pointer is, three units off a line',
      free?.x === 603 && free.y === 290 && none(await shown()),
      `${JSON.stringify(free)} ${say(await shown())}`
    );
  }

  // A bend of a line.
  console.log('\na bend');
  {
    await load();
    await evaluate(`${STORE()}.select(['pq'])`);
    await settle();
    const middle = await evaluate<Point>(
      `(() => { const m = ${ED()}.getOverlay().bends.find(b => b.middle); return { x: m.x, y: m.y }; })()`
    );
    const from = await toScreen(middle);
    // Three units right of tall's left edge, level with nothing.
    const to = await toScreen({ x: 903, y: 340 });
    const waypoint = async () => {
      const bends = (JSON.parse(await doc()) as DiagramDoc).edges[0]?.waypoints;
      return bends?.length === 1 ? bends[0] : undefined;
    };
    await drag(from, to, 8, { hold: true });
    await settle();
    const held = await shown();
    check(
      'a bend dragged to the edge of a box shows one line, not one for each of its sides',
      held.guides.join() === 'align x' &&
        kinds(held) === 'align' &&
        held.paths[0]?.moves === 1,
      say(held)
    );
    await shot('16-bend-one-line');
    await mouse('mouseReleased', to);
    await settle();
    const bent = await waypoint();
    check(
      'and lands on it, the line gone on release',
      bent?.x === 900 && bent.y === 340 && none(await shown()),
      `${JSON.stringify(bent)} ${say(await shown())}`
    );
    await evaluate(`${STORE()}.undo()`);
    await settle();
    await need(`${ED()}.getOverlay().bends.some(b => b.middle)`);
    await drag(from, to, 8, { hold: true, modifiers: EXACT });
    await settle();
    const quiet = none(await shown());
    await mouse('mouseReleased', to, EXACT);
    await settle();
    const exact = await waypoint();
    check(
      'and with Cmd or Ctrl held it goes where the pointer is, with no line',
      exact?.x === 903 && exact.y === 340 && quiet,
      JSON.stringify(exact)
    );
  }

  // The reach is in screen pixels, and markers keep their size on screen.
  console.log('\nzoomed out and in');
  for (const [zoom, off, lands] of [
    [0.5, 10, true],
    [2, 5, false],
    [2, 2, true],
  ] as const) {
    await load(zoom);
    const to = await dragNode('move', { x: -300 + off, y: -50 });
    const held = await shown();
    const at = await nodeOf('move');
    check(
      lands
        ? `at ${zoom * 100}% a box ${off} units off the lines snaps to them and all three are drawn`
        : `at ${zoom * 100}% a box ${off} units off the lines is out of reach, and none is drawn`,
      lands
        ? at.x === 0 && held.guides.length === 3 && kinds(held) === 'align'
        : at.x === off && none(held),
      `${JSON.stringify(at)} ${say(held)}`
    );
    if (lands) await shot(`17-three-lines-at-${zoom * 100}`);
    await mouse('mouseReleased', to);
    await settle();
  }
  for (const zoom of [0.5, 2]) {
    await load(zoom, '', { x: 540, y: -30 });
    await evaluate(`${STORE()}.select(['size'])`);
    await settle();
    const from = await handleAt('e');
    // Two screen pixels short of wide's width.
    const to = { x: from.x + 60 * zoom - 2, y: from.y };
    await drag(from, to, 8, { hold: true });
    await settle();
    const at = await nodeOf('size');
    // How far below the box its marker is, on screen.
    const below = await evaluate<number>(
      `(() => { const d = document.querySelector('[data-drawsmith-guide="size"]')?.getAttribute('d') ?? ''; const y = Number(d.split(/[ H]/)[1]); return (y - 60) * ${zoom}; })()`
    );
    check(
      `at ${zoom * 100}% a resize takes a neighbour's width, its marker as far from the box on screen as at 100%`,
      at.w === 160 && below === 32,
      `${JSON.stringify(at)}, ${below} px below`
    );
    await shot(`18-same-width-at-${zoom * 100}`);
    await mouse('mouseReleased', to);
    await settle();
  }

  // The host's switch: everything off, as the held key has it.
  console.log('\nsnapping turned off by the host');
  {
    await load(1, '?nosnapping');
    const to = await dragNode('move', { x: -297, y: -50 });
    const moved = await nodeOf('move');
    const quiet = none(await shown());
    await mouse('mouseReleased', to);
    await settle();
    await evaluate(`${STORE()}.select(['size'])`);
    await settle();
    const from = await handleAt('e');
    const end = { x: from.x + 57, y: from.y };
    await drag(from, end, 8, { hold: true });
    await settle();
    const sized = await nodeOf('size');
    check(
      'with snapping false on the page a move and a resize go where the pointer takes them, and nothing is drawn',
      moved.x === 3 && sized.w === 157 && quiet && none(await shown()),
      `${JSON.stringify(moved)} ${JSON.stringify(sized)}`
    );
    await mouse('mouseReleased', end);
    await settle();
    // Given another choice, the same session snaps from the next drag.
    await evaluate(`${ED()}.setSnapping({ sameSize: false })`);
    await evaluate(`${STORE()}.undo()`);
    await settle();
    const again = await handleAt('e');
    const wide = { x: again.x + 57, y: again.y };
    await drag(again, wide, 8, { hold: true });
    await settle();
    const plain = await nodeOf('size');
    check(
      'and with only sizes off a resize takes no width',
      plain.w === 157 && none(await shown()),
      JSON.stringify(plain)
    );
    await mouse('mouseReleased', wide);
    await settle();
  }

  // Inside frames and groups, as a person meets them.
  console.log('\nin frames and groups');
  {
    const place = () => load(1, '', { x: -20, y: -60 }, PLACES);
    /** The ids on the shown lines of `axis`, by side. */
    const linesOf = (axis: 'x' | 'y') =>
      evaluate<string[]>(
        `${ED()}.getOverlay().guides.filter(g => g.type === 'align' && g.axis === '${axis}').map(g => g.side + ' ' + g.boxes.map(b => b.id).join(' '))`
      );

    // A member set in the middle of a frame with bounds of its own.
    await place();
    // Its middle three units right of the frame's.
    const by = { x: 253 - 360, y: 0 };
    const to = await dragNode('m2', by);
    const held = await linesOf('x');
    const at = await nodeOf('m2');
    check(
      'a node in a frame with bounds of its own lines up with the middle of the frame',
      held.join() === 'center sized' && at.x === 200,
      `${JSON.stringify(at)} ${JSON.stringify(held)}`
    );
    await shot('20-frame-middle');
    await mouse('mouseReleased', to);
    await settle();
    check('and the line goes on release', none(await shown()));
    await evaluate(`${STORE()}.undo()`);
    await settle();
    const free = await dragNode('m2', by, EXACT);
    check(
      'and with Cmd or Ctrl held it goes where the pointer is, with no line',
      (await nodeOf('m2')).x === 203 && none(await shown()),
      JSON.stringify(await nodeOf('m2'))
    );
    await letGo();
    await mouse('mouseReleased', free, EXACT);
    await settle();

    // A fitted frame dragged by its title, its members going with it.
    await place();
    const box = (await geometry()).groups.find(g => g.id === 'fitted');
    if (!box) throw new Error('no fitted frame');
    const title = await toScreen({ x: box.x + 30, y: box.y + 10 });
    // Its left edge three units right of k's.
    const end = { x: title.x + 633 - box.x, y: title.y + 120 };
    await drag(title, end, 8, { hold: true });
    await settle();
    const moved = (await geometry()).groups.find(g => g.id === 'fitted');
    const on = await linesOf('x');
    check(
      'a frame dragged with its members lines up with a box outside, never with its own members',
      moved?.x === 630 &&
        on.some(l => l.split(' ').includes('k')) &&
        !on.some(l => / f[12]\b/.test(l)),
      `${JSON.stringify(moved)} ${JSON.stringify(on)}`
    );
    await shot('21-frame-with-members');
    await mouse('mouseReleased', end);
    await settle();

    // A group that is not drawn, dragged by one of its members.
    await place();
    // h1's left edge three units right of n's.
    const group = await dragNode('h1', { x: 308, y: 0 });
    const lined = await linesOf('x');
    const h1 = await nodeOf('h1');
    check(
      'a group that is not drawn moves by what it holds, onto the line its member reaches',
      h1.x === 395 && lined.join() === 'start n',
      `${JSON.stringify(h1)} ${JSON.stringify(lined)}`
    );
    await shot('22-group-not-drawn');
    await mouse('mouseReleased', group);
    await settle();

    // A line's end slid along a side: its own marks, no helper lines.
    await place();
    await evaluate(`${STORE()}.select(['st'])`);
    await settle();
    const k = await nodeOf('s1');
    const m1 = await nodeOf('s2');
    const endAt = await evaluate<Point>(
      `(() => { const p = ${ED()}.getGeometry().edges.find(e => e.id === 'st').points[0]; return { x: p.x, y: p.y }; })()`
    );
    const fromEnd = await toScreen(endAt);
    // Two units right of straight over s2's top middle.
    const straight = m1.x + m1.w / 2;
    const slideTo = await toScreen({ x: straight + 2, y: k.y + k.h });
    await drag(fromEnd, slideTo, 10, { hold: true });
    await settle();
    const slide = await evaluate<{ active: number; ticks: number }>(
      `(() => { const s = ${ED()}.getOverlay().connect?.slide; return { ticks: s?.ticks.length ?? 0, active: s?.ticks.findIndex(t => t.active) ?? -2 }; })()`
    );
    const quiet = none(await shown());
    await shot('23-end-slide');
    await mouse('mouseReleased', slideTo);
    await settle();
    const slid = (JSON.parse(await doc()) as DiagramDoc).edges[0];
    const want = (straight - k.x) / k.w;
    check(
      "an end slid along a side catches the place that makes its line straight on the side's own mark, and draws no helper line",
      slide.ticks === 2 &&
        slide.active === 1 &&
        quiet &&
        slid?.fromPort === 'bottom' &&
        Math.abs((slid.fromAt ?? -1) - want) < 0.01,
      `${JSON.stringify(slide)} ${JSON.stringify(slid)} want ${want}`
    );
  }

  // A right to left page: the canvas is not turned round, so every guide
  // stands where it does on a left to right page.
  console.log('\nright to left');
  {
    const drawnOf = () =>
      evaluate<string[]>(
        "[...document.querySelectorAll('.drawsmith-guides path')].map(p => p.getAttribute('data-drawsmith-guide') + ' ' + p.getAttribute('d'))"
      );
    const cases = async (rtl: boolean) => {
      const out: string[][] = [];
      const fresh = async () => {
        await load();
        if (!rtl) return;
        await evaluate(
          "document.documentElement.dir = 'rtl'; document.documentElement.lang = 'ar'; true"
        );
        await settle();
      };
      for (const [name, by] of [
        ['three-lines', { x: -297, y: -50 }],
        ['gaps', { x: 18, y: 233 }],
      ] as const) {
        await fresh();
        const to = await dragNode('move', by);
        out.push(await drawnOf());
        if (rtl) await shot(`24-rtl-${name}`);
        await mouse('mouseReleased', to);
        await settle();
      }
      await fresh();
      await evaluate(`${STORE()}.select(['size'])`);
      await settle();
      const from = await handleAt('e');
      const wide = { x: from.x + 57, y: from.y };
      await drag(from, wide, 8, { hold: true });
      await settle();
      out.push(await drawnOf());
      if (rtl) await shot('24-rtl-same-width');
      await mouse('mouseReleased', wide);
      await settle();
      const said = await evaluate<string>(
        "[...document.querySelectorAll('[role=status], [aria-live]')].map(e => e.textContent).join('|')"
      );
      out.push([said]);
      return out;
    };
    const ltr = await cases(false);
    const rtl = await cases(true);
    const dir = await evaluate<string>(
      `getComputedStyle(document.querySelector('.edit-canvas') ?? document.body).direction`
    );
    check(
      'with the page right to left, lines, gap marks and size marks are drawn where they are left to right',
      rtl
        .slice(0, 3)
        .every((r, i) => r.length > 0 && r.join() === ltr[i]?.join()),
      `${dir} ${JSON.stringify(rtl.slice(0, 3))} vs ${JSON.stringify(ltr.slice(0, 3))}`
    );
    check(
      'and a screen reader is told nothing about guides in either direction',
      !/guide|line up|aligned/i.test(`${ltr[3]?.join()} ${rtl[3]?.join()}`),
      `${ltr[3]?.join()} / ${rtl[3]?.join()}`
    );
  }

  // A finger: no key to hold, so only what it shows and where it lands.
  console.log('\nby touch');
  if (!browser.touch)
    console.log(
      "     not driven: a drag by one finger needs fingers Playwright's WebKit cannot make"
    );
  else {
    await load();
    const from = await centerOf('move');
    const to = { x: from.x - 297, y: from.y - 50 };
    const finger = (p: Point): Finger[] => [{ x: p.x, y: p.y, id: 1 }];
    await browser.touch('start', finger(from));
    for (let i = 1; i <= 12; i++) {
      await browser.touch(
        'move',
        finger({
          x: from.x + ((to.x - from.x) * i) / 12,
          y: from.y + ((to.y - from.y) * i) / 12,
        })
      );
      await Bun.sleep(16);
    }
    await settle();
    const held = await shown();
    const at = await nodeOf('move');
    check(
      'a box dragged by a finger shows the three lines',
      held.guides.join() === 'align x,align x,align x' &&
        kinds(held) === 'align',
      say(held)
    );
    check('and lands on them', at.x === 0 && at.y === 120, JSON.stringify(at));
    await shot('19-touch-three-lines');
    await browser.touch('end', []);
    await settle();
    check('and they go when the finger lifts', none(await shown()));
    await browser.stopTouch?.();
  }

  // The parts that follow share this page: give it back as it opens.
  await browser.goto(`${ORIGIN}/edit.html`);
  await ready();
  await evaluate('document.fonts.ready.then(() => true)');
  await settle();
}

if (import.meta.main) await runAlone(run);
