// @vitest-environment happy-dom
import type { DiagramDoc, Id, Point } from '@drawsmith/core';
import { editingOf } from '@drawsmith/core/document';
import {
  type DiagramStore,
  resize,
  setLabelAt,
  setWaypoints,
} from '@drawsmith/core/edit';
import { describe, expect, it } from 'vitest';
import type { EditorSession } from './session';
import { setUpSessions } from './test-session';

// A bend is offered exactly where it is kept. In every kind of diagram,
// either the one selected line shows bend handles, a bend dragged into it
// is written, and it stays through moving each end's node, resizing it
// and moving several together; or nothing offers a bend and the commands
// that set one do nothing.

const s = setUpSessions();

/* A parent over two children, every node placed and sized, so the parent's
   lines share a stem in a tree. */
function family(extra: Partial<DiagramDoc>): DiagramDoc {
  return {
    version: 1,
    nodes: [
      { id: 'a', label: 'A', x: 200, y: 0, w: 120, h: 60 },
      { id: 'b', label: 'B', x: 0, y: 240, w: 120, h: 60 },
      { id: 'c', label: 'C', x: 400, y: 240, w: 120, h: 60 },
    ],
    edges: [
      { id: 'ab', from: 'a', to: 'b' },
      { id: 'ac', from: 'a', to: 'c' },
    ],
    ...extra,
  };
}

const KEPT: Record<string, DiagramDoc> = {
  plain: family({ kind: 'flowchart' }),
  tree: family({ kind: 'free', layout: 'tree' }),
  'org chart': family({ kind: 'org' }),
};

const NOT_OFFERED: Record<string, DiagramDoc> = {
  'mind map': {
    version: 1,
    kind: 'mindmap',
    nodes: [
      { id: 'a', label: 'Root', x: 200, y: 100, w: 120, h: 60 },
      { id: 'b', label: 'Left', x: 0, y: 0, w: 100, h: 40 },
      { id: 'c', label: 'Right', x: 420, y: 200, w: 100, h: 40 },
    ],
    edges: [
      { id: 'ab', from: 'a', to: 'b' },
      { id: 'ac', from: 'a', to: 'c' },
    ],
  },
  sequence: {
    version: 1,
    kind: 'sequence',
    nodes: [
      { id: 'a', shape: 'lifeline', label: 'A' },
      { id: 'b', shape: 'lifeline', label: 'B' },
    ],
    edges: [{ id: 'ab', from: 'a', to: 'b', variant: 'message' }],
  },
};

function edgeOf(store: DiagramStore, id: Id) {
  return store.getState().doc.edges.find(e => e.id === id);
}

function middleOf(editor: EditorSession, id: Id): Point {
  const b = editor.getGeometry()?.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no box for ${id}`);
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}

function route(editor: EditorSession, id: Id): Point[] {
  const p = editor.getGeometry()?.edges.find(e => e.id === id);
  if (!p) throw new Error(`no path for ${id}`);
  return p.points.map(q => ({ x: q.x, y: q.y }));
}

/** Bends the selected line `ab` by dragging the middle handle of its
 *  longest segment square to it, and gives the bends written. */
function bend(store: DiagramStore, editor: EditorSession): Point[] {
  store.select(['ab']);
  const points = route(editor, 'ab');
  const handles = editor.getOverlay().bends.filter(m => m.middle);
  let best = handles[0];
  let length = -1;
  for (const m of handles) {
    const a = points[m.index] as Point;
    const b = points[m.index + 1] as Point;
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    if (l > length) [best, length] = [m, l];
  }
  if (!best) throw new Error('no middle handle');
  const a = points[best.index] as Point;
  const b = points[best.index + 1] as Point;
  const across = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y);
  s.drag(
    editor,
    best,
    across ? { x: best.x, y: best.y + 40 } : { x: best.x - 40, y: best.y },
    { mod: true }
  );
  const set = edgeOf(store, 'ab')?.waypoints ?? [];
  expect(set.length).toBeGreaterThan(0);
  return set.map(p => ({ x: p.x, y: p.y }));
}

/** Drags node `id` (or, with others selected, all of them) by `by`. */
function move(editor: EditorSession, id: Id, by: Point): void {
  const from = middleOf(editor, id);
  s.drag(editor, from, { x: from.x + by.x, y: from.y + by.y }, { mod: true });
}

describe('a bend is offered exactly where it is kept', () => {
  for (const [name, doc] of Object.entries(KEPT)) {
    describe(name, () => {
      it('offers bends, and keeps them', () => {
        expect(editingOf(doc, null).bends).toBe(true);
      });

      it('keeps a bend through moving the parent and the child', async () => {
        const { store, editor } = await s.open(doc);
        const set = bend(store, editor);
        store.select([]);
        move(editor, 'a', { x: 6, y: -4 });
        expect(edgeOf(store, 'ab')?.waypoints).toEqual(set);
        move(editor, 'b', { x: -6, y: 4 });
        expect(edgeOf(store, 'ab')?.waypoints).toEqual(set);
        // The line is drawn through every bend it was given.
        const now = route(editor, 'ab');
        for (const w of set) expect(now).toContainEqual(w);
        expect(editor.getAnnouncement()).not.toMatch(/bend/);
      });

      it('keeps a bend through resizing an end', async () => {
        const { store, editor } = await s.open(doc);
        const set = bend(store, editor);
        const box = editor.getGeometry()?.nodes.find(n => n.id === 'b');
        if (!box) throw new Error('no box for b');
        store.run(resize, {
          id: 'b',
          box: { x: box.x, y: box.y, w: box.w + 8, h: box.h + 6 },
        });
        expect(edgeOf(store, 'ab')?.waypoints).toEqual(set);
      });

      it("keeps a label's place through a move", async () => {
        const { store, editor } = await s.open(doc);
        store.run(setLabelAt, { id: 'ab', at: 0.3, offset: 8 });
        move(editor, 'b', { x: -6, y: 4 });
        expect(edgeOf(store, 'ab')).toMatchObject({
          labelAt: 0.3,
          labelOffset: 8,
        });
      });

      it('carries a bend when both ends move together', async () => {
        const { store, editor } = await s.open(doc);
        const set = bend(store, editor);
        store.select(['a', 'b']);
        move(editor, 'a', { x: 30, y: 20 });
        expect(edgeOf(store, 'ab')?.waypoints).toEqual(
          set.map(p => ({ x: p.x + 30, y: p.y + 20 }))
        );
        // One undo gives the move back with the bends where they were.
        store.undo();
        expect(edgeOf(store, 'ab')?.waypoints).toEqual(set);
      });
    });
  }

  for (const [name, doc] of Object.entries(NOT_OFFERED)) {
    describe(name, () => {
      it('offers no bend, and sets none by command', async () => {
        expect(editingOf(doc, null).bends).toBe(false);
        const { store, editor } = await s.open(doc);
        store.select(['ab']);
        expect(editor.getOverlay().bends).toEqual([]);
        // The commands that set a bend or a label's place do nothing here
        // either.
        const was = store.getState().doc;
        store.run(setWaypoints, { id: 'ab', waypoints: [{ x: 10, y: 10 }] });
        store.run(setLabelAt, { id: 'ab', at: 0.3 });
        expect(store.getState().doc).toBe(was);
      });
    });
  }
});
