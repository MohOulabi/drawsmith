import { describe, expect, it } from 'vitest';

import type { Rect } from '../geometry/types';
import type { DiagramDoc, Direction, Id } from '../model/types';
import { defaultShapeRegistry } from '../shapes/registry';
import { freshFrames } from './fresh-frames';
import { frameMinWidth, prepare } from './graph';
import { layoutDoc } from './layout-doc';
import type { LayoutNote } from './notes';
import { fitFrames } from './positioned';
import { framesOver, placesProblems, turned } from './test-places';
import { testSizes } from './test-sizes';

const DIRECTIONS: Direction[] = ['TB', 'BT', 'LR', 'RL'];
const CLEAN = {
  narrow: [],
  differed: [],
  grew: [],
  strangers: [],
  nonMembers: [],
};

/** Two nodes joined, one of them in a frame, and a group with nothing in
 *  it, with bounds of its own or none. */
function withEmpty(bounds: boolean): DiagramDoc {
  return {
    version: 1,
    nodes: [{ id: 'a' }, { id: 'b', group: 'g' }],
    edges: [
      { id: 'ab', from: 'a', to: 'b' },
      { id: 'ae', from: 'a', to: 'e' },
    ],
    groups: [
      { id: 'g', label: 'Holds b' },
      {
        id: 'e',
        label: 'Empty',
        ...(bounds ? { x: 900, y: 900, w: 160, h: 100 } : {}),
      },
    ],
  };
}

describe('a group with nothing in it, laid out afresh', () => {
  it.each(DIRECTIONS)(
    'is left out without bounds, and says so, %s',
    async direction => {
      const doc = turned(withEmpty(false), direction);
      const out = await layoutDoc(doc, testSizes(doc), { positions: 'fresh' });
      if (!out.ok) throw new Error(out.reason);
      expect(out.geometry.groups.map(g => g.id)).toEqual(['g']);
      expect(out.notes.map(n => [n.code, n.id])).toEqual([
        ['empty-group', 'e'],
      ]);
      // Nothing to end on, so the edge to it is not drawn either.
      expect(out.geometry.edges.map(e => e.id)).toEqual(['ab']);
      expect(await placesProblems(doc, testSizes(doc))).toEqual(CLEAN);
    }
  );

  it.each(DIRECTIONS)('is drawn at its own bounds, %s', async direction => {
    const doc = turned(withEmpty(true), direction);
    const out = await layoutDoc(doc, testSizes(doc), { positions: 'fresh' });
    if (!out.ok) throw new Error(out.reason);
    expect(out.geometry.groups.find(g => g.id === 'e')).toEqual({
      id: 'e',
      x: 900,
      y: 900,
      w: 160,
      h: 100,
    });
    expect(out.geometry.edges.map(e => e.id)).toEqual(['ab', 'ae']);
    expect(await placesProblems(doc, testSizes(doc))).toEqual(CLEAN);
  });
});

describe('a frame fitted over what it does not hold', () => {
  /* A frame whose title is far wider than its one member, with a node
     beside the member, where a frame fitted round the member covers it.
     ELK keeps room for the title, so this is made by hand. */
  const doc: DiagramDoc = {
    version: 1,
    nodes: [{ id: 'a', group: 'g' }, { id: 'b' }, { id: 'c', group: 'h' }],
    edges: [],
    groups: [
      { id: 'g', label: 'a title far wider than the node it holds' },
      { id: 'h', label: 'Short' },
    ],
  };
  const sizes = testSizes(doc);

  function laid(at: Record<Id, [number, number]>) {
    const notes: LayoutNote[] = [];
    const p = prepare(doc, sizes, defaultShapeRegistry, notes);
    const nodes = new Map<Id, Rect>();
    for (const n of sizes.nodes) {
      const [x, y] = at[n.id] as [number, number];
      nodes.set(n.id, { x, y, w: n.w, h: n.h });
    }
    return { p, nodes, out: freshFrames(doc, p, nodes, notes) };
  }

  it('pushes what it covers clear, and the frames stay put once places are written', () => {
    const { p, nodes, out } = laid({
      a: [0, 40],
      b: [140, 40],
      c: [140, 200],
    });
    expect(out.pushes.length).toBeGreaterThan(0);
    const g = out.boxes.get('g') as Rect;
    const title = sizes.groupTitles.find(t => t.id === 'g');
    expect(g.w).toBeGreaterThanOrEqual(frameMinWidth(title));
    const geometry = {
      nodes: [...nodes].map(([id, b]) => ({ id, ...b })),
      groups: out.groups,
      edges: [],
      bounds: { x: 0, y: 0, w: 0, h: 0 },
    };
    expect(framesOver(doc, geometry)).toEqual({
      strangers: [],
      nonMembers: [],
    });
    // Fitting from the whole-unit places gives the same frames.
    const boxes = new Map<Id, Rect>();
    for (const [id, b] of nodes)
      boxes.set(id, { ...b, x: Math.round(b.x), y: Math.round(b.y) });
    const again = fitFrames(p, boxes, []);
    expect(again).toEqual(out.groups);
  });

  it('pushes nothing when nothing is covered', () => {
    const { out } = laid({ a: [0, 40], b: [600, 40], c: [600, 200] });
    expect(out.pushes).toEqual([]);
  });
});
