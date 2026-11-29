import { describe, expect, it } from 'vitest';

import { rotatedBounds, rotatedCorners } from '../geometry/angle';
import type { Geometry, Rect } from '../geometry/types';
import { angleOf, mayTurn, turnRefusal } from '../model/angle';
import type { DiagramDoc, DiagramNode, Point } from '../model/types';
import type { LayoutEngine } from '../parts/layouts';
import { here, listFiles, readText } from '../schema/test-files';
import { insideOutline, lineCrossings } from '../shapes/outline';
import { placedOutline } from '../shapes/placed';
import { shapeRegistry } from '../shapes/registry';
import { layoutDoc } from './layout-doc';
import { testSizes } from './test-sizes';

/* A node's angle reaches its box in the geometry wherever layout makes
   one, and only where the node may turn. */

async function geometryOf(doc: DiagramDoc): Promise<Geometry> {
  const out = await layoutDoc(doc, testSizes(doc));
  if (!out.ok) throw new Error(`layout failed: ${out.reason}`);
  return out.geometry;
}

function angles(g: Geometry): Record<string, number | undefined> {
  return Object.fromEntries(g.nodes.map(n => [n.id, n.angle]));
}

const placed = (id: string, x: number, more: Partial<DiagramNode> = {}) => ({
  id,
  label: id,
  x,
  y: 0,
  w: 120,
  h: 40,
  ...more,
});

/* No two nodes' bounds overlap, the box round each as drawn. */
function expectApart(g: Geometry): void {
  const rooms = g.nodes.map(n => ({ id: n.id, ...rotatedBounds(n) }));
  for (let i = 0; i < rooms.length; i++)
    for (let j = i + 1; j < rooms.length; j++) {
      const p = rooms[i] as Rect & { id: string };
      const q = rooms[j] as Rect & { id: string };
      const apart =
        p.x + p.w <= q.x + 0.01 ||
        q.x + q.w <= p.x + 0.01 ||
        p.y + p.h <= q.y + 0.01 ||
        q.y + q.h <= p.y + 0.01;
      expect(apart, `${p.id} and ${q.id}`).toBe(true);
    }
}

/* Every line of `doc` ends on its node's outline as drawn, turned with a
   turned node: on its edge, coming from outside it. */
function expectEndsOnOutlines(doc: DiagramDoc, g: Geometry): void {
  const shapes = shapeRegistry();
  const box = (id: string) => g.nodes.find(n => n.id === id) as never;
  for (const e of doc.edges) {
    const path = g.edges.find(x => x.id === e.id);
    if (!path) throw new Error(e.id);
    for (const [id, at, from] of [
      [e.from, path.points[0], path.points[1]],
      [e.to, path.points.at(-1), path.points.at(-2)],
    ] as const) {
      const n = doc.nodes.find(x => x.id === id) as DiagramNode;
      const polys = placedOutline(shapes.get(n.shape), n, box(id));
      const p = at as Point;
      const q = from as Point;
      const ts = lineCrossings(polys, q, { x: p.x - q.x, y: p.y - q.y });
      expect(
        ts.some(t => Math.abs(t - 1) < 0.01),
        `${e.id} at ${id}`
      ).toBe(true);
      expect(insideOutline(polys, q), `${e.id} near ${id}`).toBe(false);
    }
  }
}

