import { describe, expect, it } from 'vitest';
import { LIMITS } from '../model/constants';
import { applyOps } from '../ops/apply';
import type { Op } from '../ops/types';
import { validateDoc } from '../schema/validate';
import { coerceDoc } from './coerce';
import { asReader, closedList } from './test-reader';

/* What is kept under meta.$drawsmith, and when a later read puts it back,
   leaves it, or drops it as stale. */

type Obj = Record<string, unknown>;

function run(input: unknown): { doc: Obj; notes: string[] } {
  const result = coerceDoc(input);
  const valid = validateDoc(result.doc);
  expect(valid.ok ? [] : valid.issues).toEqual([]);
  // Reading what was written changes nothing more, and says nothing.
  const again = coerceDoc(result.doc);
  expect(again.notes).toEqual([]);
  expect(JSON.stringify(again.doc)).toBe(JSON.stringify(result.doc));
  return {
    doc: result.doc as unknown as Obj,
    notes: result.notes.map(n => `${n.path} | ${n.code}`),
  };
}

function doc(extra: Obj = {}): Obj {
  return { version: 1, nodes: [{ id: 'a' }, { id: 'b' }], edges: [], ...extra };
}

/** A release that does not know `stereotype`, `style.font`, the `cylinder`
 *  shape or the document's `direction`. */
const OLDER = {
  forget: ['node.stereotype', 'node.style.font', 'doc.direction'],
  forgetValues: { 'node.shape': ['cylinder'] },
};

/** A release whose waypoints may say how they bend. */
const NEWER = {
  learn: { 'point.bend': closedList(['sharp', 'round']) },
};

describe('fields and values', () => {
  const written = {
    version: 1,
    direction: 'LR',
    nodes: [
      {
        id: 'a',
        shape: 'cylinder',
        stereotype: 'db',
        style: { font: 'mono', fill: 'teal' },
      },
    ],
    edges: [],
  };

  it('an older release keeps them under meta', () => {
    const old = asReader(OLDER, () => coerceDoc(written));
    expect(old.doc).toEqual({
      version: 1,
      nodes: [
        {
          id: 'a',
          style: { fill: 'teal' },
          meta: {
            $drawsmith: {
              shape: 'cylinder',
              stereotype: 'db',
              style: { font: 'mono' },
            },
          },
        },
      ],
      edges: [],
      meta: { $drawsmith: { direction: 'LR' } },
    });
    // Read again by the same release, nothing moves and nothing is said.
    const again = asReader(OLDER, () => coerceDoc(old.doc));
    expect(again.notes).toEqual([]);
    expect(JSON.stringify(again.doc)).toBe(JSON.stringify(old.doc));
  });

  it('a release that knows them puts them back', () => {
    const old = asReader(OLDER, () => coerceDoc(written)).doc;
    const r = run(old);
    expect(r.doc).toEqual(written);
    expect(r.notes).toEqual([
      'meta.$drawsmith.direction | lifted-kept-value',
      'nodes[0].meta.$drawsmith.shape | lifted-kept-value',
      'nodes[0].meta.$drawsmith.stereotype | lifted-kept-value',
      'nodes[0].meta.$drawsmith.style.font | lifted-kept-value',
    ]);
  });

  it('a value the element has again wins, and the kept one goes', () => {
    const r = run(
      doc({
        nodes: [
          {
            id: 'a',
            shape: 'diamond',
            meta: { $drawsmith: { shape: 'rect' } },
          },
        ],
      })
    );
    expect(r.doc.nodes).toEqual([{ id: 'a', shape: 'diamond' }]);
    expect(r.notes).toEqual([
      'nodes[0].meta.$drawsmith.shape | dropped-kept-value',
    ]);
  });

  it('what this release still cannot read stays, untouched and unsaid', () => {
    const input = doc({
      nodes: [
        {
          id: 'a',
          meta: {
            host: 1,
            $drawsmith: {
              shape: 'blob',
              glow: true,
              style: { bevel: 2, fill: 'not a colour' },
              padding: 'x',
            },
          },
        },
      ],
    });
    const r = coerceDoc(input);
    expect(r.notes).toEqual([]);
    expect(JSON.stringify(r.doc)).toBe(JSON.stringify(input));
  });

  it('keeps what is lifted out of meta, and only that', () => {
    const r = run(
      doc({
        nodes: [
          {
            id: 'a',
            style: {},
            meta: {
              host: 1,
              $drawsmith: { label: 'Hi', style: { fill: 'rose', glow: 1 } },
            },
          },
          { id: 'b', meta: { $drawsmith: { label: 'B' } } },
        ],
      })
    );
    expect(r.doc.nodes).toEqual([
      {
        id: 'a',
        style: { fill: 'rose' },
        meta: { host: 1, $drawsmith: { style: { glow: 1 } } },
        label: 'Hi',
      },
      { id: 'b', label: 'B' },
    ]);
  });

  it('a kept unknown version is never lifted', () => {
    const input = doc({ meta: { $drawsmith: { version: 2 } } });
    expect(coerceDoc(input).notes).toEqual([]);
  });

  it('a value of the wrong type is still dropped, not kept', () => {
    const r = run(doc({ nodes: [{ id: 'a', w: 'wide' }] }));
    expect(r.doc.nodes).toEqual([{ id: 'a' }]);
    expect(r.notes).toEqual(['nodes[0].w | dropped-value']);
  });
});

