import { describe, expect, it } from 'vitest';

import type { DiagramDoc } from '../model/types';
import { applyOps } from './apply';
import { doc, ok, refused } from './test-helpers';

const BASE = doc({
  nodes: [
    { id: 'api', label: 'API', x: 0, y: 0 },
    { id: 'worker', label: 'Worker' },
    { id: 'db', label: 'DB', shape: 'cylinder', group: 'backend' },
  ],
  groups: [{ id: 'backend', label: 'Backend' }],
  edges: [
    { id: 'e1', from: 'api', to: 'worker', fromPort: 'right', toPort: 'left' },
  ],
});

describe('the batch', () => {
  it('an empty batch returns the document itself', () => {
    const r = applyOps(BASE, []);
    expect(r.ok && r.doc).toBe(BASE);
    expect(r.ok && r.inverse).toEqual([]);
  });

  it('is atomic: a refused op leaves the document untouched', () => {
    const r = applyOps(BASE, [
      { op: 'add', node: { id: 'x' } },
      { op: 'remove', id: 'ghost' },
    ]);
    expect(r.ok).toBe(false);
    expect(r.doc).toBe(BASE);
    if (!r.ok)
      expect(r.issue).toMatchObject({ path: '[1].id', code: 'not-found' });
  });

  it('later ops see what earlier ones did', () => {
    const r = ok(BASE, [
      { op: 'add', node: { id: 'q', label: 'Queue' } },
      { op: 'connect', from: 'api', to: 'q' },
      { op: 'update', id: 'q', set: { label: 'Jobs' } },
    ]);
    expect(r.doc.nodes[3]).toEqual({ id: 'q', label: 'Jobs' });
  });

  it('refuses what is not a list of ops', () => {
    expect(refused(BASE, 'add' as unknown as unknown[])).toMatchObject({
      path: '',
      code: 'invalid-op',
    });
    expect(refused(BASE, [null])).toMatchObject({
      path: '[0]',
      code: 'invalid-op',
    });
    expect(refused(BASE, [{ op: 'delete', id: 'api' }])).toMatchObject({
      path: '[0].op',
      code: 'invalid-op',
    });
    expect(refused(BASE, [{ op: 'toString' }])).toMatchObject({
      code: 'invalid-op',
    });
    expect(
      refused(BASE, [{ op: 'remove', id: 'api', why: 'x' }])
    ).toMatchObject({ path: '[0].why', code: 'invalid-op' });
    expect(refused(BASE, [{ op: 'remove', id: '' }])).toMatchObject({
      path: '[0].id',
      code: 'invalid-op',
    });
  });

  it('never throws, even on hostile input', () => {
    const hostile = {
      op: 'add',
      get node() {
        throw new Error('boom');
      },
    };
    const r = applyOps(BASE, [hostile]);
    expect(r.ok).toBe(false);
  });

  it('reads a number id as text, with a note', () => {
    const d = doc({ nodes: [{ id: '7' }] });
    const r = ok(d, [{ op: 'update', id: 7, set: { label: 'x' } }]);
    expect(r.notes).toMatchObject([{ path: '[0].id', code: 'converted' }]);
  });
});

