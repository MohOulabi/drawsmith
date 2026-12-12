// The kinds a template starts, built on by hand: swimlanes moved by a drag
// on a lane's title and added by Alt with the frame key, a timeline's
// next event added to its period from a connection point, an
// org chart's manager deleted with the reports kept in the tree, and a
// message's end moved to the next lifeline by the arrow keys.
//
// One part of the editing page's check, run in order with the others by
// check-edit.ts, or on its own:
//
//   bun scripts/edit/by-hand.ts                  (from playground)
//   bun scripts/edit/by-hand.ts --engine webkit

import { ALT, CTRL, META } from '@drawsmith/checks/browser';
import type { DiagramDoc, Point } from '@drawsmith/core';
import { type EditPage, runAlone } from './page.ts';

const LANES: DiagramDoc = {
  version: 1,
  direction: 'LR',
  nodes: [1, 2, 3].map(n => ({
    id: `s${n}`,
    label: `Step ${n}`,
    x: 40 * n,
    y: (n - 1) * 148 + 40,
    w: 130,
    h: 56,
    group: `lane${n}`,
  })),
  edges: [{ id: 'e1', from: 's1', to: 's2' }],
  groups: [1, 2, 3].map(n => ({
    id: `lane${n}`,
    label: `Role ${n}`,
    x: 0,
    y: (n - 1) * 148,
    w: 740,
    h: 148,
  })),
};

/** A timeline as Mermaid reads one: a period stacking its two events. */
const TIMELINE: DiagramDoc = {
  version: 1,
  kind: 'free',
  nodes: [
    { id: 'e0', label: 'Event', shape: 'round', w: 160, group: 'p' },
    { id: 'e1', label: 'Event', shape: 'round', w: 160, group: 'p' },
  ],
  edges: [],
  groups: [
    {
      id: 'board',
      frame: false,
      style: { rail: 'solid' },
      layout: { name: 'stack', axis: 'across', gap: 32 },
    },
    {
      id: 'p',
      group: 'board',
      label: 'Period',
      style: { header: true, rail: 'dashed' },
      layout: { name: 'stack' },
    },
  ],
};

const ORG: DiagramDoc = {
  version: 1,
  kind: 'org',
  nodes: [
    { id: 'lead', label: 'Lead', x: 100, y: 0, w: 138, h: 56 },
    { id: 'm', label: 'Manager', x: 100, y: 100, w: 138, h: 56 },
    { id: 'r', label: 'Member', x: 100, y: 200, w: 138, h: 56 },
  ],
  edges: [
    { id: 'a', from: 'lead', to: 'm', toHead: 'none' },
    { id: 'b', from: 'm', to: 'r', toHead: 'none' },
  ],
};

const SEQ: DiagramDoc = {
  version: 1,
  kind: 'sequence',
  nodes: ['a', 'b', 'c'].map(id => ({
    id,
    label: id.toUpperCase(),
    shape: 'lifeline' as const,
  })),
  edges: [{ id: 'm', from: 'a', to: 'b', variant: 'message', label: 'go' }],
};

