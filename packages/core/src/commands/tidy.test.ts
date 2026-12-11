import { describe, expect, it } from 'vitest';

import type { DiagramDoc, DiagramNode } from '../model/types';
import { contextFor } from './model';
import { doc, pure, undoable } from './test-commands';
import { canTidy, tidy, tidySelection } from './tidy';

const at = (d: DiagramDoc, id: string) => {
  const n = d.nodes.find(x => x.id === id) as DiagramNode;
  return [n.x, n.y];
};

/* Three nodes in a crooked row, a fourth below the middle one. */
const ROW: DiagramDoc = doc({
  nodes: [
    { id: 'a', x: 0, y: 0, w: 100, h: 40 },
    { id: 'b', x: 160, y: 6, w: 100, h: 40 },
    { id: 'c', x: 330, y: -3, w: 100, h: 40 },
    { id: 'd', x: 158, y: 120, w: 100, h: 40 },
  ],
  edges: [{ id: 'bd', from: 'b', to: 'd' }],
});

describe('tidy', () => {
  it('levels a crooked row, evens its gaps and lines up a column, as one undo step', () => {
    const { doc: out } = undoable(ROW, tidy, {});
    // The row lines up where most of it is (a's level, the lower of the
    // middle two), the ends keep their places and b, nearly in line with
    // d, lines up with it rather than taking the even gap exactly.
    expect(at(out, 'a')).toEqual([0, 0]);
    expect(at(out, 'b')).toEqual([158, 0]);
    expect(at(out, 'c')).toEqual([330, 0]);
    expect(at(out, 'd')).toEqual([158, 120]);
  });

  it('evens nearly equal gaps between the outer two', () => {
    const three = doc({
      nodes: ROW.nodes.filter(n => n.id !== 'd'),
    });
    const out = pure(three, tidy, {}).doc;
    expect(at(out, 'b')).toEqual([165, 0]);
  });

  it('changes nothing in a diagram that is already tidy', () => {
    const once = pure(ROW, tidy, {}).doc;
    expect(pure(once, tidy, {}).ops).toEqual([]);
  });

  it('keeps a locked node where it is and lines its row up on it', () => {
    const locked: DiagramDoc = {
      ...ROW,
      nodes: ROW.nodes.map(n => (n.id === 'c' ? { ...n, locked: true } : n)),
    };
    const out = pure(locked, tidy, {}).doc;
    expect(at(out, 'c')).toEqual([330, -3]);
    expect(at(out, 'a')?.[1]).toBe(-3);
    expect(at(out, 'b')?.[1]).toBe(-3);
  });

  it('parts nodes dropped on one another along the shorter way', () => {
    const piled = doc({
      nodes: [
        { id: 'a', x: 0, y: 0, w: 100, h: 40 },
        { id: 'b', x: 70, y: 2, w: 100, h: 40 },
      ],
    });
    const out = pure(piled, tidy, {}).doc;
    const [ax, ay] = at(out, 'a') as [number, number];
    const [bx, by] = at(out, 'b') as [number, number];
    // Apart along x, a still left of b, and level once parted.
    expect(bx - (ax + 100)).toBeGreaterThanOrEqual(8);
    expect(ay).toBe(by);
  });

  it('keeps a node dragged out of its frame outside it, and fits the frame', () => {
    const framed = doc({
      nodes: [
        { id: 'a', x: 20, y: 50, w: 100, h: 40, group: 'g' },
        { id: 'b', x: 140, y: 52, w: 100, h: 40, group: 'g' },
        { id: 'out', x: 250, y: 60, w: 100, h: 40 },
      ],
      groups: [{ id: 'g', label: 'G', x: 0, y: 0, w: 260, h: 110 }],
    });
    const out = pure(framed, tidy, {
      titles: { g: { w: 20, h: 17 } },
    }).doc;
    const g = out.groups?.[0];
    const [ox] = at(out, 'out') as [number, number];
    // Still not a member, and no longer on the frame.
    expect(out.nodes.find(n => n.id === 'out')?.group).toBeUndefined();
    expect(ox).toBeGreaterThanOrEqual((g?.x ?? 0) + (g?.w ?? 0));
    expect(at(out, 'a')?.[1]).toBe(at(out, 'b')?.[1]);
  });

  it("fits a frame with the theme's padding where its group gives none", () => {
    const framed = doc({
      nodes: [
        { id: 'a', x: 20, y: 50, w: 100, h: 40, group: 'g' },
        { id: 'b', x: 140, y: 52, w: 100, h: 40, group: 'g' },
        { id: 'out', x: 250, y: 60, w: 100, h: 40 },
      ],
      groups: [{ id: 'g', label: 'G', x: 0, y: 0, w: 260, h: 110 }],
    });
    const out = pure(framed, tidy, {
      titles: { g: { w: 20, h: 17 } },
      framePadding: 40,
    }).doc;
    const g = out.groups?.[0] as { x: number; y: number; w: number };
    const [ax] = at(out, 'a') as [number, number];
    const [bx] = at(out, 'b') as [number, number];
    const [ox] = at(out, 'out') as [number, number];
    expect(ax - g.x).toBe(40);
    expect(g.x + g.w - (bx + 100)).toBe(40);
    expect(ox).toBeGreaterThanOrEqual(g.x + g.w);
  });

  it('carries the bends of an edge whose ends moved together and keeps the others in place', () => {
    // e lies over the right of frame g: they part sideways, the frame
    // (carrying three) moving a quarter of the way and e the rest.
    const bent = doc({
      nodes: [
        { id: 'a', x: 0, y: 0, w: 100, h: 40, group: 'g' },
        { id: 'b', x: 0, y: 100, w: 100, h: 40, group: 'g' },
        { id: 'e', x: 76, y: 20, w: 100, h: 40 },
      ],
      edges: [
        { id: 'ab', from: 'a', to: 'b', waypoints: [{ x: -40, y: 70 }] },
        { id: 'be', from: 'b', to: 'e', waypoints: [{ x: 150, y: 120 }] },
      ],
      groups: [{ id: 'g', label: 'G' }],
    });
    const boxes = {
      a: { x: 0, y: 0, w: 100, h: 40 },
      b: { x: 0, y: 100, w: 100, h: 40 },
      e: { x: 76, y: 20, w: 100, h: 40 },
      g: { x: -16, y: -47, w: 132, h: 203 },
    };
    const r = undoable(bent, tidy, {
      boxes,
      titles: { g: { w: 10, h: 17 } },
    });
    const [ax, ay] = at(r.doc, 'a') as [number, number];
    const [ex] = at(r.doc, 'e') as [number, number];
    expect(ax).toBe(-12);
    expect(ex).toBe(112);
    expect(at(r.doc, 'b')).toEqual([ax, ay + 100]);
    const edge = (id: string) => r.doc.edges.find(e => e.id === id);
    expect(edge('ab')?.waypoints).toEqual([{ x: -52, y: 70 }]);
    // b and e moved apart: the bend at (150, 120) still lies ahead of both,
    // so it is kept where it was.
    expect(edge('be')?.waypoints).toEqual([{ x: 150, y: 120 }]);
  });

  it('puts what moves on the grid when the grid is on', () => {
    const gridded = {
      ...ROW,
      meta: { editor: { grid: 'dots', gridSize: 20 } },
    };
    const out = pure(gridded, tidy, {}).doc;
    for (const n of out.nodes) {
      expect((n.x ?? 0) % 20).toBe(0);
      expect((n.y ?? 0) % 20).toBe(0);
    }
  });

  it('places nodes laid out by layout from their drawn boxes', () => {
    const loose = doc({
      nodes: [{ id: 'a' }, { id: 'b' }],
    });
    const boxes = {
      a: { x: 0, y: 0, w: 100, h: 40 },
      b: { x: 50, y: 10, w: 100, h: 40 },
    };
    const out = pure(loose, tidy, { boxes }).doc;
    expect(out.nodes.every(n => n.x !== undefined && n.y !== undefined)).toBe(
      true
    );
    // Without the boxes nothing is known of where they are.
    expect(pure(loose, tidy, {}).ops).toEqual([]);
  });

  it('does nothing to sequence diagrams and mind maps', () => {
    const seq = doc({ kind: 'sequence', nodes: ROW.nodes });
    const map = doc({ kind: 'mindmap', nodes: ROW.nodes });
    expect(pure(seq, tidy, {}).ops).toEqual([]);
    expect(pure(map, tidy, {}).ops).toEqual([]);
    expect(canTidy(contextFor(seq), true)).toBe(false);
  });
});