describe('add', () => {
  it('adds a node at the end, keeping every other element', () => {
    const r = ok(BASE, [
      { op: 'add', node: { id: 'q', label: 'Queue', shape: 'queue' } },
    ]);
    expect(r.doc.nodes.map(n => n.id)).toEqual(['api', 'worker', 'db', 'q']);
    expect(r.doc.nodes[0]).toBe(BASE.nodes[0]);
    expect(r.doc.edges).toBe(BASE.edges);
    expect(r.created).toEqual([{ op: 0, id: 'q' }]);
    expect(r.inverse).toEqual([{ op: 'remove', id: 'q' }]);
  });

  it('adds at an index', () => {
    const r = ok(BASE, [{ op: 'add', node: { id: 'q' }, at: 1 }]);
    expect(r.doc.nodes.map(n => n.id)).toEqual(['api', 'q', 'worker', 'db']);
  });

  it('adds a group, and an edge to it', () => {
    const r = ok(BASE, [
      { op: 'add', group: { id: 'ops', label: 'Ops', group: 'backend' } },
      { op: 'add', edge: { from: 'api', to: 'ops' } },
    ]);
    expect(r.doc.groups?.[1]).toEqual({
      id: 'ops',
      label: 'Ops',
      group: 'backend',
    });
    expect(r.doc.edges[1]).toEqual({ id: 'e2', from: 'api', to: 'ops' });
  });

  it('gives a document without groups its list, and takes it away again', () => {
    const d = doc({ nodes: [{ id: 'a' }] });
    const r = ok(d, [{ op: 'add', group: { id: 'g' } }]);
    expect(r.doc.groups).toEqual([{ id: 'g' }]);
    expect(Object.keys(r.doc)).toEqual(['version', 'nodes', 'edges', 'groups']);
  });

  it('mints ids by kind, skipping any in use or named by the batch', () => {
    const d = doc({ nodes: [{ id: 'n1' }, { id: 'n3' }] });
    const r = ok(d, [
      { op: 'add', node: {} },
      { op: 'add', node: { label: 'b' } },
      { op: 'add', node: { id: 'n4' } },
      { op: 'add', node: {} },
      { op: 'add', group: {} },
    ]);
    expect(r.created).toEqual([
      { op: 0, id: 'n2' },
      { op: 1, id: 'n5' },
      { op: 2, id: 'n4' },
      { op: 3, id: 'n6' },
      { op: 4, id: 'g1' },
    ]);
    expect(r.doc.nodes[3]).toEqual({ id: 'n5', label: 'b' });
    expect(r.notes.map(n => [n.path, n.code])).toEqual([
      ['[0].node.id', 'minted-id'],
      ['[1].node.id', 'minted-id'],
      ['[3].node.id', 'minted-id'],
      ['[4].group.id', 'minted-id'],
    ]);
  });

  it('reads content the way coerceDoc does, and notes the repairs', () => {
    const r = ok(BASE, [
      {
        op: 'add',
        node: {
          id: 'q',
          text: 'Queue',
          color: 'teal',
          w: '120',
          shape: 'blob',
          shadow: true,
        },
      },
    ]);
    expect(r.doc.nodes[3]).toEqual({
      id: 'q',
      label: 'Queue',
      w: 120,
      style: { color: 'teal' },
      meta: { $drawsmith: { shape: 'blob', shadow: true } },
    });
    expect(r.notes.map(n => n.code)).toEqual([
      'converted',
      'converted',
      'converted',
      'kept-unknown-value',
      'kept-unknown-field',
    ]);
    expect(r.notes[0]?.path).toBe('[0].node.text');
  });

  it('keeps meta, the reserved key included, as given', () => {
    const meta = { acme: { a: [1, null] }, $drawsmith: { shape: 'blob' } };
    const r = ok(BASE, [{ op: 'add', node: { id: 'q', meta } }]);
    expect(r.doc.nodes[3]?.meta).toEqual(meta);
  });

  it('refusals', () => {
    expect(refused(BASE, [{ op: 'add' }])).toMatchObject({
      path: '[0]',
      code: 'invalid-op',
    });
    expect(refused(BASE, [{ op: 'add', node: {}, edge: {} }])).toMatchObject({
      code: 'invalid-op',
    });
    expect(refused(BASE, [{ op: 'add', node: 'x' }])).toMatchObject({
      path: '[0].node',
      code: 'invalid-op',
    });
    expect(refused(BASE, [{ op: 'add', node: { id: 'e1' } }])).toMatchObject({
      path: '[0].node.id',
      code: 'duplicate-id',
    });
    expect(
      refused(BASE, [{ op: 'add', node: { id: 'x'.repeat(257) } }])
    ).toMatchObject({ code: 'invalid-id' });
    expect(refused(BASE, [{ op: 'add', node: { x: 1 } }])).toMatchObject({
      path: '[0].node.y',
      code: 'incomplete-position',
    });
    expect(
      refused(BASE, [{ op: 'add', node: { group: 'ghost' } }])
    ).toMatchObject({ path: '[0].node.group', code: 'unknown-reference' });
    expect(
      refused(BASE, [{ op: 'add', node: { group: 'api' } }])
    ).toMatchObject({ code: 'wrong-reference' });
    expect(
      refused(BASE, [{ op: 'add', node: { lifeline: 'api' } }])
    ).toMatchObject({ path: '[0].node.lifeline', code: 'wrong-reference' });
    expect(refused(BASE, [{ op: 'add', group: { w: 3 } }])).toMatchObject({
      path: '[0].group.x',
      code: 'incomplete-bounds',
    });
    expect(
      refused(BASE, [{ op: 'add', group: { id: 'z', group: 'z' } }])
    ).toMatchObject({ code: 'group-cycle' });
    expect(refused(BASE, [{ op: 'add', edge: { from: 'api' } }])).toMatchObject(
      { path: '[0].edge.to', code: 'required' }
    );
    expect(
      refused(BASE, [{ op: 'add', edge: { from: 'api', to: 'e1' } }])
    ).toMatchObject({ path: '[0].edge.to', code: 'wrong-reference' });
    expect(refused(BASE, [{ op: 'add', node: {}, at: 4 }])).toMatchObject({
      path: '[0].at',
      code: 'out-of-range',
    });
    expect(refused(BASE, [{ op: 'add', node: {}, at: 1.5 }])).toMatchObject({
      path: '[0].at',
      code: 'invalid-op',
    });
  });
});

