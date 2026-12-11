// A free canvas with regions on it: a small flowchart, a mind map region
// and a sequence region, with lines from the flowchart into both.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/regions.ts                  (from examples/react-vite)
//   bun scripts/edit/regions.ts --engine webkit

import { join } from 'node:path';
import type {
  DiagramDoc,
  DiagramEdge,
  EdgePath,
  Geometry,
  Point,
  Rect,
} from '@drawsmith/core';
import { toMermaid } from '@drawsmith/core/mermaid/write';
import { type EditPage, runAlone } from './page.ts';

const MIXED = (await Bun.file(
  join(import.meta.dir, 'regions.json')
).json()) as DiagramDoc;

/** The mind map the editor's template holds, as the Mermaid reader
 *  makes one: an idea and six topics, three on each side. */
const MAP_TEMPLATE: DiagramDoc = {
  version: 1,
  kind: 'mindmap',
  nodes: [
    { id: 'root', label: 'Main idea', shape: 'circle' },
    ...[1, 2, 3, 4, 5, 6].map(n => ({ id: `node:${n}`, label: 'Topic' })),
  ],
  edges: [1, 2, 3, 4, 5, 6].map(n => ({
    id: `link:${n - 1}`,
    from: 'root',
    to: `node:${n}`,
    toHead: 'none' as const,
  })),
  notation: { name: 'mermaid', type: 'mindmap' },
};

/** The sequence diagram the editor's template holds. */
const SEQUENCE_TEMPLATE: DiagramDoc = (() => {
  const message = (
    n: number,
    from: string,
    to: string,
    label: string,
    reply: boolean
  ): DiagramEdge => ({
    id: `message:${n}`,
    from,
    to,
    label,
    variant: 'message',
    messageType: reply ? 'return' : 'sync',
    ...(reply ? { toHead: 'solid' as const } : {}),
  });
  return {
    version: 1,
    kind: 'sequence',
    nodes: [
      { id: 'client', label: 'Client', shape: 'lifeline' },
      { id: 'service', label: 'Service', shape: 'lifeline' },
      { id: 'store', label: 'Store', shape: 'lifeline' },
    ],
    edges: [
      message(0, 'client', 'service', 'Request', false),
      message(1, 'service', 'store', 'Query', false),
      message(2, 'store', 'service', 'Result', true),
      message(3, 'service', 'client', 'Reply', true),
    ],
    notation: { name: 'mermaid', type: 'sequence' },
  };
})();

/** A small flowchart, placed, for the templates to go beside. */
const FLOW: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  nodes: [
    { id: 'f-start', label: 'Start', x: 0, y: 0, w: 120, h: 56 },
    { id: 'f-check', label: 'Check', x: 220, y: 0, w: 120, h: 56 },
    { id: 'f-end', label: 'Done', x: 440, y: 0, w: 120, h: 56 },
  ],
  edges: [
    { id: 'f-1', from: 'f-start', to: 'f-check' },
    { id: 'f-2', from: 'f-check', to: 'f-end' },
  ],
};

const MEMBERS = ['plan', 'goals', 'people', 'q1', 'q2', 'shop', 'store'];
const FLOW_LINES = ['f1', 'f2', 'f3'];
const BRANCHES = ['b1', 'b2', 'b3', 'b4'];

/** A point on whole pixels, as a person's pointer gives them. */
const whole = (p: Point): Point => ({ x: Math.round(p.x), y: Math.round(p.y) });

/** Whether a line is drawn with square corners only. */
function square(p: EdgePath | undefined): boolean {
  if (!p) return false;
  return p.points.every((q, i) => {
    const before = p.points[i - 1];
    return !before || q.x === before.x || q.y === before.y;
  });
}