describe('lists', () => {
  const written = {
    version: 1,
    nodes: [{ id: 'a' }, { id: 'b' }],
    edges: [
      {
        id: 'e',
        from: 'a',
        to: 'b',
        waypoints: [
          { x: 1, y: 2, bend: 'round' },
          { x: 3, y: 4 },
        ],
      },
    ],
  };

  it('a list with an unknown item field is kept whole, once', () => {
    const r = run(written);
    expect(r.doc.edges).toEqual([
      {
        id: 'e',
        from: 'a',
        to: 'b',
        waypoints: [
          { x: 1, y: 2 },
          { x: 3, y: 4 },
        ],
        meta: { $drawsmith: { waypoints: written.edges[0]?.waypoints } },
      },
    ]);
    expect(r.notes).toEqual([
      'edges[0].waypoints[0].bend | kept-unknown-field',
    ]);
  });

  it('an unknown value in an item keeps the list too', () => {
    const r = asReader(NEWER, () =>
      coerceDoc(
        doc({
          edges: [
            {
              from: 'a',
              to: 'b',
              id: 'e',
              waypoints: [{ x: 0, y: 0, bend: 'zig' }],
            },
          ],
        })
      )
    );
    expect(r.doc.edges[0]?.meta).toEqual({
      $drawsmith: { waypoints: [{ x: 0, y: 0, bend: 'zig' }] },
    });
    expect(r.notes.map(n => n.code)).toEqual(['kept-unknown-value']);
  });

  it('a release that knows the field puts the list back', () => {
    const old = coerceDoc(written).doc;
    const back = asReader(NEWER, () => coerceDoc(old));
    expect(back.doc).toEqual(written);
    expect(back.notes.map(n => `${n.path} | ${n.code}`)).toEqual([
      'edges[0].meta.$drawsmith.waypoints | lifted-kept-value',
    ]);
  });

  it('a list changed since it was kept is not put back', () => {
    const old = coerceDoc(written).doc;
    const moved = structuredClone(old);
    const edge = moved.edges[0] as unknown as Obj;
    (edge.waypoints as Obj[])[1] = { x: 30, y: 4 };
    const back = asReader(NEWER, () => coerceDoc(moved));
    expect(back.doc.edges[0]).toEqual({
      id: 'e',
      from: 'a',
      to: 'b',
      waypoints: [
        { x: 1, y: 2 },
        { x: 30, y: 4 },
      ],
    });
    expect(back.notes.map(n => n.code)).toEqual(['dropped-kept-value']);
    // So is one with an item more.
    const longer = structuredClone(old);
    (longer.edges[0] as unknown as Obj).waypoints = [
      { x: 1, y: 2 },
      { x: 3, y: 4 },
      { x: 5, y: 6 },
    ];
    const r = asReader(NEWER, () => coerceDoc(longer));
    expect(r.doc.edges[0]?.waypoints).toHaveLength(3);
    expect(r.notes.map(n => n.code)).toEqual(['dropped-kept-value']);
  });

  it('a list removed since goes with its kept copy', () => {
    const old = coerceDoc(written).doc;
    for (const op of [
      { op: 'update', id: 'e', unset: ['waypoints'] },
      // Reconnecting an end drops the bends.
      { op: 'update', id: 'e', set: { to: 'a' } },
    ]) {
      const r = applyOps(old, [op as Op]);
      if (!r.ok) throw new Error('refused');
      expect(r.doc.edges[0]?.meta).toBeUndefined();
      const back = asReader(NEWER, () => coerceDoc(r.doc));
      expect(back.doc.edges[0]?.waypoints).toBeUndefined();
      expect(back.notes).toEqual([]);
    }
  });

  it('a list an older release did not know at all comes back whole', () => {
    const drawn = {
      version: 1,
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ id: 'e', from: 'a', to: 'b', waypoints: [{ x: 1, y: 2 }] }],
    };
    const old = asReader({ forget: ['edge.waypoints'] }, () =>
      coerceDoc(drawn)
    ).doc;
    expect(old.edges[0]).toEqual({
      id: 'e',
      from: 'a',
      to: 'b',
      meta: { $drawsmith: { waypoints: [{ x: 1, y: 2 }] } },
    });
    const back = run(old);
    expect(back.doc).toEqual(drawn);
    expect(back.notes).toEqual([
      'edges[0].meta.$drawsmith.waypoints | lifted-kept-value',
    ]);
  });

  it('a kept list this release still cannot read stays', () => {
    const old = coerceDoc(written).doc;
    expect(coerceDoc(old).notes).toEqual([]);
  });

  it('branches keep theirs the same way', () => {
    const r = run(
      doc({
        nodes: [
          {
            id: 'f',
            branches: [{ at: 1, label: 'else', note: 'n' }],
          },
        ],
      })
    );
    expect(r.doc.nodes).toEqual([
      {
        id: 'f',
        branches: [{ at: 1, label: 'else' }],
        meta: {
          $drawsmith: { branches: [{ at: 1, label: 'else', note: 'n' }] },
        },
      },
    ]);
  });

  it('a list whose only unknowns cannot be written as JSON is not kept', () => {
    const icon = {
      id: 'i',
      viewBox: [0, 0, 24, 24],
      paths: [{ d: 'M0 0h1v1z', paint: 'fill' }],
    };
    for (const odd of [undefined, new Map(), () => 1]) {
      const r = run(doc({ icons: [{ ...icon, odd }, 7] }));
      expect(r.doc.icons).toEqual([icon]);
      expect(r.doc.meta).toBeUndefined();
      const b = run(
        doc({ nodes: [{ id: 'f', branches: [{ at: 1, label: 'x', odd }] }] })
      );
      expect(b.doc.nodes).toEqual([
        { id: 'f', branches: [{ at: 1, label: 'x' }] },
      ]);
    }
    // One that can is kept as before.
    const kept = run(doc({ icons: [{ ...icon, odd: {} }] }));
    expect(kept.doc.meta).toEqual({
      $drawsmith: { icons: [{ ...icon, odd: {} }] },
    });
  });

  it('a kept list deeper than meta allows is cut, and the document stays valid', () => {
    let deep: unknown = 1;
    for (let i = 0; i < LIMITS.metaDepth; i++) deep = [deep];
    const r = coerceDoc(
      doc({
        edges: [{ from: 'a', to: 'b', waypoints: [{ x: 0, y: 0, deep }] }],
      })
    );
    expect(validateDoc(r.doc).ok).toBe(true);
    expect(r.notes.map(n => n.code)).toContain('repaired-meta');
  });
});

