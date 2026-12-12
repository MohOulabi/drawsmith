// Turning a node by its rotate handle, resizing a turned node by its
// turned handles, and its bounds in the editor: snapping, the selection
// rectangle and its frame.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/rotate.ts                  (from playground)
//   bun scripts/edit/rotate.ts --engine webkit

import { ALT, type Finger, SHIFT } from '@drawsmith/checks/browser';
import { pageTouch } from '@drawsmith/checks/events';
import { holdFrames, percentile } from '@drawsmith/checks/timing';
import type { DiagramDoc, Geometry, Point, Rect } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  nodes: [
    { id: 'R', label: 'Turn me', x: 0, y: 0, w: 160, h: 60 },
    { id: 'S', label: 'Right', x: 360, y: 0, w: 120, h: 60 },
    { id: 'T', label: 'Below', x: 20, y: 280, w: 120, h: 60 },
  ],
  edges: [
    { id: 'rs', from: 'R', to: 'S' },
    { id: 'tr', from: 'T', to: 'R' },
  ],
};

interface Handle {
  x: number;
  y: number;
  cx: number;
  cy: number;
  angle: number;
  corner: Point;
}

/** How far `p` is from the outline of the box `b` turned by `angle`
 *  degrees about its centre, in canvas units. */
function offOutline(
  p: Point,
  b: { x: number; y: number; w: number; h: number },
  angle: number
): number {
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  const a = (-angle * Math.PI) / 180;
  const dx = p.x - cx;
  const dy = p.y - cy;
  // The point in the box's own frame, from its centre.
  const ox = dx * Math.cos(a) - dy * Math.sin(a);
  const oy = dx * Math.sin(a) + dy * Math.cos(a);
  const hw = b.w / 2;
  const hh = b.h / 2;
  const outside = Math.hypot(
    Math.max(0, Math.abs(ox) - hw),
    Math.max(0, Math.abs(oy) - hh)
  );
  if (outside > 0) return outside;
  return Math.min(hw - Math.abs(ox), hh - Math.abs(oy));
}

