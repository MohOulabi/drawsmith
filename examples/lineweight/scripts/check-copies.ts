// Builds the gallery, serves it, and copies one element of every kind of
// diagram that a layout or a region places, in the complete editor on its
// editor page, in four ways: Mod+D, the context menu's Duplicate, a copy
// then a paste (made by the page as clipboard events, so the system
// clipboard is never written), and a drag with Alt held. Each copy must be
// selected alone, drawn inside its diagram and near what it was copied
// from, take a click and open its text field. In a mind map the copy of a
// topic is its next sibling, a branch comes with what hangs under it, and
// a copy of the root is a child of the root. Pictures go to --pictures.
//
//   bun scripts/check-copies.ts                      (from examples/lineweight)
//   bun scripts/check-copies.ts --pictures /some/folder
//   bun scripts/check-copies.ts --only a1,f1        (the cases copying those)
//   bun scripts/check-copies.ts --engine webkit

import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ALT,
  CTRL,
  type Driver,
  ENGINE_NAME,
  engineArgument,
  type Key,
  META,
  missing,
  openBrowser,
  type Point,
  serveFolder,
} from '@drawsmith/checks/browser';
import { createChecks, startWatchdog } from '@drawsmith/checks/checks';
import { buildExample } from '@drawsmith/checks/chrome';
import { argument } from '@drawsmith/checks/command-line';
import {
  js,
  KEYS,
  KNOWN_IN_WEBKIT,
  press,
} from '@drawsmith/checks/page-checks';
import type { DiagramDoc } from '@drawsmith/core';
import { editorPage, SESSION, STORE } from './editor-page.ts';

const HERE = join(import.meta.dir, '..');
const WIDTH = 1440;
const HEIGHT = 900;
const D: Key = { key: 'd', code: 'KeyD', keyCode: 68 };
const F2: Key = { key: 'F2', code: 'F2', keyCode: 113 };

const ENGINE = engineArgument();
const absent = await missing(ENGINE);
if (absent) {
  console.log(`${absent}: copies check SKIPPED`);
  process.exit(0);
}

const pictures =
  argument('pictures') ?? mkdtempSync(join(tmpdir(), 'lineweight-copies-'));
mkdirSync(pictures, { recursive: true });

const DIST = buildExample(HERE);
const server = serveFolder(DIST);
const browser: Driver = await openBrowser(ENGINE, {
  width: WIDTH,
  height: HEIGHT,
});
const stopWatchdog = startWatchdog('lineweight copies check', async () => {
  await browser.close();
  server.stop();
});
const checks = createChecks(ENGINE, KNOWN_IN_WEBKIT);
const { check, notDriven } = checks;
console.log(`${ENGINE_NAME[ENGINE]}: ${browser.version}`);

const page = editorPage(browser, server.origin);
const { evaluate, need } = page;
const key = (k: Key, modifiers = 0) => press(browser, k, modifiers);

const mac = await evaluate<boolean>(
  "navigator.platform.startsWith('Mac') || /Mac OS X/.test(navigator.userAgent)"
);
const MOD = mac ? META : CTRL;

/** A mind map region beside a free node. */
const MAP: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'free', label: 'Free', x: 0, y: 0, w: 120, h: 48 },
    { id: 'root', label: 'Launch', group: 'map' },
    { id: 'a', label: 'Press', group: 'map' },
    { id: 'a1', label: 'Write the note', group: 'map' },
    { id: 'a2', label: 'Call the paper', group: 'map' },
    { id: 'b', label: 'Video', group: 'map' },
  ],
  edges: [
    { id: 'ra', from: 'root', to: 'a', toHead: 'none' },
    { id: 'aa1', from: 'a', to: 'a1', toHead: 'none' },
    { id: 'aa2', from: 'a', to: 'a2', toHead: 'none' },
    { id: 'rb', from: 'root', to: 'b', toHead: 'none' },
  ],
  groups: [
    {
      id: 'map',
      label: 'Ideas',
      frame: false,
      layout: { name: 'radial' },
      x: 400,
      y: 200,
    },
  ],
};

