import { describe, expect, it } from 'vitest';

import type { EdgePath, Geometry, NodeBox } from '../geometry/types';
import { layoutDoc } from '../layout/layout-doc';
import { geometryProblems } from '../layout/test-checks';
import { testSizes } from '../layout/test-sizes';
import type { DiagramDoc, Point } from '../model/types';
import { shapeRegistry } from '../shapes/registry';
import type { ShapeDefinition } from '../shapes/types';
import { createEditRouter } from './edit-router';
import { routeDoc } from './route-doc';
import { routingProblems } from './test-checks';

/* A drag simulated frame by frame: the node moves a little each frame,
   the router gets a frame's worth of work, and on drop everything settles.
   Whatever happens in between, the end state must be as clean as a fresh
   route, and only edges the drag touched may change. */

const GATE: ShapeDefinition = {
  name: 'custom:gate',
  size: { w: 100, h: 60 },
  outline: (w, h) =>
    `M0,0 L${w * 0.7},0 L${w},${h / 2} L${w * 0.7},${h} L0,${h} Z`,
  ports: [{ name: 'out', x: 1, y: 0.5, dir: 'right' }],
};

const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', x: 0, y: 0 },
    { id: 'b', x: 300, y: 0 },
    { id: 'c', x: 0, y: 200 },
    { id: 'd', x: 300, y: 200, shape: 'diamond' },
    { id: 'far1', x: 0, y: 600 },
    { id: 'far2', x: 300, y: 600 },
    { id: 'g', shape: 'custom:gate', x: 600, y: 0 },
  ],
  edges: [
    { id: 'ab', from: 'a', to: 'b', label: 'go' },
    { id: 'cd', from: 'c', to: 'd', label: 'then' },
    { id: 'ad', from: 'a', to: 'd' },
    { id: 'far', from: 'far1', to: 'far2', label: 'away' },
    { id: 'gb', from: 'g', to: 'b', fromPort: 'out' },
    { id: 'curve', from: 'c', to: 'b', routing: 'curved' },
  ],
};

function setup() {
  const shapes = shapeRegistry([GATE]);
  const sizes = testSizes(DOC, shapes);
  return { shapes, sizes };
}

async function laid(doc: DiagramDoc): Promise<Geometry> {
  const { shapes, sizes } = setup();
  const out = await layoutDoc(doc, sizes, { shapes });
  if (!out.ok) throw new Error('not laid out');
  return out.geometry;
}

function at(doc: DiagramDoc, id: string, x: number, y: number): DiagramDoc {
  return {
    ...doc,
    nodes: doc.nodes.map(n => (n.id === id ? { ...n, x, y } : n)),
  };
}

describe('the editing router', () => {
  it('starts from the same paths as a single route', async () => {
    const { shapes, sizes } = setup();
    const g = await laid(DOC);
    const r = createEditRouter(DOC, g, sizes, { shapes });
    expect(r.paths()).toEqual(routeDoc(DOC, g, sizes, { shapes }));
  });

  it('follows a dragged node and settles clean on drop', async () => {
    const { shapes, sizes } = setup();
    const g = await laid(DOC);
    const r = createEditRouter(DOC, g, sizes, { shapes });
    const before = new Map(r.paths().map(p => [p.id, p]));
    const touched = new Set<string>();
    const start = g.nodes.find(n => n.id === 'b') as NodeBox;
    let x = start.x;
    let y = start.y;
    for (let frame = 0; frame < 20; frame++) {
      x += 7;
      y += 11;
      r.move([{ id: 'b', x, y }]);
      // A tight frame: one edge per step.
      const { changed } = r.step(() => true);
      for (const p of changed) touched.add(p.id);
      // Every path shown mid-drag still ends at the moved node.
      for (const p of r.paths().filter(q => q.id === 'ab' || q.id === 'gb')) {
        const end = p.points[p.points.length - 1] as Point;
        expect(end.x).toBeGreaterThanOrEqual(x - 0.5);
        expect(end.x).toBeLessThanOrEqual(x + start.w + 0.5);
      }
    }
    for (const p of r.settle()) touched.add(p.id);
    expect(touched.has('ab')).toBe(true);
    expect(touched.has('gb')).toBe(true);
    expect(touched.has('curve')).toBe(true);
    expect(touched.has('far')).toBe(false);
    expect(r.paths().find(p => p.id === 'far')).toEqual(before.get('far'));

    // The end state is as clean as a fresh layout of the moved document.
    const moved = at(DOC, 'b', x, y);
    const geometry: Geometry = {
      ...g,
      nodes: g.nodes.map(n => (n.id === 'b' ? { ...n, x, y } : n)),
      edges: r.paths(),
    };
    expect(geometryProblems(moved, geometry, shapes, sizes)).toEqual([]);
    expect(routingProblems(moved, geometry)).toEqual([]);
  });

  it('carries a named port along with its node', async () => {
    const { shapes, sizes } = setup();
    const g = await laid(DOC);
    const r = createEditRouter(DOC, g, sizes, { shapes });
    r.move([{ id: 'g', x: 640, y: 120 }]);
    r.settle();
    const gb = r.paths().find(p => p.id === 'gb') as EdgePath;
    expect(gb.points[0]).toEqual({ x: 740, y: 150 });
  });

  it('places a moved edge’s label clear of labels that stayed', async () => {
    const { shapes, sizes } = setup();
    const g = await laid(DOC);
    const r = createEditRouter(DOC, g, sizes, { shapes });
    r.move([{ id: 'd', x: 160, y: 320 }]);
    r.settle();
    const geometry: Geometry = {
      ...g,
      nodes: g.nodes.map(n => (n.id === 'd' ? { ...n, x: 160, y: 320 } : n)),
      edges: r.paths(),
    };
    const moved = at(DOC, 'd', 160, 320);
    expect(geometryProblems(moved, geometry, shapes, sizes)).toEqual([]);
  });
});