describe('connect', () => {
  it('adds an edge, minting its id, with its other fields after the ends', () => {
    const r = ok(BASE, [
      {
        op: 'connect',
        from: 'worker',
        to: 'db',
        edge: { label: 'writes', toHead: 'open' },
      },
    ]);
    expect(r.doc.edges[1]).toEqual({
      id: 'e2',
      from: 'worker',
      to: 'db',
      label: 'writes',
      toHead: 'open',
    });
    expect(r.created).toEqual([{ op: 0, id: 'e2' }]);
  });

  it('keeps a given id first', () => {
    const r = ok(BASE, [
      {
        op: 'connect',
        from: 'worker',
        to: 'db',
        edge: { label: 'w', id: 'w' },
      },
    ]);
    expect(Object.keys(r.doc.edges[1] as object)).toEqual([
      'id',
      'from',
      'to',
      'label',
    ]);
  });

  it('may end on a group, and at itself', () => {
    const r = ok(BASE, [
      { op: 'connect', from: 'api', to: 'backend' },
      { op: 'connect', from: 'api', to: 'api' },
    ]);
    expect(r.doc.edges.length).toBe(3);
  });

  it('refusals', () => {
    expect(refused(BASE, [{ op: 'connect', from: 'api' }])).toMatchObject({
      path: '[0].to',
      code: 'invalid-op',
    });
    expect(
      refused(BASE, [{ op: 'connect', from: 'api', to: 'ghost' }])
    ).toMatchObject({ path: '[0].to', code: 'unknown-reference' });
    expect(
      refused(BASE, [
        { op: 'connect', from: 'api', to: 'db', edge: { to: 'x' } },
      ])
    ).toMatchObject({ path: '[0].edge', code: 'invalid-op' });
    expect(
      refused(BASE, [
        { op: 'connect', from: 'api', to: 'db', edge: { id: 'api' } },
      ])
    ).toMatchObject({ code: 'duplicate-id' });
  });
});

