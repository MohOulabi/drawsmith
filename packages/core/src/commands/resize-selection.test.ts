import { describe, expect, it } from 'vitest';

import type { DiagramDoc, DiagramNode, Id } from '../model/types';
import { createDiagramStore } from '../store/store';
import { resizeParts, resizeSelection } from './resize-selection';
import { doc, pure, undoable } from './test-commands';

/* Two nodes side by side with a line between them that bends, a third
   node on its own, and a fourth that is locked. The box round a and b is
   0,0 to 300,100. */
const ROW = doc({
  nodes: [
    { id: 'a', x: 0, y: 0, w: 100, h: 40, label: 'A' },
    { id: 'b', x: 200, y: 60, w: 100, h: 40, label: 'B' },
    { id: 'c', x: 500, y: 0, w: 100, h: 40, label: 'C' },
    { id: 'l', x: 0, y: 300, w: 100, h: 40, label: 'L', locked: true },
  ],
  edges: [
    { id: 'ab', from: 'a', to: 'b', waypoints: [{ x: 150, y: 20 }] },
    { id: 'bc', from: 'b', to: 'c', waypoints: [{ x: 400, y: 80 }] },
  ],
});

function node(d: DiagramDoc, id: Id): DiagramNode {
  return d.nodes.find(n => n.id === id) as DiagramNode;
}

function box(
  d: DiagramDoc,
  id: Id
): { x: number; y: number; w: number; h: number } {
  const n = node(d, id);
  return {
    x: n.x as number,
    y: n.y as number,
    w: n.w as number,
    h: n.h as number,
  };
}