describe('angleOf', () => {
  const doc: DiagramDoc = {
    version: 1,
    groups: [{ id: 'col', layout: { name: 'stack', axis: 'down' } }],
    nodes: [
      placed('a', 0, { angle: 30 }),
      placed('b', 200, { angle: 30, shape: 'bar' }),
      { id: 'c', label: 'c', group: 'col', angle: 30 },
      placed('d', 400, { angle: 360.001 }),
      placed('e', 600),
      placed('f', 800, { angle: -90 }),
    ],
    edges: [],
  };
  const of = (id: string, d: DiagramDoc = doc) =>
    angleOf(d, d.nodes.find(n => n.id === id) as DiagramNode);

  it('is the angle, brought into range, where a node may turn', () => {
    expect(of('a')).toBe(30);
    expect(of('d')).toBe(0);
    expect(of('e')).toBe(0);
    expect(of('f')).toBe(270);
  });

  it('is 0 for a bar and for a member of a stack', () => {
    expect(of('b')).toBe(0);
    expect(of('c')).toBe(0);
  });

  it('is 0 in documents that place their own nodes', () => {
    for (const d of [
      { ...doc, kind: 'sequence' as const },
      { ...doc, layout: 'radial' as const },
      { ...doc, kind: 'mindmap' as const },
    ])
      expect(of('a', d)).toBe(0);
    expect(
      angleOf(doc, doc.nodes[0] as DiagramNode, { defaultLayout: 'radial' })
    ).toBe(0);
  });

  it('is the angle in a tree, an org chart among them', () => {
    expect(of('a', { ...doc, layout: 'tree' })).toBe(30);
    expect(of('a', { ...doc, kind: 'org' })).toBe(30);
    expect(
      angleOf(doc, doc.nodes[0] as DiagramNode, { defaultLayout: 'tree' })
    ).toBe(30);
  });

  it('is 0 under a host layout that sets every place itself', () => {
    const grid = (byPosition: boolean): LayoutEngine => ({
      name: 'custom:grid',
      editing: { byPosition },
      run: async d => ({ doc: d }),
    });
    const hosted = { ...doc, layout: 'custom:grid' as const };
    const a = hosted.nodes[0] as DiagramNode;
    expect(angleOf(hosted, a, { layouts: [grid(false)] })).toBe(0);
    expect(mayTurn(hosted, a, { layouts: [grid(false)] })).toBe(false);
    expect(angleOf(hosted, a, { layouts: [grid(true)] })).toBe(30);
    expect(mayTurn(hosted, a, { layouts: [grid(true)] })).toBe(true);
  });

  it('says whether a node would turn, whatever angle it has now', () => {
    const may = (id: string, d: DiagramDoc = doc) =>
      mayTurn(d, d.nodes.find(n => n.id === id) as DiagramNode);
    expect(may('a')).toBe(true);
    expect(may('e')).toBe(true);
    expect(may('b')).toBe(false);
    expect(may('c')).toBe(false);
    expect(may('e', { ...doc, kind: 'sequence' })).toBe(false);
    expect(may('e', { ...doc, layout: 'tree' })).toBe(true);
    expect(may('e', { ...doc, layout: 'radial' })).toBe(false);
  });

  it('gives the reason a node may not turn, one code each', () => {
    const why = (
      id: string,
      d: DiagramDoc = doc,
      more: { locked?: boolean; allowed?: boolean; host?: object } = {}
    ) => {
      const n = d.nodes.find(x => x.id === id) as DiagramNode;
      return turnRefusal(
        d,
        more.locked ? { ...n, locked: true } : n,
        more.host,
        more.allowed
      );
    };
    expect(why('a')).toBeNull();
    expect(why('a', { ...doc, layout: 'tree' })).toBeNull();
    expect(why('b')).toBe('bar');
    expect(why('c')).toBe('stack');
    expect(why('a', { ...doc, kind: 'sequence' })).toBe('sequence');
    expect(why('a', { ...doc, kind: 'mindmap' })).toBe('mindmap');
    expect(why('a', { ...doc, layout: 'radial' })).toBe('mindmap');
    const own: LayoutEngine = {
      name: 'custom:grid',
      editing: { byPosition: false },
      run: async d => ({ doc: d }),
    };
    expect(
      why('a', { ...doc, layout: 'custom:grid' }, { host: { layouts: [own] } })
    ).toBe('host-layout');
    expect(why('a', doc, { locked: true })).toBe('locked');
    // The host's switch first, then the document, then the node.
    expect(why('b', doc, { allowed: false })).toBe('off');
    expect(why('b', doc, { locked: true })).toBe('bar');
    expect(why('a', { ...doc, kind: 'sequence' }, { locked: true })).toBe(
      'sequence'
    );
    // `mayTurn` is the same answer without the lock and the switch.
    for (const id of ['a', 'b', 'c', 'e'])
      expect(
        mayTurn(doc, doc.nodes.find(n => n.id === id) as DiagramNode)
      ).toBe(why(id) === null);
  });
});

describe('a node in a locked frame', () => {
  it('may not be turned, for the same reason as a locked node', () => {
    const doc: DiagramDoc = {
      version: 1,
      groups: [
        { id: 'outer', locked: true },
        { id: 'inner', group: 'outer' },
        { id: 'open' },
      ],
      nodes: [
        placed('deep', 0, { group: 'inner' }),
        placed('free', 200, { group: 'open' }),
      ],
      edges: [],
    };
    const node = (id: string) =>
      doc.nodes.find(n => n.id === id) as DiagramNode;
    expect(turnRefusal(doc, node('deep'))).toBe('locked');
    expect(turnRefusal(doc, node('free'))).toBeNull();
    // It is still drawn turned: locking keeps it from being turned by
    // hand, not from being drawn.
    expect(mayTurn(doc, node('deep'))).toBe(true);
  });
});

