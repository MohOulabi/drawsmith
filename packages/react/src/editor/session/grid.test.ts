// @vitest-environment happy-dom
import type { DiagramDoc, Point } from '@drawsmith/core';
import type { DiagramStore } from '@drawsmith/core/edit';
import { describe, expect, it, vi } from 'vitest';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

// Snapping to the grid in each gesture that places something, and the
// arrows moving by one cell, through real pointer and key events.

/* Two boxes well apart and a line between them, on a grid of 20 drawn as
   dots. */
const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0, w: 100, h: 40 },
    { id: 'b', label: 'B', x: 500, y: 300, w: 100, h: 40 },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b', routing: 'straight' }],
  meta: { editor: { grid: 'dots', gridSize: 20 } },
};

const s = setUpSessions();

async function open(doc: DiagramDoc = DOC) {
  const opened = await s.open(doc);
  // At 100%, so the snap's reach is six units.
  opened.editor.viewport.set({ x: 0, y: 0, zoom: 1 });
  return opened;
}

function at(store: DiagramStore, id: string) {
  const n = store.getState().doc.nodes.find(m => m.id === id);
  return { x: n?.x, y: n?.y, w: n?.w, h: n?.h };
}

/** Undoes, and waits for the picture to show a where it was. */
async function undo(store: DiagramStore, editor: EditorSession): Promise<void> {
  store.undo();
  await vi.waitFor(() =>
    expect(editor.getGeometry()?.nodes.find(n => n.id === 'a')?.x).toBe(0)
  );
  s.runFrames();
}

function center(editor: EditorSession, id: string): Point {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no box for ${id}`);
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}

describe('the grid', () => {
  it('lands a moved node on grid points, and not with Alt held', async () => {
    const { store, editor } = await open();
    const c = center(editor, 'a');
    s.drag(editor, c, { x: c.x + 243, y: c.y + 157 });
    expect(at(store, 'a')).toMatchObject({ x: 240, y: 160 });
    await undo(store, editor);
    s.drag(editor, c, { x: c.x + 243, y: c.y + 157 }, { mod: true });
    expect(at(store, 'a')).toMatchObject({ x: 243, y: 157 });
  });

  it('lets lining up with a box win where both are in reach', async () => {
    const { store, editor } = await open();
    const c = center(editor, 'a');
    // a's top three units below b's, which is on the grid too; a's left
    // two units from b's, which the grid would put four further.
    s.drag(editor, c, { x: c.x + 502, y: c.y + 103 });
    expect(at(store, 'a')).toMatchObject({ x: 500, y: 100 });
    await undo(store, editor);
    s.drag(editor, c, { x: c.x + 222, y: c.y + 303 });
    expect(at(store, 'a')).toMatchObject({ x: 220, y: 300 });
  });

  it('snaps the moving edges of a resize to the grid', async () => {
    const { store, editor } = await open();
    store.select(['a']);
    const se = editor.getOverlay().handles.find(h => h.handle === 'se');
    if (!se) throw new Error('no handle');
    s.drag(editor, se, { x: se.x + 57, y: se.y + 23 });
    expect(at(store, 'a')).toEqual({ x: 0, y: 0, w: 160, h: 60 });
  });

  it('places a new node on the grid', async () => {
    const { store, editor } = await open();
    editor.place.arm({ shape: 'rect', label: 'N', w: 80, h: 40 });
    const p = { x: 705, y: 503 };
    s.pointer(editor, s.svg(), 'pointermove', p);
    s.runFrames();
    s.pointer(editor, s.svg(), 'pointerdown', p);
    s.pointer(editor, window, 'pointerup', p);
    s.runFrames();
    const added = store.getState().doc.nodes.find(n => n.label === 'N');
    expect(added).toMatchObject({ x: 660, y: 480 });
  });

  it('puts a bend on a grid point', async () => {
    // b straight below a, so the line is one segment.
    const { store, editor } = await open({
      ...DOC,
      nodes: [
        { id: 'a', label: 'A', x: 0, y: 0, w: 100, h: 40 },
        { id: 'b', label: 'B', x: 0, y: 300, w: 100, h: 40 },
      ],
    });
    store.select(['ab']);
    const middle = editor.getOverlay().bends.find(m => m.middle);
    if (!middle) throw new Error('no middle handle');
    s.drag(editor, middle, { x: 343, y: 103 });
    expect(
      store.getState().doc.edges.find(e => e.id === 'ab')?.waypoints
    ).toEqual([{ x: 340, y: 100 }]);
  });

  it('moves the selection one cell for each arrow', async () => {
    const { store } = await open();
    store.select(['a']);
    s.key('ArrowRight');
    s.key('ArrowDown');
    expect(at(store, 'a')).toMatchObject({ x: 20, y: 20 });
  });

  it('snaps to nothing but boxes, and nudges by a unit, with no grid', async () => {
    const { store, editor } = await open({ ...DOC, meta: {} });
    const c = center(editor, 'a');
    s.drag(editor, c, { x: c.x + 243, y: c.y + 157 });
    expect(at(store, 'a')).toMatchObject({ x: 243, y: 157 });
    store.select(['a']);
    s.key('ArrowRight');
    expect(at(store, 'a')).toMatchObject({ x: 244, y: 157 });
  });
});