/** A free canvas with a mind map and a sequence diagram on it. */
export async function run(page: EditPage): Promise<void> {
  const {
    errors,
    browser,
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
    centerOf,
    mouse,
    click,
    drag,
    key,
    check,
  } = page;

  console.log('\nregions on a free canvas');
  const errorsBefore = errors.length;
  await evaluate(`${STORE()}.load(${JSON.stringify(MIXED)})`);
  await need(
    `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry()?.nodes.length === ${MIXED.nodes.length}`
  );
  await evaluate(`${ED()}.viewport.fit()`);
  await Bun.sleep(300);
  await settle();
  const read = async () => JSON.parse(await doc()) as DiagramDoc;
  const boxOf = (g: Geometry, id: string): Rect | undefined =>
    g.nodes.find(n => n.id === id) ??
    g.groups.find(n => n.id === id) ??
    g.regions?.find(n => n.id === id);
  const pathOf = (g: Geometry, id: string) => g.edges.find(e => e.id === id);
  const svgFocus = () =>
    evaluate("document.querySelector('.edit-canvas svg').focus()");

  // Loading: drawn as expected, with no undo step.
  {
    const d = await read();
    const g = await geometry();
    const regions = g.regions ?? [];
    check(
      'a document with two regions draws both and the flowchart beside them',
      regions.map(r => r.id).join() === 'map,talk' &&
        MIXED.nodes.every(n => !!boxOf(g, n.id)) &&
        MIXED.edges.every(e => !!pathOf(g, e.id)),
      JSON.stringify(regions.map(r => r.id))
    );
    check('and loading it makes no undo step', !(await state()).canUndo);
    const placed = d.nodes.filter(
      n => MEMBERS.includes(n.id) && (n.x !== undefined || n.y !== undefined)
    );
    check(
      'nothing in a region gains a place in the document',
      placed.length === 0,
      placed.map(n => n.id).join()
    );
    const bounds = ['map', 'talk'].map(id => {
      const gr = d.groups?.find(x => x.id === id);
      const r = regions.find(x => x.id === id);
      return (
        !!gr &&
        !!r &&
        gr.x === Math.round(r.origin.x) &&
        gr.y === Math.round(r.origin.y) &&
        gr.w === Math.round(r.w) &&
        gr.h === Math.round(r.h)
      );
    });
    check(
      'and each region gains its bounds: its origin and its size',
      bounds.every(Boolean),
      JSON.stringify(d.groups)
    );
    check(
      'free nodes gain their places',
      ['start', 'check', 'ship', 'wait'].every(
        id => d.nodes.find(n => n.id === id)?.x !== undefined
      )
    );
    await shot('regions-01-loaded');
  }

  // A free node beside the mind map moves, turns by its handle and
  // resizes.
  {
    const free = 'ship';
    const before = (await read()).nodes.find(n => n.id === free);
    const c = whole(await centerOf(free));
    await click(c);
    await drag(c, { x: c.x + 40, y: c.y + 30 }, 8);
    const after = (await read()).nodes.find(n => n.id === free);
    check(
      'a free node beside the mind map moves',
      after?.x !== before?.x && after?.y !== before?.y,
      `${before?.x},${before?.y} to ${after?.x},${after?.y}`
    );
    type Turn = { x: number; y: number; cx: number; cy: number } | null;
    const handle = await evaluate<Turn>(
      `(() => { const h = ${ED()}.getOverlay().rotate; return h && { x: h.x, y: h.y, cx: h.cx, cy: h.cy }; })()`
    );
    if (handle) {
      const centre = await toScreen({ x: handle.cx, y: handle.cy });
      const at = await toScreen({ x: handle.x, y: handle.y });
      const r = Math.hypot(at.x - centre.x, at.y - centre.y);
      const start = Math.atan2(at.y - centre.y, at.x - centre.x);
      const path = (t: number): Point =>
        whole({
          x: centre.x + r * Math.cos(start + (t * 40 * Math.PI) / 180),
          y: centre.y + r * Math.sin(start + (t * 40 * Math.PI) / 180),
        });
      await drag(whole(at), path(1), 10, { path });
    }
    const turned = (await read()).nodes.find(n => n.id === free)?.angle;
    check(
      'and turns by its handle',
      !!handle && turned !== undefined && turned > 20 && turned < 60,
      `angle ${turned}`
    );
    await shot('regions-02-free-turned');
    const handles = await evaluate<{ handle: string; x: number; y: number }[]>(
      `${ED()}.getOverlay().handles.map(h => ({ handle: h.handle, x: h.x, y: h.y }))`
    );
    const se = handles.find(h => h.handle === 'se');
    const w0 = (await geometry()).nodes.find(n => n.id === free)?.w ?? 0;
    if (se) {
      const from = whole(await toScreen(se));
      await drag(from, { x: from.x + 40, y: from.y + 24 }, 8);
    }
    const w1 = (await geometry()).nodes.find(n => n.id === free)?.w ?? 0;
    check(
      'and resizes by its handles',
      handles.length === 8 && w1 > w0 + 10,
      `${handles.length} handles, ${w0} to ${w1} wide`
    );
    await shot('regions-03-free-resized');
  }

  // A line from a free node to a topic and to a lifeline's header.
  {
    const connect = async (from: string, to: string): Promise<boolean> => {
      const g = await geometry();
      const a = boxOf(g, from) as Rect;
      const b = boxOf(g, to) as Rect;
      const zoom = await evaluate<number>(`${ED()}.viewport.get().zoom`);
      // The connection point on the side of `from` facing right, 20 px out.
      const port = whole(
        await toScreen({ x: a.x + a.w + 20 / zoom, y: a.y + a.h / 2 })
      );
      // Nothing selected, so no handle of the line drawn last is in the way.
      await evaluate(`${STORE()}.select([])`);
      await mouse('mouseMoved', whole(await centerOf(from)));
      await settle();
      const target = whole(
        await toScreen({ x: b.x + b.w / 2, y: b.y + b.h / 2 })
      );
      const count = (await read()).edges.length;
      await drag(port, target, 12);
      const d = await read();
      return (
        d.edges.length === count + 1 &&
        d.edges.some(e => e.from === from && e.to === to)
      );
    };
    const toTopic = await connect('start', 'people');
    const toHeader = await connect('start', 'shop');
    await settle();
    const d = await read();
    const g = await geometry();
    const drawn = d.edges
      .filter(e => e.from === 'start' && (e.to === 'people' || e.to === 'shop'))
      .every(e => !!pathOf(g, e.id));
    check('a line is drawn from a free node to a topic', toTopic);
    check(
      'and one to a lifeline’s header, both drawn',
      toHeader && drawn,
      JSON.stringify(d.edges.slice(-2))
    );
    await shot('regions-04-connected');
  }

  // Tab inside the map adds a topic: its branches stay curved, the
  // flowchart's lines as they were.
  {
    const g0 = await geometry();
    const flow0 = FLOW_LINES.map(id => JSON.stringify(pathOf(g0, id)));
    await evaluate(`${STORE()}.select(['goals'])`);
    await svgFocus();
    await settle();
    const count = (await read()).nodes.length;
    const freeAt = (dd: DiagramDoc) =>
      JSON.stringify(
        dd.nodes.filter(n => n.group === undefined).map(n => [n.id, n.x, n.y])
      );
    const free0 = freeAt(await read());
    const map0 = boxOf(g0, 'map');
    await key('Tab', 'Tab', 9);
    await need(`${STORE()}.getState().doc.nodes.length === ${count + 1}`);
    await browser.insertText('Budget');
    await key('Enter', 'Enter', 13, 0, { text: '\r' });
    await need(
      `${STORE()}.getState().doc.nodes.some(n => n.label === 'Budget') && ${ED()}.getGeometry().nodes.length === ${count + 1}`
    );
    await settle();
    const d = await read();
    const g1 = await geometry();
    const added = d.nodes.find(n => n.label === 'Budget');
    const line = d.edges.find(e => e.to === added?.id);
    const map1 = boxOf(g1, 'map');
    check(
      'without making room, the shapes on the canvas stay where they are as the map grows',
      !!map0 &&
        !!map1 &&
        map1.w * map1.h > map0.w * map0.h &&
        freeAt(d) === free0,
      `${JSON.stringify(map0)} to ${JSON.stringify(map1)}`
    );
    check(
      'Tab inside the map adds a topic to the map, with no place of its own',
      added?.group === 'map' && added.x === undefined && line?.from === 'goals',
      JSON.stringify(added)
    );
    const curved = [...BRANCHES.slice(2), line?.id ?? ''].filter(
      id => !square(pathOf(g1, id))
    );
    check(
      'its branches stay curved',
      curved.length === 3,
      BRANCHES.map(id => JSON.stringify(pathOf(g1, id)?.points)).join(' ')
    );
    const flow1 = FLOW_LINES.map(id => JSON.stringify(pathOf(g1, id)));
    check(
      'and the flowchart’s lines are as they were',
      flow1.every((p, i) => p === flow0[i]),
      FLOW_LINES.filter((_, i) => flow1[i] !== flow0[i]).join()
    );
    await shot('regions-05-tab');
  }

  // A topic shows no resize handles and no rotate handle; a lifeline
  // shows the handles of its header's sides and bottom and of its tail,
  // and no rotate handle.
  {
    const marks = async (id: string) => {
      await evaluate(`${STORE()}.select(['${id}'])`);
      await settle();
      return evaluate<{ handles: string[]; rotate: boolean }>(
        `(() => { const o = ${ED()}.getOverlay(); return { handles: o.handles.map(h => h.handle).sort(), rotate: !!o.rotate }; })()`
      );
    };
    const topic = await marks('q1');
    await shot('regions-06-topic-selected');
    const lifeline = await marks('shop');
    await shot('regions-07-lifeline-selected');
    check(
      'a topic shows no resize handles and no rotate handle',
      topic.handles.length === 0 && !topic.rotate,
      JSON.stringify(topic)
    );
    check(
      'a lifeline shows its header and tail handles only, and no rotate handle',
      lifeline.handles.join() === 'e,s,se,sw,tail,w' && !lifeline.rotate,
      JSON.stringify(lifeline)
    );
  }

  // The first lifeline dragged left and down: the rest of the diagram,
  // the map and the free nodes stay where they are on the canvas.
  {
    await evaluate(`${STORE()}.select([])`);
    await settle();
    const g0 = await geometry();
    const shop = boxOf(g0, 'shop');
    const still = ['store', 'start', 'check', 'ship', 'wait', 'plan', 'q1'];
    if (shop) {
      const from = await toScreen({
        x: shop.x + shop.w / 2,
        y: shop.y + shop.h / 2,
      });
      await drag(from, { x: from.x - 60, y: from.y + 20 }, 10, {
        modifiers: page.EXACT,
      });
      await need(
        `${STORE()}.getState().doc.nodes.find(n => n.id === 'shop')?.drop !== undefined`
      );
      await settle();
      await shot('regions-07b-first-lifeline-dragged');
      const g1 = await geometry();
      const moved = still.filter(id => {
        const a = boxOf(g0, id);
        const b = boxOf(g1, id);
        return (
          !a || !b || Math.abs(a.x - b.x) > 0.5 || Math.abs(a.y - b.y) > 0.5
        );
      });
      const now = boxOf(g1, 'shop');
      check(
        'the first lifeline of a diagram beside other shapes moves alone, nothing else shifting',
        moved.length === 0 &&
          !!now &&
          Math.abs(now.x - (shop.x - 60)) <= 1 &&
          Math.abs(now.y - (shop.y + 20)) <= 1,
        JSON.stringify({ moved, shop, now })
      );
      await evaluate(`${STORE()}.undo()`);
      await need(
        `${STORE()}.getState().doc.nodes.find(n => n.id === 'shop')?.drop === undefined`
      );
      await settle();
    }
  }

  // The map moved by arrow keys through the store carries its topics and
  // branches; undo and redo.
  {
    const inside = ['plan', 'goals', 'q1', 'q2'];
    const g0 = await geometry();
    const d0 = await read();
    const origin = d0.groups?.find(x => x.id === 'map');
    await evaluate(`${STORE()}.select(['map'])`);
    await svgFocus();
    await settle();
    for (let i = 0; i < 5; i++) await key('ArrowRight', 'ArrowRight', 39);
    await need(
      `${STORE()}.getState().doc.groups.find(g => g.id === 'map').x === ${(origin?.x ?? 0) + 5}`
    );
    await Bun.sleep(200);
    await settle();
    const by = (g: Geometry, dx: number) =>
      inside.every(id => {
        const a = boxOf(g0, id);
        const b = boxOf(g, id);
        return !!a && !!b && b.x === a.x + dx && b.y === a.y;
      }) &&
      BRANCHES.every(id => {
        const a = pathOf(g0, id);
        const b = pathOf(g, id);
        return (
          !!a &&
          !!b &&
          a.points.length === b.points.length &&
          a.points.every(
            (p, k) =>
              Math.abs((b.points[k]?.x ?? 0) - p.x - dx) < 0.01 &&
              b.points[k]?.y === p.y
          )
        );
      }) &&
      FLOW_LINES.every(
        id => JSON.stringify(pathOf(g, id)) === JSON.stringify(pathOf(g0, id))
      );
    const g1 = await geometry();
    const d1 = await read();
    check(
      'the map moved by arrow keys carries its topics and branches with it',
      by(g1, 5),
      JSON.stringify(inside.map(id => boxOf(g1, id)?.x))
    );
    check(
      'and only its origin is written',
      d1.nodes.every(n => !inside.includes(n.id) || n.x === undefined) &&
        d1.groups?.find(x => x.id === 'map')?.w === origin?.w
    );
    await shot('regions-08-map-moved');
    await evaluate(`${STORE()}.undo()`);
    await need(
      `${STORE()}.getState().doc.groups.find(g => g.id === 'map').x === ${origin?.x ?? 0}`
    );
    await need(
      `${ED()}.getGeometry().nodes.find(n => n.id === 'plan').x === ${boxOf(g0, 'plan')?.x}`
    );
    await settle();
    check('undo puts the map back', by(await geometry(), 0));
    await evaluate(`${STORE()}.redo()`);
    await need(
      `${ED()}.getGeometry().nodes.find(n => n.id === 'plan').x === ${(boxOf(g0, 'plan')?.x ?? 0) + 5}`
    );
    await settle();
    check('and redo moves it again', by(await geometry(), 5));
    await shot('regions-09-redone');
  }

  check(
    'no console errors with regions on the canvas',
    errors.length === errorsBefore,
    errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
  );
  await fromTemplates(page);
  await timing(page);
}