describe('waypoints set while editing', () => {
  const bent = (doc: DiagramDoc, id: string, waypoints?: Point[]) => ({
    ...doc,
    edges: doc.edges.map(e => {
      if (e.id !== id) return e;
      const { waypoints: _w, ...rest } = e;
      return waypoints ? { ...rest, waypoints } : rest;
    }),
  });

  it('routes an edge through new waypoints as a single route would', async () => {
    const { shapes, sizes } = setup();
    const g = await laid(DOC);
    const r = createEditRouter(DOC, g, sizes, { shapes });
    const waypoints = [
      { x: 80, y: 120 },
      { x: 340, y: 120 },
    ];
    const next = bent(DOC, 'ab', waypoints);
    r.reshape(next.edges.filter(e => e.id === 'ab'));
    r.settle();
    const ab = r.paths().find(p => p.id === 'ab') as EdgePath;
    const fresh = routeDoc(next, g, sizes, { shapes }).find(
      p => p.id === 'ab'
    ) as EdgePath;
    expect(ab.points).toEqual(fresh.points);
    // Each end leaves in line with its waypoint, so the route bends there.
    expect(ab.points).toEqual([
      { x: 80, y: expect.any(Number) },
      ...waypoints,
      { x: 340, y: expect.any(Number) },
    ]);
  });

  it('draws the router’s route again when waypoints are cleared', async () => {
    const { shapes, sizes } = setup();
    const g = await laid(DOC);
    const waypoints = [
      { x: 80, y: 120 },
      { x: 340, y: 120 },
    ];
    const start = bent(DOC, 'ab', waypoints);
    const r = createEditRouter(start, g, sizes, { shapes });
    r.reshape(DOC.edges.filter(e => e.id === 'ab'));
    r.settle();
    const ab = r.paths().find(p => p.id === 'ab') as EdgePath;
    const fresh = routeDoc(DOC, g, sizes, { shapes }).find(
      p => p.id === 'ab'
    ) as EdgePath;
    expect(ab.points).toEqual(fresh.points);
  });

  it('takes the side that comes with a new place along it', async () => {
    const { shapes, sizes } = setup();
    const g = await laid(DOC);
    const r = createEditRouter(DOC, g, sizes, { shapes });
    const next: DiagramDoc = {
      ...DOC,
      edges: DOC.edges.map(e =>
        e.id === 'ab'
          ? {
              ...e,
              waypoints: [{ x: 200, y: 120 }],
              toPort: 'bottom',
              toAt: 0.8,
            }
          : e
      ),
    };
    r.reshape(next.edges.filter(e => e.id === 'ab'));
    r.settle();
    const ab = r.paths().find(p => p.id === 'ab') as EdgePath;
    // The end is at 80% of the bottom side of b, and arrives from below.
    const b = g.nodes.find(n => n.id === 'b') as NodeBox;
    const end = { x: b.x + 0.8 * b.w, y: b.y + b.h };
    expect(ab.points.at(-1)).toEqual(end);
    expect(ab.points.at(-2)).toMatchObject({ x: end.x });
    expect((ab.points.at(-2) as Point).y).toBeGreaterThan(end.y);
  });

  it('draws ends placed a hair out of line as one straight stretch', () => {
    // The places are written to four digits, so the two ends sit 0.004
    // apart across the line: less than the drawing's rounding.
    const nodes = [
      { id: 'a', x: 0, y: 0, w: 120, h: 60 },
      { id: 'b', x: 400, y: 10, w: 120, h: 120 },
    ];
    const doc: DiagramDoc = {
      version: 1,
      nodes,
      edges: [{ id: 'ab', from: 'a', to: 'b' }],
    };
    const g = { nodes, groups: [] };
    const sizes = { edgeLabels: [], groupTitles: [] };
    const placed = {
      ...doc.edges[0],
      id: 'ab',
      from: 'a',
      to: 'b',
      fromPort: 'right' as const,
      fromAt: 0.5,
      toPort: 'left' as const,
      toAt: 0.1667,
    };
    const r = createEditRouter(doc, g, sizes);
    r.reshape([placed]);
    r.settle();
    const straight = [
      { x: 120, y: 30 },
      { x: 400, y: 30 },
    ];
    expect(r.paths()[0]?.points).toEqual(straight);
    expect(routeDoc({ ...doc, edges: [placed] }, g, sizes)[0]?.points).toEqual(
      straight
    );
  });

  it('draws a curved edge through its new waypoints', async () => {
    const { shapes, sizes } = setup();
    const g = await laid(DOC);
    const r = createEditRouter(DOC, g, sizes, { shapes });
    const waypoints = [{ x: 200, y: 400 }];
    r.reshape(
      bent(DOC, 'curve', waypoints).edges.filter(e => e.id === 'curve')
    );
    const step = r.step();
    const curve = step.changed.find(p => p.id === 'curve') as EdgePath;
    expect(curve.points).toContainEqual(waypoints[0]);
  });
});

