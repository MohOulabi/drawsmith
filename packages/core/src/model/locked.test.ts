import { describe, expect, it } from 'vitest';

import { fastest } from '../schema/test-timing';
import { lockedBy } from './locked';
import type { DiagramDoc } from './types';

/* A locked frame holding a node and a frame that holds another; a free
   frame beside it; a locked mind map region and its branch; a line
   between two members of the locked frame. */
const DOC: DiagramDoc = {
  version: 1,
  groups: [
    { id: 'plan', label: 'Plan', locked: true },
    { id: 'inner', label: 'Inner', group: 'plan' },
    { id: 'open', label: 'Open' },
    { id: 'map', layout: { name: 'radial' }, frame: false, locked: true },
    { id: 'board', group: 'open', layout: { name: 'stack' } },
  ],
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0, group: 'plan' },
    { id: 'b', label: 'B', x: 0, y: 100, group: 'inner' },
    { id: 'c', label: 'C', x: 0, y: 200, group: 'inner', locked: true },
    { id: 'd', label: 'D', x: 400, y: 0, group: 'open' },
    { id: 'e', label: 'E', x: 400, y: 100, locked: true },
    { id: 'f', label: 'F', group: 'board' },
    { id: 'root', label: 'Root', group: 'map' },
    { id: 'leaf', label: 'Leaf', group: 'map' },
  ],
  edges: [
    { id: 'ab', from: 'a', to: 'b' },
    { id: 'de', from: 'd', to: 'e' },
    { id: 'own', from: 'd', to: 'f', locked: true },
    { id: 'branch', from: 'root', to: 'leaf' },
  ],
};

describe('lockedBy', () => {
  it('names the element itself when it says so', () => {
    expect(lockedBy(DOC, 'e')).toBe('e');
    expect(lockedBy(DOC, 'plan')).toBe('plan');
    expect(lockedBy(DOC, 'own')).toBe('own');
  });

  it('reaches every depth of a locked group, naming the nearest lock', () => {
    expect(lockedBy(DOC, 'a')).toBe('plan');
    expect(lockedBy(DOC, 'inner')).toBe('plan');
    expect(lockedBy(DOC, 'b')).toBe('plan');
    // Its own lock comes first.
    expect(lockedBy(DOC, 'c')).toBe('c');
  });

  it('leaves alone what no lock holds', () => {
    for (const id of ['open', 'board', 'd', 'f', 'nothing'])
      expect(lockedBy(DOC, id)).toBeUndefined();
  });

  it('locks a line only by its own field or by the region that draws it', () => {
    // Between two members of a locked frame, as between two locked nodes.
    expect(lockedBy(DOC, 'ab')).toBeUndefined();
    expect(lockedBy(DOC, 'de')).toBeUndefined();
    // A mind map's branch goes with its region.
    expect(lockedBy(DOC, 'branch')).toBe('map');
    expect(lockedBy(DOC, 'root')).toBe('map');
  });

  it('follows a region locked through a group round it', () => {
    const doc: DiagramDoc = {
      ...DOC,
      groups: [
        { id: 'outer', locked: true },
        { id: 'map', group: 'outer', layout: { name: 'radial' } },
      ],
      nodes: [
        { id: 'root', label: 'Root', group: 'map' },
        { id: 'leaf', label: 'Leaf', group: 'map' },
      ],
      edges: [{ id: 'branch', from: 'root', to: 'leaf' }],
    };
    expect(lockedBy(doc, 'branch')).toBe('outer');
    expect(lockedBy(doc, 'leaf')).toBe('outer');
  });

  it('leaves the members locked only by their own lock once the group is unlocked', () => {
    const open: DiagramDoc = {
      ...DOC,
      groups: (DOC.groups ?? []).map(g =>
        g.id === 'plan' ? { id: 'plan', label: 'Plan' } : g
      ),
    };
    expect(lockedBy(open, 'a')).toBeUndefined();
    expect(lockedBy(open, 'b')).toBeUndefined();
    expect(lockedBy(open, 'c')).toBe('c');
  });

  it('ends on a loop of groups, which a valid document cannot have', () => {
    const doc: DiagramDoc = {
      version: 1,
      groups: [
        { id: 'x', group: 'y' },
        { id: 'y', group: 'x', locked: true },
      ],
      nodes: [{ id: 'n', group: 'x' }],
      edges: [],
    };
    expect(lockedBy(doc, 'n')).toBe('y');
    expect(lockedBy(doc, 'x')).toBe('y');
  });

  it('reads a document once, so a large drag asks in no time', () => {
    const nodes = Array.from({ length: 2000 }, (_, i) => ({
      id: `n${i}`,
      x: i,
      y: 0,
      group: `g${i % 20}`,
    }));
    const groups = Array.from({ length: 20 }, (_, i) => ({
      id: `g${i}`,
      ...(i % 2 === 0 ? { locked: true } : {}),
    }));
    const doc: DiagramDoc = { version: 1, nodes, groups, edges: [] };
    expect(lockedBy(doc, 'n0')).toBe('g0');
    // Each frame of a drag is a new document: read afresh, then asked
    // once for every node.
    const once = (d: DiagramDoc) => {
      let held = 0;
      for (const n of d.nodes) if (lockedBy(d, n.id) !== undefined) held++;
      return held;
    };
    expect(once({ ...doc })).toBe(1000);
    expect(fastest(() => once({ ...doc }))).toBeLessThan(4);
  });
});
