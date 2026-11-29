// Room below a node that grows, and round a mind map region that grows,
// with the page's `?room` switch.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/make-room.ts              (from examples/react-vite)

import { SHIFT } from '@drawsmith/checks/browser';
import type { DiagramDoc, Point, Rect } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

/** A column of hand-placed steps, a line between two of them, and a note
 *  beside the column. */
const ROOM_DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  nodes: [
    { id: 'ra', label: 'Take the order', x: 0, y: 0, w: 200 },
    { id: 'rb', label: 'Pack it', x: 0, y: 110, w: 200 },
    { id: 'rc', label: 'Ship it', x: 0, y: 220, w: 200 },
    { id: 'rn', label: 'Beside', x: 300, y: 110, w: 160 },
  ],
  edges: [
    { id: 'rab', from: 'ra', to: 'rb' },
    { id: 'rbc', from: 'rb', to: 'rc' },
  ],
};

/** A mind map region on a free canvas, with shapes that are placed round
 *  it once it is drawn. */
const ROOM_MAP: DiagramDoc = {
  version: 1,
  kind: 'free',
  nodes: [
    { id: 'mr', label: 'Launch', group: 'mm' },
    { id: 'm1', label: 'Goals', group: 'mm' },
    { id: 'm2', label: 'People', group: 'mm' },
    { id: 'east', label: 'East', x: 4000, y: 0, w: 120 },
    { id: 'south', label: 'South', x: 0, y: 4000, w: 120 },
    { id: 'west', label: 'West', x: -4000, y: 0, w: 120 },
  ],
  edges: [
    { id: 'm-1', from: 'mr', to: 'm1' },
    { id: 'm-2', from: 'mr', to: 'm2' },
  ],
  groups: [{ id: 'mm', frame: false, layout: { name: 'radial' } }],
};

/** Room below a node that grows. */
export async function run(page: EditPage): Promise<void> {
  const {
    browser,
    errors,
    evaluate,
    settle,
    until,
    need,
    shotPair,
    ED,
    STORE,
    geometry,
    ready,
    centerOf,
    mouse,
    key,
    ORIGIN,
    check,
  } = page;

  console.log('\nmaking room below a node that grows');
  await browser.goto(`${ORIGIN}/edit.html?room`);
  check('the page is drawn with room made', await ready());
  await evaluate('document.fonts.ready.then(() => true)');
  const errorsBefore = errors.length;
  await evaluate(`${STORE()}.load(${JSON.stringify(ROOM_DOC)})`);
  await need(`${ED()}.getGeometry()?.nodes.length === 4`);
  await evaluate(`${ED()}.viewport.set({ x: 230, y: 200, zoom: 1 })`);
  await settle();
  const before = await evaluate<string>(
    `JSON.stringify(${STORE()}.getState().doc)`
  );
  const steps = await evaluate<number>(
    `${STORE()}.getState().history.undo.length`
  );
  const boxOf = async (id: string): Promise<Rect> => {
    const b = (await geometry()).nodes.find(n => n.id === id);
    if (!b) throw new Error(`no node ${id}`);
    return b;
  };
  const gap = async () => {
    const a = await boxOf('ra');
    return (await boxOf('rb')).y - (a.y + a.h);
  };
  const gapBefore = await gap();
  const side = await boxOf('rn');
  await shotPair('make-room-before');

  async function doubleClick(at: Point): Promise<void> {
    await mouse('mouseMoved', at);
    for (const clickCount of [1, 2])
      for (const type of ['mousePressed', 'mouseReleased'] as const)
        await mouse(type, at, 0, false, { clickCount });
    await settle();
  }
  const shiftEnter = () => key('Enter', 'Enter', 13, SHIFT, { text: '\r' });
  await doubleClick(await centerOf('ra'));
  await need("!!document.querySelector('.drawsmith-text-field')");
  await evaluate(
    "(() => { const t = document.querySelector('.drawsmith-text-field'); t.setSelectionRange(t.value.length, t.value.length); return true; })()"
  );
  await shiftEnter();
  await browser.insertText('and check the stock');
  await settle();
  await shiftEnter();
  await browser.insertText('before it is paid');
  await settle();
  const grownWhileTyping = await boxOf('ra');
  check(
    'nothing moves while the text is still being typed',
    (await boxOf('rb')).y === 110,
    JSON.stringify(await boxOf('rb'))
  );
  await shotPair('make-room-typing');
  await key('Enter', 'Enter', 13);
  check(
    'the steps below move down once the edit ends',
    await until(
      `${STORE()}.getState().doc.nodes.find(n => n.id === 'rb')?.y > 110`
    )
  );
  await settle();
  await until(`${ED()}.getGeometry().nodes.find(n => n.id === 'rb')?.y > 110`);
  const gapAfter = await gap();
  check(
    'the step below keeps its gap',
    gapAfter >= gapBefore && gapAfter - gapBefore < 1,
    `${gapBefore} then ${gapAfter}, the node ${grownWhileTyping.h} tall`
  );
  const moved = (await boxOf('rb')).y - 110;
  check(
    'the step after it moves by as much',
    Math.abs((await boxOf('rc')).y - (220 + moved)) < 0.01,
    JSON.stringify(await boxOf('rc'))
  );
  const sideAfter = await boxOf('rn');
  check(
    'the note beside the column stays',
    sideAfter.x === side.x && sideAfter.y === side.y,
    JSON.stringify(sideAfter)
  );
  const line = (await geometry()).edges.find(e => e.id === 'rbc');
  const rc = await boxOf('rc');
  const last = line?.points.at(-1);
  check(
    'the line below follows the step it ends on',
    !!last && Math.abs(last.y - rc.y) < 2,
    JSON.stringify(line?.points)
  );
  check(
    'the edit and the room it made are one undo step',
    (await evaluate<number>(`${STORE()}.getState().history.undo.length`)) ===
      steps + 1
  );
  await shotPair('make-room-after');
  await evaluate(`${STORE()}.undo()`);
  await settle();
  check(
    'one undo gives the document back exactly',
    (await evaluate<string>(`JSON.stringify(${STORE()}.getState().doc)`)) ===
      before
  );
  check(
    'no console errors while making room',
    errors.length === errorsBefore,
    errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
  );
  await regionGrows(page);
}

