// A lifeline taken into a frame round lifelines (a Mermaid `box`) and out
// of one: dragged between two lifelines of the frame it joins it, the
// frame outlined while it is held and the step named for the frame;
// dragged out past the frame's edge it leaves it; and the arrow keys take
// a lifeline at the frame's edge out where it stands and back in. Each in
// a whole sequence document and in a sequence region beside a box. Then a
// frame of the corpus's checkout dragged by its title over the lifeline
// before it: the headers drawn never overlap, and past it the frame takes
// its turn before it. Last a frame dragged past a lifeline whose header was
// raised above the row: that lifeline keeps its column clear of the frame's.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/sequence-frames.ts             (from playground)
//   bun scripts/edit/sequence-frames.ts --engine webkit

import type { DiagramDoc, Geometry, Point } from '@drawsmith/core';
import { fromMermaid } from '@drawsmith/core/mermaid';
import { type EditPage, runAlone } from './page.ts';

const SEQ: DiagramDoc = {
  version: 1,
  kind: 'sequence',
  groups: [{ id: 'shop', label: 'Back office' }],
  nodes: [
    { id: 'a', label: 'Shop', shape: 'lifeline' },
    { id: 'b', label: 'Store', shape: 'lifeline', group: 'shop' },
    { id: 'c', label: 'Bank', shape: 'lifeline', group: 'shop' },
    { id: 'd', label: 'Courier', shape: 'lifeline' },
  ],
  edges: [
    { id: 'm0', from: 'a', to: 'b', variant: 'message', label: 'Order' },
    { id: 'm1', from: 'b', to: 'c', variant: 'message', label: 'Charge' },
    { id: 'm2', from: 'c', to: 'd', variant: 'message', label: 'Send' },
  ],
};

const CANVAS: DiagramDoc = {
  version: 1,
  groups: [
    { id: 'seq', frame: false, layout: { name: 'sequence' } },
    { id: 'shop', label: 'Back office', group: 'seq' },
  ],
  nodes: [
    { id: 'box', label: 'Box', x: -360, y: 0, w: 120, h: 60 },
    ...SEQ.nodes.map(n => ({ ...n, group: n.group ?? 'seq' })),
  ],
  edges: SEQ.edges,
};

/** The checkout of the corpus with its order and payment services in a
 *  frame named Shop. */
async function checkout(): Promise<DiagramDoc> {
  const text = await Bun.file(
    new URL(
      '../../../corpus/mermaid/sequence/checkout-payment.mmd',
      import.meta.url
    )
  ).text();
  const framed = text.replace(
    /( {4}participant O as Order service\n {4}participant P as Payment service\n)/,
    '    box Shop\n$1    end\n'
  );
  const read = fromMermaid(framed);
  if (read.status !== 'ok')
    throw new Error(`the checkout reads as ${read.status}`);
  return read.doc;
}

/** Client, a frame Shop round Service and Store, then Kafka. */
const RAISED: DiagramDoc = {
  version: 1,
  kind: 'sequence',
  groups: [{ id: 'shop', label: 'Shop' }],
  nodes: [
    { id: 'client', label: 'Client', shape: 'lifeline' },
    { id: 'service', label: 'Service', shape: 'lifeline', group: 'shop' },
    { id: 'store', label: 'Store', shape: 'lifeline', group: 'shop' },
    { id: 'kafka', label: 'Kafka', shape: 'lifeline' },
  ],
  edges: [
    {
      id: 'm0',
      from: 'client',
      to: 'service',
      variant: 'message',
      label: 'order',
    },
    {
      id: 'm1',
      from: 'service',
      to: 'store',
      variant: 'message',
      label: 'save',
    },
    {
      id: 'm2',
      from: 'store',
      to: 'service',
      variant: 'message',
      label: 'saved',
    },
    {
      id: 'm3',
      from: 'service',
      to: 'kafka',
      variant: 'message',
      label: 'event',
    },
    {
      id: 'm4',
      from: 'service',
      to: 'client',
      variant: 'message',
      label: 'done',
    },
  ],
};

