// @vitest-environment happy-dom
import type { DiagramDoc, Rect } from '@drawsmith/core';
import {
  align,
  autoLayout,
  resizeSelection,
  rotate,
  tidy,
} from '@drawsmith/core/edit';
import { rotatedBounds } from '@drawsmith/core/svg';
import { describe, expect, it, vi } from 'vitest';
import { attachPoint, exitPoint } from './carry';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

// A turned node in the editor stands by its bounds, the box it is drawn
// in: snapping, the selection rectangle, frames, the selection's box and
// lining up all read them, and the commands that write whole places move
// a turned node by a shift, so it is never nudged by half a unit.

const s = setUpSessions();

/** A 100 by 40 node turned a quarter about (50, 20): drawn from 30 to 70
 *  across and from -30 to 70 down. */
const TURNED = { id: 'a', label: 'A', x: 0, y: 0, w: 100, h: 40, angle: 90 };

const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  nodes: [TURNED, { id: 'b', label: 'B', x: 300, y: 200, w: 60, h: 40 }],
  edges: [],
};

function docNode(store: { getState(): { doc: DiagramDoc } }, id: string) {
  const n = store.getState().doc.nodes.find(m => m.id === id);
  if (!n) throw new Error(`no ${id}`);
  return n;
}

function drawn(editor: EditorSession, id: string) {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no ${id}`);
  return b;
}

function centre(b: Rect) {
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}

describe('a turned node in the editor', () => {
  it('is snapped to by its bounds, with a guide', async () => {
    const { store, editor } = await s.open(DOC);
    store.select(['b']);
    s.runFrames();
    // b's top edge 2 units below a's drawn top, -30; its own top is 0.
    s.drag(editor, { x: 330, y: 220 }, { x: 330, y: -8 }, { release: false });
    expect(editor.getOverlay().guides.length).toBeGreaterThan(0);
    s.pointer(editor, window, 'pointerup', { x: 330, y: -8 });
    s.runFrames();
    expect(docNode(store, 'b').y).toBe(-30);
  });

  it('is selected by the selection rectangle by its bounds', async () => {
    const { store, editor } = await s.open(DOC, {
      feel: { marquee: { rule: 'inside' } },
    });
    // Round its own box but not its drawn one: not selected.
    s.drag(editor, { x: -10, y: -10 }, { x: 110, y: 50 });
    s.runFrames();
    expect(store.getState().selection).not.toContain('a');
    // Round its drawn box.
    s.drag(editor, { x: 20, y: -40 }, { x: 80, y: 80 });
    s.runFrames();
    expect(store.getState().selection).toEqual(['a']);
  });

  it('is touched by the selection rectangle where it is drawn', async () => {
    const { store, editor } = await s.open(DOC);
    // Over a corner of its own box, where nothing of it is drawn.
    s.drag(editor, { x: -10, y: -10 }, { x: 20, y: 30 });
    s.runFrames();
    expect(store.getState().selection).toEqual([]);
    // Over the end of its drawn box.
    s.drag(editor, { x: 20, y: -40 }, { x: 80, y: -20 });
    s.runFrames();
    expect(store.getState().selection).toEqual(['a']);
  });

  it('is held by its frame by its bounds, when loaded and when turned', async () => {
    const framed: DiagramDoc = {
      ...DOC,
      nodes: [{ ...TURNED, group: 'f' }, DOC.nodes[1] as never],
      groups: [{ id: 'f' }],
    };
    const { store, editor } = await s.open(framed);
    const frame = () => editor.getGeometry()?.groups.find(g => g.id === 'f');
    const holds = (f: Rect | undefined, b: Rect) =>
      f !== undefined &&
      f.x <= b.x &&
      f.y <= b.y &&
      f.x + f.w >= b.x + b.w &&
      f.y + f.h >= b.y + b.h;
    expect(holds(frame(), rotatedBounds(drawn(editor, 'a')))).toBe(true);
    // Upright, then turned again: the frame grows round it as it turns.
    store.run(rotate, { ids: ['a'], angle: 0 });
    await vi.waitFor(() => expect(drawn(editor, 'a').angle).toBeUndefined());
    const upright = frame() as Rect;
    store.run(rotate, { ids: ['a'], angle: 45 });
    await vi.waitFor(() => expect(drawn(editor, 'a').angle).toBe(45));
    expect(holds(frame(), rotatedBounds(drawn(editor, 'a')))).toBe(true);
    expect((frame() as Rect).h).toBeGreaterThan(upright.h);
  });

  it('is lined up by its bounds, and the selection box goes round them', async () => {
    const { store, editor } = await s.open(DOC);
    store.select(['a', 'b']);
    s.runFrames();
    // The box round both starts at a's drawn corner.
    expect(editor.getOverlay().resizeBox).toEqual({
      x: 30,
      y: -30,
      w: 330,
      h: 270,
    });
    store.run(align, { ids: ['a', 'b'], edge: 'left' });
    await vi.waitFor(() => expect(docNode(store, 'b').x).toBe(30));
    store.run(align, { ids: ['a', 'b'], edge: 'top' });
    await vi.waitFor(() => expect(docNode(store, 'b').y).toBe(-30));
    expect(docNode(store, 'a')).toMatchObject({ x: 0, y: 0 });
  });

  it('hides the box for resizing several while a node is off a quarter turn', async () => {
    const { store, editor } = await s.open({
      ...DOC,
      nodes: [{ ...TURNED, angle: 30 }, DOC.nodes[1] as never],
    });
    store.select(['a', 'b']);
    s.runFrames();
    expect(editor.getOverlay().resizeBox).toBeNull();
  });

  it('is scaled by its bounds with several, keeping its angle', async () => {
    const { store } = await s.open(DOC);
    store.run(resizeSelection, {
      ids: ['a', 'b'],
      to: { x: 30, y: -30, w: 660, h: 270 },
    });
    const a = docNode(store, 'a');
    // Drawn twice as wide: its own height doubles.
    expect(a).toMatchObject({ w: 100, h: 80, angle: 90 });
    expect(rotatedBounds(a as Rect & { angle: number })).toEqual({
      x: 30,
      y: -30,
      w: 80,
      h: 100,
    });
    // The same box again changes nothing.
    const doc = store.getState().doc;
    store.run(resizeSelection, {
      ids: ['a', 'b'],
      to: { x: 30, y: -30, w: 660, h: 270 },
    });
    expect(store.getState().doc).toBe(doc);
  });
});

describe('the writers of whole places', () => {
  const ODD: DiagramDoc = {
    version: 1,
    kind: 'flowchart',
    nodes: [
      { id: 'a', label: 'A', x: 10.37, y: 20.61, w: 101, h: 41, angle: 30 },
      { id: 'b', label: 'B', x: 60, y: 30, w: 80, h: 40 },
    ],
    edges: [],
  };

  it('tidy a turned node by its bounds and move it by a shift, never rounding its place', async () => {
    const { store, editor } = await s.open(ODD);
    const before = docNode(store, 'a');
    const was = rotatedBounds(drawn(editor, 'a'));
    store.run(tidy, {});
    await vi.waitFor(() =>
      expect(drawn(editor, 'a')).toMatchObject({
        x: docNode(store, 'a').x,
        y: docNode(store, 'a').y,
      })
    );
    expect(docNode(store, 'a')).not.toEqual(before);
    const after = docNode(store, 'a');
    const now = rotatedBounds(drawn(editor, 'a'));
    // Its centre moved exactly as its bounds did.
    const c0 = centre(before as Rect);
    const c1 = centre(after as Rect);
    expect(c1.x - c0.x).toBeCloseTo(now.x - was.x, 6);
    expect(c1.y - c0.y).toBeCloseTo(now.y - was.y, 6);
    // A second run changes nothing.
    const doc = store.getState().doc;
    store.run(tidy, {});
    expect(store.getState().doc).toBe(doc);
  });

  it('keep a turned node where it is when auto layout gives it its own place', async () => {
    const { store } = await s.open(ODD);
    const nodes = store.getState().doc.nodes;
    for (let i = 0; i < 2; i++)
      store.run(autoLayout, {
        places: { a: { x: 10.37, y: 20.61 }, b: { x: 60, y: 30 } },
      });
    expect(store.getState().doc.nodes).toEqual(nodes);
    // A place off whole units by a few hundredths is written as it is.
    store.run(autoLayout, {
      places: { a: { x: 50.37, y: 20.61 }, b: { x: 260, y: 30 } },
    });
    expect(docNode(store, 'a')).toMatchObject({ x: 50.37, y: 20.61 });
  });

  it('move a turned node twice by whole units, its centre exactly so far', async () => {
    const { store, editor } = await s.open({
      ...ODD,
      nodes: [ODD.nodes[0] as never, { ...ODD.nodes[1], x: 400 } as never],
    });
    store.select(['a']);
    s.runFrames();
    const c0 = centre(docNode(store, 'a') as Rect);
    for (let i = 0; i < 2; i++) {
      const at = centre(drawn(editor, 'a'));
      s.drag(editor, at, { x: at.x + 40.3, y: at.y + 7.6 }, { mod: true });
      s.runFrames();
      await vi.waitFor(() =>
        expect(drawn(editor, 'a')).toMatchObject({
          x: docNode(store, 'a').x,
          y: docNode(store, 'a').y,
        })
      );
    }
    const c1 = centre(docNode(store, 'a') as Rect);
    expect(c1.x - c0.x).toBeCloseTo(80, 6);
    expect(c1.y - c0.y).toBeCloseTo(16, 6);
    expect(docNode(store, 'a').x).toBeCloseTo(90.37, 6);
  });
});

describe('carried lines at a turned box', () => {
  it('meet the turned box, square to its own sides', () => {
    const box = { x: 0, y: 0, w: 100, h: 40, angle: 90 };
    // Turned a quarter about (50, 20), the box reaches 70 across.
    expect(exitPoint(box, { x: 200, y: 20 })).toEqual({ x: 70, y: 20 });
    expect(exitPoint(box, { x: 50, y: 300 })).toEqual({ x: 50, y: 70 });
    expect(attachPoint(box, { x: 200, y: 40 }, true)).toEqual({
      x: 70,
      y: 40,
    });
    // Upright, as before.
    expect(exitPoint({ x: 0, y: 0, w: 100, h: 40 }, { x: 200, y: 20 })).toEqual(
      { x: 100, y: 20 }
    );
  });
});
