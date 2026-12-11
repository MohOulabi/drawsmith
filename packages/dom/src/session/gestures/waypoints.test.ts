// @vitest-environment happy-dom
import type { DiagramDoc, Point } from '@drawsmith/core';
import {
  clearWaypoints,
  createDiagramStore,
  type DiagramStore,
} from '@drawsmith/core/edit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BendHandle } from '../overlay';
import {
  createEditor,
  type EditorOptions,
  type EditorSession,
} from '../session';
import { bendHandles, dragPlain, slideSegments, tidy } from './waypoints';

// happy-dom lays nothing out, so the canvas is given a size by hand, and
// animation frames are run by the tests.

const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0, w: 120, h: 60 },
    { id: 'b', label: 'B', x: 300, y: 240, w: 120, h: 60 },
    { id: 'c', label: 'C', x: 600, y: 0, w: 120, h: 60 },
  ],
  edges: [
    { id: 'ab', from: 'a', to: 'b' },
    { id: 'ac', from: 'a', to: 'c', routing: 'straight' },
    { id: 'fixed', from: 'b', to: 'c', locked: true },
  ],
};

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
    ({ left: 0, top: 0, x: 0, y: 0, width: 1000, height: 800 }) as DOMRect;
  Object.defineProperty(svg, 'clientWidth', { value: 1000 });
  Object.defineProperty(svg, 'clientHeight', { value: 800 });
  Object.defineProperty(svg, 'clientLeft', { value: 0 });
  Object.defineProperty(svg, 'clientTop', { value: 0 });
});

afterEach(() => {
  for (const e of editors) e.destroy();
  svg.remove();
  vi.restoreAllMocks();
});

async function open(
  doc: DiagramDoc = DOC,
  options: Partial<EditorOptions> = {}
): Promise<{ store: DiagramStore; editor: EditorSession }> {
  const store = createDiagramStore({ doc });
  const editor = createEditor(svg, { store, worker: false, ...options });
  editors.push(editor);
  await vi.waitFor(() => expect(editor.getStatus()).toBe('ok'));
  runFrames();
  return { store, editor };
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

function screen(editor: EditorSession, p: Point): Point {
  return editor.viewport.toClient(p.x, p.y);
}

/** Presses at `from`, moves to `to` a frame at a time, and lets go unless
 *  `release` is false. */
function drag(
  editor: EditorSession,
  from: Point,
  to: Point,
  { release = true, alt = false } = {}
): void {
  pointer(svg, 'pointerdown', screen(editor, from), { altKey: alt });
  const steps = 4;
  for (let i = 1; i <= steps; i++) {
    const p = {
      x: from.x + ((to.x - from.x) * i) / steps,
      y: from.y + ((to.y - from.y) * i) / steps,
    };
    pointer(window, 'pointermove', screen(editor, p), { altKey: alt });
    runFrames();
  }
  if (release) pointer(window, 'pointerup', screen(editor, to));
  runFrames();
}

function dblclick(editor: EditorSession, at: Point): void {
  const c = screen(editor, at);
  for (const type of ['pointerdown', 'pointerup', 'pointerdown', 'pointerup'])
    pointer(type === 'pointerup' ? window : svg, type, c);
  svg.dispatchEvent(
    new MouseEvent('dblclick', {
      bubbles: true,
      cancelable: true,
      clientX: c.x,
      clientY: c.y,
      button: 0,
    })
  );
}

function route(editor: EditorSession, id: string): Point[] {
  const p = editor.getGeometry()?.edges.find(e => e.id === id);
  if (!p) throw new Error(`no path for ${id}`);
  return p.points.map(q => ({ x: q.x, y: q.y }));
}

function bends(editor: EditorSession): readonly BendHandle[] {
  return editor.getOverlay().bends;
}

function orthogonal(points: readonly Point[]): boolean {
  return points.every((p, i) => {
    const q = points[i + 1];
    return !q || Math.abs(p.x - q.x) < 0.01 || Math.abs(p.y - q.y) < 0.01;
  });
}

/** Whether `p` lies on the outline of the box of node `id`. */
function onBox(editor: EditorSession, id: string, p: Point): boolean {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) return false;
  const within = (v: number, lo: number, hi: number) =>
    v >= lo - 0.5 && v <= hi + 0.5;
  const near = (v: number, w: number) => Math.abs(v - w) < 0.5;
  return (
    ((near(p.x, b.x) || near(p.x, b.x + b.w)) && within(p.y, b.y, b.y + b.h)) ||
    ((near(p.y, b.y) || near(p.y, b.y + b.h)) && within(p.x, b.x, b.x + b.w))
  );
}