/** A tree laid out as a tree, with no places yet. */
const TREE: DiagramDoc = {
  version: 1,
  layout: 'tree',
  nodes: [
    { id: 'w', label: 'Website' },
    { id: 'w1', label: 'Design' },
    { id: 'w2', label: 'Build' },
    { id: 'w21', label: 'Pages' },
  ],
  edges: [
    { id: 't1', from: 'w', to: 'w1' },
    { id: 't2', from: 'w', to: 'w2' },
    { id: 't3', from: 'w2', to: 'w21' },
  ],
};

/** An org chart. */
const ORG: DiagramDoc = {
  version: 1,
  kind: 'org',
  nodes: [
    { id: 'ceo', label: 'Chief executive', shape: 'rect' },
    { id: 'cto', label: 'Technology', shape: 'rect' },
    { id: 'cfo', label: 'Finance', shape: 'rect' },
  ],
  edges: [
    { id: 'o1', from: 'ceo', to: 'cto' },
    { id: 'o2', from: 'ceo', to: 'cfo' },
  ],
};

/** A sequence diagram, which opens as a region. */
const SEQ: DiagramDoc = {
  version: 1,
  kind: 'sequence',
  nodes: [
    { id: 'p', label: 'Client', shape: 'lifeline' },
    { id: 'q', label: 'Server', shape: 'lifeline' },
    { id: 'r', label: 'Store', shape: 'lifeline' },
  ],
  edges: [
    { id: 'm1', from: 'p', to: 'q', variant: 'message', label: 'ask' },
    { id: 'm2', from: 'q', to: 'r', variant: 'message', label: 'read' },
  ],
};

/** A board of two columns, and a stack of its own. */
const BOARD: DiagramDoc = {
  version: 1,
  groups: [
    {
      id: 'board',
      frame: false,
      layout: { name: 'stack', axis: 'across', gap: 32 },
      x: 0,
      y: 0,
      w: 10,
      h: 10,
    },
    { id: 'todo', label: 'To do', group: 'board', layout: { name: 'stack' } },
    { id: 'done', label: 'Done', group: 'board', layout: { name: 'stack' } },
    {
      id: 'pile',
      label: 'Pile',
      layout: { name: 'stack' },
      x: 700,
      y: 0,
      w: 10,
      h: 10,
    },
  ],
  nodes: [
    { id: 'k1', label: 'Write the brief', w: 200, group: 'todo' },
    { id: 'k2', label: 'Draw the columns', w: 200, group: 'todo' },
    { id: 'k3', label: 'Set up', w: 200, group: 'done' },
    { id: 's1', label: 'First', w: 160, group: 'pile' },
    { id: 's2', label: 'Second', w: 160, group: 'pile' },
  ],
  edges: [],
};

/** Tables of a data model. */
const TABLES: DiagramDoc = {
  version: 1,
  kind: 'er',
  nodes: [
    {
      id: 'users',
      label: 'users',
      shape: 'rect',
      stereotype: 'table',
      compartments: [['PK\tid\tint', '\temail\ttext']],
    },
    {
      id: 'orders',
      label: 'orders',
      shape: 'rect',
      stereotype: 'table',
      compartments: [['PK\tid\tint', 'FK\tuser_id\tint']],
    },
  ],
  edges: [{ id: 'uo', from: 'users', to: 'orders', label: 'places' }],
};

/** A node in a frame, and two swimlanes with a node each. */
const FRAMES: DiagramDoc = {
  version: 1,
  groups: [
    { id: 'box', label: 'Box', x: 0, y: 0, w: 420, h: 160 },
    { id: 'lane1', label: 'Sales', x: 0, y: 260, w: 700, h: 140 },
    { id: 'lane2', label: 'Stock', x: 0, y: 400, w: 700, h: 140 },
  ],
  nodes: [
    { id: 'f1', label: 'Inside', x: 60, y: 60, w: 120, h: 48, group: 'box' },
    { id: 'l1', label: 'Order', x: 120, y: 300, w: 120, h: 48, group: 'lane1' },
    { id: 'l2', label: 'Pick', x: 320, y: 440, w: 120, h: 48, group: 'lane2' },
  ],
  edges: [{ id: 'lo', from: 'l1', to: 'l2' }],
};

