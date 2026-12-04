import { describe, expect, it } from 'vitest';

import { LIMITS } from '../model/constants';
import type { DiagramDoc, DiagramNode } from '../model/types';
import { shiftRange } from './messages';
import { doc, ok, refused } from './test-helpers';

/* The consequences an op has beyond the element it names. Every `ok` call
   also checks that the result is valid and that the inverse restores the
   input exactly. */

describe('removing a node', () => {
  const d = doc({
    kind: 'sequence',
    nodes: [
      { id: 'a', shape: 'lifeline' },
      { id: 'b', shape: 'lifeline' },
      { id: 'bar', lifeline: 'a', x: 0, y: 0 },
      { id: 'x', shape: 'lifeline', lifeline: 'a' },
      { id: 'mark', lifeline: 'x' },
      { id: 'c' },
    ],
    edges: [
      { id: 'm1', from: 'a', to: 'b', variant: 'message' },
      { id: 'f1', from: 'c', to: 'b' },
      { id: 'f2', from: 'bar', to: 'c' },
      { id: 'f3', from: 'mark', to: 'b' },
      { id: 'f4', from: 'b', to: 'c' },
    ],
  });

  it('takes its edges and what is pinned to it, transitively', () => {
    const r = ok(d, [{ op: 'remove', id: 'a' }]);
    expect(r.doc.nodes.map(n => n.id)).toEqual(['b', 'c']);
    expect(r.doc.edges.map(e => e.id)).toEqual(['f1', 'f4']);
    expect(r.doc.edges[0]).toBe(d.edges[1]);
  });

  it('leaves alone what is not attached', () => {
    const r = ok(d, [{ op: 'remove', id: 'c' }]);
    expect(r.doc.nodes.map(n => n.id)).toEqual(['a', 'b', 'bar', 'x', 'mark']);
    expect(r.doc.edges.map(e => e.id)).toEqual(['m1', 'f3']);
  });

  it('ends when lifelines are pinned to each other', () => {
    const loop = doc({
      nodes: [
        { id: 'p', shape: 'lifeline', lifeline: 'q' },
        { id: 'q', shape: 'lifeline', lifeline: 'p' },
        { id: 's', shape: 'lifeline', lifeline: 's' },
      ],
    });
    expect(
      ok(loop, [{ op: 'remove', id: 'p' }]).doc.nodes.map(n => n.id)
    ).toEqual(['s']);
    expect(ok(loop, [{ op: 'remove', id: 's' }]).doc.nodes.length).toBe(2);
  });
});

describe('notes pinned to two lifelines', () => {
  const d = doc({
    kind: 'sequence',
    nodes: [
      { id: 'a', shape: 'lifeline' },
      { id: 'b', shape: 'lifeline' },
      { id: 'c', shape: 'lifeline' },
      { id: 'n', shape: 'note', lifeline: 'a', lifelineTo: 'b' },
      { id: 'side', shape: 'note', lifeline: 'c', noteSide: 'left' },
    ],
  });

  it('go with either lifeline', () => {
    expect(ok(d, [{ op: 'remove', id: 'b' }]).doc.nodes.map(n => n.id)).toEqual(
      ['a', 'c', 'side']
    );
    expect(ok(d, [{ op: 'remove', id: 'a' }]).doc.nodes.map(n => n.id)).toEqual(
      ['b', 'c', 'side']
    );
  });

  it('keep the second lifeline from changing shape', () => {
    expect(
      refused(d, [{ op: 'update', id: 'b', set: { shape: 'rect' } }]).code
    ).toBe('lifeline-in-use');
  });

  it('must name lifelines', () => {
    expect(
      refused(d, [{ op: 'update', id: 'n', set: { lifelineTo: 'side' } }])
    ).toMatchObject({ code: 'wrong-reference', path: '[0].set.lifelineTo' });
    expect(
      refused(d, [{ op: 'update', id: 'n', set: { lifelineTo: 'nope' } }]).code
    ).toBe('unknown-reference');
    expect(
      ok(d, [{ op: 'update', id: 'n', set: { lifelineTo: 'c' } }]).doc.nodes[3]
    ).toMatchObject({ lifelineTo: 'c' });
  });

  it('come back when the removal is undone', () => {
    // `ok` checks that the inverse restores the input exactly.
    ok(d, [
      { op: 'remove', id: 'b' },
      { op: 'remove', id: 'c' },
    ]);
  });
});