/** 2,000 topics in 40 mind maps on one canvas, each map a root, seven
 *  topics and six under each of those, with one free node beside them. */
function manyRegions(): DiagramDoc {
  const nodes: DiagramDoc['nodes'] = [
    { id: 'probe', label: 'Free', x: -400, y: 0, w: 120, h: 48 },
  ];
  const edges: DiagramEdge[] = [];
  const groups: NonNullable<DiagramDoc['groups']> = [];
  for (let r = 0; r < 40; r++) {
    const id = `region:${r + 1}`;
    groups.push({
      id,
      frame: false,
      layout: { name: 'radial' },
      x: (r % 8) * 1100,
      y: Math.floor(r / 8) * 900,
      w: 1,
      h: 1,
    });
    const at = (n: string) => `r${r}-${n}`;
    nodes.push({ id: at('root'), label: `Map ${r + 1}`, group: id });
    for (let a = 0; a < 7; a++) {
      nodes.push({ id: at(`${a}`), label: `Topic ${a + 1}`, group: id });
      edges.push({
        id: at(`e${a}`),
        from: at('root'),
        to: at(`${a}`),
        toHead: 'none',
      });
      for (let b = 0; b < 6; b++) {
        nodes.push({ id: at(`${a}-${b}`), label: `Idea ${b + 1}`, group: id });
        edges.push({
          id: at(`e${a}-${b}`),
          from: at(`${a}`),
          to: at(`${a}-${b}`),
          toHead: 'none',
        });
      }
    }
  }
  return { version: 1, kind: 'free', nodes, edges, groups };
}