/** One element to copy, with what its copy must be. */
interface Case {
  name: string;
  doc: DiagramDoc;
  id: string;
  /** The element it is an edge. */
  edge?: boolean;
  /** Where an Alt drag goes, as a fraction of the source's box (a point
   *  beside it), or the id of another element to drop on. */
  altTo?:
    | { fx: number; fy: number }
    | { on: string }
    | { dx: number; dy: number };
  /** What else the copy must be, given the document after. */
  also?: string;
  alsoSays?: string;
  /** How far from its source the copy may be drawn, when not `NEAR`. */
  near?: number;
}

/** The children of `id` in line order, as page script. */
const kidsOf = (id: string) =>
  `${STORE}.getState().doc.edges.filter(e => e.from === ${js(id)} && e.variant !== 'message').map(e => e.to)`;

const CASES: Case[] = [
  {
    name: 'a topic of a mind map',
    doc: MAP,
    id: 'a1',
    altTo: { on: 'b' },
    also: `(way === 'alt' ? ${kidsOf('b')}.includes(copy) : JSON.stringify(${kidsOf('a')}) === JSON.stringify(['a1', copy, 'a2']))`,
    alsoSays: 'is the next sibling (or a child of the topic dropped on)',
  },
  {
    name: 'a branch of a mind map',
    doc: MAP,
    id: 'a',
    // The next sibling of a branch of two topics stands below them both.
    near: 640,
    altTo: { on: 'b' },
    also: `${STORE}.getState().doc.edges.filter(e => e.from === copy).length === 2`,
    alsoSays: 'brings the two topics under it',
  },
  {
    name: 'the root of a mind map',
    doc: MAP,
    id: 'root',
    altTo: { on: 'b' },
    also: `(way === 'alt' ? ${kidsOf('b')}.includes(copy) : ${kidsOf('root')}.at(-1) === copy)`,
    alsoSays: 'is a child of the root (or of the topic dropped on)',
  },
  {
    name: 'a node of a tree',
    doc: TREE,
    id: 'w21',
    altTo: { fx: 0.5, fy: 2.2 },
    also: `${kidsOf('w2')}.includes(copy)`,
    alsoSays: 'hangs from the same parent',
  },
  {
    name: 'a member of an org chart',
    doc: ORG,
    id: 'cto',
    altTo: { fx: 0.5, fy: 2.2 },
    also: `${kidsOf('ceo')}.includes(copy)`,
    alsoSays: 'reports to the same parent',
  },
  {
    name: 'a lifeline',
    doc: SEQ,
    id: 'p',
    altTo: { fx: 1.6, fy: 0.5 },
    also: `(() => { const ids = ${STORE}.getState().doc.nodes.filter(n => n.shape === 'lifeline').map(n => n.id); return way === 'alt' || ids.indexOf(copy) === ids.indexOf('p') + 1; })()`,
    alsoSays: 'is the next lifeline',
  },
  {
    name: 'a message',
    doc: SEQ,
    id: 'm1',
    edge: true,
    altTo: { dx: 0, dy: 70 },
    also: `(() => { const ids = ${STORE}.getState().doc.edges.map(e => e.id); return way === 'alt' ? ids.indexOf(copy) > ids.indexOf('m1') : ids.indexOf(copy) === ids.indexOf('m1') + 1; })()`,
    alsoSays: 'is the next message (or where it is let go)',
  },
  {
    name: 'a kanban card',
    doc: BOARD,
    id: 'k1',
    altTo: { fx: 0.5, fy: 1.6 },
    also: `${STORE}.getState().doc.nodes.find(n => n.id === copy)?.group === 'todo'`,
    alsoSays: 'stays in its column',
  },
  {
    name: 'a stack member',
    doc: BOARD,
    id: 's1',
    altTo: { fx: 0.5, fy: 1.6 },
    also: `${STORE}.getState().doc.nodes.find(n => n.id === copy)?.group === 'pile'`,
    alsoSays: 'stays in its stack',
  },
  {
    name: 'a table box',
    doc: TABLES,
    id: 'orders',
    altTo: { fx: 0.5, fy: 1.8 },
  },
  {
    name: 'a node inside a frame',
    doc: FRAMES,
    id: 'f1',
    // Clear of the source, whose connection points would take the click.
    altTo: { fx: 1.9, fy: 0.5 },
    also: `${STORE}.getState().doc.nodes.find(n => n.id === copy)?.group === 'box'`,
    alsoSays: 'stays in its frame',
  },
  {
    name: 'a node inside a swimlane',
    doc: FRAMES,
    id: 'l1',
    altTo: { fx: 1.4, fy: 0.5 },
    also: `${STORE}.getState().doc.nodes.find(n => n.id === copy)?.group === 'lane1'`,
    alsoSays: 'stays in its lane',
  },
];

