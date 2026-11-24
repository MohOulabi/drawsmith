// @vitest-environment happy-dom
import type {
  DiagramDoc,
  EdgePath,
  Geometry,
  NodeBox,
  Point,
  Rect,
} from '@drawsmith/core';
import { createDiagramStore, type DiagramStore } from '@drawsmith/core/edit';
import { fromMermaid } from '@drawsmith/core/mermaid';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEditor, type EditorSession } from './session';

// A route is part of the picture: an edit changes only the routes it has
// to, and undo gives back the routes from before it point for point.
// happy-dom lays nothing out, so the canvas is given a size by hand, and
// animation frames are run by the tests.

const ARCHITECTURE = `flowchart LR
  subgraph Client
    W[Web app]
    M[Mobile app]
  end
  subgraph Edge
    CDN[CDN]
    GW[API gateway]
  end
  subgraph Services
    AUTH[Auth service]
    ORD[Orders service]
    PAY[Payments service]
    NOTIF[Notifications]
  end
  subgraph Data
    PG[(Postgres)]
    RD[(Redis cache)]
    Q[[Event queue]]
  end
  W --> CDN --> GW
  M --> GW
  GW --> AUTH
  GW --> ORD
  GW --> PAY
  ORD --> PG
  ORD --> RD
  ORD -- order.created --> Q
  PAY --> PG
  PAY -- payment.settled --> Q
  Q --> NOTIF
  AUTH --> RD
  NOTIF -. push .-> M`;

/** The router's clearance round a box, less rounding. */
const CLEAR = 11.5;

let frames: Map<number, FrameRequestCallback>;
let nextFrame: number;
let svg: SVGSVGElement;
let editors: EditorSession[];

function runFrames(): void {
  for (let i = 0; i < 100 && frames.size > 0; i++) {
    const batch = [...frames.values()];
    frames.clear();
    for (const fn of batch) fn(performance.now());
  }
}

beforeEach(() => {
  frames = new Map();
  nextFrame = 1;
  editors = [];
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation(fn => {
    const id = nextFrame++;
    frames.set(id, fn);
    return id;
  });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => {
    frames.delete(id);
  });
  svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  document.body.append(svg);
  svg.getBoundingClientRect = () =>
    ({ left: 0, top: 0, x: 0, y: 0, width: 1400, height: 900 }) as DOMRect;
  Object.defineProperty(svg, 'clientWidth', { value: 1400 });
  Object.defineProperty(svg, 'clientHeight', { value: 900 });
  Object.defineProperty(svg, 'clientLeft', { value: 0 });
  Object.defineProperty(svg, 'clientTop', { value: 0 });
});

afterEach(() => {
  for (const e of editors) e.destroy();
  svg.remove();
  vi.restoreAllMocks();
});

async function open(): Promise<{ store: DiagramStore; editor: EditorSession }> {
  const read = fromMermaid(ARCHITECTURE);
  if (read.status !== 'ok') throw new Error('not read');
  const store = createDiagramStore({ doc: read.doc });
  const editor = createEditor(svg, { store, worker: false });
  editors.push(editor);
  // The first layout can take over a second on a busy machine; the wait
  // is the one test-setup.ts gives every test.
  await vi.waitFor(() => {
    expect(editor.getStatus()).toBe('ok');
    expect(store.getState().doc.nodes.every(n => n.x !== undefined)).toBe(true);
  });
  runFrames();
  return { store, editor };
}

interface Pic {
  doc: DiagramDoc;
  geometry: Geometry;
}

function now(store: DiagramStore, editor: EditorSession): Pic {
  const g = editor.getGeometry();
  if (!g) throw new Error('no picture');
  return {
    doc: store.getState().doc,
    geometry: JSON.parse(JSON.stringify(g)) as Geometry,
  };
}

/** Waits for the picture to be drawn again from the document. */
async function redrawn(
  editor: EditorSession,
  from: Geometry | null
): Promise<void> {
  await vi.waitFor(() => expect(editor.getGeometry()).not.toBe(from));
  runFrames();
}

function screen(editor: EditorSession, p: Point): Point {
  return editor.viewport.toClient(p.x, p.y);
}

function pointer(
  target: EventTarget,
  type: string,
  at: Point,
  init: PointerEventInit = {}
): void {
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX: at.x,
      clientY: at.y,
      pointerId: 1,
      pointerType: 'mouse',
      button: 0,
      ...init,
    })
  );
}