describe('a turned box in the geometry', () => {
  it('is stamped on a node drawn from its place, and the bounds hold its corners', async () => {
    const g = await geometryOf({
      version: 1,
      nodes: [placed('a', 0, { angle: 45 }), placed('b', 300)],
      edges: [{ id: 'ab', from: 'a', to: 'b' }],
    });
    expect(angles(g)).toEqual({ a: 45, b: undefined });
    expect(Object.hasOwn(g.nodes[1] ?? {}, 'angle')).toBe(false);
    const a = g.nodes[0];
    expect(a).toMatchObject({ x: 0, y: 0, w: 120, h: 40 });
    for (const c of rotatedCorners(a as never)) {
      expect(c.x).toBeGreaterThanOrEqual(g.bounds.x - 0.01);
      expect(c.y).toBeGreaterThanOrEqual(g.bounds.y - 0.01);
    }
    expect(g.bounds.y).toBe(rotatedBounds(a as never).y);
  });

  it('is stamped on a node placed by the keeper, by a fresh layout and on a backdrop', async () => {
    const kept = await geometryOf({
      version: 1,
      nodes: [
        placed('a', 0, { angle: 10 }),
        { id: 'b', label: 'b', angle: 20 },
      ],
      edges: [{ id: 'ab', from: 'a', to: 'b' }],
    });
    expect(angles(kept)).toEqual({ a: 10, b: 20 });
    const fresh = await geometryOf({
      version: 1,
      nodes: [
        { id: 'a', label: 'a', angle: 10 },
        { id: 'b', label: 'b' },
      ],
      edges: [{ id: 'ab', from: 'a', to: 'b' }],
    });
    expect(angles(fresh)).toEqual({ a: 10, b: undefined });
    const around = await geometryOf({
      version: 1,
      nodes: [
        placed('under', 0, { backdrop: true, angle: 5, w: 400, h: 200 }),
        { id: 'a', label: 'a', angle: 15 },
        { id: 'b', label: 'b' },
      ],
      edges: [{ id: 'ab', from: 'a', to: 'b' }],
    });
    expect(angles(around)).toEqual({ under: 5, a: 15, b: undefined });
  });

  it('is never stamped where the node may not turn', async () => {
    const stacked = await geometryOf({
      version: 1,
      groups: [{ id: 'col', layout: { name: 'stack' } }],
      nodes: [
        { id: 'c', label: 'c', group: 'col', angle: 30 },
        placed('bar', 300, { shape: 'bar', angle: 30, w: 8, h: 80 }),
      ],
      edges: [],
    });
    expect(angles(stacked)).toEqual({ c: undefined, bar: undefined });
    for (const doc of [
      {
        version: 1,
        kind: 'sequence',
        nodes: [
          { id: 'p', label: 'p', shape: 'lifeline', angle: 30 },
          { id: 'q', label: 'q', shape: 'lifeline' },
        ],
        edges: [{ id: 'm', from: 'p', to: 'q', variant: 'message' }],
      },
      {
        version: 1,
        kind: 'mindmap',
        nodes: [
          { id: 'r', label: 'r', angle: 30 },
          { id: 's', label: 's', angle: 30 },
        ],
        edges: [{ id: 'rs', from: 'r', to: 's' }],
      },
    ] as DiagramDoc[]) {
      const g = await geometryOf(doc);
      expect(g.nodes.every(n => n.angle === undefined)).toBe(true);
    }
    // Nor under a host layout that places its own nodes, drawn from places.
    const own: LayoutEngine = {
      name: 'custom:grid',
      editing: { byPosition: false },
      run: async d => ({
        doc: {
          ...d,
          nodes: d.nodes.map((n, i) => ({ ...n, x: i * 200, y: 0 })),
        },
        edges: [],
      }),
    };
    const hosted: DiagramDoc = {
      version: 1,
      layout: 'custom:grid',
      nodes: [placed('a', 0, { angle: 30 }), { id: 'b', label: 'b', angle: 9 }],
      edges: [],
    };
    for (const nodes of [hosted.nodes, hosted.nodes.slice(0, 1)]) {
      const d = { ...hosted, nodes };
      const out = await layoutDoc(d, testSizes(d), { layouts: [own] });
      expect(out.ok && out.geometry.nodes.map(n => n.angle)).toEqual(
        nodes.map(() => undefined)
      );
    }
  });

  it('is stamped by a fresh tree layout, which gives a turned node the room of its bounds', async () => {
    const doc: DiagramDoc = {
      version: 1,
      kind: 'org',
      nodes: [
        { id: 'r', label: 'Root', w: 160, h: 60 },
        { id: 'a', label: 'Turned', w: 160, h: 60, angle: 30 },
        { id: 'b', label: 'Beside', w: 160, h: 60 },
        { id: 'c', label: 'Under', w: 160, h: 60, shape: 'diamond' },
        {
          id: 'd',
          label: 'Diamond',
          w: 160,
          h: 60,
          shape: 'diamond',
          angle: 200,
        },
      ],
      edges: [
        { id: 'ra', from: 'r', to: 'a' },
        { id: 'rb', from: 'r', to: 'b' },
        { id: 'ac', from: 'a', to: 'c' },
        { id: 'bd', from: 'b', to: 'd' },
      ],
    };
    const out = await layoutDoc(doc, testSizes(doc));
    if (!out.ok) throw new Error(out.reason);
    expect(out.method).toBe('tree');
    const g = out.geometry;
    expect(angles(g)).toEqual({
      r: undefined,
      a: 30,
      b: undefined,
      c: undefined,
      d: 200,
    });
    const box = (id: string) => g.nodes.find(n => n.id === id) as never;
    // The box before turning keeps its size and stands in the middle of
    // the room it took, which no other node's room overlaps.
    expect(box('a')).toMatchObject({ w: 160, h: 60 });
    const rooms = g.nodes.map(n => rotatedBounds(n as never));
    for (let i = 0; i < rooms.length; i++)
      for (let j = i + 1; j < rooms.length; j++) {
        const p = rooms[i] as Rect;
        const q = rooms[j] as Rect;
        const apart =
          p.x + p.w <= q.x + 0.01 ||
          q.x + q.w <= p.x + 0.01 ||
          p.y + p.h <= q.y + 0.01 ||
          q.y + q.h <= p.y + 0.01;
        expect(apart, `${i} and ${j}`).toBe(true);
      }
    // Every one of the tree's own lines ends on the turned outline: on its
    // edge and not inside it.
    const shapes = shapeRegistry();
    for (const e of doc.edges) {
      const path = g.edges.find(x => x.id === e.id);
      if (!path) throw new Error(e.id);
      for (const [id, at, from] of [
        [e.from, path.points[0], path.points[1]],
        [e.to, path.points.at(-1), path.points.at(-2)],
      ] as const) {
        const n = doc.nodes.find(x => x.id === id) as DiagramNode;
        const polys = placedOutline(shapes.get(n.shape), n, box(id));
        const p = at as Point;
        const q = from as Point;
        const ts = lineCrossings(polys, q, { x: p.x - q.x, y: p.y - q.y });
        expect(
          ts.some(t => Math.abs(t - 1) < 0.01),
          `${e.id} at ${id}`
        ).toBe(true);
        expect(insideOutline(polys, q), `${e.id} near ${id}`).toBe(false);
      }
    }
  });

  it('lays a flowchart with turned nodes out afresh by their bounds, with ELK routes and the router', async () => {
    const doc: DiagramDoc = {
      version: 1,
      kind: 'flowchart',
      nodes: [
        { id: 'start', label: 'Start', shape: 'stadium' },
        { id: 'a', label: 'Turned a little', w: 180, h: 60, angle: 30 },
        { id: 'ask', label: 'Ready?', shape: 'diamond', angle: 45 },
        { id: 'b', label: 'Side', w: 160, h: 50 },
        { id: 'c', label: 'On its side', w: 200, h: 50, angle: 90 },
        { id: 'end', label: 'End', shape: 'stadium' },
      ],
      edges: [
        { id: 'e1', from: 'start', to: 'a' },
        { id: 'e2', from: 'a', to: 'ask' },
        { id: 'e3', from: 'ask', to: 'b', label: 'no' },
        { id: 'e4', from: 'ask', to: 'c', label: 'yes' },
        { id: 'e5', from: 'b', to: 'end' },
        { id: 'e6', from: 'c', to: 'end' },
      ],
    };
    for (const routes of ['elk', 'router', 'auto'] as const) {
      const out = await layoutDoc(doc, testSizes(doc), { routes });
      if (!out.ok) throw new Error(out.reason);
      expect(out.method).toBe('layered');
      const g = out.geometry;
      expect(angles(g)).toMatchObject({ a: 30, ask: 45, c: 90 });
      // The box before turning keeps its size.
      expect(g.nodes.find(n => n.id === 'c')).toMatchObject({ w: 200, h: 50 });
      expectApart(g);
      expectEndsOnOutlines(doc, g);
      // The bounds of the whole drawing hold every turned corner.
      for (const n of g.nodes)
        for (const p of rotatedCorners(n)) {
          expect(p.x).toBeGreaterThanOrEqual(g.bounds.x - 0.01);
          expect(p.y).toBeGreaterThanOrEqual(g.bounds.y - 0.01);
          expect(p.x).toBeLessThanOrEqual(g.bounds.x + g.bounds.w + 0.01);
          expect(p.y).toBeLessThanOrEqual(g.bounds.y + g.bounds.h + 0.01);
        }
    }
  });

  it('lets the keeper place a node beside a turned one by its bounds', async () => {
    const doc: DiagramDoc = {
      version: 1,
      direction: 'LR',
      nodes: [
        { id: 'a', label: 'Turned', x: 0, y: 0, w: 200, h: 60, angle: 45 },
        { id: 'b', label: 'New' },
        { id: 'c', label: 'Also new', angle: 90, w: 160, h: 40 },
      ],
      edges: [
        { id: 'ab', from: 'a', to: 'b' },
        { id: 'ac', from: 'a', to: 'c' },
      ],
    };
    const out = await layoutDoc(doc, testSizes(doc));
    if (!out.ok) throw new Error(out.reason);
    expect(out.method).toBe('arranged');
    const g = out.geometry;
    // The pinned node keeps its own box exactly.
    expect(g.nodes.find(n => n.id === 'a')).toMatchObject({
      x: 0,
      y: 0,
      w: 200,
      h: 60,
      angle: 45,
    });
    expectApart(g);
    expectEndsOnOutlines(doc, g);
    // Laid out again from where it was drawn, nothing moves.
    const again = await layoutDoc(doc, testSizes(doc), { previous: g });
    if (!again.ok) throw new Error(again.reason);
    expect(again.geometry.nodes).toEqual(g.nodes);
  });

  it('says once when a host layout that sets every place draws turned nodes unturned', async () => {
    const grid: LayoutEngine = {
      name: 'custom:grid',
      editing: { byPosition: false },
      run: async d => ({
        doc: {
          ...d,
          nodes: d.nodes.map((n, i) => ({ ...n, x: i * 200, y: 0 })),
        },
      }),
    };
    const doc: DiagramDoc = {
      version: 1,
      layout: 'custom:grid',
      nodes: [
        { id: 'a', label: 'a', angle: 30 },
        { id: 'b', label: 'b', angle: 60 },
        { id: 'c', label: 'c' },
      ],
      edges: [],
    };
    const out = await layoutDoc(doc, testSizes(doc), { layouts: [grid] });
    if (!out.ok) throw new Error(out.reason);
    expect(angles(out.geometry)).toEqual({
      a: undefined,
      b: undefined,
      c: undefined,
    });
    const said = out.notes.filter(n => n.code === 'angle-not-drawn');
    expect(said).toHaveLength(1);
    expect(said[0]).toMatchObject({ id: 'a' });
    expect(said[0]?.message).toContain('a, b');
  });

  it('changes nothing in the corpus when every node says angle 0', async () => {
    const files = listFiles(here('../../../../corpus/json'), '.json');
    expect(files.length).toBeGreaterThan(20);
    for (const file of files) {
      const doc = JSON.parse(readText(file)) as DiagramDoc;
      const zero = {
        ...doc,
        nodes: doc.nodes.map(n => ({ ...n, angle: 0 })),
      };
      const a = await layoutDoc(doc, testSizes(doc));
      const b = await layoutDoc(zero, testSizes(zero));
      expect(JSON.stringify(b), file).toBe(JSON.stringify(a));
    }
  }, 120_000);
});