type Way = 'key' | 'menu' | 'paste' | 'alt';
const WAYS: Way[] = ['key', 'menu', 'paste', 'alt'];
const WAY_WORDS: Record<Way, string> = {
  key: 'Mod+D',
  menu: 'the menu',
  paste: 'copy and paste',
  alt: 'an Alt drag',
};

async function picture(name: string): Promise<void> {
  await Bun.sleep(250);
  writeFileSync(join(pictures, `${name}.png`), await browser.screenshot());
}

/** Where an element is drawn, on screen: a node's or group's box at
 *  fractions of its width and height, or an edge's middle point. */
function onScreen(id: string, fx = 0.5, fy = 0.5): Promise<Point> {
  return evaluate<Point>(`(() => {
    const s = ${SESSION};
    const g = s.getGeometry();
    const b = g.nodes.find(n => n.id === ${js(id)}) ?? g.groups.find(n => n.id === ${js(id)});
    if (b) return s.viewport.toClient(b.x + b.w * ${fx}, b.y + b.h * ${fy});
    const e = g.edges.find(n => n.id === ${js(id)});
    const a = e.points[0], z = e.points[e.points.length - 1];
    return s.viewport.toClient((a.x + z.x) / 2, (a.y + z.y) / 2);
  })()`);
}

async function click(at: Point, modifiers = 0): Promise<void> {
  await browser.mouse('move', at, { modifiers });
  await browser.mouse('down', at, { clickCount: 1, modifiers });
  await browser.mouse('up', at, { clickCount: 1, modifiers });
  await Bun.sleep(150);
}

async function drag(from: Point, to: Point, modifiers = 0): Promise<void> {
  await browser.mouse('move', from, { modifiers });
  await browser.mouse('down', from, { clickCount: 1, modifiers });
  for (let i = 1; i <= 12; i++) {
    const t = i / 12;
    await browser.mouse(
      'move',
      { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t },
      { pressed: true, modifiers }
    );
    await Bun.sleep(16);
  }
  await browser.mouse('up', to, { clickCount: 1, modifiers });
  await Bun.sleep(300);
}

/** Selects `ids` and gives the canvas focus, so keys reach the session. */
async function pick(...ids: string[]): Promise<void> {
  await page.select(...ids);
  await evaluate(`${SESSION}.focus()`);
  await Bun.sleep(60);
}

/** Opens the editor with nothing drawn and loads `doc` into it. */
async function open(doc: DiagramDoc): Promise<void> {
  if (!(await page.load('?sample=empty', 0)))
    throw new Error('the empty editor did not load');
  await evaluate(`${STORE}.load(${js(doc)})`);
  await need(
    `(${SESSION}?.getGeometry()?.nodes.length ?? 0) >= ${doc.nodes.length} && ${SESSION}.getStatus() === 'ok'`
  );
  await evaluate(`${SESSION}.viewport.fit()`);
  await Bun.sleep(500);
}

