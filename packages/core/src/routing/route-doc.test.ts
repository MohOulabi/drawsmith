import { describe, expect, it } from 'vitest';

import type { EdgePath, Geometry, GroupBox, NodeBox } from '../geometry/types';
import { layoutDoc } from '../layout/layout-doc';
import { geometryProblems } from '../layout/test-checks';
import { testSizes } from '../layout/test-sizes';
import type { DiagramDoc, Point } from '../model/types';
import { shapeRegistry } from '../shapes/registry';
import type { ShapeDefinition } from '../shapes/types';
import { headRun } from './ends';
import { DocRouting } from './input';
import { routeDoc } from './route-doc';
import { routingProblems } from './test-checks';

function doc(d: Omit<DiagramDoc, 'version'>): DiagramDoc {
  return { version: 1, ...d };
}

async function drawn(d: DiagramDoc, shapes = shapeRegistry()) {
  const sizes = testSizes(d, shapes);
  const out = await layoutDoc(d, sizes, { shapes });
  if (!out.ok) throw new Error(`not laid out: ${out.reason}`);
  expect(out.method).toBe('positions');
  expect(geometryProblems(d, out.geometry, shapes, sizes)).toEqual([]);
  expect(routingProblems(d, out.geometry)).toEqual([]);
  return out.geometry;
}

function edge(g: Geometry, id: string): EdgePath {
  const e = g.edges.find(x => x.id === id);
  if (!e) throw new Error(`no edge ${id}`);
  return e;
}

function onRoute(points: Point[], p: Point): boolean {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as Point;
    const b = points[i] as Point;
    const inX =
      Math.min(a.x, b.x) - 0.01 <= p.x && p.x <= Math.max(a.x, b.x) + 0.01;
    const inY =
      Math.min(a.y, b.y) - 0.01 <= p.y && p.y <= Math.max(a.y, b.y) + 0.01;
    if (inX && inY) return true;
  }
  return false;
}

/** A gate with a named output on its right and input on its left. */
const GATE: ShapeDefinition = {
  name: 'custom:gate',
  size: { w: 100, h: 60 },
  outline: (w, h) =>
    `M0,0 L${w * 0.7},0 L${w},${h / 2} L${w * 0.7},${h} L0,${h} Z`,
  ports: [
    { name: 'in', x: 0, y: 0.25, dir: 'left' },
    { name: 'out', x: 1, y: 0.5, dir: 'right' },
  ],
};

