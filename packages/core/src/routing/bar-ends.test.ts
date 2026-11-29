import { describe, expect, it } from 'vitest';

import type { EdgePath, Geometry, NodeBox } from '../geometry/types';
import { layoutDoc } from '../layout/layout-doc';
import { geometryProblems } from '../layout/test-checks';
import { testSizes } from '../layout/test-sizes';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramNode,
  Point,
} from '../model/types';
import { nodeAnchors } from '../shapes/ports';
import { shapeRegistry } from '../shapes/registry';
import { createEditRouter } from './edit-router';
import { fixedEndNear } from './end-point';
import { busKey } from './ends';
import { routeDoc } from './route-doc';
import { routingProblems } from './test-checks';

/* A fork or join bar takes lines only along its two long sides, spread
   evenly along each in the order of their other ends, whichever drawer
   draws them. */

const SHAPES = shapeRegistry();

async function drawn(d: DiagramDoc): Promise<Geometry> {
  const sizes = testSizes(d, SHAPES);
  const out = await layoutDoc(d, sizes, { shapes: SHAPES });
  if (!out.ok) throw new Error(`not laid out: ${out.reason}`);
  expect(geometryProblems(d, out.geometry, SHAPES, sizes)).toEqual([]);
  expect(routingProblems(d, out.geometry)).toEqual([]);
  return out.geometry;
}

function path(g: Geometry, id: string): EdgePath {
  const e = g.edges.find(x => x.id === id);
  if (!e) throw new Error(`no edge ${id}`);
  return e;
}

function box(g: Geometry, id: string): NodeBox {
  const n = g.nodes.find(x => x.id === id);
  if (!n) throw new Error(`no node ${id}`);
  return n;
}

/** The end of `e` on the bar. */
function onBar(g: Geometry, e: DiagramEdge): Point {
  const p = path(g, e.id).points;
  return (e.from === 'bar' ? p[0] : p.at(-1)) as Point;
}

/** A wide fork with one line in from above and five out to nodes below,
 *  listed out of their order along the bar. */
function fork(edge: Partial<DiagramEdge> = {}): DiagramDoc {
  const xs = [400, 0, 200, 800, 600];
  return {
    version: 1,
    nodes: [
      { id: 'in', x: 340, y: 0 },
      { id: 'bar', shape: 'bar', x: 300, y: 200, w: 300, h: 10 },
      ...xs.map((x, i) => ({ id: `n${i}`, x, y: 400 })),
    ],
    edges: [
      { id: 'in', from: 'in', to: 'bar' },
      ...xs.map((_, i) => ({ id: `e${i}`, from: 'bar', to: `n${i}`, ...edge })),
    ],
  };
}