/** One command's redraw with 2,000 nodes in 40 regions against the same
 *  nodes free, placed where the regions put them, with the same lines: an
 *  arrow key moving a free node beside them, timed in the page from the
 *  key going down to the picture drawn, and a relabel of that node, drawn
 *  again from the document. Each is held to a bar it meets with room on a
 *  busy machine, as a guard against a region costing more than it does
 *  now: the relabel to 1.2 times the free one, and the arrow key, timed
 *  to a tenth of a millisecond at about 1.3 ms, to 1.3 times. A pair
 *  that misses is timed again, as the other timing checks are. */
async function timing(page: EditPage): Promise<void> {
  const { evaluate, settle, need, ED, STORE, geometry, key, check, pace } =
    page;
  console.log('\none redraw with 2,000 nodes in 40 regions');
  const ruled = manyRegions();
  const load = async (d: DiagramDoc) => {
    await evaluate(`${STORE()}.load(${JSON.stringify(d)})`);
    await need(
      `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry()?.nodes.length === ${d.nodes.length}`,
      60_000
    );
    // Both are timed at the same view: the free node in the middle, at
    // full size, with the maps beside it.
    await evaluate(`(() => {
      const v = ${ED()}.viewport;
      const r = document.querySelector('.edit-canvas svg').getBoundingClientRect();
      v.set({ x: r.width / 2 + 340, y: r.height / 2 - 24, zoom: 1 });
    })()`);
    await evaluate(`${STORE()}.select(['probe'])`);
    await evaluate("document.querySelector('.edit-canvas svg').focus()");
    // Work a load leaves for later frames is done before timing starts.
    await Bun.sleep(1000);
    await settle();
  };
  /* The median of 21 arrow presses, each from the key going down to
     the picture with the free node moved. */
  const nudges = async (): Promise<number> => {
    const times: number[] = [];
    for (let i = 0; i < 21; i++) {
      await evaluate(`(() => {
        const ed = ${ED()};
        const was = ed.getGeometry().nodes.find(n => n.id === 'probe').x;
        const t = window.__redraw = { t0: 0, t1: 0 };
        window.addEventListener('keydown', () => { t.t0 = performance.now(); }, { capture: true, once: true });
        const off = ed.subscribe(() => {
          const n = ed.getGeometry()?.nodes.find(x => x.id === 'probe');
          if (t.t0 && !t.t1 && n && n.x !== was) { t.t1 = performance.now(); off(); }
        });
      })()`);
      await key('ArrowRight', 'ArrowRight', 39);
      await need('window.__redraw.t1 > 0', 20_000);
      times.push(
        await evaluate<number>('window.__redraw.t1 - window.__redraw.t0')
      );
    }
    times.sort((a, b) => a - b);
    return times[10] as number;
  };
  /* The median of five relabels of the free node, each from the command
     to the picture drawn again from the document. */
  const relabels = async (): Promise<number> => {
    const times: number[] = [];
    for (let i = 0; i < 5; i++) {
      times.push(
        await evaluate<number>(`new Promise(done => {
          const ed = ${ED()};
          const was = ed.getGeometry();
          const t0 = performance.now();
          const off = ed.subscribe(() => {
            if (ed.getGeometry() !== was && ed.getStatus() === 'ok') { off(); done(performance.now() - t0); }
          });
          ed.perform({ type: 'command', name: 'relabel', args: { id: 'probe', label: 'Free ${i}' } });
        })`)
      );
      await settle();
    }
    times.sort((a, b) => a - b);
    return times[2] as number;
  };
  await load(ruled);
  const g = await geometry();
  // The same nodes, free, where the regions drew them, with the same lines.
  const boxes = new Map(g.nodes.map(n => [n.id, n]));
  const free: DiagramDoc = {
    version: 1,
    kind: 'free',
    nodes: ruled.nodes.map(n => {
      const b = boxes.get(n.id) as Rect;
      const { group: _g, ...rest } = n;
      return {
        ...rest,
        x: Math.round(b.x),
        y: Math.round(b.y),
        w: Math.round(b.w),
        h: Math.round(b.h),
      };
    }),
    edges: ruled.edges,
  };
  /* Each side is timed in turn, regions then free, and a pair that misses
     a bar is timed again, up to three times, keeping each side's fastest
     median: the work is about a millisecond, read on a clock of a tenth of
     one, and anything else the machine does only adds time, to whichever
     side it lands on. A cost the regions really add shows in every pair,
     and the bars are as they were. */
  let inRegions = Number.POSITIVE_INFINITY;
  let asFree = Number.POSITIVE_INFINITY;
  let relabelRegions = Number.POSITIVE_INFINITY;
  let relabelFree = Number.POSITIVE_INFINITY;
  /* Each time read as the page would run it at its best: divided by how
     much slower than its best the page ran the reference work just
     before and just after, as the frame checks stretch their bars. */
  const paced = async (time: () => Promise<number>): Promise<number> => {
    const before = await pace.sample();
    const t = await time();
    const after = await pace.sample();
    return t / pace.slower([before, after]);
  };
  await pace.sample();
  let pairs = 0;
  for (; pairs < 3; ) {
    if (pairs > 0) await load(ruled);
    inRegions = Math.min(inRegions, await paced(nudges));
    relabelRegions = Math.min(relabelRegions, await paced(relabels));
    await load(free);
    asFree = Math.min(asFree, await paced(nudges));
    relabelFree = Math.min(relabelFree, await paced(relabels));
    pairs++;
    if (inRegions <= asFree * 1.3 && relabelRegions <= relabelFree * 1.2) break;
  }
  const tries = pairs > 1 ? `, fastest of ${pairs} pairs` : '';
  console.log(
    `     median of an arrow key: ${inRegions.toFixed(1)} ms in 40 regions, ${asFree.toFixed(1)} ms free${tries}`
  );
  console.log(
    `     median of a relabel: ${relabelRegions.toFixed(1)} ms in 40 regions, ${relabelFree.toFixed(1)} ms free${tries}`
  );
  check(
    'an arrow key with 2,000 nodes in 40 regions redraws within 1.3 times the same nodes free',
    inRegions <= asFree * 1.3,
    `${inRegions.toFixed(1)} ms against ${asFree.toFixed(1)} ms${tries}`
  );
  check(
    'a relabel with 2,000 nodes in 40 regions redraws within 1.2 times the same nodes free',
    relabelRegions <= relabelFree * 1.2,
    `${relabelRegions.toFixed(1)} ms against ${relabelFree.toFixed(1)} ms${tries}`
  );
  await evaluate(`${STORE()}.load(${JSON.stringify(MIXED)})`);
  await settle();
}