export async function run(page: EditPage): Promise<void> {
  const { errors, evaluate, settle, need, shot, ED, STORE, doc, toScreen } =
    page;
  const { drag, key, check } = page;
  const read = async () => JSON.parse(await doc()) as DiagramDoc;
  const load = async (d: DiagramDoc) => {
    await evaluate(`${STORE()}.load(${JSON.stringify(d)})`);
    await need(
      `${ED()}.getStatus() === 'ok' && ${ED()}.getGeometry()?.nodes.length >= ${d.nodes.length}`
    );
    await evaluate(`${ED()}.viewport.set({ x: 80, y: 60, zoom: 1 })`);
    await settle();
  };
  const focus = () =>
    evaluate(
      "document.querySelector('.edit-canvas svg').focus({ preventScroll: true })"
    );
  const errorsBefore = errors.length;

  // Lanes: the third dragged by its title above the first.
  await load(LANES);
  await drag(
    await toScreen({ x: 24, y: 296 + 12 }),
    await toScreen({ x: 300, y: 10 }),
    14,
    {
      each: async step => {
        if (step === 10) await shot('by-hand-1-lane-held');
      },
    }
  );
  let d = await read();
  const y = (id: string) => d.groups?.find(g => g.id === id)?.y;
  check(
    'a lane dragged by its title moves above the first, with its step, and the others move down',
    y('lane3') === 0 &&
      y('lane1') === 148 &&
      y('lane2') === 296 &&
      d.nodes.find(n => n.id === 's3')?.y === 40,
    JSON.stringify(d.groups?.map(g => [g.id, g.y]))
  );
  await shot('by-hand-2-lane-moved');
  // Alt with the frame key adds a lane after the selected one.
  await evaluate(`${STORE()}.select(['lane3'])`);
  await focus();
  await key(
    'g',
    'KeyG',
    71,
    ALT | (process.platform === 'darwin' ? META : CTRL)
  );
  d = await read();
  const made = d.groups?.find(g => !g.id.startsWith('lane'));
  check(
    'Alt with the frame key adds an empty lane after the selected one',
    made?.y === 148 && made?.w === 740 && y('lane1') === 296,
    JSON.stringify(d.groups)
  );
  await shot('by-hand-3-lane-added');

  // A timeline's next event from the connection point below the last.
  await load(TIMELINE);
  const e1 = await evaluate<{ x: number; y: number; w: number; h: number }>(
    `(() => { const b = ${ED()}.getGeometry().nodes.find(n => n.id === 'e1'); return { x: b.x, y: b.y, w: b.w, h: b.h }; })()`
  );
  await page.mouse(
    'mouseMoved',
    await toScreen({ x: e1.x + e1.w / 2, y: e1.y + e1.h / 2 })
  );
  await settle();
  const port = await evaluate<Point | null>(
    `(() => { const p = ${ED()}.getOverlay().connect?.ports.find(p => p.id === 'e1' && p.port === 'bottom'); return p ? { x: p.x, y: p.y } : null; })()`
  );
  if (port) {
    const at = await toScreen(port);
    await page.mouse('mouseMoved', at);
    await settle();
    await page.click(at);
    await evaluate(`${STORE()}.clearSelection()`);
  }
  d = await read();
  const next = d.nodes.at(-1);
  check(
    "a connection point below a timeline's last event adds the next event in its period, with no line",
    d.nodes.length === 3 &&
      next?.group === 'p' &&
      next.shape === 'round' &&
      next.x === undefined &&
      d.edges.length === 0,
    JSON.stringify(next)
  );
  await shot('by-hand-4-next-event');

  // An org chart's manager deleted: the report hangs under the lead.
  await load(ORG);
  await evaluate(`${STORE()}.select(['m'])`);
  await focus();
  await key('Delete', 'Delete', 46);
  d = await read();
  check(
    "deleting a manager hangs the manager's report under the lead",
    d.edges.length === 1 &&
      d.edges[0]?.from === 'lead' &&
      d.edges[0]?.to === 'r',
    JSON.stringify(d.edges)
  );

  // A message's end moved by Right, and its start by Shift and Right.
  await load(SEQ);
  await evaluate(`${STORE()}.select(['m'])`);
  await focus();
  await key('ArrowRight', 'ArrowRight', 39);
  d = await read();
  check(
    "Right moves a selected message's arrowhead to the next lifeline, and it is said",
    d.edges[0]?.to === 'c' &&
      (await evaluate<string>(`${ED()}.getAnnouncement()`)) ===
        'go now goes to C',
    JSON.stringify(d.edges)
  );
  await shot('by-hand-5-message-end');

  check(
    'nothing was logged while building on templates by hand',
    errors.length === errorsBefore,
    errors.slice(errorsBefore, errorsBefore + 3).join(' | ')
  );
}

if (import.meta.main) await runAlone(run);