describe('update', () => {
  it('changes only the fields it names, in place', () => {
    const r = ok(BASE, [
      { op: 'update', id: 'api', set: { label: 'Gateway', w: 140 } },
    ]);
    expect(r.doc.nodes[0]).toEqual({
      id: 'api',
      label: 'Gateway',
      x: 0,
      y: 0,
      w: 140,
    });
    expect(r.doc.nodes[1]).toBe(BASE.nodes[1]);
    expect(r.inverse).toEqual([{ op: 'replace', node: BASE.nodes[0] }]);
  });

  it('merges style and meta one level, and clears with null or unset', () => {
    const d = doc({
      nodes: [
        {
          id: 'a',
          style: { color: 'teal', fill: '#fff' },
          meta: { acme: 1, $drawsmith: { k: 1 } },
        },
      ],
    });
    const r = ok(d, [
      {
        op: 'update',
        id: 'a',
        set: { style: { color: 'rose', fill: null }, meta: { other: 2 } },
        unset: ['meta.acme'],
      },
    ]);
    expect(r.doc.nodes[0]).toEqual({
      id: 'a',
      style: { color: 'rose' },
      meta: { $drawsmith: { k: 1 }, other: 2 },
    });
    const cleared = ok(d, [
      { op: 'update', id: 'a', unset: ['style.color', 'style.fill'] },
    ]);
    expect(cleared.doc.nodes[0]).toEqual({ id: 'a', meta: d.nodes[0]?.meta });
  });

  it('reads values tolerantly; one it cannot use clears the field', () => {
    const d = doc({
      nodes: [{ id: 'a', label: 'A', style: { color: 'teal' } }],
    });
    const r = ok(d, [
      { op: 'update', id: 'a', set: { text: 'B', color: 'blurple', h: '40' } },
    ]);
    expect(r.doc.nodes[0]).toEqual({
      id: 'a',
      label: 'B',
      h: 40,
      meta: { $drawsmith: { style: { color: 'blurple' } } },
    });
  });

  it('sets and clears a position together', () => {
    const r = ok(BASE, [{ op: 'update', id: 'worker', set: { x: 10, y: 20 } }]);
    expect(r.doc.nodes[1]).toEqual({
      id: 'worker',
      label: 'Worker',
      x: 10,
      y: 20,
    });
    ok(BASE, [{ op: 'update', id: 'api', unset: ['x', 'y'] }]);
    ok(BASE, [{ op: 'update', id: 'api', set: { x: null, y: null } }]);
  });

  it('reconnecting an end drops that end’s port unless the update gives one', () => {
    const r = ok(BASE, [{ op: 'update', id: 'e1', set: { to: 'db' } }]);
    expect(r.doc.edges[0]).toEqual({
      id: 'e1',
      from: 'api',
      to: 'db',
      fromPort: 'right',
    });
    const s = ok(BASE, [
      { op: 'update', id: 'e1', set: { from: 'db', fromPort: 'top' } },
    ]);
    expect(s.doc.edges[0]).toEqual({
      id: 'e1',
      from: 'db',
      to: 'worker',
      fromPort: 'top',
      toPort: 'left',
    });
    const same = ok(BASE, [
      { op: 'update', id: 'e1', set: { from: 'api', label: 'x' } },
    ]);
    expect(same.doc.edges[0]?.fromPort).toBe('right');
  });

  it('reconnecting an end drops its place and the bends; a new port drops the place', () => {
    const placed: DiagramDoc = {
      ...BASE,
      edges: [
        {
          id: 'e1',
          from: 'api',
          to: 'worker',
          fromPort: 'right',
          fromAt: 0.2,
          toPort: 'left',
          toAt: 0.8,
          waypoints: [{ x: 5, y: 5 }],
        },
      ],
    };
    const r = ok(placed, [{ op: 'update', id: 'e1', set: { to: 'db' } }]);
    expect(r.doc.edges[0]).toEqual({
      id: 'e1',
      from: 'api',
      to: 'db',
      fromPort: 'right',
      fromAt: 0.2,
    });
    const given = ok(placed, [
      {
        op: 'update',
        id: 'e1',
        set: {
          to: 'db',
          toPort: 'top',
          toAt: 0.5,
          waypoints: [{ x: 1, y: 2 }],
        },
      },
    ]);
    expect(given.doc.edges[0]).toMatchObject({
      toPort: 'top',
      toAt: 0.5,
      waypoints: [{ x: 1, y: 2 }],
    });
    const side = ok(placed, [
      { op: 'update', id: 'e1', set: { toPort: 'top' } },
    ]);
    expect(side.doc.edges[0]).toMatchObject({ fromAt: 0.2, toPort: 'top' });
    expect(side.doc.edges[0]?.toAt).toBeUndefined();
    expect(side.doc.edges[0]?.waypoints).toEqual([{ x: 5, y: 5 }]);
    const cleared = ok(placed, [
      { op: 'update', id: 'e1', unset: ['fromPort'] },
    ]);
    expect(cleared.doc.edges[0]?.fromAt).toBeUndefined();
  });

  it('changing a shape keeps the ports of the node’s edges', () => {
    const r = ok(BASE, [
      { op: 'update', id: 'worker', set: { shape: 'diamond' } },
    ]);
    expect(r.doc.edges).toBe(BASE.edges);
  });

  it('ignores locked', () => {
    const d = doc({ nodes: [{ id: 'a', locked: true }] });
    expect(
      ok(d, [{ op: 'update', id: 'a', set: { label: 'x' } }]).doc.nodes[0]
    ).toEqual({ id: 'a', locked: true, label: 'x' });
    expect(ok(d, [{ op: 'remove', id: 'a' }]).doc.nodes).toEqual([]);
  });

  it('refusals', () => {
    expect(
      refused(BASE, [{ op: 'update', id: 'ghost', set: {} }])
    ).toMatchObject({ path: '[0].id', code: 'not-found' });
    expect(
      refused(BASE, [{ op: 'update', id: 'api', set: { id: 'b' } }])
    ).toMatchObject({ path: '[0].set.id', code: 'immutable-id' });
    expect(
      refused(BASE, [{ op: 'update', id: 'api', unset: ['label', 'id'] }])
    ).toMatchObject({ path: '[0].unset[1]', code: 'immutable-id' });
    expect(
      refused(BASE, [{ op: 'update', id: 'api', unset: ['x'] }])
    ).toMatchObject({ path: '[0].unset[0]', code: 'incomplete-position' });
    expect(
      refused(BASE, [{ op: 'update', id: 'worker', set: { x: 'far', y: 1 } }])
    ).toMatchObject({ code: 'incomplete-position' });
    expect(
      refused(BASE, [{ op: 'update', id: 'e1', unset: ['to'] }])
    ).toMatchObject({ path: '[0].unset[0]', code: 'required' });
    expect(
      refused(BASE, [{ op: 'update', id: 'e1', set: { to: 'e1' } }])
    ).toMatchObject({ code: 'wrong-reference' });
    expect(
      refused(BASE, [{ op: 'update', id: 'db', set: { group: 'ghost' } }])
    ).toMatchObject({ code: 'unknown-reference' });
    expect(
      refused(BASE, [{ op: 'update', id: 'api', set: 'x' }])
    ).toMatchObject({ path: '[0].set', code: 'invalid-op' });
    expect(
      refused(BASE, [{ op: 'update', id: 'api', unset: ['style.a.b'] }])
    ).toMatchObject({ path: '[0].unset[0]', code: 'invalid-op' });
    expect(
      refused(BASE, [{ op: 'update', id: 'api', unset: ['label.x'] }])
    ).toMatchObject({ code: 'invalid-op' });
    expect(
      refused(BASE, [{ op: 'update', id: 'backend', set: { w: 10 } }])
    ).toMatchObject({ code: 'incomplete-bounds' });
  });

  it('refuses a group cycle', () => {
    const d = doc({
      nodes: [],
      groups: [{ id: 'a' }, { id: 'b', group: 'a' }, { id: 'c', group: 'b' }],
    });
    expect(
      refused(d, [{ op: 'update', id: 'a', set: { group: 'c' } }])
    ).toMatchObject({ path: '[0].set.group', code: 'group-cycle' });
    expect(
      refused(d, [{ op: 'update', id: 'a', set: { group: 'a' } }])
    ).toMatchObject({ code: 'group-cycle' });
    ok(d, [{ op: 'update', id: 'c', set: { group: 'a' } }]);
  });
});