describe('a collapsed frame', () => {
  it('carries the edges to what it holds when its box moves', async () => {
    const doc: DiagramDoc = {
      version: 1,
      nodes: [
        { id: 'a', x: 0, y: 0 },
        { id: 'm', x: 300, y: 200, group: 'f' },
      ],
      edges: [{ id: 'am', from: 'a', to: 'm' }],
      groups: [{ id: 'f', label: 'Folded', collapsed: true }],
    };
    const shapes = shapeRegistry();
    const sizes = testSizes(doc, shapes);
    const out = await layoutDoc(doc, sizes, { shapes });
    if (!out.ok) throw new Error('not laid out');
    const box = out.geometry.groups.find(g => g.id === 'f');
    if (!box) throw new Error('no box');
    const r = createEditRouter(doc, out.geometry, sizes, { shapes });
    const moved = { ...box, x: box.x + 200 };
    r.move([
      { id: 'f', x: moved.x, y: moved.y },
      { id: 'm', x: 500, y: 200 },
    ]);
    const changed = r.settle();
    const end = changed.find(p => p.id === 'am')?.points.at(-1);
    expect(end).toBeDefined();
    const p = end as Point;
    expect(p.x).toBeGreaterThanOrEqual(moved.x - 0.01);
    expect(p.x).toBeLessThanOrEqual(moved.x + moved.w + 0.01);
    expect(
      [moved.x, moved.x + moved.w].some(x => Math.abs(p.x - x) < 0.01) ||
        [moved.y, moved.y + moved.h].some(y => Math.abs(p.y - y) < 0.01)
    ).toBe(true);
  });
});

describe('the editing router and backdrops', () => {
  it('routes again the edges near a node that is sent behind the lines', () => {
    const doc: DiagramDoc = {
      version: 1,
      nodes: [
        { id: 'a', x: 0, y: 200, w: 80, h: 40 },
        { id: 'mid', x: 200, y: 100, w: 200, h: 240 },
        { id: 'b', x: 600, y: 200, w: 80, h: 40 },
      ],
      edges: [{ id: 'ab', from: 'a', to: 'b' }],
    };
    const boxes = {
      nodes: doc.nodes.map(n => ({
        id: n.id,
        x: n.x as number,
        y: n.y as number,
        w: n.w as number,
        h: n.h as number,
      })),
      groups: [],
    };
    const sizes = { edgeLabels: [], groupTitles: [] };
    const round = createEditRouter(doc, boxes, sizes).paths();
    expect(round[0]?.points.length).toBeGreaterThan(2);
    const behind: DiagramDoc = {
      ...doc,
      nodes: doc.nodes.map(n =>
        n.id === 'mid' ? { ...n, backdrop: true } : n
      ),
    };
    const after = createEditRouter(behind, boxes, sizes, {
      drawn: { doc, boxes, paths: round },
    }).paths();
    expect(after[0]?.points).toEqual([
      { x: 80, y: 220 },
      { x: 600, y: 220 },
    ]);
    // And back in front, round it again.
    const front = createEditRouter(doc, boxes, sizes, {
      drawn: { doc: behind, boxes, paths: after },
    }).paths();
    expect(front[0]?.points.length).toBeGreaterThan(2);
  });
});