describe('removing or dissolving a group', () => {
  const d = doc({
    nodes: [
      { id: 'a', group: 'inner' },
      { id: 'b', group: 'outer' },
      { id: 'c' },
    ],
    groups: [
      { id: 'outer' },
      { id: 'inner', group: 'outer', label: 'Inner' },
      { id: 'deep', group: 'inner' },
    ],
    edges: [
      { id: 'e1', from: 'c', to: 'inner' },
      { id: 'e2', from: 'a', to: 'c' },
    ],
  });

  it('moves members and nested groups one level up and drops only edges on the group', () => {
    const r = ok(d, [{ op: 'remove', id: 'inner' }]);
    expect(r.doc.nodes[0]).toEqual({ id: 'a', group: 'outer' });
    expect(r.doc.groups).toEqual([
      { id: 'outer' },
      { id: 'deep', group: 'outer' },
    ]);
    expect(r.doc.edges.map(e => e.id)).toEqual(['e2']);
  });

  it('a top-level group leaves its members in no group', () => {
    const r = ok(d, [{ op: 'ungroup', id: 'outer' }]);
    expect(r.doc.nodes[1]).toEqual({ id: 'b' });
    expect(r.doc.groups?.[0]).toEqual({ id: 'inner', label: 'Inner' });
  });
});

describe('moving', () => {
  const d = doc({
    nodes: [
      { id: 'a', x: 0, y: 0, group: 'outer' },
      { id: 'b', group: 'inner' },
      { id: 'c', x: 50, y: 50, group: 'inner' },
      { id: 'out', x: 500, y: 500 },
      { id: 'life', shape: 'lifeline', x: 0, y: 0 },
      { id: 'bar', lifeline: 'life', x: 5, y: 40 },
    ],
    groups: [
      { id: 'outer', x: -10, y: -10, w: 200, h: 200 },
      { id: 'inner', group: 'outer' },
      { id: 'other', x: 0, y: 0, w: 1, h: 1 },
    ],
    edges: [
      { id: 'in', from: 'a', to: 'c', waypoints: [{ x: 10, y: 10 }] },
      { id: 'cross', from: 'a', to: 'out', waypoints: [{ x: 1, y: 1 }] },
      { id: 'toGroup', from: 'c', to: 'inner', waypoints: [{ x: 2, y: 2 }] },
      { id: 'msg', from: 'life', to: 'life', variant: 'message', y: 100 },
    ],
  });

  it('a group carries its frame, nested groups and placed members', () => {
    const r = ok(d, [{ op: 'move', ids: ['outer'], by: { x: 10, y: 20 } }]);
    const byId = (id: string) =>
      [...r.doc.nodes, ...(r.doc.groups ?? []), ...r.doc.edges].find(
        e => e.id === id
      );
    expect(byId('outer')).toEqual({ id: 'outer', x: 0, y: 10, w: 200, h: 200 });
    expect(byId('inner')).toBe(d.groups?.[1]);
    expect(byId('a')).toMatchObject({ x: 10, y: 20 });
    expect(byId('b')).toBe(d.nodes[1]);
    expect(byId('c')).toMatchObject({ x: 60, y: 70 });
    expect(byId('out')).toBe(d.nodes[3]);
    expect(byId('other')).toBe(d.groups?.[2]);
    // Both ends moved: the edge keeps its shape. One end: left alone.
    expect(byId('in')).toEqual({
      id: 'in',
      from: 'a',
      to: 'c',
      waypoints: [{ x: 20, y: 30 }],
    });
    expect(byId('cross')).toBe(d.edges[1]);
    expect(byId('toGroup')).toMatchObject({ waypoints: [{ x: 12, y: 22 }] });
  });

  it('pinned nodes and messages travel with their lifeline', () => {
    const r = ok(d, [{ op: 'move', ids: ['life'], by: { x: 0, y: 30 } }]);
    expect(r.doc.nodes[5]).toEqual({
      id: 'bar',
      lifeline: 'life',
      x: 5,
      y: 70,
    });
    expect(r.doc.edges[3]).toMatchObject({ y: 130 });
  });

  it('a node listed with its group moves once', () => {
    const r = ok(d, [
      { op: 'move', ids: ['a', 'outer', 'a'], by: { x: 1, y: 1 } },
    ]);
    expect(r.doc.nodes[0]).toMatchObject({ x: 1, y: 1 });
  });
});