/** The owner's way in: the mind map and the sequence diagram the
 *  templates hold, opened in the editor, with free shapes beside them, and
 *  both added beside a flowchart. */
async function fromTemplates(page: EditPage): Promise<void> {
  const {
    errors,
    browser,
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
    centerOf,
    mouse,
    click,
    drag,
    key,
    check,
  } = page;
  const errorsBefore = errors.length;
  const read = async () => JSON.parse(await doc()) as DiagramDoc;
  const svgFocus = () =>
    evaluate("document.querySelector('.edit-canvas svg').focus()");
  const regionBox = async (rule: string) => {
    const d = await read();
    const id = d.groups?.find(g => g.layout?.name === rule)?.id ?? '';
    const r = (await geometry()).regions?.find(x => x.id === id);
    return { id, box: r as Rect };
  };
  const nodeBox = async (id: string) =>
    (await geometry()).nodes.find(n => n.id === id) as Rect;
  const open = async (d: DiagramDoc) => {
    await evaluate(`${STORE()}.load(${JSON.stringify(d)})`);
    await need(
      `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry()?.nodes.length === ${d.nodes.length} && (${STORE()}.getState().doc.groups ?? []).length > 0`
    );
    await evaluate(`${ED()}.viewport.fit()`);
    await Bun.sleep(300);
    await settle();
  };
  /** Places a rectangle with the place tool at canvas point `at`; the
   *  id of what it added. */
  const place = async (at: Point, label = 'Free shape'): Promise<string> => {
    const before = new Set((await read()).nodes.map(n => n.id));
    await evaluate(
      `${ED()}.place.arm({ shape: 'rect', label: ${JSON.stringify(label)} })`
    );
    await click(whole(await toScreen(at)));
    await need(`${STORE()}.getState().doc.nodes.length === ${before.size + 1}`);
    await settle();
    return (await read()).nodes.find(n => !before.has(n.id))?.id ?? '';
  };
  /** Draws a line from the left side's point of `from` to the middle of
   *  `to`. */
  const connect = async (from: string, to: string): Promise<boolean> => {
    const a = await nodeBox(from);
    const b = await nodeBox(to);
    const zoom = await evaluate<number>(`${ED()}.viewport.get().zoom`);
    await evaluate(`${STORE()}.select([])`);
    await mouse('mouseMoved', whole(await centerOf(from)));
    await settle();
    const port = whole(
      await toScreen({ x: a.x - 20 / zoom, y: a.y + a.h / 2 })
    );
    const target = whole(
      await toScreen({ x: b.x + b.w / 2, y: b.y + b.h / 2 })
    );
    const count = (await read()).edges.length;
    await drag(port, target, 12);
    const d = await read();
    return (
      d.edges.length === count + 1 &&
      d.edges.some(e => e.from === from && e.to === to)
    );
  };
  const asked = () =>
    evaluate<boolean>(
      "!!document.querySelector('[role=dialog], [role=alertdialog]')"
    );

  // The mind map template.
  console.log('\nthe mind map template, with free shapes beside it');
  await open(MAP_TEMPLATE);
  {
    const d = await read();
    const map = await regionBox('radial');
    const g = await geometry();
    const boxes = g.nodes;
    const overlap = boxes.some((a, i) =>
      boxes.some(
        (b, k) =>
          k > i &&
          a.x < b.x + b.w &&
          b.x < a.x + a.w &&
          a.y < b.y + b.h &&
          b.y < a.y + a.h
      )
    );
    check(
      'the mind map template opens as one map region on a free canvas, as one load with no undo step and nothing asked',
      !!map.id &&
        d.kind === 'free' &&
        d.nodes.every(n => n.group === map.id && n.x === undefined) &&
        !(await state()).canUndo &&
        !(await asked()),
      JSON.stringify({ kind: d.kind, groups: d.groups })
    );
    check(
      'and the map is drawn as before: every topic and branch, no topic over another',
      boxes.length === MAP_TEMPLATE.nodes.length &&
        !overlap &&
        MAP_TEMPLATE.edges.every(e => g.edges.some(p => p.id === e.id)),
      JSON.stringify(boxes.map(b => [b.id, b.x, b.y]))
    );
    await shot('templates-01-mind-map');
  }

  // A rectangle away from the map is a free node: it moves, turns,
  // resizes and connects to a topic.
  let free = '';
  {
    const { box } = await regionBox('radial');
    free = await place({ x: box.x + box.w + 240, y: box.y + box.h / 2 });
    const made = (await read()).nodes.find(n => n.id === free);
    check(
      'a rectangle placed away from the map is a free node where it was put, not a topic',
      !!made &&
        made.group === undefined &&
        made.x !== undefined &&
        !(await read()).edges.some(e => e.to === free || e.from === free),
      JSON.stringify(made)
    );
    const c = whole(await centerOf(free));
    await click(c);
    await drag(c, { x: c.x + 30, y: c.y + 40 }, 8);
    const moved = (await read()).nodes.find(n => n.id === free);
    check(
      'and it moves',
      moved?.x !== made?.x && moved?.y !== made?.y,
      `${made?.x},${made?.y} to ${moved?.x},${moved?.y}`
    );
    type Turn = { x: number; y: number; cx: number; cy: number } | null;
    const handle = await evaluate<Turn>(
      `(() => { const h = ${ED()}.getOverlay().rotate; return h && { x: h.x, y: h.y, cx: h.cx, cy: h.cy }; })()`
    );
    if (handle) {
      const centre = await toScreen({ x: handle.cx, y: handle.cy });
      const at = await toScreen({ x: handle.x, y: handle.y });
      const r = Math.hypot(at.x - centre.x, at.y - centre.y);
      const start = Math.atan2(at.y - centre.y, at.x - centre.x);
      const path = (t: number): Point =>
        whole({
          x: centre.x + r * Math.cos(start + (t * 30 * Math.PI) / 180),
          y: centre.y + r * Math.sin(start + (t * 30 * Math.PI) / 180),
        });
      await drag(whole(at), path(1), 10, { path });
    }
    const angle = (await read()).nodes.find(n => n.id === free)?.angle;
    check(
      'and turns by its handle',
      !!handle && angle !== undefined && angle > 15 && angle < 45,
      `angle ${angle}`
    );
    const handles = await evaluate<{ handle: string; x: number; y: number }[]>(
      `${ED()}.getOverlay().handles.map(h => ({ handle: h.handle, x: h.x, y: h.y }))`
    );
    const se = handles.find(h => h.handle === 'se');
    const w0 = (await nodeBox(free)).w;
    if (se) {
      const from = whole(await toScreen(se));
      await drag(from, { x: from.x + 30, y: from.y + 20 }, 8);
    }
    const w1 = (await nodeBox(free)).w;
    check(
      'and resizes by its handles',
      handles.length === 8 && w1 > w0 + 10,
      `${handles.length} handles, ${w0} to ${w1}`
    );
    // The topic nearest it, on the map's right side.
    const g = await geometry();
    const topics = g.nodes.filter(n => n.id.startsWith('node:'));
    const right = topics.sort((a, b) => b.x - a.x)[0]?.id ?? '';
    // Turned, its left point is off its side: give it back its angle
    // first, so the point is where a person aims.
    await evaluate(`${STORE()}.undo()`);
    await evaluate(`${STORE()}.undo()`);
    await need(
      `${STORE()}.getState().doc.nodes.find(n => n.id === '${free}').angle === undefined`
    );
    await settle();
    check('and connects to a topic', await connect(free, right));
    await shot('templates-02-free-node');
  }

  // A rectangle placed on the map is a topic, and Tab still adds one.
  {
    const g = await geometry();
    const topic = g.nodes
      .filter(n => n.id.startsWith('node:'))
      .sort((a, b) => b.x - a.x)[0] as Rect & { id: string };
    const { id: mapId } = await regionBox('radial');
    const made = await place(
      { x: topic.x + topic.w - 4, y: topic.y + topic.h / 2 },
      'Placed topic'
    );
    const d = await read();
    const node = d.nodes.find(n => n.id === made);
    check(
      'a rectangle placed on the map becomes a child topic of the topic it is on, with no place of its own',
      node?.group === mapId &&
        node.x === undefined &&
        d.edges.find(e => e.to === made)?.from === topic.id,
      JSON.stringify(node)
    );
    await evaluate(`${STORE()}.select(['${topic.id}'])`);
    await svgFocus();
    await settle();
    const count = d.nodes.length;
    await key('Tab', 'Tab', 9);
    await need(`${STORE()}.getState().doc.nodes.length === ${count + 1}`);
    await browser.insertText('Budget');
    await key('Enter', 'Enter', 13, 0, { text: '\r' });
    await need(
      `${STORE()}.getState().doc.nodes.some(n => n.label === 'Budget')`
    );
    await settle();
    const added = (await read()).nodes.find(n => n.label === 'Budget');
    check(
      'Tab still adds a child topic',
      added?.group === mapId &&
        (await read()).edges.find(e => e.to === added?.id)?.from === topic.id
    );
    await shot('templates-03-topics-added');
  }

  // The map's chip selects it and drags it; Escape and a rectangle
  // select it.
  {
    const { id: mapId, box } = await regionBox('radial');
    await evaluate(`${STORE()}.select(['root'])`);
    await settle();
    const chip = await evaluate<Rect | null>(
      `${ED()}.getOverlay().regions.find(m => m.id === '${mapId}')?.chip ?? null`
    );
    const words = await evaluate<string | null>(
      `${ED()}.getOverlay().regions.find(m => m.id === '${mapId}')?.words ?? null`
    );
    // The outline, and the chip with it, stand a margin outside the map's
    // box, clear of the handles of what it holds.
    const outline = await evaluate<Rect | null>(
      `${ED()}.getOverlay().regions.find(m => m.id === '${mapId}')?.box ?? null`
    );
    const margin = outline ? box.x - outline.x : Number.NaN;
    check(
      'a topic selected shows the map’s chip above its top left corner, outside it, saying Mind map',
      !!chip &&
        margin > 0 &&
        chip.y + chip.h < box.y - margin &&
        Math.abs(chip.x - (box.x - margin)) < 0.5 &&
        words === 'Mind map',
      JSON.stringify({ chip, box, outline, words })
    );
    await shot('templates-04-chip');
    const at = whole(
      await toScreen({
        x: (chip?.x ?? 0) + (chip?.w ?? 0) / 2,
        y: (chip?.y ?? 0) + (chip?.h ?? 0) / 2,
      })
    );
    await click(at);
    const selected = (await state()).selection;
    const said = await evaluate<string>(`${ED()}.getAnnouncement()`);
    check(
      'a click on the chip selects the map, said as a mind map',
      JSON.stringify(selected) === JSON.stringify([mapId]) &&
        said === 'Mind map selected',
      `${JSON.stringify(selected)} ${said}`
    );
    const origin = (await read()).groups?.find(g => g.id === mapId);
    const root0 = await nodeBox('root');
    await drag(at, { x: at.x + 60, y: at.y + 40 }, 10);
    await settle();
    const moved = (await read()).groups?.find(g => g.id === mapId);
    const root1 = await nodeBox('root');
    check(
      'and a drag on the chip moves the map by its origin, topics with it',
      (moved?.x ?? 0) > (origin?.x ?? 0) &&
        (moved?.y ?? 0) > (origin?.y ?? 0) &&
        Math.abs(root1.x - root0.x - ((moved?.x ?? 0) - (origin?.x ?? 0))) <
          0.5 &&
        (await read()).nodes
          .filter(n => n.group === mapId)
          .every(n => n.x === undefined),
      JSON.stringify({ origin, moved })
    );
    await shot('templates-05-map-moved');
    // Once selected, a drag on a topic moves it whole too.
    const topic = whole(await centerOf('node:2'));
    const before = (await read()).groups?.find(g => g.id === mapId)?.x ?? 0;
    await drag(topic, { x: topic.x - 30, y: topic.y }, 8);
    const after = (await read()).groups?.find(g => g.id === mapId)?.x ?? 0;
    check(
      'once the map is selected, a drag on a topic moves the whole map',
      after < before &&
        (await read()).edges.find(e => e.to === 'node:2')?.from === 'root',
      `${before} -> ${after}`
    );
    await evaluate(`${STORE()}.select(['node:3'])`);
    await svgFocus();
    await key('Escape', 'Escape', 27);
    check(
      'Escape from a topic selects the map',
      JSON.stringify((await state()).selection) === JSON.stringify([mapId])
    );
    await key('Escape', 'Escape', 27);
    const now = (await regionBox('radial')).box;
    const a = whole(await toScreen({ x: now.x - 40, y: now.y - 60 }));
    const b = whole(
      await toScreen({ x: now.x + now.w + 30, y: now.y + now.h + 30 })
    );
    await drag(a, b, 10);
    const boxed = (await state()).selection;
    const members = new Set(
      (await read()).nodes.filter(n => n.group === mapId).map(n => n.id)
    );
    check(
      'a selection rectangle round the whole map selects the map, not its topics',
      boxed.includes(mapId) && !boxed.some(id => members.has(id)),
      JSON.stringify(boxed)
    );
    await shot('templates-06-marquee');
  }

  // Written as Mermaid it is a mind map, and the free node is said to be
  // left out.
  {
    const d = await read();
    const out = toMermaid(d);
    const skipped = out.warnings.filter(w => w.code === 'skipped');
    check(
      'exported to Mermaid it is a mind map, with the free node reported as not written',
      out.type === 'mindmap' &&
        !out.text.includes('Free shape') &&
        skipped.length === 1 &&
        /not written/.test(skipped[0]?.message ?? ''),
      `${out.type} ${JSON.stringify(out.warnings)}`
    );
    // Delete takes the map with all it holds; the free node stays.
    const { id: mapId } = await regionBox('radial');
    await evaluate(`${STORE()}.select(['${mapId}'])`);
    await svgFocus();
    await key('Delete', 'Delete', 46);
    await need(`!(${STORE()}.getState().doc.groups ?? []).length`);
    const left = await read();
    check(
      'Delete removes the selected map with its topics, and the free node stays',
      left.nodes.map(n => n.id).join() === free,
      JSON.stringify(left.nodes.map(n => n.id))
    );
    await evaluate(`${STORE()}.undo()`);
    await need(`(${STORE()}.getState().doc.groups ?? []).length === 1`);
  }

  // The sequence template.
  console.log('\nthe sequence template, with free shapes beside it');
  await open(SEQUENCE_TEMPLATE);
  {
    const d = await read();
    const talk = await regionBox('sequence');
    check(
      'the sequence template opens as one sequence region on a free canvas, nothing asked',
      !!talk.id &&
        d.kind === 'free' &&
        d.nodes.every(n => n.group === talk.id) &&
        !(await state()).canUndo &&
        !(await asked())
    );
    const side = await place({
      x: talk.box.x + talk.box.w + 240,
      y: talk.box.y + 40,
    });
    const made = (await read()).nodes.find(n => n.id === side);
    check(
      'a rectangle placed beside it is a free node, not a participant',
      made?.group === undefined &&
        made?.shape === 'rect' &&
        made.x !== undefined,
      JSON.stringify(made)
    );
    const c = whole(await centerOf(side));
    await click(c);
    await drag(c, { x: c.x + 20, y: c.y + 30 }, 8);
    check(
      'and it moves',
      (await read()).nodes.find(n => n.id === side)?.y !== made?.y
    );
    const client = await nodeBox('client');
    const service = await nodeBox('service');
    const inside = await place({
      x: (client.x + client.w / 2 + service.x + service.w / 2) / 2,
      y: client.y + client.h + 30,
    });
    const after = await read();
    const lifelines = after.nodes
      .filter(n => n.shape === 'lifeline')
      .map(n => n.id);
    check(
      'a rectangle placed inside it becomes a participant at its turn',
      lifelines.join() === ['client', inside, 'service', 'store'].join() &&
        after.nodes.find(n => n.id === inside)?.group === talk.id,
      JSON.stringify(lifelines)
    );
    await shot('templates-07-sequence');
    const out = toMermaid(after);
    check(
      'exported to Mermaid it is a sequence diagram, with the free node reported as not written',
      out.type === 'sequence' &&
        out.warnings.filter(w => w.code === 'skipped').length === 1,
      `${out.type} ${JSON.stringify(out.warnings)}`
    );
  }

  // Both templates added beside a flowchart, by pasting them.
  console.log('\nthe templates beside a flowchart');
  await evaluate(`${STORE()}.load(${JSON.stringify(FLOW)})`);
  await need(`${ED()}.getGeometry()?.nodes.length === ${FLOW.nodes.length}`);
  await settle();
  const paste = async (text: string) => {
    const count = (await read()).nodes.length;
    const steps = await evaluate<number>(
      `${STORE()}.getState().history.undo.length`
    );
    await evaluate(`(() => {
      const svg = document.querySelector('.edit-canvas svg');
      const data = new DataTransfer();
      data.setData('text/plain', ${JSON.stringify(text)});
      svg.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    })()`);
    await need(`${STORE()}.getState().doc.nodes.length > ${count}`, 10_000);
    await need(`${ED()}.getStatus() === 'ok'`);
    await settle();
    return (
      (await evaluate<number>(`${STORE()}.getState().history.undo.length`)) ===
      steps + 1
    );
  };
  const mapStep = await paste(
    'mindmap\n  root((Main idea))\n    Topic one\n    Topic two\n    Topic three\n'
  );
  const seqStep = await paste(
    'sequenceDiagram\n  Client->>Service: Request\n  Service-->>Client: Reply\n'
  );
  await evaluate(`${ED()}.viewport.fit()`);
  await Bun.sleep(300);
  await settle();
  {
    const d = await read();
    const rules = (d.groups ?? []).map(g => g.layout?.name).sort();
    check(
      'a mind map and a sequence diagram added beside a flowchart arrive as a region each, one undo step each',
      mapStep &&
        seqStep &&
        d.kind === 'flowchart' &&
        rules.join() === 'radial,sequence' &&
        FLOW.nodes.every(n => d.nodes.some(m => m.id === n.id)),
      JSON.stringify({ mapStep, seqStep, rules })
    );
    // Each is edited in place: Tab in the map, a lifeline placed in the
    // sequence diagram.
    const map = (d.groups ?? []).find(g => g.layout?.name === 'radial')?.id;
    const root = d.nodes.find(
      n => n.group === map && !d.edges.some(e => e.to === n.id)
    )?.id;
    await evaluate(`${STORE()}.select(['${root}'])`);
    await svgFocus();
    await settle();
    const count = d.nodes.length;
    const had = new Set(d.nodes.map(n => n.id));
    await key('Tab', 'Tab', 9);
    await need(`${STORE()}.getState().doc.nodes.length === ${count + 1}`);
    await key('Escape', 'Escape', 27);
    await settle();
    const tabbed = (await read()).nodes.find(n => !had.has(n.id));
    const seq = await regionBox('sequence');
    const lifeline = (await read()).nodes.find(
      n => n.group === seq.id && n.shape === 'lifeline'
    );
    const lb = await nodeBox(lifeline?.id ?? '');
    const made = await place({ x: lb.x + lb.w - 4, y: lb.y + lb.h / 2 });
    const placed = (await read()).nodes.find(n => n.id === made);
    check(
      'and each is edited in place: Tab adds a topic, a shape placed in the sequence diagram is a participant',
      tabbed?.group === map &&
        placed?.group === seq.id &&
        placed.shape === 'lifeline',
      JSON.stringify({ tabbed, placed })
    );
    await shot('templates-08-beside-flowchart');
  }
  check(
    'no console errors from the templates',
    errors.length === errorsBefore,
    errors.slice(errorsBefore, errorsBefore + 5).join(' | ')
  );
}

if (import.meta.main) await runAlone(run);