function drag(
  editor: EditorSession,
  from: Point,
  to: Point,
  alt = false
): void {
  pointer(svg, 'pointerdown', screen(editor, from), { altKey: alt });
  for (let i = 1; i <= 8; i++) {
    const p = {
      x: from.x + ((to.x - from.x) * i) / 8,
      y: from.y + ((to.y - from.y) * i) / 8,
    };
    pointer(window, 'pointermove', screen(editor, p), { altKey: alt });
    runFrames();
  }
  pointer(window, 'pointerup', screen(editor, to), { altKey: alt });
  runFrames();
}

function key(k: string, init: KeyboardEventInit = {}): void {
  svg.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: k,
      bubbles: true,
      cancelable: true,
      ...init,
    })
  );
}

function near(points: readonly Point[], r: Rect, by: number): boolean {
  for (let i = 1; i < points.length; i++) {
    const p = points[i - 1] as Point;
    const q = points[i] as Point;
    if (
      Math.max(p.x, q.x) > r.x - by &&
      Math.min(p.x, q.x) < r.x + r.w + by &&
      Math.max(p.y, q.y) > r.y - by &&
      Math.min(p.y, q.y) < r.y + r.h + by
    )
      return true;
  }
  return false;
}

const drawn = (p: EdgePath | undefined) =>
  p ? JSON.stringify([p.points, p.label ?? null]) : '';

/** The edges whose points or label changed between two pictures. */
function changed(a: Pic, b: Pic): string[] {
  return b.geometry.edges
    .filter(p => drawn(p) !== drawn(a.geometry.edges.find(q => q.id === p.id)))
    .map(p => p.id);
}

/** The edges the rule lets change between two pictures: new ones, those
 *  with an end that moved, was resized or reconnected, and those whose
 *  old route now comes too close to a box that moved, grew or appeared. */
function allowed(a: Pic, b: Pic): Set<string> {
  const out = new Set<string>();
  const was = new Map(a.geometry.nodes.map(n => [n.id, n]));
  const same = (n: NodeBox | undefined, m: NodeBox | undefined) =>
    !!n && !!m && n.x === m.x && n.y === m.y && n.w === m.w && n.h === m.h;
  const grown = b.geometry.nodes.filter(n => !same(n, was.get(n.id)));
  for (const p of b.geometry.edges) {
    const e = b.doc.edges.find(x => x.id === p.id);
    const o = a.doc.edges.find(x => x.id === p.id);
    const old = a.geometry.edges.find(q => q.id === p.id);
    if (!e || !o || !old) {
      out.add(p.id);
      continue;
    }
    const ends = [e.from, e.to];
    if (
      e.from !== o.from ||
      e.to !== o.to ||
      grown.some(n => ends.includes(n.id) || near(old.points, n, CLEAR))
    )
      out.add(p.id);
  }
  return out;
}

/** How far the middle of each label is from its line, where it is off. */
function offLine(g: Geometry): string[] {
  const out: string[] = [];
  for (const p of g.edges) {
    const l = p.label;
    if (!l) continue;
    const c = { x: l.x + l.w / 2, y: l.y + l.h / 2 };
    let best = Number.POSITIVE_INFINITY;
    for (let i = 1; i < p.points.length; i++) {
      const a = p.points[i - 1] as Point;
      const b = p.points[i] as Point;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = dx * dx + dy * dy;
      const t = len
        ? Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.y - a.y) * dy) / len))
        : 0;
      best = Math.min(best, Math.hypot(c.x - a.x - t * dx, c.y - a.y - t * dy));
    }
    if (best > 0.5) out.push(`${p.id} ${best.toFixed(1)}`);
  }
  return out;
}

function holds(step: string, a: Pic, b: Pic): void {
  const ok = allowed(a, b);
  expect(
    changed(a, b).filter(id => !ok.has(id)),
    step
  ).toEqual([]);
  // A label the first layout set beside its line, for want of room on it,
  // may stay there; no edit moves another off its line.
  const was = new Set(offLine(a.geometry).map(x => x.split(' ')[0]));
  expect(
    offLine(b.geometry).filter(x => !was.has(x.split(' ')[0])),
    step
  ).toEqual([]);
}