/* Message indices. The diagram has messages m0 to m4 (with a flow edge in
   between, which has no index), and nodes holding every kind of index. */

function sequence(nodes: DiagramNode[]): DiagramDoc {
  return doc({
    kind: 'sequence',
    nodes: [
      { id: 'p', shape: 'lifeline' },
      { id: 'q', shape: 'lifeline' },
      ...nodes,
    ],
    edges: [
      { id: 'm0', from: 'p', to: 'q', variant: 'message' },
      { id: 'm1', from: 'q', to: 'p', variant: 'message' },
      { id: 'flow', from: 'p', to: 'q' },
      { id: 'm2', from: 'p', to: 'q', variant: 'message' },
      { id: 'm3', from: 'q', to: 'p', variant: 'message' },
      { id: 'm4', from: 'p', to: 'q', variant: 'message' },
    ],
  });
}

const HOLDERS: DiagramNode[] = [
  {
    id: 'alt',
    shape: 'fragment',
    messageRange: { from: 1, to: 3 },
    branches: [{ at: 2, label: 'else' }],
  },
  { id: 'note', shape: 'note', messageRange: { from: 2, to: 2 } },
  { id: 'late', shape: 'lifeline', createAt: 3, destroyAt: 4 },
];

function holders(d: DiagramDoc): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const n of d.nodes) {
    if (n.id === 'p' || n.id === 'q') continue;
    const { id, messageRange, branches, createAt, destroyAt } = n;
    out[id] = {
      messageRange,
      at: branches?.map(b => b.at),
      createAt,
      destroyAt,
    };
  }
  return JSON.parse(JSON.stringify(out));
}