describe('replace', () => {
  it('replaces an element whole, in its place, taking ports as given', () => {
    const r = ok(BASE, [
      {
        op: 'replace',
        edge: { id: 'e1', from: 'db', to: 'worker', toPort: 'left' },
      },
    ]);
    expect(r.doc.edges[0]).toEqual({
      id: 'e1',
      from: 'db',
      to: 'worker',
      toPort: 'left',
    });
    expect(r.inverse).toEqual([{ op: 'replace', edge: BASE.edges[0] }]);
  });

  it('refusals', () => {
    expect(
      refused(BASE, [{ op: 'replace', node: { label: 'x' } }])
    ).toMatchObject({ path: '[0].node.id', code: 'invalid-op' });
    expect(
      refused(BASE, [{ op: 'replace', node: { id: 'ghost' } }])
    ).toMatchObject({ code: 'not-found' });
    expect(
      refused(BASE, [{ op: 'replace', group: { id: 'api' } }])
    ).toMatchObject({ path: '[0].group.id', code: 'wrong-kind' });
    expect(
      refused(BASE, [{ op: 'replace', node: { id: 'api', x: 1 } }])
    ).toMatchObject({ code: 'incomplete-position' });
  });
});

describe('remove', () => {
  it('removes an edge alone', () => {
    const r = ok(BASE, [{ op: 'remove', id: 'e1' }]);
    expect(r.doc.edges).toEqual([]);
    expect(r.doc.nodes).toBe(BASE.nodes);
    expect(r.inverse).toEqual([{ op: 'add', edge: BASE.edges[0], at: 0 }]);
  });

  it('refusals', () => {
    expect(refused(BASE, [{ op: 'remove', id: 'ghost' }])).toMatchObject({
      path: '[0].id',
      code: 'not-found',
    });
    expect(refused(BASE, [{ op: 'remove' }])).toMatchObject({
      path: '[0].id',
      code: 'invalid-op',
    });
  });
});