describe('lines on a fork or join bar', () => {
  it('spreads five lines evenly along one long side, in order', async () => {
    for (const routing of ['orthogonal', 'straight'] as const) {
      const doc = fork({ routing });
      const g = await drawn(doc);
      const bar = box(g, 'bar');
      const outs = doc.edges.filter(e => e.from === 'bar');
      const ends = outs.map(e => onBar(g, e));
      for (const p of ends) expect(p.y).toBe(bar.y + bar.h);
      // n1 (x 0), n2, n0, n4, n3 (x 800): one sixth of the bar apart.
      const order = ['e1', 'e2', 'e0', 'e4', 'e3'];
      order.forEach((id, n) => {
        const e = outs.find(x => x.id === id) as DiagramEdge;
        expect(onBar(g, e).x, `${routing} ${id}`).toBeCloseTo(
          bar.x + (bar.w * (n + 1)) / 6,
          1
        );
      });
      // The line in comes to the middle of the top.
      const p = onBar(g, doc.edges[0] as DiagramEdge);
      expect(p).toEqual({ x: bar.x + bar.w / 2, y: bar.y });
    }
  });

  it('never gathers lines that name a long side at one point', async () => {
    const doc = fork({ fromPort: 'bottom' });
    for (const e of doc.edges)
      expect(busKey(e, 'from', doc, SHAPES)).toBeUndefined();
    const g = await drawn(doc);
    const xs = doc.edges.slice(1).map(e => onBar(g, e).x);
    expect(new Set(xs).size).toBe(5);
  });

  it('moves a line named on a short side to a long side', async () => {
    const doc = fork({ fromPort: 'left' });
    const g = await drawn(doc);
    const bar = box(g, 'bar');
    for (const e of doc.edges.slice(1)) {
      const p = onBar(g, e);
      expect(p.y).toBe(bar.y + bar.h);
      expect(p.x).toBeGreaterThan(bar.x);
      expect(p.x).toBeLessThan(bar.x + bar.w);
    }
    // With a place off the middle: the nearer long side.
    const up = fork();
    up.edges[1] = {
      ...(up.edges[1] as DiagramEdge),
      fromPort: 'right',
      fromAt: 0.2,
    };
    const h = await drawn(up);
    expect(onBar(h, up.edges[1] as DiagramEdge).y).toBe(box(h, 'bar').y);
  });

  it('keeps a place the document gives on a long side', async () => {
    const doc = fork();
    doc.edges[1] = {
      ...(doc.edges[1] as DiagramEdge),
      fromPort: 'bottom',
      fromAt: 0.9,
    };
    const g = await drawn(doc);
    const bar = box(g, 'bar');
    expect(onBar(g, doc.edges[1] as DiagramEdge)).toEqual({
      x: bar.x + bar.w * 0.9,
      y: bar.y + bar.h,
    });
  });

  it('uses the left and right sides of a tall bar', async () => {
    const doc: DiagramDoc = {
      version: 1,
      direction: 'LR',
      nodes: [
        { id: 'a', x: 0, y: 0 },
        { id: 'b', x: 0, y: 300 },
        { id: 'bar', shape: 'bar', x: 300, y: 50, w: 10, h: 300 },
        { id: 'c', x: 500, y: 150 },
      ],
      edges: [
        { id: 'ab', from: 'a', to: 'bar', toPort: 'top' },
        { id: 'bb', from: 'b', to: 'bar' },
        { id: 'out', from: 'bar', to: 'c' },
      ],
    };
    const g = await drawn(doc);
    const bar = box(g, 'bar');
    const [ab, bb, out] = doc.edges as [DiagramEdge, DiagramEdge, DiagramEdge];
    expect(onBar(g, ab)).toEqual({ x: bar.x, y: bar.y + bar.h / 3 });
    expect(onBar(g, bb)).toEqual({ x: bar.x, y: bar.y + (2 * bar.h) / 3 });
    expect(onBar(g, out)).toEqual({ x: bar.x + bar.w, y: bar.y + bar.h / 2 });
  });

  it('offers only the long sides to the editor', () => {
    const bar: DiagramNode = {
      id: 'bar',
      shape: 'bar',
      x: 0,
      y: 0,
      w: 150,
      h: 12,
    };
    expect(nodeAnchors(SHAPES, bar).map(a => a.name)).toEqual([
      'top',
      'bottom',
    ]);
    expect(
      nodeAnchors(SHAPES, { ...bar, w: 12, h: 150 }).map(a => a.name)
    ).toEqual(['left', 'right']);
    // Beside a short end the slide stays on a long side, along its length.
    const rect = { x: 0, y: 0, w: 150, h: 12 };
    const near = fixedEndNear(SHAPES, bar, rect, { x: -6, y: 6 }, 40);
    expect(near?.side === 'top' || near?.side === 'bottom').toBe(true);
    expect(near?.at).toBe(0);
  });

  it('spreads the ends again in the editor when an end moves past another', async () => {
    const doc = fork();
    const g = await drawn(doc);
    const sizes = testSizes(doc, SHAPES);
    const r = createEditRouter(doc, g, sizes, { shapes: SHAPES });
    // n1, at the far left, moves to the far right: every other end on the
    // bottom shifts one place left, though their lines did not move.
    r.move([{ id: 'n1', x: 1000, y: 400 }]);
    r.settle();
    const moved = {
      ...g,
      nodes: g.nodes.map(n => (n.id === 'n1' ? { ...n, x: 1000 } : n)),
      edges: r.paths(),
    };
    const fresh = routeDoc(
      {
        ...doc,
        nodes: doc.nodes.map(n => (n.id === 'n1' ? { ...n, x: 1000 } : n)),
      },
      moved,
      sizes,
      { shapes: SHAPES }
    );
    for (const e of doc.edges.slice(1))
      expect(onBar(moved, e), e.id).toEqual(
        onBar({ ...moved, edges: fresh }, e)
      );
  });
});