describe('resizeSelection', () => {
  it('scales places and sizes about the opposite corner', () => {
    // The south-east handle dragged out to twice the size: the north-west
    // corner stays.
    const r = pure(ROW, resizeSelection, {
      ids: ['a', 'b'],
      to: { x: 0, y: 0, w: 600, h: 200 },
    });
    expect(box(r.doc, 'a')).toEqual({ x: 0, y: 0, w: 200, h: 80 });
    expect(box(r.doc, 'b')).toEqual({ x: 400, y: 120, w: 200, h: 80 });
    expect(box(r.doc, 'c')).toEqual({ x: 500, y: 0, w: 100, h: 40 });
  });

  it('holds still the point opposite each handle', () => {
    const from = { x: 0, y: 0, w: 300, h: 100 };
    // Each handle's opposite point, and the box a drag there gives.
    const cases = [
      { to: { x: -300, y: -100, w: 600, h: 200 }, a: { x: -300, y: -100 } },
      { to: { x: 0, y: -100, w: 600, h: 200 }, a: { x: 0, y: -100 } },
      { to: { x: -300, y: 0, w: 600, h: 200 }, a: { x: -300, y: 0 } },
      { to: { x: -300, y: 0, w: 600, h: 100 }, a: { x: -300, y: 0 } },
      { to: { x: 0, y: -100, w: 300, h: 200 }, a: { x: 0, y: -100 } },
    ];
    for (const c of cases) {
      const r = pure(ROW, resizeSelection, { ids: ['a', 'b'], from, to: c.to });
      const a = node(r.doc, 'a');
      const b = node(r.doc, 'b');
      expect({ x: a.x, y: a.y }).toEqual(c.a);
      // The far corner of b is the far corner of the new box.
      expect((b.x as number) + (b.w as number)).toBe(c.to.x + c.to.w);
      expect((b.y as number) + (b.h as number)).toBe(c.to.y + c.to.h);
    }
  });

  it('keeps the arrangement in proportion', () => {
    const r = pure(ROW, resizeSelection, {
      ids: ['a', 'b'],
      to: { x: 0, y: 0, w: 450, h: 150 },
    });
    const a = box(r.doc, 'a');
    const b = box(r.doc, 'b');
    expect(a).toEqual({ x: 0, y: 0, w: 150, h: 60 });
    // The gap between them grew by the same factor as the boxes.
    expect((b.x as number) - ((a.x as number) + (a.w as number))).toBe(150);
    expect(b).toEqual({ x: 300, y: 90, w: 150, h: 60 });
  });

  it('stops the whole box at the first least size on each axis', () => {
    // b may not go below 80 wide, so the box stops at 80 % across, and a
    // shrinks with it to 80 rather than on to 50.
    const r = pure(ROW, resizeSelection, {
      ids: ['a', 'b'],
      to: { x: 0, y: 0, w: 150, h: 100 },
      least: { b: { w: 80, h: 10 } },
    });
    expect(box(r.doc, 'a')).toEqual({ x: 0, y: 0, w: 80, h: 40 });
    expect(box(r.doc, 'b')).toEqual({ x: 160, y: 60, w: 80, h: 40 });
    // About the opposite edge: the right edge stays.
    const l = pure(ROW, resizeSelection, {
      ids: ['a', 'b'],
      to: { x: 150, y: 0, w: 150, h: 100 },
      least: { a: { w: 80, h: 10 } },
    });
    expect(box(l.doc, 'b')).toEqual({ x: 220, y: 60, w: 80, h: 40 });
    expect(box(l.doc, 'a')).toEqual({ x: 60, y: 0, w: 80, h: 40 });
    // Never below one unit, even with no least sizes given.
    const flat = pure(ROW, resizeSelection, {
      ids: ['a', 'b'],
      to: { x: 0, y: 0, w: 0, h: 100 },
    });
    expect(node(flat.doc, 'a').w).toBe(1);
  });

  it('leaves locked nodes and frames holding one out', () => {
    const d = doc({
      ...ROW,
      groups: [{ id: 'f', label: 'F', x: 480, y: -20, w: 140, h: 400 }],
      nodes: ROW.nodes.map(n =>
        n.id === 'c' || n.id === 'l' ? { ...n, group: 'f' } : n
      ),
    });
    expect(resizeParts(d, ['a', 'l', 'f'])).toEqual({
      units: ['a'],
      scaled: ['a'],
      fitted: [],
    });
    const r = pure(d, resizeSelection, {
      ids: ['a', 'l', 'f'],
      to: { x: 0, y: 0, w: 200, h: 80 },
    });
    expect(box(r.doc, 'a')).toEqual({ x: 0, y: 0, w: 200, h: 80 });
    expect(box(r.doc, 'l')).toEqual(box(d, 'l'));
    expect(r.doc.groups?.[0]).toEqual(d.groups?.[0]);
    // Locked nodes count when the policy is set aside.
    expect(resizeParts(d, ['l'], true).scaled).toEqual(['l']);
  });

  it('gives nodes sized by layout the box they are drawn at, scaled', () => {
    const d = doc({
      nodes: [
        { id: 'p', label: 'P' },
        { id: 'q', x: 200, y: 0, label: 'Q' },
      ],
    });
    const boxes = {
      p: { x: 0, y: 0, w: 100, h: 40 },
      q: { x: 200, y: 0, w: 100, h: 40 },
    };
    const r = pure(d, resizeSelection, {
      ids: ['p', 'q'],
      boxes,
      to: { x: 0, y: 0, w: 600, h: 80 },
    });
    expect(box(r.doc, 'p')).toEqual({ x: 0, y: 0, w: 200, h: 80 });
    expect(box(r.doc, 'q')).toEqual({ x: 400, y: 0, w: 200, h: 80 });
    // Without a box there is nothing to scale it from.
    expect(
      pure(d, resizeSelection, { ids: ['p'], to: { x: 0, y: 0, w: 9, h: 9 } })
        .ops
    ).toEqual([]);
  });

  it('scales the members of a frame and fits it again, or scales its bounds', () => {
    const fitted = doc({
      nodes: [
        { id: 'a', x: 0, y: 0, w: 100, h: 40, group: 'f' },
        { id: 'b', x: 200, y: 60, w: 100, h: 40, group: 'f' },
      ],
      groups: [{ id: 'f', label: 'F' }],
    });
    expect(resizeParts(fitted, ['f'])).toEqual({
      units: ['f'],
      scaled: ['a', 'b'],
      fitted: ['f'],
    });
    const r = pure(fitted, resizeSelection, {
      ids: ['f'],
      to: { x: 0, y: 0, w: 600, h: 200 },
    });
    expect(box(r.doc, 'b')).toEqual({ x: 400, y: 120, w: 200, h: 80 });
    // Nothing is written on the frame: layout fits it round them.
    expect(r.doc.groups?.[0]).toEqual({ id: 'f', label: 'F' });

    const own = doc({
      ...fitted,
      groups: [{ id: 'f', label: 'F', x: -20, y: -40, w: 340, h: 160 }],
    });
    const s = pure(own, resizeSelection, {
      ids: ['f'],
      to: { x: -20, y: -40, w: 680, h: 320 },
    });
    expect(s.doc.groups?.[0]).toMatchObject({
      x: -20,
      y: -40,
      w: 680,
      h: 320,
    });
    expect(box(s.doc, 'a')).toEqual({ x: 20, y: 40, w: 200, h: 80 });
  });

  it('lets a group that is not drawn stand for its members', () => {
    const d = doc({
      nodes: [
        { id: 'a', x: 0, y: 0, w: 100, h: 40, group: 'g' },
        { id: 'b', x: 200, y: 60, w: 100, h: 40, group: 'g' },
        { id: 'l', x: 0, y: 300, w: 100, h: 40, group: 'g', locked: true },
      ],
      groups: [{ id: 'g', frame: false }],
    });
    expect(resizeParts(d, ['g', 'a'])).toEqual({
      units: ['g'],
      scaled: ['a', 'b'],
      fitted: [],
    });
  });

  it('scales the bends of lines with both ends resized', () => {
    const r = pure(ROW, resizeSelection, {
      ids: ['a', 'b'],
      to: { x: 0, y: 0, w: 600, h: 200 },
    });
    expect(r.doc.edges[0]?.waypoints).toEqual([{ x: 300, y: 40 }]);
  });

  it('keeps the bends of a line with one end resized, as a move does', () => {
    const r = pure(ROW, resizeSelection, {
      ids: ['a', 'b'],
      to: { x: 0, y: 0, w: 330, h: 110 },
    });
    expect(r.doc.edges[1]?.waypoints).toEqual([{ x: 400, y: 80 }]);
    // Grown until b covers the bend, the bend goes with the same step.
    const over = pure(ROW, resizeSelection, {
      ids: ['a', 'b'],
      to: { x: 0, y: 0, w: 450, h: 100 },
    });
    expect(over.doc.edges[1]?.waypoints).toBeUndefined();
  });

  it('counts the bends it takes off in its undo step', () => {
    const store = createDiagramStore({ doc: ROW });
    store.run(resizeSelection, {
      ids: ['a', 'b'],
      to: { x: 0, y: 0, w: 450, h: 100 },
    });
    expect(store.getState().history.undo[0]?.name).toMatchObject({
      command: 'resizeSelection',
      bends: 1,
      lines: 1,
    });
  });

  it('keeps whole units and puts moved edges on the grid', () => {
    const r = pure(ROW, resizeSelection, {
      ids: ['a', 'b'],
      to: { x: 0, y: 0, w: 401, h: 133 },
    });
    for (const n of r.doc.nodes)
      for (const v of [n.x, n.y, n.w, n.h])
        expect(Number.isInteger(v)).toBe(true);
    expect(box(r.doc, 'b').x + box(r.doc, 'b').w).toBe(401);
    const grid = { ...ROW, meta: { editor: { grid: 'dots', gridSize: 20 } } };
    const g = pure(grid, resizeSelection, {
      ids: ['a', 'b'],
      to: { x: 0, y: 0, w: 407, h: 133 },
      grid: true,
    });
    // The right and bottom edges went to 400 and 140; the left and top
    // edges did not move, so they are left where they are.
    expect(box(g.doc, 'b').x + box(g.doc, 'b').w).toBe(400);
    expect(box(g.doc, 'b').y + box(g.doc, 'b').h).toBe(140);
    expect(box(g.doc, 'a')).toMatchObject({ x: 0, y: 0 });
  });

  it('changes nothing run again with the same box', () => {
    const to = { x: 0, y: 0, w: 437, h: 151 };
    const once = pure(ROW, resizeSelection, { ids: ['a', 'b'], to });
    expect(
      pure(once.doc, resizeSelection, { ids: ['a', 'b'], to }).ops
    ).toEqual([]);
    // The same arguments from where a drag started give the same ops.
    const start = {
      ids: ['a', 'b'],
      from: { x: 0, y: 0, w: 300, h: 100 },
      boxes: { a: box(ROW, 'a'), b: box(ROW, 'b') } as never,
      waypoints: { ab: [{ x: 150, y: 20 }] },
      to,
    };
    const first = pure(ROW, resizeSelection, start);
    expect(pure(first.doc, resizeSelection, start).ops).toEqual([]);
    // A box that is the box already changes nothing.
    expect(
      pure(ROW, resizeSelection, {
        ids: ['a', 'b'],
        to: { x: 0, y: 0, w: 300, h: 100 },
      }).ops
    ).toEqual([]);
  });

  it('does nothing in a sequence diagram or with only lines', () => {
    const seq = doc({
      kind: 'sequence',
      nodes: [
        { id: 'p', shape: 'lifeline', x: 0, y: 0, w: 100, h: 40 },
        { id: 'q', shape: 'lifeline', x: 200, y: 0, w: 100, h: 40 },
      ],
    });
    expect(
      pure(seq, resizeSelection, {
        ids: ['p', 'q'],
        to: { x: 0, y: 0, w: 600, h: 80 },
      }).ops
    ).toEqual([]);
    expect(
      pure(ROW, resizeSelection, {
        ids: ['ab'],
        to: { x: 0, y: 0, w: 600, h: 80 },
      }).ops
    ).toEqual([]);
  });

  it('is one undo step on the selection', () => {
    undoable(ROW, resizeSelection, { to: { x: 0, y: 0, w: 600, h: 200 } }, [
      'a',
      'b',
      'ab',
    ]);
  });
});