describe('move', () => {
  it('moves placed nodes by an offset', () => {
    const r = ok(BASE, [{ op: 'move', ids: ['api'], by: { x: 10, y: -5 } }]);
    expect(r.doc.nodes[0]).toEqual({ id: 'api', label: 'API', x: 10, y: -5 });
  });

  it('a zero offset changes nothing', () => {
    const r = ok(BASE, [{ op: 'move', ids: ['api'], by: { x: 0, y: 0 } }]);
    expect(r.doc.nodes).toBe(BASE.nodes);
  });

  it('refusals', () => {
    expect(
      refused(BASE, [{ op: 'move', ids: ['worker'], by: { x: 1, y: 1 } }])
    ).toMatchObject({ path: '[0].ids[0]', code: 'not-placed' });
    expect(
      refused(BASE, [{ op: 'move', ids: ['e1'], by: { x: 1, y: 1 } }])
    ).toMatchObject({ code: 'wrong-kind' });
    expect(
      refused(BASE, [{ op: 'move', ids: [], by: { x: 1, y: 1 } }])
    ).toMatchObject({ path: '[0].ids', code: 'invalid-op' });
    expect(
      refused(BASE, [{ op: 'move', ids: ['api'], by: { x: 1 } }])
    ).toMatchObject({ path: '[0].by', code: 'invalid-op' });
    expect(
      refused(BASE, [{ op: 'move', ids: ['api'], by: { x: Number.NaN, y: 0 } }])
    ).toMatchObject({ code: 'invalid-op' });
    expect(
      refused(BASE, [{ op: 'move', ids: ['api'], by: { x: 2e7, y: 0 } }])
    ).toMatchObject({ path: '[0].by', code: 'out-of-range' });
  });
});

describe('group', () => {
  it('puts nodes in a new group, minting its id', () => {
    const r = ok(BASE, [
      { op: 'group', ids: ['api', 'worker'], group: { label: 'Edge' } },
    ]);
    expect(r.doc.groups?.[1]).toEqual({ id: 'g1', label: 'Edge' });
    expect(r.doc.nodes[0]).toEqual({
      id: 'api',
      label: 'API',
      x: 0,
      y: 0,
      group: 'g1',
    });
    expect(r.created).toEqual([{ op: 0, id: 'g1' }]);
  });

  it('nests where the members already were, when they agree', () => {
    const d = doc({
      nodes: [
        { id: 'a', group: 'outer' },
        { id: 'b', group: 'outer' },
        { id: 'c' },
      ],
      groups: [{ id: 'outer' }],
    });
    const inside = ok(d, [
      { op: 'group', ids: ['a', 'b'], group: { id: 'inner' } },
    ]);
    expect(inside.doc.groups?.[1]).toEqual({ id: 'inner', group: 'outer' });
    const mixed = ok(d, [
      { op: 'group', ids: ['a', 'c'], group: { id: 'inner' } },
    ]);
    expect(mixed.doc.groups?.[1]).toEqual({ id: 'inner' });
    const groups = ok(d, [
      { op: 'group', ids: ['outer'], group: { id: 'top' } },
    ]);
    expect(groups.doc.groups).toEqual([
      { id: 'outer', group: 'top' },
      { id: 'top' },
    ]);
  });

  it('refusals', () => {
    const d = doc({ groups: [{ id: 'a' }, { id: 'b', group: 'a' }] });
    expect(
      refused(d, [{ op: 'group', ids: ['a'], group: { group: 'b' } }])
    ).toMatchObject({ path: '[0].group.group', code: 'group-cycle' });
    expect(refused(BASE, [{ op: 'group', ids: ['e1'] }])).toMatchObject({
      path: '[0].ids[0]',
      code: 'wrong-kind',
    });
    expect(refused(BASE, [{ op: 'group', ids: ['ghost'] }])).toMatchObject({
      code: 'not-found',
    });
    expect(
      refused(BASE, [{ op: 'group', ids: ['api'], group: { id: 'backend' } }])
    ).toMatchObject({ code: 'duplicate-id' });
  });
});

describe('ungroup', () => {
  it('dissolves a group the way remove does', () => {
    const a = ok(BASE, [{ op: 'ungroup', id: 'backend' }]);
    const b = ok(BASE, [{ op: 'remove', id: 'backend' }]);
    expect(a.doc).toEqual(b.doc);
    expect(a.doc.nodes[2]).toEqual({
      id: 'db',
      label: 'DB',
      shape: 'cylinder',
    });
    expect(a.doc.groups).toEqual([]);
  });

  it('refusals', () => {
    expect(refused(BASE, [{ op: 'ungroup', id: 'api' }])).toMatchObject({
      path: '[0].id',
      code: 'wrong-kind',
    });
  });
});

describe('reorder', () => {
  it('moves an element within its list', () => {
    const r = ok(BASE, [{ op: 'reorder', id: 'db', to: 0 }]);
    expect(r.doc.nodes.map(n => n.id)).toEqual(['db', 'api', 'worker']);
    expect(r.doc.nodes[0]).toBe(BASE.nodes[2]);
    expect(r.inverse).toEqual([{ op: 'reorder', id: 'db', to: 2 }]);
  });

  it('refusals', () => {
    expect(refused(BASE, [{ op: 'reorder', id: 'db', to: 3 }])).toMatchObject({
      path: '[0].to',
      code: 'out-of-range',
    });
    expect(refused(BASE, [{ op: 'reorder', id: 'db', to: -1 }])).toMatchObject({
      code: 'out-of-range',
    });
    expect(refused(BASE, [{ op: 'reorder', id: 'db' }])).toMatchObject({
      path: '[0].to',
      code: 'invalid-op',
    });
  });
});