/** Room round a mind map region that grows: topics added by Tab push
 *  the shapes on the sides the map grew on, each keeping its gap. */
async function regionGrows(page: EditPage): Promise<void> {
  const {
    errors,
    browser,
    evaluate,
    settle,
    need,
    shotPair,
    ED,
    STORE,
    geometry,
    key,
    check,
  } = page;
  console.log('\nmaking room round a mind map region that grows');
  const errorsBefore = errors.length;
  await evaluate(`${STORE()}.load(${JSON.stringify(ROOM_MAP)})`);
  await need(`${ED()}.getGeometry()?.regions?.length === 1`);
  await settle();
  const region = async (): Promise<Rect> => {
    const r = (await geometry()).regions?.[0];
    if (!r) throw new Error('no region');
    return r;
  };
  const r0 = await region();
  const cy = Math.round(r0.y + r0.h / 2 - 20);
  await evaluate(
    `${STORE()}.apply(${JSON.stringify([
      {
        op: 'update',
        id: 'east',
        set: { x: Math.ceil(r0.x + r0.w) + 40, y: cy },
      },
      {
        op: 'update',
        id: 'south',
        set: {
          x: Math.round(r0.x + r0.w / 2 - 60),
          y: Math.ceil(r0.y + r0.h) + 40,
        },
      },
      { op: 'update', id: 'west', set: { x: Math.floor(r0.x) - 160, y: cy } },
    ])}, { merge: true })`
  );
  await need(
    `${ED()}.getGeometry().nodes.find(n => n.id === 'east').x === ${Math.ceil(r0.x + r0.w) + 40}`
  );
  await evaluate(`${ED()}.viewport.fit()`);
  await settle();
  const gaps = async () => {
    const g = await geometry();
    const r = g.regions?.[0] as Rect;
    const b = (id: string) => g.nodes.find(n => n.id === id) as Rect;
    return {
      east: b('east').x - (r.x + r.w),
      south: b('south').y - (r.y + r.h),
      west: r.x - (b('west').x + b('west').w),
    };
  };
  const before = await gaps();
  const doc = await evaluate<string>(
    `JSON.stringify(${STORE()}.getState().doc)`
  );
  const steps = await evaluate<number>(
    `${STORE()}.getState().history.undo.length`
  );
  await shotPair('make-room-region-before');
  await evaluate(`${STORE()}.select(['m1'])`);
  await evaluate("document.querySelector('.edit-canvas svg').focus()");
  await settle();
  for (const text of ['A topic with a long name', 'And a second long one']) {
    const count = await evaluate<number>(
      `${STORE()}.getState().doc.nodes.length`
    );
    await key('Tab', 'Tab', 9);
    await need(`${STORE()}.getState().doc.nodes.length === ${count + 1}`);
    await browser.insertText(text);
    await key('Enter', 'Enter', 13, 0, { text: '\r' });
    await need(
      `${STORE()}.getState().doc.nodes.some(n => n.label === ${JSON.stringify(text)})`
    );
    await settle();
    await evaluate(`${STORE()}.select(['m1'])`);
    await settle();
  }
  const r1 = await region();
  const after = await gaps();
  const grew = {
    east: r1.x + r1.w - (r0.x + r0.w),
    south: r1.y + r1.h - (r0.y + r0.h),
    west: r0.x - r1.x,
  };
  check(
    'the map grows as topics are added',
    grew.east > 1 || grew.west > 1,
    JSON.stringify(grew)
  );
  const kept = (['east', 'south', 'west'] as const).filter(
    side => after[side] >= before[side] - 0.01 && after[side] - before[side] < 1
  );
  check(
    'each shape round the map keeps its gap on the side the map grew',
    kept.length === 3,
    `${JSON.stringify(before)} then ${JSON.stringify(after)}`
  );
  const map = await evaluate<{ x: number; y: number }>(
    `${STORE()}.getState().doc.groups.find(g => g.id === 'mm')`
  );
  const was = (JSON.parse(doc) as DiagramDoc).groups?.find(g => g.id === 'mm');
  check(
    'the root stays where it was put',
    map.x === was?.x && map.y === was?.y,
    JSON.stringify([map, was])
  );
  const taken = await evaluate<string[]>(
    `${STORE()}.getState().history.undo.slice(${steps}).map(s => s.name.command)`
  );
  check(
    'the room made joins the steps that added and named each topic',
    taken.join() === 'relabel,addChild,relabel,addChild',
    JSON.stringify(taken)
  );
  await shotPair('make-room-region-after');
  for (const _ of taken) await evaluate(`${STORE()}.undo()`);
  await settle();
  check(
    'undoing those steps gives the canvas back',
    JSON.stringify(
      (
        JSON.parse(
          await evaluate<string>(`JSON.stringify(${STORE()}.getState().doc)`)
        ) as DiagramDoc
      ).nodes
    ) === JSON.stringify((JSON.parse(doc) as DiagramDoc).nodes)
  );
  check(
    'no console errors while making room round a region',
    errors.length === errorsBefore,
    errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
  );
}

if (import.meta.main) await runAlone(run);
