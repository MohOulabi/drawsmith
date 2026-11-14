// @vitest-environment happy-dom
import type { DiagramDoc, Point } from '@drawsmith/core';
import { resizeSelection } from '@drawsmith/core/edit';
import { describe, expect, it } from 'vitest';
import { setUpSessions } from './test-session';

// A line bent by hand keeps its bends when one of its nodes moves, and
// loses, in the same undo step, only those it would turn back at; the
// session says how many once.

const s = setUpSessions();

/* a on the left, b below right; the line out of a's right side, down and
   across into b, bent by hand. Nodes are sized by layout. */
const DOC: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0 },
    { id: 'b', label: 'B', x: 400, y: 300 },
  ],
  edges: [
    {
      id: 'ab',
      from: 'a',
      to: 'b',
      waypoints: [
        { x: 250, y: 20 },
        { x: 250, y: 320 },
      ],
    },
  ],
};

function middleOf(editor: { getGeometry(): unknown }, id: string): Point {
  const g = editor.getGeometry() as {
    nodes: { id: string; x: number; y: number; w: number; h: number }[];
  };
  const b = g.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no box for ${id}`);
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}

describe('bends through a move', () => {
  it('keeps the far bends where they were when a node moves a little', async () => {
    const { store, editor } = await s.open(DOC);
    const from = middleOf(editor, 'a');
    s.drag(editor, from, { x: from.x + 20, y: from.y - 10 }, { mod: true });
    const e = store.getState().doc.edges[0];
    expect(store.getState().doc.nodes[0]).toMatchObject({ x: 20, y: -10 });
    expect(e?.waypoints).toEqual(DOC.edges[0]?.waypoints);
    // The line still runs through its bends.
    const path = (
      editor.getGeometry() as { edges: { id: string; points: Point[] }[] }
    ).edges.find(p => p.id === 'ab');
    for (const w of DOC.edges[0]?.waypoints ?? [])
      expect(path?.points).toContainEqual(w);
    expect(editor.getAnnouncement()).not.toMatch(/bend/);
  });

  it('drops the bends it would turn back at, says so, and undo gives them back', async () => {
    const { store, editor } = await s.open(DOC);
    const from = middleOf(editor, 'a');
    // a past the bends' column: the line would run back to x 250.
    s.drag(editor, from, { x: from.x + 300, y: from.y }, { mod: true });
    expect(store.getState().doc.edges[0]?.waypoints).toBeUndefined();
    expect(editor.getAnnouncement()).toBe('2 bends removed from a line');
    // One undo step gives the move and the bends back together.
    store.undo();
    expect(store.getState().doc).toEqual(DOC);
  });

  it('keeps bends through the arrow keys', async () => {
    const { store } = await s.open(DOC);
    store.select(['b']);
    s.key('ArrowUp');
    expect(store.getState().doc.nodes[1]).toMatchObject({ y: 299 });
    expect(store.getState().doc.edges[0]?.waypoints).toHaveLength(2);
  });

  it('keeps bends where both ends move together', async () => {
    const { store, editor } = await s.open(DOC);
    store.select(['a', 'b']);
    const from = middleOf(editor, 'a');
    s.drag(editor, from, { x: from.x + 500, y: from.y }, { mod: true });
    expect(store.getState().doc.edges[0]?.waypoints).toEqual([
      { x: 750, y: 20 },
      { x: 750, y: 320 },
    ]);
  });

  it('keeps bends in a diagram too large to route, carrying the line', async () => {
    const { store, editor } = await s.open(DOC, { routeLimit: 0 });
    const from = middleOf(editor, 'a');
    s.drag(editor, from, { x: from.x + 20, y: from.y - 10 }, { mod: true });
    expect(store.getState().doc.edges[0]?.waypoints).toEqual(
      DOC.edges[0]?.waypoints
    );
    const path = (
      editor.getGeometry() as { edges: { id: string; points: Point[] }[] }
    ).edges.find(p => p.id === 'ab');
    expect(path?.points).toContainEqual({ x: 250, y: 320 });
  });

  it('says the bends resizing several together took off', async () => {
    // Two nodes resized together with a third left alone: the line from
    // the second to the third loses the bend its node now covers.
    const { store, editor } = await s.open({
      version: 1,
      kind: 'flowchart',
      nodes: [
        { id: 'a', label: 'A', x: 0, y: 0, w: 100, h: 40 },
        { id: 'b', label: 'B', x: 200, y: 60, w: 100, h: 40 },
        { id: 'c', label: 'C', x: 500, y: 0, w: 100, h: 40 },
      ],
      edges: [{ id: 'bc', from: 'b', to: 'c', waypoints: [{ x: 400, y: 80 }] }],
    });
    store.run(resizeSelection, {
      ids: ['a', 'b'],
      to: { x: 0, y: 0, w: 450, h: 100 },
    });
    expect(store.getState().doc.edges[0]?.waypoints).toBeUndefined();
    expect(editor.getAnnouncement()).toBe('1 bend removed from a line');
  });
});