function center(editor: EditorSession, id: string): Point {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no box for ${id}`);
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}

describe('routes kept while editing', () => {
  it('changes only the routes each edit has to, and undo gives every picture back', async () => {
    const { store, editor } = await open();
    const pics: Pic[] = [now(store, editor)];
    const last = () => pics.at(-1) as Pic;

    // A nudge of one unit.
    store.select(['RD']);
    key('ArrowRight');
    runFrames();
    await new Promise(r => setTimeout(r, 700));
    pics.push(now(store, editor));
    holds('nudge', pics[0] as Pic, last());

    // A drag across other edges, Cmd held so the node keeps its frame.
    const auth = center(editor, 'AUTH');
    pointer(svg, 'pointerdown', screen(editor, auth), { metaKey: true });
    const to = { x: auth.x + 200, y: auth.y + 90 };
    for (let i = 1; i <= 8; i++) {
      pointer(
        window,
        'pointermove',
        screen(editor, {
          x: auth.x + (200 * i) / 8,
          y: auth.y + (90 * i) / 8,
        }),
        { metaKey: true }
      );
      runFrames();
    }
    // Resting a moment: the routes shown then are the routes kept.
    await new Promise(r => setTimeout(r, 200));
    runFrames();
    const resting = now(store, editor).geometry.edges;
    pointer(window, 'pointerup', screen(editor, to), { metaKey: true });
    runFrames();
    pics.push(now(store, editor));
    expect(last().geometry.edges.map(drawn)).toEqual(resting.map(drawn));
    holds('drag', pics.at(-2) as Pic, last());

    // A resize from a corner.
    store.select(['PAY']);
    const se = editor.getOverlay().handles.find(h => h.handle === 'se');
    if (!se) throw new Error('no handle');
    drag(editor, se, { x: se.x + 30, y: se.y + 16 }, true);
    pics.push(now(store, editor));
    holds('resize', pics.at(-2) as Pic, last());

    // A host relabels a node so it grows, then adds an edge and deletes
    // one, each through the store.
    let g = editor.getGeometry();
    store.apply([
      { op: 'update', id: 'PG', set: { label: 'Postgres and its replicas' } },
    ]);
    await redrawn(editor, g);
    pics.push(now(store, editor));
    holds('relabel', pics.at(-2) as Pic, last());

    g = editor.getGeometry();
    store.apply([{ op: 'add', edge: { id: 'new', from: 'W', to: 'NOTIF' } }]);
    await redrawn(editor, g);
    pics.push(now(store, editor));
    expect(last().geometry.edges.some(p => p.id === 'new')).toBe(true);
    holds('connect', pics.at(-2) as Pic, last());

    g = editor.getGeometry();
    store.apply([{ op: 'remove', id: 'link:12' }]);
    await redrawn(editor, g);
    pics.push(now(store, editor));
    expect(changed(pics.at(-2) as Pic, last())).toEqual([]);

    // Undo, step by step, gives back each picture exactly; redo the one
    // after.
    for (let i = pics.length - 2; i >= 0; i--) {
      g = editor.getGeometry();
      store.undo();
      await redrawn(editor, g);
      const back = now(store, editor);
      expect(back.geometry.edges.map(drawn), `undoing to picture ${i}`).toEqual(
        (pics[i] as Pic).geometry.edges.map(drawn)
      );
    }
    g = editor.getGeometry();
    store.redo();
    await redrawn(editor, g);
    expect(now(store, editor).geometry.edges.map(drawn)).toEqual(
      (pics[1] as Pic).geometry.edges.map(drawn)
    );

    // A jump of many steps either way is one picture, and it is the one
    // stepping gave, route for route.
    const pictures = () => {
      const seen = new Set<Geometry | null>();
      const off = editor.subscribe(() => seen.add(editor.getGeometry()));
      return { seen, off };
    };
    const { redo } = store.getState().history;
    let watch = pictures();
    g = editor.getGeometry();
    expect(store.goTo(redo.at(-1)?.id ?? -1)).toBe(true);
    await redrawn(editor, g);
    await new Promise(r => setTimeout(r, 300));
    runFrames();
    watch.off();
    watch.seen.delete(g);
    expect(watch.seen.size).toBe(1);
    expect(now(store, editor).geometry.edges.map(drawn)).toEqual(
      last().geometry.edges.map(drawn)
    );
    watch = pictures();
    g = editor.getGeometry();
    expect(store.goTo(null)).toBe(true);
    await redrawn(editor, g);
    await new Promise(r => setTimeout(r, 300));
    runFrames();
    watch.off();
    watch.seen.delete(g);
    expect(watch.seen.size).toBe(1);
    expect(now(store, editor).geometry.edges.map(drawn)).toEqual(
      (pics[0] as Pic).geometry.edges.map(drawn)
    );
  }, 30_000);

  it('routes a document that is loaded afresh', async () => {
    const { store, editor } = await open();
    const placed = store.getState().doc;
    let g = editor.getGeometry();
    store.load({ ...placed });
    await redrawn(editor, g);
    const fresh = now(store, editor);
    store.select(['RD']);
    key('ArrowRight');
    runFrames();
    g = editor.getGeometry();
    store.load({ ...placed });
    await redrawn(editor, g);
    expect(now(store, editor).geometry.edges.map(drawn)).toEqual(
      fresh.geometry.edges.map(drawn)
    );
  });
});