describe('edges that end on an edge', () => {
  const written = {
    version: 1,
    nodes: [{ id: 'a' }, { id: 'b' }],
    edges: [
      { id: 'e1', from: 'a', to: 'b' },
      { id: 'e2', from: 'a', to: 'e1', label: 'on a line' },
      { id: 'e3', from: 'b', to: 'a' },
    ],
  };

  it('are kept under the document meta with their place', () => {
    const r = run(written);
    expect(r.doc.edges).toEqual([written.edges[0], written.edges[2]]);
    expect(r.doc.meta).toEqual({
      $drawsmith: { edges: [{ at: 1, edge: written.edges[1] }] },
    });
    expect(r.notes).toEqual(['edges[1].to | dropped-edge']);
  });

  it('chains of them are kept, and those on nothing are not', () => {
    const r = run({
      ...written,
      edges: [
        ...written.edges,
        { id: 'e4', from: 'e2', to: 'b' },
        { id: 'e5', from: 'a', to: 'gone' },
        { id: 'e6', from: 'a', to: 'e5' },
      ],
    });
    expect(
      ((r.doc.meta as Obj).$drawsmith as { edges: Obj[] }).edges.map(
        e => (e.edge as Obj).id
      )
    ).toEqual(['e2', 'e4']);
  });

  it('come back where they were once their end is something drawable', () => {
    const old = coerceDoc(written).doc as unknown as Obj;
    // An editor replaced the line with a node of the same id.
    const edited = {
      ...old,
      nodes: [...(old.nodes as Obj[]), { id: 'e1' }],
      edges: [{ id: 'e1-line', from: 'a', to: 'b' }, written.edges[2]],
    };
    const r = run(edited);
    expect(r.doc.edges).toEqual([
      { id: 'e1-line', from: 'a', to: 'b' },
      written.edges[1],
      written.edges[2],
    ]);
    expect(r.doc.meta).toBeUndefined();
    expect(r.notes).toEqual(['meta.$drawsmith.edges[0] | lifted-kept-value']);
  });

  it('go when the edge they end on, or their node, is gone', () => {
    const old = coerceDoc(written).doc as unknown as Obj;
    for (const edited of [
      { ...old, edges: [written.edges[2]] },
      { ...old, nodes: [{ id: 'b' }], edges: [] },
    ]) {
      const r = run(edited);
      expect(r.doc.meta).toBeUndefined();
      expect(r.notes).toEqual([
        'meta.$drawsmith.edges[0] | dropped-kept-value',
      ]);
    }
  });

  it('a kept record this release cannot read is left as it is', () => {
    const input = doc({
      meta: { $drawsmith: { edges: [{ at: 'one', edge: 1 }, 'x'] } },
    });
    const r = coerceDoc(input);
    expect(r.notes).toEqual([]);
    expect(JSON.stringify(r.doc)).toBe(JSON.stringify(input));
  });
});

