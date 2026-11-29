import { describe, expect, it } from 'vitest';
import { membersOf, regionOf, regionsOf } from './region';
import { stackOf } from './stack';
import type { DiagramDoc } from './types';

/* A canvas with a mind map region holding a plain group and a sequence
   region, beside free nodes. */
const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'free' },
    { id: 'root', group: 'map' },
    { id: 'topic', group: 'map' },
    { id: 'framed', group: 'box' },
    { id: 'behind', group: 'map', backdrop: true },
    { id: 'a', shape: 'lifeline', group: 'talk' },
    { id: 'b', shape: 'lifeline', group: 'talk' },
    { id: 'shade', group: 'talk', backdrop: true },
  ],
  edges: [
    { id: 'e1', from: 'root', to: 'topic' },
    { id: 'e2', from: 'topic', to: 'framed' },
    { id: 'e3', from: 'free', to: 'root' },
    { id: 'm1', from: 'a', to: 'b', variant: 'message' },
    { id: 'e4', from: 'root', to: 'a' },
    { id: 'e5', from: 'topic', to: 'map' },
    { id: 'e6', from: 'framed', to: 'box' },
    { id: 'e7', from: 'a', to: 'gone' },
  ],
  groups: [
    { id: 'map', frame: false, layout: { name: 'radial' } },
    { id: 'box', group: 'map', label: 'Box' },
    { id: 'talk', group: 'box', layout: { name: 'sequence' } },
  ],
};

describe('regionsOf', () => {
  const plan = regionsOf(DOC);
  const ids = (list: readonly { id: string }[]) => list.map(x => x.id);

  it('reads each region with its members, children and lines', () => {
    expect(plan.regions.map(r => r.group?.id)).toEqual(['map', 'talk']);
    const map = plan.byId.get('map');
    const talk = plan.byId.get('talk');
    expect(map?.rule).toBe('radial');
    expect(map && ids(map.nodes)).toEqual(['root', 'topic', 'framed']);
    expect(map && ids(map.groups)).toEqual(['box']);
    expect(map?.children).toEqual([talk]);
    expect(map && ids(map.lines)).toEqual(['e1', 'e2', 'e4', 'e6']);
    expect(talk?.parent).toBe(map);
    expect(talk?.depth).toBe(2);
    expect(talk && ids(talk.nodes)).toEqual(['a', 'b', 'shade']);
    expect(talk && ids(talk.lines)).toEqual(['m1', 'e7']);
  });

  it('gives the canvas what no region holds', () => {
    expect(ids(plan.root.nodes)).toEqual(['free', 'behind']);
    expect(plan.root.children.map(r => r.group?.id)).toEqual(['map']);
    expect(ids(plan.root.lines)).toEqual(['e3', 'e5']);
    expect(plan.root.group).toBeUndefined();
  });

  it('lists regions innermost first', () => {
    expect(plan.inward.map(r => r.group?.id)).toEqual(['talk', 'map']);
  });

  it('is read once per document object', () => {
    expect(regionsOf(DOC)).toBe(plan);
  });

  it('marks a region in a collapsed group, or collapsed, as folded', () => {
    const shut: DiagramDoc = {
      ...DOC,
      groups: [
        { id: 'map', frame: false, layout: { name: 'radial' } },
        { id: 'box', group: 'map', collapsed: true },
        { id: 'talk', group: 'box', layout: { name: 'sequence' } },
      ],
    };
    const p = regionsOf(shut);
    expect(p.byId.get('map')?.folded).toBe(false);
    expect(p.byId.get('talk')?.folded).toBe(true);
    const whole = regionsOf({
      ...DOC,
      groups: [{ id: 'map', collapsed: true, layout: { name: 'radial' } }],
    });
    expect(whole.byId.get('map')?.folded).toBe(true);
  });

  it('counts a group with a stack as a region whose rule is the stack', () => {
    const board: DiagramDoc = {
      version: 1,
      nodes: [{ id: 'card', group: 'inner' }],
      edges: [],
      groups: [
        { id: 'col', layout: { name: 'stack' } },
        { id: 'inner', group: 'col' },
      ],
    };
    const p = regionsOf(board);
    expect(p.byId.get('col')?.rule).toBe('stack');
    expect(regionOf(board, 'card')?.id).toBe('col');
    // Direct membership is still the stack's own answer.
    expect(stackOf(board, 'card')).toBeUndefined();
    expect(stackOf(board, 'inner')?.id).toBe('col');
  });

  it('reads a document with no rule as the canvas alone', () => {
    const plain: DiagramDoc = {
      version: 1,
      nodes: [{ id: 'a', group: 'g' }],
      edges: [{ id: 'e', from: 'a', to: 'a' }],
      groups: [{ id: 'g' }],
    };
    const p = regionsOf(plain);
    expect(p.regions).toEqual([]);
    expect(p.root.nodes).toBe(plain.nodes);
    expect(p.root.lines).toBe(plain.edges);
    expect(regionOf(plain, 'a')).toBeUndefined();
  });

  it('cuts a loop of regions where it closes', () => {
    const loop: DiagramDoc = {
      version: 1,
      nodes: [{ id: 'n', group: 'x' }],
      edges: [],
      groups: [
        { id: 'x', group: 'y', layout: { name: 'radial' } },
        { id: 'y', group: 'x', layout: { name: 'radial' } },
      ],
    };
    const p = regionsOf(loop);
    expect(p.regions).toHaveLength(2);
    expect(regionOf(loop, 'n')?.id).toBe('x');
    expect(p.inward).toHaveLength(2);
  });
});