/** Waits for the session to draw the document again after a change it did
 *  not make. */
async function redrawn(editor: EditorSession, was: Point[], id: string) {
  await vi.waitFor(() => expect(route(editor, id)).not.toEqual(was));
  runFrames();
}

describe('the route as handles and segments', () => {
  it('drops repeated points and bends that lie in line', () => {
    expect(
      tidy([
        { x: 0, y: 0 },
        { x: 0, y: 0 },
        { x: 0, y: 50 },
        { x: 0, y: 100 },
        { x: 80, y: 100 },
      ])
    ).toEqual([
      { x: 0, y: 0 },
      { x: 0, y: 100 },
      { x: 80, y: 100 },
    ]);
  });

  it('has a handle at each bend and the middle of each long segment', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 0, y: 100 },
      { x: 10, y: 100 },
      { x: 10, y: 200 },
    ];
    const handles = bendHandles(pts, 'orthogonal', 1);
    expect(handles.filter(m => !m.middle).map(m => m.index)).toEqual([1, 2]);
    // The 10-unit segment is too short for a middle handle.
    expect(handles.filter(m => m.middle).map(m => m.index)).toEqual([0, 2]);
  });

  it('keeps a middle handle off the label', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 0, y: 200 },
    ];
    const label = { x: -20, y: 90, w: 40, h: 20 };
    const [m] = bendHandles(pts, 'orthogonal', 1, label);
    expect(m?.middle).toBe(true);
    expect(m?.y).toBe(40);
  });
});