describe('document', () => {
  it('sets and clears the document’s own fields', () => {
    const d = doc({
      kind: 'flowchart',
      meta: { editor: { grid: 'dots' }, host: 1 },
    });
    const r = ok(d, [
      {
        op: 'document',
        set: { direction: 'TD', meta: { editor: { grid: 'lines' } } },
        unset: ['kind'],
      },
    ]);
    expect(r.doc).toEqual({
      version: 1,
      nodes: [],
      edges: [],
      meta: { editor: { grid: 'lines' }, host: 1 },
      direction: 'TB',
    });
    expect(r.notes).toMatchObject([
      { path: '[0].set.direction', code: 'converted' },
    ]);
  });

  it('puts the keys back in their order', () => {
    const d = {
      kind: 'free',
      nodes: [],
      version: 1,
      layout: 'layered',
      edges: [],
    } as never;
    const r = ok(d, [{ op: 'document', unset: ['kind', 'layout'] }]);
    expect(Object.keys(r.doc)).toEqual(['nodes', 'version', 'edges']);
    const o = ok(d, [{ op: 'document', order: ['version', 'kind'] }]);
    expect(Object.keys(o.doc)).toEqual([
      'version',
      'kind',
      'nodes',
      'layout',
      'edges',
    ]);
  });

  it('adds and clears an empty groups list', () => {
    const d = doc({});
    const r = ok(d, [{ op: 'document', set: { groups: [] } }]);
    expect(r.doc.groups).toEqual([]);
    ok(r.doc, [{ op: 'document', unset: ['groups'] }]);
  });

  it('refusals', () => {
    expect(
      refused(BASE, [{ op: 'document', set: { nodes: [] } }])
    ).toMatchObject({ path: '[0].set.nodes', code: 'invalid-op' });
    expect(
      refused(BASE, [{ op: 'document', set: { version: 2 } }])
    ).toMatchObject({ code: 'invalid-op' });
    expect(refused(BASE, [{ op: 'document', unset: ['edges'] }])).toMatchObject(
      { path: '[0].unset[0]', code: 'invalid-op' }
    );
    expect(
      refused(BASE, [{ op: 'document', unset: ['groups'] }])
    ).toMatchObject({ code: 'invalid-op' });
    expect(
      refused(BASE, [{ op: 'document', set: { groups: [] } }])
    ).toMatchObject({ code: 'invalid-op' });
    expect(
      refused(BASE, [{ op: 'document', unset: ['style.x'] }])
    ).toMatchObject({ code: 'invalid-op' });
    expect(refused(BASE, [{ op: 'document', order: 'kind' }])).toMatchObject({
      path: '[0].order',
      code: 'invalid-op',
    });
  });
});

/* A path names a field of the op as it was written, or the place where the
   caller would write it: never a field the op does not have. */