describe('regionOf', () => {
  it('names the nearest group with a rule round an element', () => {
    expect(regionOf(DOC, 'root')?.id).toBe('map');
    expect(regionOf(DOC, 'framed')?.id).toBe('map');
    expect(regionOf(DOC, 'box')?.id).toBe('map');
    expect(regionOf(DOC, 'a')?.id).toBe('talk');
  });

  it("answers the region round a region's own group", () => {
    expect(regionOf(DOC, 'talk')?.id).toBe('map');
    expect(regionOf(DOC, 'map')).toBeUndefined();
  });

  it('answers the owner for a line', () => {
    expect(regionOf(DOC, 'e1')?.id).toBe('map');
    expect(regionOf(DOC, 'e4')?.id).toBe('map');
    expect(regionOf(DOC, 'm1')?.id).toBe('talk');
    expect(regionOf(DOC, 'e3')).toBeUndefined();
  });

  it('keeps a backdrop out of a region that seats, but not a sequence', () => {
    expect(regionOf(DOC, 'behind')).toBeUndefined();
    expect(regionOf(DOC, 'shade')?.id).toBe('talk');
  });

  it('is undefined on the canvas and for an id that names nothing', () => {
    expect(regionOf(DOC, 'free')).toBeUndefined();
    expect(regionOf(DOC, 'nothing')).toBeUndefined();
  });
});

describe('membersOf', () => {
  const doc: DiagramDoc = {
    version: 1,
    kind: 'free',
    nodes: [
      { id: 'free', x: 0, y: 0 },
      { id: 'root', label: 'Root', group: 'map' },
      { id: 'leaf', label: 'Leaf', group: 'map' },
    ],
    edges: [{ id: 'b', from: 'root', to: 'leaf' }],
    groups: [{ id: 'map', frame: false, layout: { name: 'radial' } }],
  };

  it('answers a document a move made from by the plan already read', () => {
    const plan = regionsOf(doc);
    const moved: DiagramDoc = {
      ...doc,
      nodes: doc.nodes.map(n => (n.id === 'free' ? { ...n, x: 40 } : n)),
    };
    expect(membersOf(moved)).toBe(plan);
    expect(regionOf(moved, 'leaf')?.id).toBe('map');
    // The whole plan of the moved document is still its own.
    expect(regionsOf(moved)).not.toBe(plan);
    expect(regionsOf(moved).root.nodes[0]).toBe(moved.nodes[0]);
  });

  it('reads a document whose members changed afresh', () => {
    regionsOf(doc);
    const regrouped: DiagramDoc = {
      ...doc,
      nodes: doc.nodes.map(n => (n.id === 'free' ? { ...n, group: 'map' } : n)),
    };
    expect(regionOf(regrouped, 'free')?.id).toBe('map');
    const relined: DiagramDoc = {
      ...doc,
      edges: [...doc.edges, { id: 'c', from: 'free', to: 'leaf' }],
    };
    expect(membersOf(relined).root.lines.map(e => e.id)).toEqual(['c']);
  });
});