describe('tidySelection', () => {
  it('straightens only the selection and keeps it off what is not selected', () => {
    const r = undoable(ROW, tidySelection, {}, ['a', 'b']);
    expect(at(r.doc, 'c')).toEqual([330, -3]);
    expect(at(r.doc, 'd')).toEqual([158, 120]);
    expect(at(r.doc, 'a')?.[1]).toBe(at(r.doc, 'b')?.[1]);
  });

  it('keeps the members of a frame that is not selected inside it', () => {
    const framed = doc({
      nodes: [
        { id: 'a', x: 20, y: 50, w: 100, h: 40, group: 'g' },
        { id: 'b', x: 60, y: 60, w: 100, h: 40, group: 'g' },
        { id: 'n', x: 300, y: 0, w: 100, h: 40 },
      ],
      groups: [{ id: 'g', label: 'G', x: 0, y: 0, w: 200, h: 200 }],
    });
    const out = pure(framed, tidySelection, {}, { selection: ['a', 'b'] }).doc;
    expect(out.groups?.[0]).toMatchObject({ x: 0, y: 0, w: 200, h: 200 });
    for (const id of ['a', 'b']) {
      const [x, y] = at(out, id) as [number, number];
      expect(x).toBeGreaterThanOrEqual(16);
      expect(x + 100).toBeLessThanOrEqual(184);
      expect(y + 40).toBeLessThanOrEqual(184);
    }
  });

  it('needs two nodes free to move', () => {
    expect(canTidy(contextFor(ROW, { selection: ['a'] }), false)).toBe(false);
    expect(pure(ROW, tidySelection, {}, { selection: ['a'] }).ops).toEqual([]);
    expect(canTidy(contextFor(ROW, { selection: ['a', 'b'] }), false)).toBe(
      true
    );
  });
});