describe('paths in refusals and notes', () => {
  const where = (ops: unknown[]) => refused(BASE, ops).path;
  const G = doc({ groups: [{ id: 'a' }, { id: 'b', group: 'a' }] });

  it('connect: its ends are its own fields; the rest is under edge', () => {
    expect(where([{ op: 'connect', from: 'ghost', to: 'api' }])).toBe(
      '[0].from'
    );
    expect(where([{ op: 'connect', from: 'api', to: 'ghost' }])).toBe('[0].to');
    expect(where([{ op: 'connect', from: 'e1', to: 'api' }])).toBe('[0].from');
    expect(
      where([{ op: 'connect', from: 'api', to: 'db', edge: { id: 'api' } }])
    ).toBe('[0].edge.id');
    const notes = applyOps(doc({ nodes: [{ id: '7' }, { id: 'b' }] }), [
      { op: 'connect', from: 7, to: 'b', edge: { label: 3 } },
    ]).notes.map(n => n.path);
    expect(notes).toEqual(['[0].from', '[0].edge.label', '[0].edge.id']);
  });

  it('add: inside the content, at the field that is missing or wrong', () => {
    expect(where([{ op: 'add', node: { x: 1 } }])).toBe('[0].node.y');
    expect(where([{ op: 'add', group: { x: 0, y: 0 } }])).toBe('[0].group.w');
    expect(where([{ op: 'add', edge: { to: 'api' } }])).toBe('[0].edge.from');
    expect(where([{ op: 'add', edge: { from: 'api', to: 'ghost' } }])).toBe(
      '[0].edge.to'
    );
  });

  it('group: inside its content', () => {
    expect(
      refused(G, [{ op: 'group', ids: ['a'], group: { group: 'b' } }]).path
    ).toBe('[0].group.group');
    expect(
      refused(G, [{ op: 'group', ids: ['b'], group: { group: 'ghost' } }]).path
    ).toBe('[0].group.group');
    expect(
      refused(G, [{ op: 'group', ids: ['b'], group: { w: 1 } }]).path
    ).toBe('[0].group.x');
    expect(
      refused(G, [{ op: 'group', ids: ['b'], group: { id: 'a' } }]).path
    ).toBe('[0].group.id');
  });

  it('update: at the set or unset entry that caused it', () => {
    expect(where([{ op: 'update', id: 'api', unset: ['label', 'y'] }])).toBe(
      '[0].unset[1]'
    );
    expect(where([{ op: 'update', id: 'worker', set: { y: 1 } }])).toBe(
      '[0].set.x'
    );
    expect(where([{ op: 'update', id: 'db', set: { group: 'ghost' } }])).toBe(
      '[0].set.group'
    );
    expect(where([{ op: 'update', id: 'e1', unset: ['to'] }])).toBe(
      '[0].unset[0]'
    );
    expect(where([{ op: 'update', id: 'e1', set: { from: 'ghost' } }])).toBe(
      '[0].set.from'
    );
    expect(where([{ op: 'update', id: 'backend', set: { x: 0, y: 0 } }])).toBe(
      '[0].set.w'
    );
    const life = doc({
      nodes: [
        { id: 'l', shape: 'lifeline' },
        { id: 'p', lifeline: 'l' },
      ],
    });
    expect(
      refused(life, [{ op: 'update', id: 'l', unset: ['shape'] }]).path
    ).toBe('[0].unset[0]');
    expect(
      refused(life, [{ op: 'update', id: 'l', set: { shape: 'rect' } }]).path
    ).toBe('[0].set.shape');
  });

  it('replace: inside its content', () => {
    expect(where([{ op: 'replace', node: { id: 'db', group: 'ghost' } }])).toBe(
      '[0].node.group'
    );
    expect(where([{ op: 'replace', edge: { id: 'e1', from: 'api' } }])).toBe(
      '[0].edge.to'
    );
  });
});

describe('dotted keys in set', () => {
  it('are refused, showing the nested form to write', () => {
    const d = doc({ nodes: [{ id: 'n1' }] });
    const r = applyOps(d, [
      { op: 'update', id: 'n1', set: { 'meta.owner': 'payments' } },
    ]);
    expect(r).toEqual({
      ok: false,
      doc: d,
      issue: {
        path: '[0].set["meta.owner"]',
        code: 'invalid-op',
        message:
          '"set" takes no dotted keys; to set a field inside "meta", nest it: "set": { "meta": { "owner": "payments" } }.',
      },
      notes: [],
    });
    expect(
      refused(d, [{ op: 'update', id: 'n1', set: { 'style.fill': { a: 1 } } }])
        .message
    ).toContain('{ "style": { "fill": ... } }');
    expect(
      refused(d, [{ op: 'document', set: { 'meta.editor': null } }]).path
    ).toBe('[0].set["meta.editor"]');
  });

  it('the nested form works', () => {
    const d = doc({ nodes: [{ id: 'n1' }] });
    expect(
      ok(d, [{ op: 'update', id: 'n1', set: { meta: { owner: 'payments' } } }])
        .doc.nodes[0]
    ).toEqual({
      id: 'n1',
      meta: { owner: 'payments' },
    });
  });
});

describe('fields this release does not know', () => {
  it('merge into meta.$drawsmith without writing into the document', () => {
    const d = doc({
      nodes: [
        { id: 'a', meta: { host: 1, $drawsmith: { style: { glow: 1 } } } },
      ],
    });
    const before = JSON.stringify(d);
    const r = ok(d, [
      { op: 'update', id: 'a', set: { shadow: true, style: { color: 'x1' } } },
    ]);
    expect(JSON.stringify(d)).toBe(before);
    expect(r.doc.nodes[0]?.meta).toEqual({
      host: 1,
      $drawsmith: { style: { glow: 1, color: 'x1' }, shadow: true },
    });
    expect(r.notes.map(n => [n.path, n.code])).toEqual([
      ['[0].set.shadow', 'kept-unknown-field'],
      ['[0].set.style.color', 'kept-unknown-value'],
    ]);
  });
});
