// @vitest-environment happy-dom
import type { DiagramDoc, Point } from '@drawsmith/core';
import { createDiagramStore, type DiagramStore } from '@drawsmith/core/edit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stepLabel } from '../../labels';
import { createEditor, type EditorSession } from '../session';

// One box of eight handles round several selected elements, which scales
// them together. happy-dom lays nothing out, so the canvas is given a size
// by hand, and animation frames are run by the tests.

const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0, w: 100, h: 40 },
    { id: 'b', label: 'B', x: 200, y: 100, w: 100, h: 40 },
    { id: 'c', label: 'C', x: 600, y: 0, w: 100, h: 40 },
    { id: 'lock', label: 'L', x: 0, y: 300, w: 100, h: 40, locked: true },
  ],
  edges: [
    { id: 'ab', from: 'a', to: 'b', waypoints: [{ x: 150, y: 20 }] },
    { id: 'bc', from: 'b', to: 'c' },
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
  options: { readOnly?: boolean; resize?: boolean } = {}
): Promise<{ store: DiagramStore; editor: EditorSession }> {
  const store = createDiagramStore({
    doc,
    ...(options.readOnly ? { readOnly: true } : {}),
    ...(options.resize === false ? { abilities: { resize: false } } : {}),
  });
  const editor = createEditor(svg, { store, worker: false });
  editors.push(editor);
  await vi.waitFor(() => expect(editor.getStatus()).toBe('ok'));
  runFrames();
  return { store, editor };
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

interface DragOptions {
  steps?: number;
  shift?: boolean;
  alt?: boolean;
  mod?: boolean;
  release?: boolean;
  touch?: boolean;
}

/** A press at `from` in canvas units, moved in `steps` frames to `to`,
 *  and let go unless `release` is false. */
function drag(
  editor: EditorSession,
  from: Point,
  to: Point,
  opts: DragOptions = {}
): void {
  const { steps = 5, release = true } = opts;
  const init: PointerEventInit = {
    shiftKey: opts.shift ?? false,
    altKey: opts.alt ?? false,
    ctrlKey: opts.mod ?? false,
    pointerType: opts.touch ? 'touch' : 'mouse',
  };
  pointer(svg, 'pointerdown', screen(editor, from), init);
  for (let i = 1; i <= steps; i++) {
    const p = {
      x: from.x + ((to.x - from.x) * i) / steps,
      y: from.y + ((to.y - from.y) * i) / steps,
    };
    pointer(window, 'pointermove', screen(editor, p), init);
    runFrames();
  }
  if (release) {
    pointer(window, 'pointerup', screen(editor, to), init);
    runFrames();
  }
}

function handleAt(editor: EditorSession, handle: string): Point {
  const m = editor.getOverlay().handles.find(h => h.handle === handle);
  if (!m) throw new Error(`no ${handle} handle`);
  return { x: m.x, y: m.y };
}

/** Undoes the last step and waits for the picture to show it. */
async function undo(store: DiagramStore, editor: EditorSession) {
  store.undo();
  await vi.waitFor(() => {
    runFrames();
    expect(editor.getOverlay().resizeBox).toEqual({
      x: 0,
      y: 0,
      w: 300,
      h: 140,
    });
  });
}

function boxOf(store: DiagramStore, id: string) {
  const n = store.getState().doc.nodes.find(m => m.id === id);
  return { x: n?.x, y: n?.y, w: n?.w, h: n?.h };
}

describe('the box of handles round several', () => {
  it('goes round what is selected that can be resized, beside each outline', async () => {
    const { store, editor } = await open();
    store.select(['a', 'b', 'lock', 'ab']);
    const o = editor.getOverlay();
    // The locked node is left out of the box; the line rides along.
    expect(o.resizeBox).toEqual({ x: 0, y: 0, w: 300, h: 140 });
    expect(o.handles.map(h => h.handle).sort()).toEqual(
      ['e', 'n', 'ne', 'nw', 's', 'se', 'sw', 'w'].sort()
    );
    // Every element keeps its own outline.
    expect(o.selection.map(s => s.id)).toEqual(['a', 'b', 'lock', 'ab']);
    // One node with lines has its own handles; nothing that can be resized
    // has none.
    store.select(['a', 'ab']);
    expect(editor.getOverlay().resizeBox).toBeNull();
    expect(editor.getOverlay().handles).toHaveLength(8);
    store.select(['lock', 'ab']);
    expect(editor.getOverlay().handles).toEqual([]);
  });

  it('shows none read-only, with resizing off, or in a sequence diagram', async () => {
    for (const options of [{ readOnly: true }, { resize: false }]) {
      const { store, editor } = await open(DOC, options);
      store.select(['a', 'b']);
      expect(editor.getOverlay().handles).toEqual([]);
      expect(editor.getOverlay().resizeBox).toBeNull();
      editor.destroy();
    }
    const { store, editor } = await open({
      version: 1,
      kind: 'sequence',
      nodes: [
        { id: 'p', shape: 'lifeline', label: 'P' },
        { id: 'q', shape: 'lifeline', label: 'Q' },
      ],
      edges: [{ id: 'm', from: 'p', to: 'q', variant: 'message' }],
    });
    store.select(['p', 'q']);
    expect(editor.getOverlay().handles).toEqual([]);
  });

  it('scales places and sizes from a corner as one undo step', async () => {
    const { store, editor } = await open();
    const before = JSON.stringify(store.getState().doc);
    store.select(['a', 'b']);
    const se = handleAt(editor, 'se');
    drag(editor, se, { x: se.x + 300, y: se.y + 140 }, { mod: true });
    expect(boxOf(store, 'a')).toEqual({ x: 0, y: 0, w: 200, h: 80 });
    expect(boxOf(store, 'b')).toEqual({ x: 400, y: 200, w: 200, h: 80 });
    expect(boxOf(store, 'c')).toEqual({ x: 600, y: 0, w: 100, h: 40 });
    const ab = store.getState().doc.edges.find(e => e.id === 'ab');
    expect(ab?.waypoints).toEqual([{ x: 300, y: 40 }]);
    // The handles follow the new box.
    expect(editor.getOverlay().resizeBox).toEqual({
      x: 0,
      y: 0,
      w: 600,
      h: 280,
    });
    const steps = store.getState().history.undo;
    expect(steps).toHaveLength(1);
    expect(stepLabel((steps[0] as (typeof steps)[number]).name)).toBe(
      'Resized 2 elements'
    );
    store.undo();
    expect(JSON.stringify(store.getState().doc)).toBe(before);
  });

  it('keeps the proportions with Shift and sizes from the centre with Alt', async () => {
    const { store, editor } = await open();
    store.select(['a', 'b']);
    const e = handleAt(editor, 'e');
    drag(editor, e, { x: e.x + 300, y: e.y }, { shift: true });
    // Twice as wide, so twice as tall, about the middle of the left edge.
    expect(boxOf(store, 'a')).toEqual({ x: 0, y: -70, w: 200, h: 80 });
    expect(boxOf(store, 'b')).toEqual({ x: 400, y: 130, w: 200, h: 80 });
    await undo(store, editor);
    const e2 = handleAt(editor, 'e');
    drag(editor, e2, { x: e2.x + 150, y: e2.y }, { alt: true });
    // From the centre: the left edge goes out as far as the right.
    expect(boxOf(store, 'a')).toEqual({ x: -150, y: 0, w: 200, h: 40 });
    expect(boxOf(store, 'b')).toEqual({ x: 250, y: 100, w: 200, h: 40 });
    // Alt on a handle never copies.
    expect(store.getState().doc.nodes).toHaveLength(4);
  });

  it('snaps the moving edge to the boxes that stay, unless Cmd or Ctrl is held', async () => {
    const { store, editor } = await open();
    editor.viewport.set({ x: 0, y: 0, zoom: 1 });
    runFrames();
    store.select(['a', 'b']);
    // c's right edge is at 700; 4 units short of it snaps to it.
    const e = handleAt(editor, 'e');
    drag(editor, e, { x: e.x + 396, y: e.y }, { release: false });
    expect(editor.getOverlay().guides.length).toBeGreaterThan(0);
    pointer(window, 'pointerup', screen(editor, { x: e.x + 396, y: e.y }));
    runFrames();
    const b = boxOf(store, 'b');
    expect((b.x ?? 0) + (b.w ?? 0)).toBe(700);
    await undo(store, editor);
    const e2 = handleAt(editor, 'e');
    drag(editor, e2, { x: e2.x + 396, y: e2.y }, { mod: true });
    const exact = boxOf(store, 'b');
    expect((exact.x ?? 0) + (exact.w ?? 0)).toBe(696);
  });

  it('stops the whole box at the first least size', async () => {
    const { store, editor } = await open();
    store.select(['a', 'b']);
    const se = handleAt(editor, 'se');
    drag(editor, se, { x: se.x - 1000, y: se.y - 1000 }, { mod: true });
    const a = boxOf(store, 'a');
    const b = boxOf(store, 'b');
    // Both the same size still, and the arrangement the same shape.
    expect(Math.abs((a.w ?? 0) - (b.w ?? 0))).toBeLessThanOrEqual(1);
    expect(a.h).toBe(b.h);
    expect(a.w).toBeGreaterThan(1);
    expect(a.w).toBeLessThan(100);
    expect(Math.abs((b.x ?? 0) - (a.w ?? 0) * 2)).toBeLessThanOrEqual(1);
    expect(a).toMatchObject({ x: 0, y: 0 });
  });

  it('puts everything back on Escape', async () => {
    const { store, editor } = await open();
    store.select(['a', 'b']);
    const before = JSON.stringify(store.getState().doc);
    const geometry = JSON.stringify(editor.getGeometry());
    const nw = handleAt(editor, 'nw');
    drag(editor, nw, { x: nw.x - 100, y: nw.y - 50 }, { release: false });
    expect(boxOf(store, 'a').w).toBeGreaterThan(100);
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    runFrames();
    expect(JSON.stringify(store.getState().doc)).toBe(before);
    expect(JSON.stringify(editor.getGeometry())).toBe(geometry);
    expect(store.getState().canUndo).toBe(false);
  });

  it('takes a frame, its members and a group that is not drawn', async () => {
    const { store, editor } = await open({
      ...DOC,
      groups: [
        { id: 'f', label: 'F' },
        { id: 'g', frame: false },
      ],
      nodes: DOC.nodes.map(n =>
        n.id === 'a' || n.id === 'b'
          ? { ...n, group: 'f' }
          : n.id === 'c'
            ? { ...n, group: 'g' }
            : n
      ),
    });
    // One group that is not drawn stands for its members.
    store.select(['g']);
    expect(editor.getOverlay().resizeBox).toEqual({
      x: 600,
      y: 0,
      w: 100,
      h: 40,
    });
    store.select(['f', 'c']);
    const box = editor.getOverlay().resizeBox;
    if (!box) throw new Error('no box');
    const frame = editor.getGeometry()?.groups.find(g => g.id === 'f');
    expect(box.x).toBe(frame?.x);
    const se = handleAt(editor, 'se');
    drag(editor, se, { x: se.x + 100, y: se.y }, { mod: true });
    // The members of the frame were scaled; the frame has no bounds of
    // its own written, and is fitted round them again.
    expect((boxOf(store, 'a').w ?? 0) > 100).toBe(true);
    expect(store.getState().doc.groups?.[0]).toEqual({ id: 'f', label: 'F' });
  });

  it('works by a finger', async () => {
    const { store, editor } = await open();
    editor.viewport.set({ x: 0, y: 0, zoom: 1 });
    runFrames();
    store.select(['a', 'b']);
    // A finger's first press makes the handles larger; the hit areas
    // reach outward from the box.
    const se = handleAt(editor, 'se');
    const off = { x: se.x + 12, y: se.y + 12 };
    drag(editor, off, { x: off.x + 300, y: off.y + 140 }, { touch: true });
    expect(boxOf(store, 'a').w).toBeGreaterThan(150);
    expect(store.getState().history.undo).toHaveLength(1);
  });

  it('moves a box too thin on screen for its handles when pressed inside', async () => {
    const { store, editor } = await open({
      ...DOC,
      nodes: [
        { id: 'a', label: 'A', x: 0, y: 0, w: 100, h: 40 },
        { id: 'b', label: 'B', x: 200, y: 0, w: 100, h: 40 },
      ],
      edges: [],
    });
    editor.viewport.set({ x: 0, y: 0, zoom: 0.1 });
    runFrames();
    store.select(['a', 'b']);
    // 4 pixels tall on screen: no side handles to overlap the corners.
    const names = editor.getOverlay().handles.map(h => h.handle);
    expect(names).not.toContain('e');
    expect(names).not.toContain('w');
    expect(names).toContain('n');
    drag(editor, { x: 50, y: 20 }, { x: 450, y: 220 });
    expect(boxOf(store, 'a')).toEqual({ x: 400, y: 200, w: 100, h: 40 });
    expect(boxOf(store, 'b')).toEqual({ x: 600, y: 200, w: 100, h: 40 });
  });
});