describe('routing a document over its positions', () => {
  it('goes around a node in the way', async () => {
    const g = await drawn(
      doc({
        nodes: [
          { id: 'a', x: 0, y: 0 },
          { id: 'block', x: 200, y: 0 },
          { id: 'b', x: 400, y: 0 },
        ],
        edges: [{ id: 'ab', from: 'a', to: 'b' }],
      })
    );
    expect(edge(g, 'ab').points.length).toBeGreaterThan(2);
  });

  it('passes through each waypoint, in order', async () => {
    const waypoints = [
      { x: 300, y: 200 },
      { x: 500, y: 200 },
    ];
    const g = await drawn(
      doc({
        nodes: [
          { id: 'a', x: 0, y: 0 },
          { id: 'b', x: 600, y: 0 },
        ],
        edges: [{ id: 'ab', from: 'a', to: 'b', waypoints }],
      })
    );
    const pts = edge(g, 'ab').points;
    for (const w of waypoints) expect(onRoute(pts, w)).toBe(true);
  });

  it('keeps to the sides fromPort and toPort name', async () => {
    const g = await drawn(
      doc({
        nodes: [
          { id: 'a', x: 0, y: 0, w: 100, h: 50 },
          { id: 'b', x: 300, y: 0, w: 100, h: 50 },
        ],
        edges: [
          { id: 'ab', from: 'a', to: 'b', fromPort: 'top', toPort: 'bottom' },
        ],
      })
    );
    const pts = edge(g, 'ab').points;
    expect(pts[0]?.y).toBe(0);
    expect(pts[1]?.y).toBeLessThan(0);
    expect(pts[pts.length - 1]?.y).toBe(50);
    expect(pts[pts.length - 2]?.y).toBeGreaterThan(50);
  });

  it('ends at a named port of the shape, leaving the way it faces', async () => {
    const shapes = shapeRegistry([GATE]);
    const g = await drawn(
      doc({
        nodes: [
          { id: 'g', shape: 'custom:gate', x: 0, y: 0 },
          { id: 'h', shape: 'custom:gate', x: 300, y: 100 },
        ],
        edges: [{ id: 'e', from: 'g', to: 'h', fromPort: 'out', toPort: 'in' }],
      }),
      shapes
    );
    const pts = edge(g, 'e').points;
    expect(pts[0]).toEqual({ x: 100, y: 30 });
    expect(pts[1]?.y).toBe(30);
    expect(pts[1]?.x).toBeGreaterThan(100);
    expect(pts[pts.length - 1]).toEqual({ x: 300, y: 115 });
    expect(pts[pts.length - 2]?.x).toBeLessThan(300);
  });

  it('bows a self-loop out of the side it names', async () => {
    for (const loopSide of ['left', 'right'] as const) {
      const g = await drawn(
        doc({
          nodes: [{ id: 'a', x: 0, y: 0, w: 100, h: 60 }],
          edges: [{ id: 'loop', from: 'a', to: 'a', loopSide }],
        })
      );
      const xs = edge(g, 'loop').points.map(p => p.x);
      if (loopSide === 'right') expect(Math.max(...xs)).toBeGreaterThan(100);
      else expect(Math.min(...xs)).toBeLessThan(0);
    }
  });

  it('routes edges to and from groups, and between a group and a member', async () => {
    const g = await drawn(
      doc({
        nodes: [
          { id: 'a', x: 0, y: 0, group: 'outer' },
          { id: 'b', x: 0, y: 200, group: 'inner' },
          { id: 'c', x: 500, y: 100 },
        ],
        groups: [
          { id: 'outer', label: 'Outer' },
          { id: 'inner', label: 'Inner', group: 'outer' },
        ],
        edges: [
          { id: 'to-group', from: 'c', to: 'inner' },
          { id: 'from-group', from: 'outer', to: 'c' },
          { id: 'member', from: 'outer', to: 'a' },
          { id: 'nested', from: 'a', to: 'b' },
        ],
      })
    );
    const outer = g.groups.find(x => x.id === 'outer') as GroupBox;
    const inner = g.groups.find(x => x.id === 'inner') as GroupBox;
    const a = g.nodes.find(n => n.id === 'a') as NodeBox;
    // Inner sits inside outer; the edge from outer to its member stays
    // inside the outer frame.
    expect(inner.x).toBeGreaterThanOrEqual(outer.x);
    for (const p of edge(g, 'member').points) {
      expect(p.x).toBeGreaterThanOrEqual(outer.x - 0.01);
      expect(p.x).toBeLessThanOrEqual(outer.x + outer.w + 0.01);
    }
    const last = edge(g, 'member').points.at(-1) as Point;
    expect(last.y === a.y || last.x === a.x || last.x === a.x + a.w).toBe(true);
  });

  it('keeps a run for each head, longer for a longer head', async () => {
    const d = doc({
      nodes: [
        { id: 'a', x: 0, y: 0 },
        { id: 'b', x: 300, y: 200 },
        { id: 'c', x: 600, y: 0 },
      ],
      edges: [
        { id: 'plain', from: 'a', to: 'b' },
        { id: 'diamond', from: 'c', to: 'b', toHead: 'diamond' },
        {
          id: 'thick',
          from: 'b',
          to: 'a',
          fromHead: 'solid',
          style: { strokeWidth: 6 },
        },
      ],
    });
    const g = await drawn(d);
    expect(headRun('diamond', 1.6)).toBeGreaterThan(headRun('solid', 1.6) ?? 0);
    expect(headRun('solid', 6)).toBeGreaterThan(headRun('solid', 1.6) ?? 0);
    expect(edge(g, 'diamond').points.length).toBeGreaterThan(2);
  });

  it('gives straight and curved edges the plain line, through nodes if need be', async () => {
    const d = doc({
      nodes: [
        { id: 'a', x: 0, y: 0 },
        { id: 'block', x: 200, y: 0 },
        { id: 'b', x: 400, y: 0 },
      ],
      edges: [
        { id: 's', from: 'a', to: 'b', routing: 'straight' },
        { id: 'c', from: 'a', to: 'b', routing: 'curved' },
      ],
    });
    const g = await drawn(d);
    expect(edge(g, 's').points).toHaveLength(2);
    expect(edge(g, 'c').points).toHaveLength(2);
  });

  it('routes edges to what a collapsed frame holds to its box', async () => {
    const d = doc({
      nodes: [
        { id: 'a', x: 0, y: 0 },
        { id: 'm1', x: 300, y: 200, group: 'f' },
        { id: 'm2', x: 300, y: 320, group: 'inner' },
        { id: 'b', x: 700, y: 260 },
      ],
      edges: [
        { id: 'in', from: 'a', to: 'm1', toPort: 'left', toAt: 0.1 },
        { id: 'out', from: 'm2', to: 'b' },
        { id: 'inside', from: 'm1', to: 'm2' },
        { id: 'loose', from: 'a', to: 'b', fromPort: 'bottom', toPort: 'left' },
      ],
      groups: [
        { id: 'f', label: 'Folded', collapsed: true },
        { id: 'inner', group: 'f' },
      ],
    });
    const sizes = testSizes(d, shapeRegistry());
    const out = await layoutDoc(d, sizes, { shapes: shapeRegistry() });
    if (!out.ok) throw new Error(out.reason);
    const box = out.geometry.groups.find(f => f.id === 'f');
    if (!box) throw new Error('no box for the collapsed frame');
    expect(out.geometry.edges.map(e => e.id)).toEqual(['in', 'out', 'loose']);
    const onBox = (p: Point | undefined) =>
      !!p &&
      p.x >= box.x - 0.01 &&
      p.x <= box.x + box.w + 0.01 &&
      p.y >= box.y - 0.01 &&
      p.y <= box.y + box.h + 0.01 &&
      (Math.abs(p.x - box.x) < 0.01 ||
        Math.abs(p.x - box.x - box.w) < 0.01 ||
        Math.abs(p.y - box.y) < 0.01 ||
        Math.abs(p.y - box.y - box.h) < 0.01);
    // The place goes with the side: the end meets the frame's box where
    // the router puts it.
    expect(onBox(edge(out.geometry, 'in').points.at(-1))).toBe(true);
    const folded = new DocRouting(d, out.geometry, sizes).input();
    expect(folded.edges.find(e => e.id === 'in')?.to).toEqual({
      id: 'f',
      run: 22,
      width: 10.36,
    });
    expect(onBox(edge(out.geometry, 'out').points[0])).toBe(true);
    // The box is in the way of other edges, as a node is.
    const loose = edge(out.geometry, 'loose').points;
    for (let i = 1; i < loose.length; i++) {
      const p = loose[i - 1] as Point;
      const q = loose[i] as Point;
      const crosses =
        Math.max(p.x, q.x) > box.x + 0.01 &&
        Math.min(p.x, q.x) < box.x + box.w - 0.01 &&
        Math.max(p.y, q.y) > box.y + 0.01 &&
        Math.min(p.y, q.y) < box.y + box.h - 0.01;
      expect(crosses).toBe(false);
    }
  });

  it('leaves out hidden edges and edges to hidden nodes', async () => {
    const g = await drawn(
      doc({
        nodes: [
          { id: 'a', x: 0, y: 0 },
          { id: 'b', x: 300, y: 0 },
          { id: 'gone', x: 0, y: 200, hidden: true },
        ],
        edges: [
          { id: 'shown', from: 'a', to: 'b' },
          { id: 'hidden', from: 'a', to: 'b', hidden: true },
          { id: 'to-hidden', from: 'a', to: 'gone' },
        ],
      })
    );
    expect(g.edges.map(e => e.id)).toEqual(['shown']);
  });

  it('puts a label on a slot clear of nodes, and branch labels by their branch', async () => {
    const g = await drawn(
      doc({
        nodes: [
          { id: 'q', shape: 'diamond', x: 200, y: 0 },
          { id: 'yes', x: 0, y: 300 },
          { id: 'no', x: 400, y: 300 },
        ],
        edges: [
          { id: 'y', from: 'q', to: 'yes', label: 'Yes' },
          { id: 'n', from: 'q', to: 'no', label: 'No' },
        ],
      })
    );
    for (const id of ['y', 'n']) {
      const e = edge(g, id);
      const l = e.label;
      if (!l) throw new Error('no label');
      expect(onRoute(e.points, { x: l.x + l.w / 2, y: l.y + l.h / 2 })).toBe(
        true
      );
      // Nearer the decision than the far end.
      expect(l.y).toBeLessThan(150);
    }
  });

  it('rounds every number to hundredths', () => {
    const d = doc({
      nodes: [
        { id: 'a', shape: 'circle', x: 0.123, y: 0.456 },
        { id: 'b', shape: 'diamond', x: 301.789, y: 177.3 },
      ],
      edges: [{ id: 'ab', from: 'a', to: 'b', label: 'x' }],
    });
    const sizes = testSizes(d);
    const nodes = d.nodes.map(n => ({
      id: n.id,
      x: n.x as number,
      y: n.y as number,
      w: 80,
      h: 80,
    }));
    const paths = routeDoc(d, { nodes, groups: [] }, sizes);
    const all = paths.flatMap(p => [
      ...p.points.flatMap(q => [q.x, q.y]),
      ...(p.label ? [p.label.x, p.label.y, p.label.w, p.label.h] : []),
    ]);
    for (const v of all) expect(Math.round(v * 100) / 100).toBe(v);
  });

  it('turns ports, runs, waypoints and loop sides into the router input', () => {
    const shapes = shapeRegistry([GATE]);
    const d = doc({
      nodes: [
        { id: 'g', shape: 'custom:gate', x: 0, y: 0 },
        { id: 'r', x: 300, y: 0, style: { radius: 0 } },
        { id: 'd', shape: 'diamond', x: 0, y: 300 },
      ],
      edges: [
        { id: 'a', from: 'g', to: 'r', fromPort: 'out', toPort: 'left' },
        { id: 'b', from: 'r', to: 'r', loopSide: 'left', toHead: 'none' },
        { id: 'c', from: 'd', to: 'r', waypoints: [{ x: 200, y: 400 }] },
        { id: 'd', from: 'd', to: 'r', routing: 'curved' },
        {
          id: 'e',
          from: 'r',
          to: 'd',
          fromPort: 'bottom',
          fromAt: 0.25,
          toPort: 'right',
          toAt: 0,
        },
      ],
    });
    const r = new DocRouting(
      d,
      {
        nodes: [
          { id: 'g', x: 0, y: 0, w: 100, h: 60 },
          { id: 'r', x: 300, y: 0, w: 120, h: 60 },
          { id: 'd', x: 0, y: 300, w: 100, h: 80 },
        ],
        groups: [],
      },
      testSizes(d, shapes),
      { shapes }
    );
    const input = r.input();
    // A sharp rectangle needs no outline; anything else gives one.
    expect(input.obstacles.find(o => o.id === 'r')?.outline).toBeUndefined();
    expect(input.obstacles.find(o => o.id === 'd')?.outline).toBeDefined();
    expect(input.edges.map(e => e.id)).toEqual(['a', 'b', 'c', 'e']);
    const [a, b, c, e] = input.edges;
    // A side with a place is an exact port at the point on the outline: a
    // quarter along the rectangle's bottom; and on the right side of a
    // diamond wider than it is tall, whose outline nowhere faces right
    // within 45 degrees, its right corner.
    expect(e?.from).toEqual({
      id: 'r',
      run: 12,
      port: { x: 330, y: 60 },
      sides: ['bottom'],
    });
    // A solid head: 9 across at this stroke, with its outline.
    expect(e?.to).toEqual({
      id: 'd',
      run: 22,
      width: 10.36,
      port: { x: 100, y: 340 },
      sides: ['right'],
    });
    expect(a?.from).toEqual({
      id: 'g',
      run: 12,
      port: { x: 100, y: 30 },
      sides: ['right'],
    });
    // A side with no place wishes its middle, shared with the others.
    expect(a?.to).toEqual({
      id: 'r',
      run: 22,
      width: 10.36,
      sides: ['left'],
      middle: true,
    });
    expect(b?.loopSide).toBe('left');
    expect(b?.to.run).toBe(12);
    expect(c?.waypoints).toEqual([{ x: 200, y: 400 }]);
  });
});