describe('message indices', () => {
  const d = sequence(HOLDERS);

  it('a new message inside a range widens it, and indices after it follow', () => {
    // A message at index 2 lands after alt's first message: inside.
    const r = ok(d, [
      {
        op: 'connect',
        from: 'p',
        to: 'q',
        at: 3,
        edge: { variant: 'message' },
      },
    ]);
    expect(holders(r.doc)).toEqual({
      alt: { messageRange: { from: 1, to: 4 }, at: [3] },
      note: { messageRange: { from: 3, to: 3 } },
      late: { createAt: 4, destroyAt: 5 },
    });
  });

  it('a new message at a range’s first message lands before it', () => {
    const r = ok(d, [
      { op: 'add', edge: { from: 'p', to: 'q', variant: 'message' }, at: 1 },
    ]);
    expect(holders(r.doc).alt).toEqual({
      messageRange: { from: 2, to: 4 },
      at: [3],
    });
  });

  it('a flow edge has no index and moves nothing', () => {
    const r = ok(d, [{ op: 'connect', from: 'p', to: 'q', at: 0 }]);
    expect(r.doc.nodes).toBe(d.nodes);
  });

  it('removing a message: later indices go down, its own index names the next', () => {
    const r = ok(d, [{ op: 'remove', id: 'm2' }]);
    expect(holders(r.doc)).toEqual({
      alt: { messageRange: { from: 1, to: 2 }, at: [2] },
      note: { messageRange: { from: 2, to: 2 } },
      late: { createAt: 2, destroyAt: 3 },
    });
  });

  it('removing a range’s last message ends it one earlier', () => {
    const r = ok(d, [{ op: 'remove', id: 'm3' }]);
    expect(holders(r.doc).alt).toEqual({
      messageRange: { from: 1, to: 2 },
      at: [2],
    });
  });

  it('removing a lifeline removes its messages, and indices follow each', () => {
    const r = ok(d, [{ op: 'remove', id: 'q' }]);
    expect(r.doc.edges).toEqual([]);
    expect(holders(r.doc)).toEqual({
      alt: { messageRange: { from: 0, to: 0 }, at: [0] },
      note: { messageRange: { from: 0, to: 0 } },
      late: { createAt: 0, destroyAt: 0 },
    });
  });

  it('reordering a message: every index follows its message', () => {
    // m3 moves before m1: order m0 m3 m1 m2 m4.
    const r = ok(d, [{ op: 'reorder', id: 'm3', to: 1 }]);
    expect(r.doc.edges.map(e => e.id)).toEqual([
      'm0',
      'm3',
      'm1',
      'flow',
      'm2',
      'm4',
    ]);
    expect(holders(r.doc)).toEqual({
      alt: { messageRange: { from: 2, to: 3 }, at: [3] },
      note: { messageRange: { from: 3, to: 3 } },
      late: { createAt: 1, destroyAt: 4 },
    });
  });

  it('a message moved between a range’s ends is inside it', () => {
    // m4 moves between m1 and m2: order m0 m1 m4 m2 m3.
    const r = ok(d, [{ op: 'reorder', id: 'm4', to: 3 }]);
    expect(holders(r.doc).alt).toEqual({
      messageRange: { from: 1, to: 4 },
      at: [3],
    });
    expect(holders(r.doc).late).toEqual({ createAt: 4, destroyAt: 2 });
  });

  it('a section’s line stays when its first message moves, either way', () => {
    // m2 starts the else. Moved up before m1 (m0 m2 m1 m3 m4), it leaves
    // the else, which now starts with m3.
    const up = ok(d, [{ op: 'reorder', id: 'm2', to: 1 }]);
    expect(holders(up.doc).alt).toEqual({
      messageRange: { from: 2, to: 3 },
      at: [3],
    });
    // Moved down past m3, the fragment's last (m0 m1 m3 m2 m4), it leaves
    // the fragment, and the else keeps m3 under a line that has not moved.
    const down = ok(d, [{ op: 'reorder', id: 'm2', to: 4 }]);
    expect(down.doc.edges.map(e => e.id)).toEqual([
      'm0',
      'm1',
      'flow',
      'm3',
      'm2',
      'm4',
    ]);
    expect(holders(down.doc).alt).toEqual({
      messageRange: { from: 1, to: 2 },
      at: [2],
    });
  });

  it('a range that covered only the moved message follows it', () => {
    const r = ok(d, [{ op: 'reorder', id: 'm2', to: 5 }]);
    expect(holders(r.doc).note).toEqual({ messageRange: { from: 4, to: 4 } });
  });

  it('reordering past a flow edge does not change message order', () => {
    const r = ok(d, [{ op: 'reorder', id: 'm1', to: 2 }]);
    expect(r.doc.nodes).toBe(d.nodes);
  });

  it('changing a variant adds the edge to the message order or takes it out', () => {
    const r = ok(d, [
      { op: 'update', id: 'flow', set: { variant: 'message' } },
    ]);
    expect(holders(r.doc).late).toEqual({ createAt: 4, destroyAt: 5 });
    const s = ok(d, [{ op: 'update', id: 'm0', unset: ['variant'] }]);
    expect(holders(s.doc).late).toEqual({ createAt: 2, destroyAt: 3 });
  });

  it('an index at the format’s limit stays there', () => {
    const top = sequence([
      { id: 'far', messageRange: { from: 0, to: LIMITS.messageIndex } },
    ]);
    const r = ok(top, [
      {
        op: 'connect',
        from: 'p',
        to: 'q',
        edge: { variant: 'message' },
        at: 0,
      },
    ]);
    expect(r.doc.nodes[2]?.messageRange).toEqual({
      from: 1,
      to: LIMITS.messageIndex,
    });
  });

  it('range rules never end a range before it starts', () => {
    for (let f = 0; f < 6; f++)
      for (let t = f; t < 7; t++)
        for (let k = 0; k < 8; k++) {
          for (const sh of [
            { t: 'insert', k } as const,
            { t: 'remove', k } as const,
            ...[0, 1, 2, 3, 4, 5, 6, 7]
              .filter(j => j !== k)
              .map(j => ({ t: 'move', i: k, j }) as const),
          ]) {
            const [a, b] = shiftRange(sh, f, t);
            expect(a <= b, JSON.stringify({ sh, f, t })).toBe(true);
          }
        }
  });
});

describe('defaults are never written', () => {
  it('a new edge gets no routing, heads or variant it was not given', () => {
    const d = doc({ kind: 'mindmap', nodes: [{ id: 'a' }, { id: 'b' }] });
    const r = ok(d, [{ op: 'connect', from: 'a', to: 'b' }]);
    expect(r.doc.edges[0]).toEqual({ id: 'e1', from: 'a', to: 'b' });
  });

  it('dissolving a group clears membership rather than writing an empty one', () => {
    const d = doc({ nodes: [{ id: 'a', group: 'g' }], groups: [{ id: 'g' }] });
    expect(ok(d, [{ op: 'ungroup', id: 'g' }]).doc.nodes[0]).toEqual({
      id: 'a',
    });
  });
});
