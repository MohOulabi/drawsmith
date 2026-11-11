import { describe, expect, it } from 'vitest';

import { applyOps } from './apply';
import { doc, ok } from './test-helpers';

/* Batches as a client or the editor would send them, with the exact result
   and inverse, so the op format reads the way it is used. */

const ARCHITECTURE = doc({
  kind: 'flowchart',
  direction: 'LR',
  nodes: [
    { id: 'web', label: 'Web app', x: 0, y: 0 },
    { id: 'api', label: 'API', x: 240, y: 0, group: 'backend' },
    { id: 'worker', label: 'Worker', x: 480, y: 0, group: 'backend' },
    { id: 'db', label: 'Postgres', shape: 'cylinder', x: 480, y: 160 },
  ],
  groups: [{ id: 'backend', label: 'Backend' }],
  edges: [
    { id: 'web-api', from: 'web', to: 'api', label: 'HTTPS' },
    {
      id: 'api-worker',
      from: 'api',
      to: 'worker',
      label: 'jobs',
      fromPort: 'right',
      toPort: 'left',
    },
    { id: 'worker-db', from: 'worker', to: 'db' },
  ],
});

describe('examples', () => {
  it('a client adds a queue between the API and the worker', () => {
    const r = ok(ARCHITECTURE, [
      {
        op: 'add',
        node: {
          id: 'queue',
          label: 'Job queue',
          shape: 'queue',
          group: 'backend',
        },
      },
      {
        op: 'update',
        id: 'api-worker',
        set: { to: 'queue', label: 'enqueue' },
      },
      {
        op: 'connect',
        from: 'queue',
        to: 'worker',
        edge: { label: 'dequeue' },
      },
    ]);
    expect(r.doc.nodes[4]).toEqual({
      id: 'queue',
      label: 'Job queue',
      shape: 'queue',
      group: 'backend',
    });
    expect(r.doc.edges).toEqual([
      ARCHITECTURE.edges[0],
      {
        id: 'api-worker',
        from: 'api',
        to: 'queue',
        label: 'enqueue',
        fromPort: 'right',
      },
      ARCHITECTURE.edges[2],
      { id: 'e1', from: 'queue', to: 'worker', label: 'dequeue' },
    ]);
    expect(r.created).toEqual([
      { op: 0, id: 'queue' },
      { op: 2, id: 'e1' },
    ]);
    expect(r.inverse).toEqual([
      { op: 'remove', id: 'e1' },
      { op: 'replace', edge: ARCHITECTURE.edges[1] },
      { op: 'remove', id: 'queue' },
    ]);
    // Ids and positions of everything else are kept, as the same objects.
    for (const n of ARCHITECTURE.nodes) expect(r.doc.nodes).toContain(n);
  });

  it('the editor deletes a node, and undo brings back its edges in place', () => {
    const r = ok(ARCHITECTURE, [{ op: 'remove', id: 'worker' }]);
    expect(r.doc.edges.map(e => e.id)).toEqual(['web-api']);
    expect(r.inverse).toEqual([
      { op: 'add', node: ARCHITECTURE.nodes[2], at: 2 },
      { op: 'add', edge: ARCHITECTURE.edges[1], at: 1 },
      { op: 'add', edge: ARCHITECTURE.edges[2], at: 2 },
    ]);
  });

  it('the editor groups a selection, styles it and drags the group', () => {
    const r = ok(ARCHITECTURE, [
      { op: 'group', ids: ['web', 'db'], group: { id: 'edge', label: 'Edge' } },
      { op: 'update', id: 'web', set: { style: { color: 'rose' } } },
      { op: 'move', ids: ['edge'], by: { x: 0, y: 40 } },
    ]);
    expect(r.doc.nodes[0]).toEqual({
      id: 'web',
      label: 'Web app',
      x: 0,
      y: 40,
      group: 'edge',
      style: { color: 'rose' },
    });
    expect(r.doc.nodes[3]).toEqual({
      id: 'db',
      label: 'Postgres',
      shape: 'cylinder',
      x: 480,
      y: 200,
      group: 'edge',
    });
    expect(r.inverse).toEqual([
      {
        op: 'replace',
        node: {
          id: 'web',
          label: 'Web app',
          x: 0,
          y: 0,
          group: 'edge',
          style: { color: 'rose' },
        },
      },
      {
        op: 'replace',
        node: {
          id: 'db',
          label: 'Postgres',
          shape: 'cylinder',
          x: 480,
          y: 160,
          group: 'edge',
        },
      },
      {
        op: 'replace',
        node: { id: 'web', label: 'Web app', x: 0, y: 0, group: 'edge' },
      },
      { op: 'remove', id: 'edge' },
      { op: 'replace', node: ARCHITECTURE.nodes[0] },
      { op: 'replace', node: ARCHITECTURE.nodes[3] },
    ]);
  });

  it('a sequence: a new message in an alt block, and the indices that follow', () => {
    const seq = doc({
      kind: 'sequence',
      nodes: [
        { id: 'user', shape: 'lifeline', label: 'User' },
        { id: 'auth', shape: 'lifeline', label: 'Auth' },
        {
          id: 'alt',
          shape: 'fragment',
          label: 'alt',
          guard: 'MFA enrolled',
          messageRange: { from: 1, to: 2 },
          branches: [{ at: 2, label: 'else' }],
        },
      ],
      edges: [
        {
          id: 'login',
          from: 'user',
          to: 'auth',
          variant: 'message',
          label: 'login',
        },
        {
          id: 'otp',
          from: 'auth',
          to: 'user',
          variant: 'message',
          label: 'ask for code',
        },
        {
          id: 'ok',
          from: 'auth',
          to: 'user',
          variant: 'message',
          messageType: 'return',
          label: 'token',
        },
      ],
    });
    const r = ok(seq, [
      {
        op: 'connect',
        from: 'user',
        to: 'auth',
        at: 2,
        edge: { id: 'code', variant: 'message', label: 'code' },
      },
    ]);
    expect(r.doc.nodes[2]).toMatchObject({
      messageRange: { from: 1, to: 3 },
      branches: [{ at: 3, label: 'else' }],
    });
    expect(r.inverse).toEqual([
      { op: 'remove', id: 'code' },
      { op: 'replace', node: seq.nodes[2] },
    ]);
  });

  it('a refused batch says where and why', () => {
    const r = applyOps(ARCHITECTURE, [
      { op: 'add', node: { id: 'cache', label: 'Redis' } },
      { op: 'connect', from: 'api', to: 'redis' },
    ]);
    expect(r).toEqual({
      ok: false,
      doc: ARCHITECTURE,
      issue: {
        path: '[1].edge.to',
        code: 'unknown-reference',
        message: 'No element has the id "redis".',
      },
      notes: [],
    });
  });
});