/** Copies `c.id` one way. False when this engine cannot be given it. */
async function copyBy(c: Case, way: Way): Promise<boolean> {
  if (way === 'key') {
    await pick(c.id);
    await key(D, MOD);
    return true;
  }
  if (way === 'menu') {
    await page.select();
    await page.rightClick(await onScreen(c.id));
    await need(
      '!!document.querySelector("[data-slot=context-menu-content] [data-command=duplicate]")',
      3000
    );
    await click(
      await page.centreOf(
        '[data-slot=context-menu-content] [data-command=duplicate]'
      )
    );
    await need('!document.querySelector("[data-slot=context-menu-content]")');
    return true;
  }
  if (way === 'paste') {
    await pick(c.id);
    return evaluate<boolean>(`(() => {
      const canvas = document.querySelector('[data-editor-region=canvas] .drawsmith-diagram');
      const t = new DataTransfer();
      const copy = new ClipboardEvent('copy', { bubbles: true, cancelable: true, clipboardData: t });
      if (!copy.clipboardData) return false;
      canvas.dispatchEvent(copy);
      if (t.types.length === 0) return false;
      canvas.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: t }));
      return true;
    })()`);
  }
  const to = c.altTo;
  if (!to) return false;
  await page.select();
  const from = await onScreen(c.id);
  const at =
    'on' in to
      ? await onScreen(to.on)
      : 'dx' in to
        ? { x: from.x + to.dx, y: from.y + to.dy }
        : await onScreen(c.id, to.fx, to.fy);
  await drag(from, at, ALT);
  return true;
}

/** What the copy is, read after it is made. */
interface Made {
  added: string[];
  selection: string[];
  /** The copy is drawn, and inside its diagram's box when that is a
   *  region. */
  drawn: boolean;
  inside: boolean;
  /** From the source's middle to the copy's, in canvas units. */
  away: number;
  also: boolean;
}

async function made(c: Case, way: Way, before: string[]): Promise<Made> {
  return evaluate<Made>(`(() => {
    const way = ${js(way)};
    const st = ${STORE}.getState();
    const was = new Set(${js(before)});
    const added = [...st.doc.nodes, ...st.doc.edges].map(e => e.id).filter(id => !was.has(id));
    const selection = [...st.selection];
    const copy = selection[0];
    const g = ${SESSION}.getGeometry();
    const middle = id => {
      const b = g.nodes.find(n => n.id === id);
      if (b) return { x: b.x + b.w / 2, y: b.y + b.h / 2, b };
      const e = g.edges.find(n => n.id === id);
      if (!e) return null;
      const a = e.points[0], z = e.points[e.points.length - 1];
      return { x: (a.x + z.x) / 2, y: (a.y + z.y) / 2, b: null };
    };
    const m = middle(copy), s = middle(${js(c.altTo && 'on' in c.altTo && way === 'alt' ? c.altTo.on : c.id)});
    const region = (g.regions ?? []).find(r => r.id === st.doc.nodes.find(n => n.id === copy)?.group);
    const inside = !region || !m?.b || (m.b.x >= region.x - 1 && m.b.y >= region.y - 1 && m.b.x + m.b.w <= region.x + region.w + 1 && m.b.y + m.b.h <= region.y + region.h + 1);
    const away = m && s ? Math.hypot(m.x - s.x, m.y - s.y) : Infinity;
    const also = copy === undefined ? false : (${c.also ?? 'true'});
    return { added, selection, drawn: !!m, inside, away, also };
  })()`);
}

/** Whether a click on the copy selects it, and F2 then opens its text
 *  field. Edges are selected by key, since a click finds the source's
 *  line where they are drawn near it. */