describe('sliding segments', () => {
  const A = { x: 0, y: 0, w: 120, h: 60 };
  const B = { x: 300, y: 240, w: 120, h: 60 };
  const L = [
    { x: 60, y: 60 },
    { x: 60, y: 150 },
    { x: 360, y: 150 },
    { x: 360, y: 240 },
  ];

  it('slides a middle segment, its neighbours stretching', () => {
    const out = slideSegments(L, [1], { x: 0, y: 30 }, [A, B]);
    expect(out).toEqual([
      { x: 60, y: 60 },
      { x: 60, y: 180 },
      { x: 360, y: 180 },
      { x: 360, y: 240 },
    ]);
  });

  it('keeps the straight run at an end', () => {
    const out = slideSegments(L, [1], { x: 0, y: 200 }, [A, B]);
    expect(out[1]?.y).toBe(204);
  });

  it('slides an end segment along its node', () => {
    const out = slideSegments(L, [0], { x: 20, y: 0 }, [A, B]);
    expect(out[0]).toEqual({ x: 80, y: 60 });
    expect(out[1]).toEqual({ x: 80, y: 150 });
  });

  it('keeps an end slid off its node on the node, with two more bends', () => {
    const out = slideSegments(L, [0], { x: 140, y: 0 }, [A, B]);
    expect(out.slice(0, 4)).toEqual([
      { x: 108, y: 60 },
      { x: 108, y: 96 },
      { x: 200, y: 96 },
      { x: 200, y: 150 },
    ]);
    expect(orthogonal(out)).toBe(true);
  });

  it('moves the next segment out beyond new bends rather than doubling back', () => {
    const short = [
      { x: 60, y: 60 },
      { x: 60, y: 80 },
      { x: 360, y: 80 },
      { x: 360, y: 240 },
    ];
    const out = slideSegments(short, [0], { x: 140, y: 0 }, [A, B]);
    expect(out).toEqual([
      { x: 108, y: 60 },
      { x: 108, y: 96 },
      { x: 200, y: 96 },
      { x: 200, y: 96 },
      { x: 360, y: 96 },
      { x: 360, y: 240 },
    ]);
    expect(tidy(out)).toHaveLength(4);
  });

  it("keeps each end the router's run for it, not a fixed one", () => {
    // A bare start keeps 12, an end with a head 26: a slide that would
    // leave less stops there.
    const runs = [12, 26] as const;
    const up = slideSegments(L, [1], { x: 0, y: -200 }, [A, B], { runs });
    expect(up[1]?.y).toBe(72);
    const down = slideSegments(L, [1], { x: 0, y: 200 }, [A, B], { runs });
    expect(down[1]?.y).toBe(214);
  });

  it('stops an end at the side where new bends would turn the line back', () => {
    // Out of A's bottom, down, then back left under A: slid past A's right
    // corner, the end would go right and the line then left.
    const U = [
      { x: 60, y: 60 },
      { x: 60, y: 150 },
      { x: -100, y: 150 },
      { x: -100, y: 240 },
    ];
    const C = { x: -160, y: 240, w: 120, h: 60 };
    const out = slideSegments(U, [0], { x: 140, y: 0 }, [A, C]);
    expect(out[0]).toEqual({ x: 108, y: 60 });
    expect(out[1]).toEqual({ x: 108, y: 150 });
    expect(tidy(out)).toHaveLength(4);
  });

  it('holds an end that cannot be given a place, and bends the line', () => {
    const out = slideSegments(L, [0], { x: 20, y: 0 }, [A, B], {
      runs: [12, 26],
      hold: [true, false],
    });
    expect(out.slice(0, 4)).toEqual([
      { x: 60, y: 60 },
      { x: 60, y: 72 },
      { x: 80, y: 72 },
      { x: 80, y: 150 },
    ]);
  });

  it('makes a bend on a straight edge, and moves one', () => {
    const a = { x: 0, y: 0, w: 100, h: 50 };
    const b = { x: 300, y: 0, w: 100, h: 50 };
    const line = [
      { x: 100, y: 25 },
      { x: 300, y: 25 },
    ];
    const bent = dragPlain(
      line,
      { index: 0, middle: true },
      { x: 200, y: 150 },
      a,
      b
    );
    expect(bent).toEqual([
      { x: 50, y: 50 },
      { x: 200, y: 150 },
      { x: 350, y: 50 },
    ]);
    const moved = dragPlain(
      bent,
      { index: 1, middle: false },
      { x: 200, y: -100 },
      a,
      b
    );
    expect(moved[1]).toEqual({ x: 200, y: -100 });
    expect(moved[0]).toEqual({ x: 50, y: 0 });
  });
});