/** Turning a node by its rotate handle. */
export async function run(page: EditPage): Promise<void> {
  const {
    browser,
    evaluate,
    settle,
    until,
    need,
    shot,
    ED,
    STORE,
    doc,
    geometry,
    toScreen,
    mouse,
    click,
    drag,
    key,
    chooseSample,
    timeWork,
    frameTimes,
    ORIGIN,
    ready,
    EXACT,
    check,
  } = page;

  console.log('\nturning a node by its handle');
  await browser.goto(`${ORIGIN}/edit.html`);
  await ready();
  await evaluate(`${STORE()}.load(${JSON.stringify(DOC)})`);
  await need(`${ED()}.getGeometry()?.nodes.length === 3`);
  await evaluate(`${ED()}.viewport.set({ x: 360, y: 260, zoom: 1 })`);
  await settle();

  const handle = () =>
    evaluate<Handle | null>(
      `(() => { const h = ${ED()}.getOverlay().rotate; return h && { x: h.x, y: h.y, cx: h.cx, cy: h.cy, angle: h.angle, corner: { x: h.corner.x, y: h.corner.y } }; })()`
    );
  const angleIn = async (): Promise<number | undefined> =>
    (JSON.parse(await doc()) as DiagramDoc).nodes.find(n => n.id === 'R')
      ?.angle;
  const turnOf = () =>
    evaluate<string | null>(
      `(() => { const g = document.querySelector('.edit-canvas [data-drawsmith-kind="node"][data-drawsmith-id="R"]'); const inner = g && [...g.querySelectorAll('g')].find(e => (e.getAttribute('transform') || '').startsWith('rotate(')); return inner ? inner.getAttribute('transform') : null; })()`
    );
  const hintText = () =>
    evaluate<string | null>(
      "document.querySelector('.edit-canvas .drawsmith-hint')?.textContent ?? null"
    );
  const said = () =>
    evaluate<string>(
      "document.querySelector('.edit-canvas [role=\"status\"]')?.textContent ?? ''"
    );
  /** A path round the node's centre on screen, from the handle, turning
   *  `degrees` clockwise. Its points are on whole pixels, since WebKit
   *  gives a page mouse events at whole pixels and drops the rest, which
   *  turns a drag of 88 degrees into one of 89 there. `turn` is the turn
   *  in whole degrees that the points as sent ask for. */
  const arc = async (h: Handle, degrees: number) => {
    const c = await toScreen({ x: h.cx, y: h.cy });
    const handleAt = await toScreen({ x: h.x, y: h.y });
    const r = Math.hypot(handleAt.x - c.x, handleAt.y - c.y);
    const start = Math.atan2(handleAt.y - c.y, handleAt.x - c.x);
    const whole = (p: Point): Point => ({
      x: Math.round(p.x),
      y: Math.round(p.y),
    });
    const path = (t: number): Point => {
      const a = start + (degrees * t * Math.PI) / 180;
      return whole({ x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) });
    };
    const from = whole(handleAt);
    const bearing = (p: Point) =>
      (Math.atan2(p.y - c.y, p.x - c.x) * 180) / Math.PI;
    const end = path(1);
    return {
      from,
      path,
      turn: Math.round((((bearing(end) - bearing(from)) % 360) + 360) % 360),
    };
  };
  /** Ends at node `id` that are off its turned outline, in geometry `g`. */
  const endsOff = (g: Geometry, id: string): string[] => {
    const b = g.nodes.find(n => n.id === id);
    if (!b) return [`no box for ${id}`];
    const out: string[] = [];
    for (const e of DOC.edges) {
      const p = g.edges.find(x => x.id === e.id);
      if (!p) continue;
      const ends = [
        ...(e.from === id ? [p.points[0]] : []),
        ...(e.to === id ? [p.points.at(-1)] : []),
      ];
      for (const q of ends)
        if (q && offOutline(q, b, b.angle ?? 0) > 1.5)
          out.push(`${e.id} at (${q.x}, ${q.y})`);
    }
    return out;
  };

  // The handle.
  await evaluate(`${STORE()}.select(['R'])`);
  await settle();
  const h0 = await handle();
  const zoom = await evaluate<number>(`${ED()}.viewport.get().zoom`);
  const out = 22 / zoom / Math.SQRT2;
  check(
    'a selected node shows its rotate handle off its top right corner',
    !!h0 &&
      Math.abs(h0.x - (160 + out)) < 0.01 &&
      Math.abs(h0.y + out) < 0.01 &&
      (await evaluate<number>(
        "document.querySelectorAll('.edit-canvas .drawsmith-rotate circle').length"
      )) === 1,
    h0 ? `at (${h0.x.toFixed(2)}, ${h0.y.toFixed(2)})` : 'none'
  );
  if (!h0) return;
  await mouse('mouseMoved', await toScreen(h0));
  await settle();
  const cursor = await evaluate<string>(
    "getComputedStyle(document.querySelector('.edit-canvas svg')).cursor"
  );
  check(
    'the handle shows a turning cursor',
    cursor.startsWith('url(') && cursor.endsWith('grab'),
    cursor.slice(0, 24)
  );
  await shot('rotate-01-handle');

  // A quarter turn, with the lines following.
  const beforeDoc = await doc();
  const routesBefore = JSON.stringify((await geometry()).edges);
  const quarter = await arc(h0, 90);
  const seen: string[] = [];
  const offWhile: string[] = [];
  let midTurn: string | null = null;
  let picturesTaken = 0;
  await drag(quarter.from, quarter.from, 24, {
    hold: true,
    path: quarter.path,
    each: async step => {
      if (step % 6 !== 0) return;
      const text = await hintText();
      if (text) seen.push(text);
      if (step === 12) midTurn = await turnOf();
      offWhile.push(
        ...endsOff(await geometry(), 'R').map(o => `${step}: ${o}`)
      );
      if (step === 6 || step === 12 || step === 18) {
        picturesTaken++;
        await shot(`rotate-0${1 + picturesTaken}-turning-${step}`);
      }
    },
  });
  check(
    'the angle is shown by the pointer while turning',
    seen.length >= 3 && seen.every(t => /^\d+°$/.test(t)),
    seen.join(', ')
  );
  check(
    'the drawn node carries the turn while it is dragged',
    !!midTurn && /^rotate\((4[0-9]|5[0-9]) 80 30\)$/.test(midTurn),
    String(midTurn)
  );
  check(
    'its lines end on the turned outline while it turns',
    offWhile.length === 0,
    offWhile.slice(0, 3).join('; ')
  );
  await mouse('mouseReleased', quarter.path(1));
  await settle();
  await settle();
  const g1 = await geometry();
  check(
    'a quarter circle turns the node a quarter turn',
    (await angleIn()) === 90 && (await turnOf()) === 'rotate(90 80 30)',
    `${await angleIn()}, ${await turnOf()}`
  );
  const off = endsOff(g1, 'R');
  check(
    'a connected line ends on the turned outline after the drop',
    off.length === 0 && JSON.stringify(g1.edges) !== routesBefore,
    off.join('; ')
  );
  check(
    'the angle is said on release',
    (await said()).includes('90°'),
    await said()
  );
  check('the readout is gone once the drag ends', (await hintText()) === null);
  await shot('rotate-05-turned');
  await evaluate(`${STORE()}.undo()`);
  await need(
    `!('angle' in ${ED()}.getGeometry().nodes.find(n => n.id === 'R'))`
  );
  await settle();
  check(
    'one undo puts the document and its routes back',
    (await doc()) === beforeDoc &&
      JSON.stringify((await geometry()).edges) === routesBefore
  );
  await evaluate(`${STORE()}.redo()`);
  await need(
    `${ED()}.getGeometry().nodes.find(n => n.id === 'R').angle === 90`
  );
  check('redo turns it again', (await angleIn()) === 90);
  await evaluate(`${STORE()}.undo()`);
  await need(
    `!('angle' in ${ED()}.getGeometry().nodes.find(n => n.id === 'R'))`
  );
  await settle();

  // Shift steps by 15 degrees; Escape takes a turn back.
  {
    const h = await handle();
    if (!h) throw new Error('no handle');
    const a = await arc(h, 37);
    await drag(a.from, a.path(1), 12, { path: a.path, modifiers: SHIFT });
    await settle();
    check('Shift turns by steps of 15 degrees', (await angleIn()) === 30);
    await evaluate(`${STORE()}.undo()`);
    await need(
      `!('angle' in ${ED()}.getGeometry().nodes.find(n => n.id === 'R'))`
    );
    await settle();
    const free = await arc(h, 88);
    await drag(free.from, free.path(1), 16, { path: free.path });
    check(
      'a turn near a quarter turn is pulled onto it',
      (await angleIn()) === 90
    );
    await evaluate(`${STORE()}.undo()`);
    await need(
      `!('angle' in ${ED()}.getGeometry().nodes.find(n => n.id === 'R'))`
    );
    await settle();
    await drag(free.from, free.path(1), 16, {
      path: free.path,
      modifiers: EXACT,
    });
    check(
      'Cmd or Ctrl frees it from the pull',
      free.turn !== 90 && (await angleIn()) === free.turn,
      `${await angleIn()}, asked ${free.turn}`
    );
    await evaluate(`${STORE()}.undo()`);
    await need(
      `!('angle' in ${ED()}.getGeometry().nodes.find(n => n.id === 'R'))`
    );
    await settle();
    const before = await doc();
    const e = await arc(h, 50);
    await drag(e.from, e.from, 10, { path: e.path, hold: true });
    const turning = await angleIn();
    await key('Escape', 'Escape', 27);
    await mouse('mouseReleased', e.path(1));
    await settle();
    check(
      'Escape takes the turn back',
      turning === e.turn &&
        (await doc()) === before &&
        (await turnOf()) === null &&
        !(await evaluate<boolean>(`${STORE()}.getState().canUndo`)),
      `${turning} while turning`
    );
  }

  // The text field over a turned node's label is turned with it, so the
  // words are edited where they are drawn.
  {
    const TURNED: DiagramDoc = {
      ...DOC,
      nodes: DOC.nodes.map(n => (n.id === 'R' ? { ...n, angle: 30 } : n)),
    };
    await evaluate(`${STORE()}.load(${JSON.stringify(TURNED)})`);
    await need(
      `${ED()}.getGeometry()?.nodes.find(n => n.id === 'R')?.angle === 30`
    );
    await evaluate(`${ED()}.viewport.set({ x: 360, y: 260, zoom: 1 })`);
    await settle();
    const label = () =>
      evaluate<{ x: number; y: number } | null>(
        `(() => { const t = document.querySelector('.edit-canvas [data-drawsmith-part=node][data-drawsmith-id="R"] text'); if (!t) return null; const r = t.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`
      );
    const drawnLabel = await label();
    const middle = await toScreen({ x: 80, y: 30 });
    for (const clickCount of [1, 2])
      for (const type of ['mousePressed', 'mouseReleased'] as const)
        await mouse(type, middle, 0, false, { clickCount });
    await settle();
    const field = await evaluate<{
      rotate: string;
      x: number;
      y: number;
      focused: boolean;
    } | null>(
      `(() => { const t = document.querySelector('.drawsmith-text-field'); if (!t) return null; const r = t.getBoundingClientRect(); return { rotate: getComputedStyle(t).rotate, x: r.left + r.width / 2, y: r.top + r.height / 2, focused: document.activeElement === t }; })()`
    );
    check(
      'a double click on a node turned 30 degrees opens its field turned with it, over the label',
      !!field &&
        !!drawnLabel &&
        field.rotate === '30deg' &&
        field.focused &&
        Math.hypot(field.x - drawnLabel.x, field.y - drawnLabel.y) <= 2,
      `${JSON.stringify(field)}, label at ${JSON.stringify(drawnLabel)}`
    );
    await browser.insertText('Turned words');
    await settle();
    await shot('rotate-20-text-field');
    await key('Enter', 'Enter', 13);
    await settle();
    const node = (JSON.parse(await doc()) as DiagramDoc).nodes.find(
      n => n.id === 'R'
    );
    const typed = await label();
    check(
      'what is typed there lands in the label, drawn turned where it was typed',
      node?.label === 'Turned words' &&
        node.angle === 30 &&
        !!typed &&
        !!field &&
        Math.hypot(typed.x - field.x, typed.y - field.y) <= 2,
      `${node?.label}, drawn at ${JSON.stringify(typed)}`
    );
  }

  // Connection points stand off a turned node's turned sides, a line drawn
  // from one leaves from there, and an end slides along a turned side.
  {
    const TURNED: DiagramDoc = {
      ...DOC,
      nodes: DOC.nodes.map(n => (n.id === 'R' ? { ...n, angle: 30 } : n)),
      edges: [],
    };
    await evaluate(`${STORE()}.load(${JSON.stringify(TURNED)})`);
    await need(
      `${ED()}.getGeometry()?.nodes.find(n => n.id === 'R')?.angle === 30`
    );
    await evaluate(`${ED()}.viewport.set({ x: 360, y: 260, zoom: 1 })`);
    await settle();
    await evaluate(`${STORE()}.select(['R'])`);
    await settle();
    const z = await evaluate<number>(`${ED()}.viewport.get().zoom`);
    /** `p` in R's own frame, before its 30 degree turn. */
    const own = (p: Point): Point => {
      const a = (-30 * Math.PI) / 180;
      const dx = p.x - 80;
      const dy = p.y - 30;
      return {
        x: 80 + dx * Math.cos(a) - dy * Math.sin(a),
        y: 30 + dx * Math.sin(a) + dy * Math.cos(a),
      };
    };
    /** `p`, a point in R's own frame, on the page. */
    const page = (p: Point): Point => {
      const a = (30 * Math.PI) / 180;
      const dx = p.x - 80;
      const dy = p.y - 30;
      return {
        x: 80 + dx * Math.cos(a) - dy * Math.sin(a),
        y: 30 + dx * Math.sin(a) + dy * Math.cos(a),
      };
    };
    const points = await evaluate<
      { id: string; port: string; x: number; y: number }[]
    >(`JSON.parse(JSON.stringify(${ED()}.getOverlay().connect?.ports ?? []))`);
    const off = 20 / z;
    const want: Record<string, Point> = {
      top: { x: 80, y: -off },
      right: { x: 160 + off, y: 30 },
      bottom: { x: 80, y: 60 + off },
      left: { x: -off, y: 30 },
    };
    const misses = Object.entries(want).flatMap(([side, w]) => {
      const p = points.find(q => q.id === 'R' && q.port === side);
      if (!p) return [`${side} missing`];
      const o = own(p);
      return Math.hypot(o.x - w.x, o.y - w.y) < 0.5
        ? []
        : [
            `${side} at (${o.x.toFixed(1)}, ${o.y.toFixed(1)}) in its own frame`,
          ];
    });
    check(
      "a turned node's connection points stand off its turned sides",
      misses.length === 0,
      misses.join('; ')
    );
    await shot('rotate-08-points');

    // A line drawn from the turned right side's point to S.
    const right = points.find(q => q.id === 'R' && q.port === 'right');
    if (right) {
      const g0 = await geometry();
      const sBox = g0.nodes.find(n => n.id === 'S');
      const target = sBox && { x: sBox.x + sBox.w / 2, y: sBox.y + sBox.h / 2 };
      if (target) await drag(await toScreen(right), await toScreen(target), 12);
      await settle();
      const made = (JSON.parse(await doc()) as DiagramDoc).edges[0];
      const g1 = await geometry();
      const path = made && g1.edges.find(e => e.id === made.id);
      const first = path?.points[0];
      const at = first && own(first);
      check(
        "a line drawn from a turned side's point leaves from there",
        !!made &&
          made.from === 'R' &&
          made.to === 'S' &&
          made.fromPort === 'right' &&
          !!at &&
          Math.abs(at.x - 160) < 0.6 &&
          Math.abs(at.y - 30) < 0.6,
        JSON.stringify({ made, at })
      );
      await shot('rotate-09-line-from-point');

      // Its end slid along the turned right side, from its middle to a
      // fifth of the way down.
      if (made) {
        await evaluate(`${STORE()}.select([${JSON.stringify(made.id)}])`);
        await settle();
        const handleNow = () =>
          evaluate<{ x: number; y: number } | null>(
            `(() => { const h = ${ED()}.getOverlay().connect?.ends.find(e => e.end === 'from'); return h ? { x: h.x, y: h.y } : null; })()`
          );
        const start = await handleNow();
        const along = (t: number): Point => page({ x: 163, y: 30 - t * 18 });
        const screens: Point[] = [];
        for (let i = 0; i <= 10; i++)
          screens.push(await toScreen(along(i / 10)));
        const onSide: string[] = [];
        if (start) {
          const from = await toScreen(start);
          await mouse('mouseMoved', from);
          await mouse('mousePressed', from);
          for (const p of screens) {
            await mouse('mouseMoved', p, 0, true);
            await Bun.sleep(16);
            await settle();
            const h = await handleNow();
            const o = h && own(h);
            if (!o || Math.abs(o.x - 160) > 1 || o.y < -0.5 || o.y > 60.5)
              onSide.push(
                o ? `(${o.x.toFixed(1)}, ${o.y.toFixed(1)})` : 'none'
              );
          }
          await shot('rotate-10-end-sliding');
          await mouse('mouseReleased', screens.at(-1) as Point);
          await settle();
        }
        const slid = (JSON.parse(await doc()) as DiagramDoc).edges.find(
          e => e.id === made.id
        );
        const g2 = await geometry();
        const p2 = g2.edges.find(e => e.id === made.id)?.points[0];
        const o2 = p2 && own(p2);
        check(
          'an end slides along a turned side in its own frame, and the drop holds that side and place',
          !!start &&
            onSide.length === 0 &&
            slid?.fromPort === 'right' &&
            Math.abs((slid.fromAt ?? -1) - 0.2) < 0.03 &&
            !!o2 &&
            Math.abs(o2.x - 160) < 0.6 &&
            Math.abs(o2.y - 12) < 1.5,
          JSON.stringify({ onSide, slid, o2 })
        );
        await shot('rotate-11-end-slid');
      }
    }
  }

  // A turned node dragged by its body moves with the pointer.
  const followsPointer = async (id: string): Promise<string> => {
    const g = await geometry();
    const b = g.nodes.find(n => n.id === id);
    if (!b) return 'no box';
    const c = await toScreen({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
    const middle = () =>
      evaluate<Point>(
        `(() => { const r = document.querySelector('.edit-canvas [data-drawsmith-kind="node"][data-drawsmith-id="${id}"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`
      );
    const m0 = await middle();
    const by = { x: 90, y: 50 };
    await drag(c, { x: c.x + by.x, y: c.y + by.y }, 12, {
      hold: true,
      modifiers: EXACT,
    });
    await settle();
    const m1 = await middle();
    await mouse('mouseReleased', { x: c.x + by.x, y: c.y + by.y }, EXACT);
    await settle();
    const m2 = await middle();
    const miss = Math.max(
      Math.abs(m1.x - m0.x - by.x),
      Math.abs(m1.y - m0.y - by.y),
      Math.abs(m2.x - m0.x - by.x),
      Math.abs(m2.y - m0.y - by.y)
    );
    return miss <= 2 ? '' : `moved by (${m1.x - m0.x}, ${m1.y - m0.y})`;
  };
  await evaluate(
    `${STORE()}.apply([{ op: 'update', id: 'R', set: { angle: 30 } }])`
  );
  await need(
    `${ED()}.getGeometry().nodes.find(n => n.id === 'R').angle === 30`
  );
  await evaluate(`${STORE()}.clearSelection()`);
  await settle();
  const small = await followsPointer('R');
  check(
    'a turned node dragged by its body moves with the pointer',
    small === '',
    small
  );

  // A turned node's handles, resizing it, and its bounds.
  {
    /** The four corners of R as drawn, from its box and angle. */
    const cornersOf = (g: Geometry, id: string): Point[] => {
      const b = g.nodes.find(n => n.id === id);
      if (!b) return [];
      const a = ((b.angle ?? 0) * Math.PI) / 180;
      const cx = b.x + b.w / 2;
      const cy = b.y + b.h / 2;
      return [
        { x: b.x, y: b.y },
        { x: b.x + b.w, y: b.y },
        { x: b.x + b.w, y: b.y + b.h },
        { x: b.x, y: b.y + b.h },
      ].map(p => ({
        x: cx + (p.x - cx) * Math.cos(a) - (p.y - cy) * Math.sin(a),
        y: cy + (p.x - cx) * Math.sin(a) + (p.y - cy) * Math.cos(a),
      }));
    };
    /** The corners of R as drawn on screen, read from the page: the box
     *  of its turned group's contents through that group's own matrix. */
    const drawnCorners = () =>
      evaluate<Point[]>(
        `(() => { const g = document.querySelector('.edit-canvas [data-drawsmith-kind="node"][data-drawsmith-id="R"]'); const inner = g && ([...g.querySelectorAll('g')].find(e => (e.getAttribute('transform') || '').startsWith('rotate(')) || g); if (!inner) return []; const b = inner.getBBox(); const m = inner.getScreenCTM(); return [[b.x, b.y], [b.x + b.width, b.y], [b.x + b.width, b.y + b.height], [b.x, b.y + b.height]].map(([px, py]) => { const p = new DOMPoint(px, py).matrixTransform(m); return { x: p.x, y: p.y }; }); })()`
      );
    const handlesNow = () =>
      evaluate<{ handle: string; x: number; y: number; angle?: number }[]>(
        `JSON.parse(JSON.stringify(${ED()}.getOverlay().handles))`
      );
    /** The corner indices a plain drag of each handle holds still. */
    const HELD: Record<string, number[]> = {
      nw: [2],
      ne: [3],
      se: [0],
      sw: [1],
      n: [2, 3],
      e: [0, 3],
      s: [0, 1],
      w: [1, 2],
    };
    /** Which way each handle points in the node's own frame. */
    const WAY: Record<string, Point> = {
      nw: { x: -1, y: -1 },
      ne: { x: 1, y: -1 },
      se: { x: 1, y: 1 },
      sw: { x: -1, y: 1 },
      n: { x: 0, y: -1 },
      e: { x: 1, y: 0 },
      s: { x: 0, y: 1 },
      w: { x: -1, y: 0 },
    };
    const turnTo = async (angle: number) => {
      await evaluate(`${STORE()}.load(${JSON.stringify(DOC)})`);
      await need(`${ED()}.getGeometry()?.nodes.length === 3`);
      await evaluate(
        `${STORE()}.apply([{ op: 'update', id: 'R', set: { angle: ${angle} } }])`
      );
      await need(
        `${ED()}.getGeometry().nodes.find(n => n.id === 'R').angle === ${angle}`
      );
      await evaluate(`${ED()}.viewport.set({ x: 560, y: 360, zoom: 1.5 })`);
      await evaluate(`${STORE()}.select(['R'])`);
      await settle();
    };

    await turnTo(30);
    const turnedHandles = await handlesNow();
    const turnedSquares = await evaluate<number>(
      "[...document.querySelectorAll('.edit-canvas [data-drawsmith-handle]')].filter(e => (e.getAttribute('transform') || '').startsWith('rotate(30 ')).length"
    );
    check(
      'a turned node shows eight handles, each square turned with it',
      turnedHandles.length === 8 &&
        turnedHandles.every(h => h.angle === 30) &&
        turnedSquares === 8,
      `${turnedHandles.length} handles, ${turnedSquares} drawn turned`
    );
    await shot('rotate-12-turned-handles');

    // The cursor follows the turn: the east handle of a node turned a
    // quarter faces down the page.
    await turnTo(90);
    {
      const e = (await handlesNow()).find(h => h.handle === 'e');
      if (e) await mouse('mouseMoved', await toScreen(e));
      await settle();
      const c = await evaluate<string>(
        "getComputedStyle(document.querySelector('.edit-canvas svg')).cursor"
      );
      check(
        'over a turned handle the cursor is the one for the way it faces',
        c === 'ns-resize',
        c
      );
    }

    // Every handle at five angles: a plain drag holds the opposite corner
    // or edge where it is drawn on screen, read from the drawn outline.
    const misses: string[] = [];
    for (const angle of [30, 45, 90, 135, 200]) {
      for (const name of Object.keys(HELD)) {
        await turnTo(angle);
        const before = await drawnCorners();
        const m = (await handlesNow()).find(h => h.handle === name);
        if (!m || before.length !== 4) {
          misses.push(`${name} at ${angle}: no handle or outline`);
          continue;
        }
        const a = (angle * Math.PI) / 180;
        const w = WAY[name] as Point;
        // 36 screen pixels outward along the handle's own way, turned.
        const out = {
          x: (w.x * Math.cos(a) - w.y * Math.sin(a)) * 36,
          y: (w.x * Math.sin(a) + w.y * Math.cos(a)) * 36,
        };
        const from = await toScreen(m);
        const start = { x: Math.round(from.x), y: Math.round(from.y) };
        const end = {
          x: Math.round(start.x + out.x),
          y: Math.round(start.y + out.y),
        };
        await drag(start, end, 16, { hold: true });
        await settle();
        const during = await drawnCorners();
        if (name === 'se' || name === 'e')
          await shot(`rotate-13-resize-${angle}-${name}`);
        await mouse('mouseReleased', end);
        await settle();
        await settle();
        const after = await drawnCorners();
        for (const i of HELD[name] as number[]) {
          const p = before[i] as Point;
          for (const [when, q] of [
            ['while dragged', during[i]],
            ['after', after[i]],
          ] as const)
            if (!q || Math.hypot(q.x - p.x, q.y - p.y) > 1)
              misses.push(
                `${name} at ${angle} ${when}: corner ${i} from (${p.x.toFixed(1)}, ${p.y.toFixed(1)}) to (${q?.x.toFixed(1)}, ${q?.y.toFixed(1)})`
              );
        }
        const grew = cornersOf(await geometry(), 'R');
        if (grew.length !== 4) misses.push(`${name} at ${angle}: no box`);
      }
    }
    check(
      'resizing a turned node from each handle at 30, 45, 90, 135 and 200 degrees keeps the opposite corner or edge in place on screen',
      misses.length === 0,
      misses.slice(0, 4).join('; ')
    );

    // Alt keeps the centre, Shift the proportions.
    await turnTo(45);
    {
      const g0 = await geometry();
      const r0 = g0.nodes.find(n => n.id === 'R');
      const m = (await handlesNow()).find(h => h.handle === 'se');
      if (r0 && m) {
        const from = await toScreen(m);
        const start = { x: Math.round(from.x), y: Math.round(from.y) };
        const end = { x: start.x + 30, y: start.y + 18 };
        await drag(start, end, 12, { modifiers: ALT });
        await settle();
        const r1 = (await geometry()).nodes.find(n => n.id === 'R');
        check(
          'Alt resizes a turned node about its centre',
          !!r1 &&
            r1.w !== r0.w &&
            Math.abs(r1.x + r1.w / 2 - (r0.x + r0.w / 2)) < 0.02 &&
            Math.abs(r1.y + r1.h / 2 - (r0.y + r0.h / 2)) < 0.02,
          JSON.stringify({ r0, r1 })
        );
        await shot('rotate-14-alt');
      }
    }
    await turnTo(45);
    {
      const r0 = (await geometry()).nodes.find(n => n.id === 'R');
      const m = (await handlesNow()).find(h => h.handle === 'se');
      if (r0 && m) {
        const from = await toScreen(m);
        const start = { x: Math.round(from.x), y: Math.round(from.y) };
        await drag(start, { x: start.x + 40, y: start.y + 4 }, 12, {
          modifiers: SHIFT,
        });
        await settle();
        const r1 = (await geometry()).nodes.find(n => n.id === 'R');
        check(
          'Shift keeps a turned node’s proportions',
          !!r1 && r1.w > r0.w && Math.abs(r1.w / r1.h - r0.w / r0.h) < 0.05,
          JSON.stringify({ r0, r1 })
        );
        await shot('rotate-15-shift');
      }
    }

    // A neighbour snaps to the turned node's bounds, with a guide. R
    // turned a quarter is drawn from -50 to 110 down; S's top is brought
    // 3 units below that.
    await turnTo(90);
    {
      await evaluate(`${STORE()}.select(['S'])`);
      await settle();
      const g = await geometry();
      const s0 = g.nodes.find(n => n.id === 'S');
      if (s0) {
        const c = await toScreen({ x: s0.x + s0.w / 2, y: s0.y + s0.h / 2 });
        const z = await evaluate<number>(`${ED()}.viewport.get().zoom`);
        const to = {
          x: Math.round(c.x),
          y: Math.round(c.y + (-47 - s0.y) * z),
        };
        let guides = 0;
        await drag({ x: Math.round(c.x), y: Math.round(c.y) }, to, 14, {
          hold: true,
        });
        await settle();
        guides = await evaluate<number>(`${ED()}.getOverlay().guides.length`);
        await shot('rotate-16-snap-to-bounds');
        await mouse('mouseReleased', to);
        await settle();
        const s1 = (await geometry()).nodes.find(n => n.id === 'S');
        check(
          'a node snaps to a turned node by its bounds, with a guide',
          guides > 0 && s1?.y === -50,
          `${guides} guides, top at ${s1?.y}`
        );
      }
    }

    // The selection rectangle selects it by its bounds.
    await turnTo(90);
    {
      await evaluate(`${STORE()}.clearSelection()`);
      await settle();
      const a = await toScreen({ x: 45, y: -60 });
      const b = await toScreen({ x: 118, y: 120 });
      await drag(
        { x: Math.round(a.x), y: Math.round(a.y) },
        { x: Math.round(b.x), y: Math.round(b.y) },
        10,
        { hold: true }
      );
      await shot('rotate-17-marquee');
      await mouse('mouseReleased', { x: Math.round(b.x), y: Math.round(b.y) });
      await settle();
      const sel = await evaluate<string[]>(
        `[...${STORE()}.getState().selection]`
      );
      check(
        'the selection rectangle selects a turned node by its bounds',
        sel.length === 1 && sel[0] === 'R',
        sel.join()
      );
    }

    // A frame grows to hold it as it turns.
    {
      const framed: DiagramDoc = {
        ...DOC,
        nodes: DOC.nodes.map(n => (n.id === 'R' ? { ...n, group: 'F' } : n)),
        groups: [{ id: 'F', label: 'Frame' }],
      };
      await evaluate(`${STORE()}.load(${JSON.stringify(framed)})`);
      await need(`${ED()}.getGeometry()?.groups.length === 1`);
      await evaluate(`${ED()}.viewport.set({ x: 560, y: 360, zoom: 1.5 })`);
      await evaluate(`${STORE()}.select(['R'])`);
      await settle();
      const h = await handle();
      if (h) {
        const a = await arc(h, 45);
        await drag(a.from, a.path(1), 16, { path: a.path, modifiers: SHIFT });
        await settle();
        await settle();
      }
      const g = await geometry();
      const f = g.groups.find(x => x.id === 'F');
      const corners = cornersOf(g, 'R');
      const inside =
        !!f &&
        corners.length === 4 &&
        corners.every(
          p =>
            p.x >= f.x - 0.01 &&
            p.x <= f.x + f.w + 0.01 &&
            p.y >= f.y - 0.01 &&
            p.y <= f.y + f.h + 0.01
        );
      check(
        'a frame grows to hold a node as it turns',
        (await angleIn()) === 45 && inside,
        JSON.stringify({ f, corners })
      );
      await shot('rotate-18-frame');
    }
  }

  // By touch: the handle stands further out, and a finger turns it.
  {
    await evaluate(`${STORE()}.load(${JSON.stringify(DOC)})`);
    await need(`${ED()}.getGeometry()?.nodes.length === 3`);
    await settle();
    let id = 100;
    const touch = async (kind: 'start' | 'move' | 'end', points: Point[]) => {
      const fingers: Finger[] = points.map(p => ({ x: p.x, y: p.y, id }));
      if (browser.touch) await browser.touch(kind, fingers);
      else await evaluate(pageTouch(kind, fingers));
    };
    const g = await geometry();
    const r = g.nodes.find(n => n.id === 'R');
    if (!r) throw new Error('no R');
    const centre = await toScreen({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
    await touch('start', [centre]);
    await touch('end', []);
    await settle();
    const h = await handle();
    const z = await evaluate<number>(`${ED()}.viewport.get().zoom`);
    check(
      'for a finger the handle stands 30 px out',
      !!h && Math.abs(h.x - (160 + 30 / z / Math.SQRT2)) < 0.01,
      h ? `at (${h.x.toFixed(2)}, ${h.y.toFixed(2)})` : 'none'
    );
    if (h) {
      const a = await arc(h, 90);
      id++;
      await touch('start', [a.from]);
      for (let i = 1; i <= 16; i++) {
        await touch('move', [a.path(i / 16)]);
        await Bun.sleep(16);
      }
      await touch('end', []);
      await settle();
      check(
        'a finger on the handle turns the node',
        (await angleIn()) === 90,
        String(await angleIn())
      );
      await shot('rotate-06-touch');
    }
    await click({ x: 1300, y: 860 });
  }

  // 2,000 nodes: a turned node dragged by its body, and turning one.
  await chooseSample('large');
  const largeReady = await until(
    `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry().nodes.length === 2000`,
    120_000
  );
  check('the 2,000-node sample is drawn', largeReady);
  if (!largeReady) return;
  await Bun.sleep(500);
  const gl = await geometry();
  const b = gl.nodes[1000];
  if (!b) return;
  await evaluate(
    `(() => { const v = ${ED()}.viewport; const r = document.querySelector('.edit-canvas svg').getBoundingClientRect(); v.set({ x: r.width / 2 - ${b.x + b.w / 2}, y: r.height / 2 - ${b.y + b.h / 2}, zoom: 1 }); })()`
  );
  await evaluate(
    `${STORE()}.apply([{ op: 'update', id: ${JSON.stringify(b.id)}, set: { angle: 30 } }])`
  );
  await need(
    `${ED()}.getGeometry().nodes.find(n => n.id === ${JSON.stringify(b.id)}).angle === 30`,
    60_000
  );
  await settle();
  const large = await followsPointer(b.id);
  check(
    'at 2,000 nodes a turned node dragged by its body moves with the pointer',
    large === '',
    large
  );
  await shot('rotate-07-2000-moved');
  {
    // Its lines, carried and not routed at this size, end on its turned
    // outline while it is dragged.
    const id = b.id;
    const g = await geometry();
    const box = g.nodes.find(n => n.id === id);
    const lines = (JSON.parse(await doc()) as DiagramDoc).edges.filter(
      e => e.from === id || e.to === id
    );
    if (box && lines.length > 0) {
      const c = await toScreen({ x: box.x + box.w / 2, y: box.y + box.h / 2 });
      const from = { x: Math.round(c.x), y: Math.round(c.y) };
      const to = { x: from.x + 70, y: from.y - 40 };
      await drag(from, to, 12, { hold: true, modifiers: EXACT });
      await settle();
      const now = await geometry();
      const nb = now.nodes.find(n => n.id === id);
      const off: string[] = [];
      for (const e of lines) {
        const path = now.edges.find(x => x.id === e.id);
        const ends = [
          ...(e.from === id ? [path?.points[0]] : []),
          ...(e.to === id ? [path?.points.at(-1)] : []),
        ];
        for (const q of ends)
          if (nb && q && offOutline(q, nb, nb.angle ?? 0) > 1.5)
            off.push(`${e.id} at (${q.x}, ${q.y})`);
      }
      await shot('rotate-19-2000-lines-while-dragged');
      await mouse('mouseReleased', to, EXACT);
      await settle();
      check(
        "at 2,000 nodes a turned node's lines end on its outline while it is dragged",
        off.length === 0,
        `${lines.length} lines; ${off.slice(0, 3).join('; ')}`
      );
    }
  }
  await evaluate(`${STORE()}.select([${JSON.stringify(b.id)}])`);
  await settle();
  const hl = await handle();
  if (!hl) {
    check('the handle shows at 2,000 nodes', false);
    return;
  }
  const round = await arc(hl, 360);
  const busy = await timeWork(() =>
    drag(round.from, round.path(1), 120, { path: round.path })
  );
  console.log(
    `     turning one node among 2,000: ${frameTimes(busy)} (p95 ${percentile(busy, 95).toFixed(1)} ms, reported, not held)`
  );
  check('turning at 2,000 nodes draws frames', busy.length > 30);
  await evaluate(`${STORE()}.clearSelection()`);
  await settle();
  await farLevels(page);
}

/**
 * Every fifth node of the 2,000 turned, at each level the view draws from
 * far away: turned at every level, and merged into the paths of the last
 * level turned, with no long frame while zooming across them.
 */
async function farLevels(page: EditPage): Promise<void> {
  const { evaluate, settle, until, check, shot, geometry, pace, ED, STORE } =
    page;
  const g = await geometry();
  const turned = g.nodes.filter((_, i) => i % 5 === 0);
  const ops = turned.map((n, i) => ({
    op: 'update',
    id: n.id,
    set: { angle: [30, 45, 90, 135, 200][i % 5] },
  }));
  await evaluate(`${STORE()}.apply(${JSON.stringify(ops)})`);
  // A node in the middle of the drawing, turned 30 degrees.
  const id = (turned[100] as { id: string }).id;
  check(
    'every fifth of the 2,000 nodes is turned',
    await until(
      `${ED()}.getGeometry().nodes.filter(n => n.angle).length === ${turned.length}`,
      60_000
    )
  );
  const SVG = "document.querySelector('.edit-canvas svg')";
  const level = () =>
    evaluate<string>(`${SVG}.getAttribute('data-drawsmith-far') ?? '0'`);
  /** Zooms to `zoom` about that node. */
  const zoomTo = async (zoom: number) => {
    const b = (await geometry()).nodes.find(n => n.id === id) as Rect;
    await evaluate(
      `(() => { const v = ${ED()}.viewport; const r = ${SVG}.getBoundingClientRect(); v.set({ x: r.width / 2 - ${(b.x + b.w / 2) * zoom}, y: r.height / 2 - ${(b.y + b.h / 2) * zoom}, zoom: ${zoom} }); })()`
    );
    await settle();
    await Bun.sleep(500);
    await settle();
  };
  /** How many items drawn alone show a turn, and how many subpaths of the
   *  merged drawing lie as that turned node's turned outline does. */
  const drawn = (box: { x: number; y: number; w: number; h: number }) =>
    evaluate<{ turns: number; merged: number }>(`(() => {
      const svg = ${SVG};
      const turns = svg.querySelectorAll('[data-drawsmith-kind="node"] g[transform^="rotate("]').length;
      let merged = 0;
      for (const p of svg.querySelectorAll('.drawsmith-far path')) {
        for (const sub of (p.getAttribute('d') || '').split(/(?=M)/)) {
          const n = (sub.match(/-?[\\d.]+/g) || []).map(Number);
          if (n.length < 8) continue;
          const xs = n.filter((_, i) => i % 2 === 0);
          const ys = n.filter((_, i) => i % 2 === 1);
          const near = (a, b) => Math.abs(a - b) <= 1.5;
          if (near(Math.min(...xs), ${box.x}) && near(Math.min(...ys), ${box.y}) && near(Math.max(...xs), ${box.x + box.w}) && near(Math.max(...ys), ${box.y + box.h})) merged++;
        }
      }
      return { turns, merged };
    })()`);
  // The box that node is drawn in.
  const own = (await geometry()).nodes.find(n => n.id === id) as {
    x: number;
    y: number;
    w: number;
    h: number;
  };
  const c = Math.cos(Math.PI / 6);
  const s = Math.sin(Math.PI / 6);
  const hw = (c * own.w + s * own.h) / 2;
  const hh = (s * own.w + c * own.h) / 2;
  const bounds = {
    x: own.x + own.w / 2 - hw,
    y: own.y + own.h / 2 - hh,
    w: 2 * hw,
    h: 2 * hh,
  };
  const seen: Record<string, { turns: number; merged: number }> = {};
  for (const zoom of [1, 0.3, 0.12, 0.06, 0.03, 0.015, 0.008]) {
    await zoomTo(zoom);
    const l = await level();
    if (seen[l]) continue;
    seen[l] = await drawn(bounds);
    await shot(`rotate-2${l}-far-level-${l}`);
  }
  check(
    'turned nodes are drawn turned at the near levels',
    (seen['0']?.turns ?? 0) > 0 && (seen['1']?.turns ?? 0) > 0,
    JSON.stringify(seen)
  );
  check(
    "at the last level a turned node's outline is merged turned",
    (seen['2']?.merged ?? 0) > 0,
    JSON.stringify(seen)
  );
  // Across every level and back, with turned nodes among them.
  await zoomTo(0.5);
  const sweep = await holdFrames(pace, async () => {
    const run = await evaluate<{ busy: number[]; levels: string[] }>(
      `new Promise(resolve => {
        const svg = ${SVG};
        const r = svg.getBoundingClientRect();
        const busy = [];
        const levels = [];
        let i = 0;
        const tick = () => {
          if (i >= 180) return resolve({ busy, levels });
          const start = window.__frameStart || performance.now();
          const ch = new MessageChannel();
          ch.port1.onmessage = () => {
            busy.push(performance.now() - start);
            levels.push(svg.getAttribute('data-drawsmith-far') ?? '0');
          };
          ch.port2.postMessage(0);
          requestAnimationFrame(tick);
          svg.dispatchEvent(new WheelEvent('wheel', {
            deltaY: (i++ < 90 ? 1 : -1) * ${(Math.log(100) / 90) * 100}, ctrlKey: true,
            clientX: r.left + r.width / 2, clientY: r.top + r.height / 2,
            bubbles: true, cancelable: true,
          }));
        };
        requestAnimationFrame(tick);
      })`
    );
    await zoomTo(0.5);
    return {
      busy: run.busy,
      ok: ['0', '1', '2'].every(l => run.levels.includes(l)),
    };
  });
  check(
    'zooming across every level with 400 turned nodes among 2,000 holds 60 frames a second (p95 at or under 16.7 ms)',
    sweep.ok,
    sweep.detail,
    { timing: sweep.rest, starved: sweep.starved }
  );
  await evaluate(`${STORE()}.undo()`);
  await until(
    `${ED()}.getGeometry().nodes.filter(n => n.angle).length < ${turned.length}`,
    60_000
  );
  await settle();
  // The parts after this one start from the first sample, as it loads.
  await page.chooseSample('architecture');
  await until(
    `${ED()}.getStatus() === 'ok' && !!${ED()}.getGeometry()?.nodes.some(n => n.id === 'W')`,
    60_000
  );
  await settle();
}

if (import.meta.main) await runAlone(run);