async function controllable(c: Case, copy: string): Promise<boolean> {
  await evaluate(`${STORE}.clearSelection()`);
  await Bun.sleep(100);
  if (c.edge) await pick(copy);
  else await click(await onScreen(copy));
  const picked = await evaluate<boolean>(
    `${STORE}.getState().selection.join() === ${js(copy)}`
  );
  await evaluate(`${SESSION}.focus()`);
  await key(F2);
  await Bun.sleep(150);
  const field = await evaluate<boolean>(
    `${SESSION}.getOverlay().field?.id === ${js(copy)}`
  );
  await key(KEYS.Escape);
  if (!(picked && field))
    console.log(
      `     ${copy}: picked ${picked}, field ${field}, selection ${await evaluate<string>(`${STORE}.getState().selection.join()`)}`
    );
  return picked && field;
}

/** How far from its source a copy may be drawn, in canvas units: one or
 *  two places along, never across the drawing. */
const NEAR = 360;

const table: string[] = [];

try {
  const only = argument('only');
  for (const c of CASES) {
    if (only && !only.split(',').includes(c.id)) continue;
    console.log(`\n-- ${c.name}`);
    for (const way of WAYS) {
      if (way === 'alt' && !c.altTo) continue;
      await open(c.doc);
      const before = await evaluate<string[]>(
        `[...${STORE}.getState().doc.nodes, ...${STORE}.getState().doc.edges].map(e => e.id)`
      );
      const steps0 = await evaluate<number>(
        `${STORE}.getState().history.undo.length`
      );
      if (!(await copyBy(c, way))) {
        notDriven(
          `a copy of ${c.name} by ${WAY_WORDS[way]}`,
          'this engine makes no clipboard event that carries data from a page'
        );
        table.push(`${c.name} | ${WAY_WORDS[way]} | not driven`);
        continue;
      }
      await need(`${STORE}.getState().selection.length > 0`, 3000);
      await page.until(
        `(() => { const id = ${STORE}.getState().selection[0]; const g = ${SESSION}.getGeometry(); return g.nodes.some(n => n.id === id) || g.edges.some(e => e.id === id); })()`,
        3000
      );
      await Bun.sleep(300);
      const m = await made(c, way, before);
      const copy = m.selection[0] ?? '';
      const fresh = m.added.includes(copy) && m.selection.length === 1;
      const steps = await evaluate<number>(
        `${STORE}.getState().history.undo.length`
      );
      await picture(`copies-${c.id}-${way}`);
      const control = fresh && (await controllable(c, copy));
      const ok =
        fresh &&
        m.drawn &&
        m.inside &&
        m.away <= (c.near ?? NEAR) &&
        m.also &&
        control &&
        steps === steps0 + 1;
      table.push(
        `${c.name} | ${WAY_WORDS[way]} | ${ok ? 'beside its source' : 'WRONG'} | ${Math.round(m.away)} away${m.inside ? '' : ', outside its diagram'}`
      );
      check(
        `a copy of ${c.name} by ${WAY_WORDS[way]} is selected alone, drawn inside its diagram near its source, ${c.alsoSays ?? 'and'} takes a click and its text field, as one undo step`,
        ok,
        `fresh ${fresh}, drawn ${m.drawn}, inside ${m.inside}, ${Math.round(m.away)} away, also ${m.also}, control ${control}, steps ${steps - steps0}`
      );
    }
  }
  console.log('\nkind | way | result');
  for (const row of table) console.log(row);
  check(
    'no console errors or warnings',
    browser.errors.length === 0,
    browser.errors.slice(0, 3).join(' | ')
  );
} catch (error) {
  checks.fail();
  console.log(`FAIL the check stopped: ${String(error)}`);
} finally {
  stopWatchdog();
  await browser.close();
  server.stop();
}

console.log(`pictures in ${pictures}`);
console.log(`\n${checks.summary()}`);
process.exit(checks.failures() > 0 ? 1 : 0);