/** Takes lifelines into a frame and out of it, by the pointer and by the
 *  keys. */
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
  const frameOf = async (id: string) =>
    (await read()).nodes.find(n => n.id === id)?.group ?? '';
  const mid = (g: Geometry, id: string): Point => {
    const b = g.nodes.find(n => n.id === id);
    if (!b) throw new Error(`${id} is not drawn`);
    return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  };
  const said = () => evaluate<string>(`${ED()}.getAnnouncement()`);
  const steps = () =>
    evaluate<number>(`${STORE()}.getState().history.undo.length`);
  const outlined = () =>
    evaluate<string>(
      `(() => { const d = ${ED()}.getOverlay().drop; return d ? d.type + ' ' + d.id : ''; })()`
    );
  const load = async (d: DiagramDoc) => {
    await evaluate(`${STORE()}.setPolicy({})`);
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
    console.log(`\na lifeline into and out of a frame in ${name}`);
    const errorsBefore = errors.length;
    const tag = d === SEQ ? 'doc' : 'region';
    await load(d);
    // A whole document is edited as one region of a canvas.
    const home = await frameOf('a');

    // The last lifeline dragged between the two the frame holds.
    let g = await geometry();
    const undo0 = await steps();
    let from = await toScreen(mid(g, 'd'));
    let to = await toScreen({
      x: (mid(g, 'b').x + mid(g, 'c').x) / 2,
      y: mid(g, 'd').y,
    });
    let held = '';
    await drag(from, to, 14, {
      modifiers: EXACT,
      hold: true,
      each: async i => {
        if (i === 14) held = await outlined();
      },
    });
    await shot(`sequence-frames-${tag}-1-held`);
    await mouse('mouseReleased', to, EXACT);
    await settle();
    await need(
      `${STORE()}.getState().doc.nodes.find(n => n.id === 'd')?.group === 'shop'`
    );
    await shot(`sequence-frames-${tag}-2-joined`);
    check(
      'the frame a lifeline would join is outlined while it is dragged',
      held === 'group shop',
      held
    );
    check(
      'dropped between two lifelines of a frame, a lifeline joins it, as one step named for it',
      (await lifelines()) === 'a b d c' &&
        (await frameOf('d')) === 'shop' &&
        (await steps()) === undo0 + 1 &&
        (await said()) === 'Moved Courier into Back office',
      `${await lifelines()} ${await frameOf('d')} ${await steps()} ${await said()}`
    );
    await undo();
    check(
      'Undo takes it back out',
      (await lifelines()) === 'a b c d' && (await frameOf('d')) === home,
      `${await lifelines()} ${await frameOf('d')}`
    );

    // The first lifeline of the frame dragged out before the first of all.
    g = await geometry();
    from = await toScreen(mid(g, 'b'));
    to = await toScreen({ x: mid(g, 'a').x - 120, y: mid(g, 'b').y });
    await drag(from, to, 14, {
      modifiers: EXACT,
      hold: true,
      each: async i => {
        if (i === 14) held = await outlined();
      },
    });
    await mouse('mouseReleased', to, EXACT);
    await settle();
    await need(
      `${STORE()}.getState().doc.nodes.filter(n => n.shape === 'lifeline')[0]?.id === 'b'`
    );
    check(
      'dragged out of its frame, a lifeline leaves it, with no outline meanwhile',
      held === '' &&
        (await lifelines()) === 'b a c d' &&
        (await frameOf('b')) === home &&
        (await frameOf('c')) === 'shop' &&
        (await said()) === 'Moved Store out of Back office',
      `${held} ${await lifelines()} ${await frameOf('b')} ${await said()}`
    );
    await undo();

    // The keys: the frame's last lifeline out where it stands, then in.
    await evaluate(`${STORE()}.select(['c'])`);
    await settle();
    await key('ArrowRight', 'ArrowRight', 39);
    await settle();
    check(
      'Right at the edge of its frame takes a lifeline out where it stands',
      (await lifelines()) === 'a b c d' &&
        (await frameOf('c')) === home &&
        (await said()) === 'Moved Bank out of Back office',
      `${await lifelines()} ${await frameOf('c')} ${await said()}`
    );
    await key('ArrowLeft', 'ArrowLeft', 37);
    await settle();
    check(
      'Left beside the frame takes it in again',
      (await frameOf('c')) === 'shop' &&
        (await said()) === 'Moved Bank into Back office',
      `${await frameOf('c')} ${await said()}`
    );
    await shot(`sequence-frames-${tag}-3-keys`);
    await undo();
    await undo();

    check('no store gesture is left open', !(await state()).gesture);
    check(
      `nothing was logged while taking lifelines into frames in ${name}`,
      errors.length === errorsBefore,
      errors.slice(errorsBefore, errorsBefore + 3).join(' | ')
    );
  }

  console.log('\na frame dragged by its title over the lifeline before it');
  const errorsBefore = errors.length;
  const framed = await checkout();
  const shop = framed.groups?.find(f => f.label === 'Shop')?.id ?? '';
  await evaluate(`${STORE()}.setPolicy({})`);
  await evaluate(`${STORE()}.load(${JSON.stringify(framed)})`);
  await need(
    `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry()?.groups.some(f => f.id === ${JSON.stringify(shop)})`
  );
  await evaluate(`${ED()}.viewport.set({ x: 40, y: 60, zoom: 1 })`);
  await settle();
  const outside = ['C', 'W', 'S', 'K'];
  /** The pairs of headers, one of the frame's and one outside it, drawn
   *  over each other: read from the drawn header groups on screen. */
  const overDrawn = () =>
    evaluate<string>(`(() => {
      const rect = id => document.querySelector('.edit-canvas svg g[data-drawsmith-part=node][data-drawsmith-id=' + JSON.stringify(id) + ']')?.getBoundingClientRect();
      const out = [];
      for (const a of ['O', 'P']) for (const b of ${JSON.stringify(outside)}) {
        const p = rect(a), q = rect(b);
        if (!p || !q) { out.push(a + b + ' not drawn'); continue; }
        if (p.x < q.x + q.width && q.x < p.x + p.width && p.y < q.y + q.height && q.y < p.y + p.height) out.push(a + ' over ' + b);
      }
      return out.join(' ');
    })()`);
  const titleAt = async () => {
    const f = (await geometry()).groups.find(x => x.id === shop);
    if (!f) throw new Error('the frame is not drawn');
    return toScreen({ x: f.x + 24, y: f.y + 10 });
  };
  const g0 = await geometry();
  const undo0 = await steps();
  // Short of the lifeline before it: left where it would not cover it.
  let from = await titleAt();
  await drag(from, { x: from.x - 200, y: from.y }, 14, { modifiers: EXACT });
  await settle();
  await shot('sequence-frames-title-1-short');
  const short = await overDrawn();
  check(
    'a frame dragged by its title towards the lifeline before it is never drawn over its header',
    short === '' && (await steps()) === undo0 + 1,
    `${short} ${await lifelines()}`
  );
  await undo();
  // Its first lifeline's tail well past that lifeline's: its turn changes.
  from = await titleAt();
  const past = mid(g0, 'O').x - mid(g0, 'W').x + 40;
  await drag(from, { x: from.x - past, y: from.y }, 16, { modifiers: EXACT });
  await settle();
  await need(
    `${STORE()}.getState().doc.nodes.filter(n => n.shape === 'lifeline').map(n => n.id).join(' ') === 'C O P W S K'`
  );
  await shot('sequence-frames-title-2-past');
  const passed = await overDrawn();
  check(
    'dragged past it, the frame takes its turn before it, no header drawn over another, as one step named for it',
    passed === '' &&
      (await lifelines()) === 'C O P W S K' &&
      (await steps()) === undo0 + 1 &&
      (await said()) === 'Moved Shop',
    `${passed} ${await lifelines()} ${await steps()} ${await said()}`
  );
  await undo();
  check('no store gesture is left open', !(await state()).gesture);
  check(
    'nothing was logged while dragging a frame by its title',
    errors.length === errorsBefore,
    errors.slice(errorsBefore, errorsBefore + 3).join(' | ')
  );

  console.log('\na frame dragged past a lifeline whose header is raised');
  const errorsRaised = errors.length;
  await evaluate(`${STORE()}.load(${JSON.stringify(RAISED)})`);
  await need(
    `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry()?.groups.some(f => f.id === 'shop')`
  );
  await evaluate(`${ED()}.viewport.set({ x: 40, y: 160, zoom: 1 })`);
  await settle();
  /** The drawn stems across, by id in drawing order, and the drawn box of
   *  the frame Shop, read from the elements on screen. */
  const drawn = () =>
    evaluate<{
      stems: [string, number][];
      frame: { x: number; w: number };
    }>(`(() => {
      const svg = document.querySelector('.edit-canvas svg');
      const stems = [...svg.querySelectorAll('g[data-drawsmith-part=stem][data-drawsmith-id]')]
        .map(g => { const r = g.getBoundingClientRect(); return [g.getAttribute('data-drawsmith-id'), r.x + r.width / 2]; })
        .sort((a, b) => a[1] - b[1]);
      const f = svg.querySelector('g[data-drawsmith-part=frame][data-drawsmith-id="shop"]').getBoundingClientRect();
      return { stems, frame: { x: f.x, w: f.width } };
    })()`);
  const gaps = (stems: [string, number][]) =>
    stems.slice(1).map((s, i) => s[1] - (stems[i] as [string, number])[1]);
  // The least gap the layout itself stands two lifelines apart.
  const least = Math.min(...gaps((await drawn()).stems));
  const head = await toScreen(mid(await geometry(), 'client'));
  await drag(head, { x: head.x, y: head.y - 120 }, 12, { modifiers: EXACT });
  await settle();
  const drop = await evaluate<number>(
    `${STORE()}.getState().doc.nodes.find(n => n.id === 'client')?.drop ?? 0`
  );
  check("Client's header is raised above the row", drop < 0, String(drop));
  const raisedFrame = (await geometry()).groups.find(x => x.id === 'shop');
  if (!raisedFrame) throw new Error('the frame Shop is not drawn');
  from = await toScreen({ x: raisedFrame.x + 24, y: raisedFrame.y + 10 });
  await drag(from, { x: from.x - 190, y: from.y }, 14, { modifiers: EXACT });
  await settle();
  await shot('sequence-frames-title-3-raised');
  const after = await drawn();
  const near = gaps(after.stems);
  const client = after.stems.find(s => s[0] === 'client')?.[1] ?? 0;
  const inFrame =
    client > after.frame.x && client < after.frame.x + after.frame.w;
  check(
    "dragged past a raised lifeline, the stems stand at least the layout's gap apart, and its stem is drawn outside the frame",
    after.stems.length === 4 && near.every(d => d >= least - 0.5) && !inFrame,
    `${after.stems.map(s => `${s[0]} ${Math.round(s[1])}`).join(', ')}; least ${Math.round(least)}; frame ${Math.round(after.frame.x)} to ${Math.round(after.frame.x + after.frame.w)}`
  );
  check('no store gesture is left open', !(await state()).gesture);
  check(
    'nothing was logged while dragging a frame past a raised lifeline',
    errors.length === errorsRaised,
    errors.slice(errorsRaised, errorsRaised + 3).join(' | ')
  );
}

if (import.meta.main) await runAlone(run);