describe('the strict validator', () => {
  it('still refuses what the lenient reader keeps', () => {
    for (const bad of [
      doc({ nodes: [{ id: 'a', glow: 1 }] }),
      doc({ nodes: [{ id: 'a', shape: 'blob' }] }),
      doc({
        edges: [
          {
            id: 'x',
            from: 'a',
            to: 'b',
            waypoints: [{ x: 0, y: 0, bend: 'round' }],
          },
        ],
      }),
      doc({
        edges: [
          { id: 'x', from: 'a', to: 'b' },
          { id: 'e', from: 'a', to: 'x' },
        ],
      }),
    ])
      expect(validateDoc(bad).ok).toBe(false);
  });
});

describe('the tree layout, a value added to the closed list of layouts', () => {
  const written = {
    version: 1,
    kind: 'org',
    layout: 'tree',
    nodes: [{ id: 'a' }, { id: 'b' }],
    edges: [{ id: 'e', from: 'a', to: 'b' }],
  };
  const BEFORE_TREE = { forgetValues: { 'doc.layout': ['tree'] } };

  it('is kept under meta by a release from before it, which lays out with its default', () => {
    const old = asReader(BEFORE_TREE, () => coerceDoc(written));
    expect(old.doc.layout).toBeUndefined();
    expect(old.doc.meta).toEqual({ $drawsmith: { layout: 'tree' } });
    expect(old.notes.map(n => n.path)).toEqual(['layout']);
  });

  it('is lifted back by this release', () => {
    const old = asReader(BEFORE_TREE, () => coerceDoc(written));
    const now = coerceDoc(old.doc);
    expect(now.doc).toEqual(written);
    expect(now.notes.map(n => n.code)).toEqual(['lifted-kept-value']);
  });
});

describe('backdrop, a field added to nodes', () => {
  const written = {
    version: 1,
    nodes: [
      { id: 'a', x: 0, y: 0, w: 400, h: 300, backdrop: true },
      { id: 'b' },
    ],
    edges: [{ id: 'e', from: 'b', to: 'a' }],
  };
  const BEFORE_BACKDROP = { forget: ['node.backdrop'] };

  it('is kept under meta by a release from before it, which draws an ordinary node', () => {
    const old = asReader(BEFORE_BACKDROP, () => coerceDoc(written));
    const a = (old.doc.nodes as unknown as Obj[])[0] as Obj;
    expect(a.backdrop).toBeUndefined();
    expect(a.meta).toEqual({ $drawsmith: { backdrop: true } });
  });

  it('comes back through an older release unchanged', () => {
    const old = asReader(BEFORE_BACKDROP, () => coerceDoc(written));
    const now = coerceDoc(old.doc);
    expect(now.doc).toEqual(written);
    expect(now.notes.map(n => n.code)).toEqual(['lifted-kept-value']);
  });

  it('drops a value that is not a boolean', () => {
    const r = coerceDoc({ ...written, nodes: [{ id: 'a', backdrop: 'yes' }] });
    expect((r.doc.nodes[0] as unknown as Obj).backdrop).toBeUndefined();
    expect(
      validateDoc({ ...written, nodes: [{ id: 'a', backdrop: 1 }] }).ok
    ).toBe(false);
  });
});