describe('bending an edge in the editor', () => {
  it('shows bend and middle handles on the one selected edge only', async () => {
    const { store, editor } = await open();
    expect(bends(editor)).toEqual([]);
    store.select(['ab']);
    const handles = bends(editor);
    expect(handles.some(m => !m.middle)).toBe(true);
    expect(handles.some(m => m.middle)).toBe(true);
    store.select(['a']);
    expect(bends(editor)).toEqual([]);
    store.select(['ab', 'ac']);
    expect(bends(editor)).toEqual([]);
    store.select(['fixed']);
    expect(bends(editor)).toEqual([]);
  });

  it('slides a segment, stays orthogonal, and undoes in one step', async () => {
    const { store, editor } = await open();
    store.select(['ab']);
    const was = route(editor, 'ab');
    const middle = bends(editor).find(m => m.middle) as BendHandle;
    expect(middle).toBeDefined();
    const a = was[middle.index] as Point;
    const b = was[middle.index + 1] as Point;
    const vertical = Math.abs(a.x - b.x) < 0.01;
    const by = vertical ? { x: 40, y: 0 } : { x: 0, y: 30 };
    drag(editor, middle, { x: middle.x + by.x, y: middle.y + by.y });
    const now = route(editor, 'ab');
    expect(orthogonal(now)).toBe(true);
    expect(onBox(editor, 'a', now[0] as Point)).toBe(true);
    expect(onBox(editor, 'b', now.at(-1) as Point)).toBe(true);
    expect(now).not.toEqual(was);
    const wps = store.getState().doc.edges.find(e => e.id === 'ab')?.waypoints;
    expect(wps?.length).toBeGreaterThan(0);
    // The route drawn passes through every waypoint.
    for (const w of wps ?? []) expect(now).toContainEqual(w);
    store.undo();
    await redrawn(editor, now, 'ab');
    expect(route(editor, 'ab')).toEqual(was);
    expect(
      store.getState().doc.edges.find(e => e.id === 'ab')?.waypoints
    ).toBeUndefined();
  });

  it('holds a one-segment line slid along its nodes by places on their sides, with no bend', async () => {
    // Two nodes side by side: the default routing draws one straight
    // segment, whose middle handle slides it up and down their sides.
    const doc: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      nodes: [
        { id: 'a', label: 'A', x: 0, y: 0, w: 120, h: 80 },
        { id: 'b', label: 'B', x: 300, y: 0, w: 120, h: 80 },
      ],
      edges: [{ id: 'ab', from: 'a', to: 'b' }],
    };
    const { store, editor } = await open(doc);
    store.select(['ab']);
    const was = route(editor, 'ab');
    expect(was).toHaveLength(2);
    const middle = bends(editor).find(m => m.middle) as BendHandle;
    expect(middle).toBeDefined();
    drag(editor, middle, { x: middle.x, y: middle.y - 22 });
    const edge = store.getState().doc.edges.find(e => e.id === 'ab');
    // Each end where the drop shows it, at 18 of the side's 80.
    expect(edge).toEqual({
      id: 'ab',
      from: 'a',
      to: 'b',
      fromPort: 'right',
      fromAt: 0.225,
      toPort: 'left',
      toAt: 0.225,
    });
    await vi.waitFor(() =>
      expect(route(editor, 'ab')).toEqual([
        { x: 120, y: 18 },
        { x: 300, y: 18 },
      ])
    );
    // One undo step gives it back.
    store.undo();
    expect(store.getState().doc).toEqual(doc);
  });

  it('keeps the ends where they were with connecting off, and bends the line', async () => {
    const doc: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      nodes: [
        { id: 'a', label: 'A', x: 0, y: 0, w: 120, h: 80 },
        { id: 'b', label: 'B', x: 300, y: 0, w: 120, h: 80 },
      ],
      edges: [{ id: 'ab', from: 'a', to: 'b' }],
    };
    const { store, editor } = await open(doc, {
      abilities: { connect: false },
    });
    store.select(['ab']);
    const middle = bends(editor).find(m => m.middle) as BendHandle;
    drag(editor, middle, { x: middle.x, y: middle.y - 22 });
    const edge = store.getState().doc.edges.find(e => e.id === 'ab');
    expect(edge?.fromAt).toBeUndefined();
    expect(edge?.toAt).toBeUndefined();
    // The ends stay at the middle of their sides; bends take the line up.
    await vi.waitFor(() => {
      const line = route(editor, 'ab');
      expect([line[0], line.at(-1)]).toEqual([
        { x: 120, y: 40 },
        { x: 300, y: 40 },
      ]);
    });
    expect(edge?.waypoints?.some(p => p.y === middle.y - 22)).toBe(true);
  });

  it('holds an end slid with bends by its bend, so Clear bends gives the route back', async () => {
    // The first stretch dragged down, past the node beside the line: its
    // end slides along its side and the line bends round.
    const doc: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      nodes: [
        { id: 'a', label: 'A', x: 0, y: 0, w: 120, h: 60 },
        { id: 'b', label: 'B', x: 300, y: 240, w: 120, h: 60 },
        { id: 'd', label: 'D', x: 380, y: 60, w: 120, h: 60 },
      ],
      edges: [{ id: 'ab', from: 'a', to: 'b' }],
    };
    const { store, editor } = await open(doc);
    store.select(['ab']);
    const was = route(editor, 'ab');
    const first = bends(editor).find(m => m.middle && m.index === 0);
    expect(first).toBeDefined();
    const at = first as BendHandle;
    drag(editor, at, { x: at.x, y: at.y + 60 });
    const edge = store.getState().doc.edges.find(e => e.id === 'ab');
    // Bends, and no place: the first bend holds the end where it was slid.
    expect(edge?.waypoints?.length).toBeGreaterThan(0);
    expect(edge?.fromPort).toBeUndefined();
    expect(edge?.fromAt).toBeUndefined();
    const bent = route(editor, 'ab');
    expect((bent[0] as Point).y).toBeGreaterThan((was[0] as Point).y);
    expect((bent[1] as Point).y).toBe((bent[0] as Point).y);
    // Clear bends gives back the document and the route it had.
    store.run(clearWaypoints, { ids: ['ab'] });
    expect(store.getState().doc).toEqual(doc);
    await vi.waitFor(() => expect(route(editor, 'ab')).toEqual(was));
  });

  it('shows each label while dragging where it is after the drop', async () => {
    // A node with two labelled ways out, whose labels go near it as a
    // decision's do, one of them bent. (A diamond's slanted side is not
    // held by a dragged end, so its route is not compared here.)
    const doc: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      nodes: [
        { id: 'q', label: 'Paid?', x: 0, y: 0 },
        { id: 'y', label: 'Ship', x: 300, y: 0 },
        { id: 'n', label: 'Release', x: 300, y: 240 },
      ],
      edges: [
        { id: 'yes', from: 'q', to: 'y', label: 'yes' },
        { id: 'no', from: 'q', to: 'n', label: 'no' },
      ],
    };
    const { store, editor } = await open(doc);
    const labelOf = () =>
      editor.getGeometry()?.edges.find(e => e.id === 'no')?.label;
    for (const middle of [true, false]) {
      store.select(['no']);
      const handle = bends(editor).find(b => b.middle === middle) as BendHandle;
      expect(handle).toBeDefined();
      const m = { index: handle.index, middle };
      // Not a whole number of units from the handle, so that the bend is
      // never dropped on a line the route already has, which would leave
      // nothing to keep.
      const to = { x: handle.x + 40.5, y: handle.y + 30.5 };
      drag(editor, handle, to, { release: false });
      const live = labelOf();
      const liveRoute = route(editor, 'no');
      pointer(window, 'pointerup', screen(editor, to));
      runFrames();
      expect(
        store.getState().doc.edges.find(e => e.id === 'no')?.waypoints
      ).toBeDefined();
      runFrames();
      expect([m, route(editor, 'no'), labelOf()]).toEqual([m, liveRoute, live]);
      store.undo();
      runFrames();
      await vi.waitFor(() =>
        expect(
          store.getState().doc.edges.find(e => e.id === 'no')?.waypoints
        ).toBeUndefined()
      );
      runFrames();
    }
  });

  it('drops the route it showed while dragging', async () => {
    const { store, editor } = await open();
    store.select(['ab']);
    const was = route(editor, 'ab');
    const handles = bends(editor);
    expect(handles.length).toBeGreaterThan(1);
    for (const m of handles) {
      const to = { x: m.x + 37, y: m.y + 23 };
      drag(editor, m, to, { release: false });
      const live = tidy(route(editor, 'ab'));
      pointer(window, 'pointerup', screen(editor, to));
      runFrames();
      expect(route(editor, 'ab')).toEqual(live);
      store.undo();
      await vi.waitFor(() => expect(route(editor, 'ab')).toEqual(was));
      runFrames();
      store.select(['ab']);
      await vi.waitFor(() => expect(bends(editor).length).toBeGreaterThan(0));
    }
  });

  it('puts the route back on Escape', async () => {
    const { store, editor } = await open();
    store.select(['ab']);
    const was = route(editor, 'ab');
    const bend = bends(editor).find(m => !m.middle) as BendHandle;
    drag(editor, bend, { x: bend.x + 50, y: bend.y + 20 }, { release: false });
    expect(route(editor, 'ab')).not.toEqual(was);
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    pointer(window, 'pointerup', screen(editor, bend));
    runFrames();
    expect(route(editor, 'ab')).toEqual(was);
    expect(store.getState().canUndo).toBe(false);
  });

  it('bends a straight edge, and a double click takes the bend away', async () => {
    const { store, editor } = await open();
    store.select(['ac']);
    const middle = bends(editor).find(m => m.middle) as BendHandle;
    drag(editor, middle, { x: middle.x, y: middle.y + 150 });
    const doc = () => store.getState().doc.edges.find(e => e.id === 'ac');
    expect(doc()?.waypoints).toEqual([
      { x: Math.round(middle.x), y: Math.round(middle.y + 150) },
    ]);
    const bend = bends(editor).find(m => !m.middle) as BendHandle;
    expect(bend).toBeDefined();
    const bent = route(editor, 'ac');
    dblclick(editor, bend);
    expect(doc()?.waypoints).toBeUndefined();
    await redrawn(editor, bent, 'ac');
    expect(route(editor, 'ac')).toHaveLength(2);
  });

  it('carries the bends along when both ends move', async () => {
    const waypoints = [
      { x: 60, y: 150 },
      { x: 360, y: 150 },
    ];
    const doc: DiagramDoc = {
      ...DOC,
      edges: DOC.edges.map(e => (e.id === 'ab' ? { ...e, waypoints } : e)),
    };
    const { store, editor } = await open(doc);
    store.select(['a', 'b']);
    drag(editor, { x: 60, y: 30 }, { x: 100, y: 70 });
    const moved = store.getState().doc.edges.find(e => e.id === 'ab');
    const shifted = waypoints.map(p => ({ x: p.x + 40, y: p.y + 40 }));
    expect(moved?.waypoints).toEqual(shifted);
    const now = route(editor, 'ab');
    for (const w of shifted) expect(now).toContainEqual(w);
  });

  it('bends edges in a diagram too large to route while editing', async () => {
    const { store, editor } = await open(DOC, { routeLimit: 0 });
    store.select(['ab']);
    const was = route(editor, 'ab');
    const middle = bends(editor).find(m => m.middle) as BendHandle;
    drag(editor, middle, { x: middle.x + 30, y: middle.y + 30 });
    const now = route(editor, 'ab');
    expect(now).not.toEqual(was);
    const wps = store.getState().doc.edges.find(e => e.id === 'ab')?.waypoints;
    for (const w of wps ?? []) expect(now).toContainEqual(w);
    // Given back to the router, it is drawn straight again.
    store.run(clearWaypoints, { ids: ['ab'] });
    runFrames();
    await vi.waitFor(() => expect(route(editor, 'ab')).toHaveLength(2));
  });

  it('shows no handles on a sequence diagram', async () => {
    const { store, editor } = await open({
      version: 1,
      kind: 'sequence',
      nodes: [
        { id: 'p', shape: 'lifeline', label: 'P' },
        { id: 'q', shape: 'lifeline', label: 'Q' },
      ],
      edges: [{ id: 'm', from: 'p', to: 'q', variant: 'message' }],
    });
    store.select(['m']);
    expect(bends(editor)).toEqual([]);
  });
});
