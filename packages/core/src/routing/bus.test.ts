import { describe, expect, it } from 'vitest';

import type { Geometry } from '../geometry/types';
import type { DiagramDoc, DiagramEdge, DiagramNode } from '../model/types';
import { overlapPairs } from '../router/test-checks';
import { shapeRegistry } from '../shapes/registry';
import { busesOf, busRuns } from './bus';
import { BUS_HEADS, busKey } from './ends';
import { routeDoc } from './route-doc';
import {
  crowdedSides,
  labelsOnOtherLines,
  overlappingSegments,
} from './test-checks';

const shapes = shapeRegistry();

const node = (id: string, x = 0, y = 0, extra: Partial<DiagramNode> = {}) => ({
  id,
  label: id,
  x,
  y,
  w: 120,
  h: 50,
  ...extra,
});

function doc(
  edges: DiagramEdge[],
  extra: Partial<DiagramDoc> = {}
): DiagramDoc {
  return {
    version: 1,
    nodes: [
      node('p', 200, 0),
      node('a', 0, 300),
      node('b', 200, 300),
      node('c', 400, 300),
    ],
    edges,
    ...extra,
  };
}

const line = (id: string, to: string, more: Partial<DiagramEdge> = {}) => ({
  id,
  from: 'p',
  to,
  fromPort: 'bottom' as const,
  toPort: 'top' as const,
  ...more,
});

const key = (e: DiagramEdge, end: 'from' | 'to', d = doc([e])) =>
  busKey(e, end, d, shapes);

describe('busKey', () => {
  it('names the tail of an arrow', () => {
    expect(key(line('x', 'a'), 'from')).toBeDefined();
    // The arrowhead that arrives is never a bus.
    expect(key(line('x', 'a'), 'to')).toBeUndefined();
  });

  it.each(BUS_HEADS)('names a %s end', head => {
    const e = line('x', 'a', { fromHead: head, toHead: 'none' });
    expect(key(e, 'from')).toBeDefined();
  });

  it('names an org chart parent whose lines draw no head', () => {
    const e = line('x', 'a', { toHead: 'none' });
    expect(key(e, 'from', doc([e], { kind: 'org' }))).toBeDefined();
    // Outside an org chart, a line with no head at either end is not.
    expect(key(e, 'from')).toBeUndefined();
    // Nor is the child's end.
    expect(key(e, 'to', doc([e], { kind: 'org' }))).toBeUndefined();
  });

  it.each([
    ['an open head', { fromHead: 'open' as const }],
    ['a cardinality mark', { fromHead: 'oneOrMany' as const }],
    ['a bar', { fromHead: 'bar' as const }],
    ['a cross', { fromHead: 'cross' as const }],
    ['a lollipop', { fromHead: 'lollipop' as const }],
    ['an end label there', { fromLabel: '1' }],
    ['a hidden line', { hidden: true }],
    ['a message', { variant: 'message' as const }],
    ['no named side', { fromPort: undefined }],
  ])('names no end with %s', (_, more) => {
    expect(key(line('x', 'a', more as Partial<DiagramEdge>), 'from')).toBe(
      undefined
    );
  });

  it('names the end of a line bent by hand as it names the line unbent', () => {
    const bent = line('x', 'a', { waypoints: [{ x: 260, y: 150 }] });
    expect(key(bent, 'from')).toBe(key(line('x', 'a'), 'from'));
  });

  it('names no self-loop and no end on a group', () => {
    expect(key(line('x', 'p'), 'from')).toBeUndefined();
    const d: DiagramDoc = {
      ...doc([]),
      groups: [{ id: 'g', label: 'G' }],
      edges: [{ ...line('x', 'a'), from: 'g' }],
    };
    expect(key(d.edges[0] as DiagramEdge, 'from', d)).toBeUndefined();
  });

  it('tells points, kinds, dashes and widths apart, but not colours', () => {
    const base = key(line('x', 'a'), 'from');
    expect(key(line('x', 'b', { style: { color: 'rose' } }), 'from')).toBe(
      base
    );
    for (const more of [
      { fromPort: 'right' as const },
      { fromAt: 0.25 },
      { dash: true },
      { style: { strokeWidth: 3 } },
      { fromHead: 'triangle' as const, toHead: 'none' as const },
      { routing: 'curved' as const },
    ])
      expect(key(line('x', 'b', more), 'from')).not.toBe(base);
    // Equal places on one side are one point.
    expect(key(line('x', 'a', { fromAt: 0.25 }), 'from')).toBe(
      key(line('y', 'b', { fromAt: 0.25 }), 'from')
    );
  });
});

describe('busesOf', () => {
  it('makes a bus of two or more, and none of one', () => {
    expect(busesOf(doc([line('x', 'a')]), shapes).size).toBe(0);
    const buses = busesOf(doc([line('x', 'a'), line('y', 'b')]), shapes);
    expect(buses.get('x')?.from).toBe(buses.get('y')?.from);
    expect(buses.get('x')?.to).toBeUndefined();
  });

  it('lets no line to a far node another line goes to ride it', () => {
    const buses = busesOf(
      doc([line('x', 'a'), line('y', 'a'), line('z', 'b'), line('w', 'c')]),
      shapes
    );
    expect(buses.has('x')).toBe(false);
    expect(buses.has('y')).toBe(false);
    expect(buses.get('z')?.from).toBe(buses.get('w')?.from);
    // What is left must still be two.
    expect(
      busesOf(doc([line('x', 'a'), line('y', 'a'), line('z', 'b')]), shapes)
        .size
    ).toBe(0);
  });

  it('leaves out ends inside a collapsed frame', () => {
    const d = doc([line('x', 'a'), line('y', 'b')]);
    d.nodes = d.nodes.map(n => (n.id === 'p' ? { ...n, group: 'g' } : n));
    d.groups = [{ id: 'g', label: 'G', collapsed: true }];
    expect(busesOf(d, shapes).size).toBe(0);
  });
});

describe('the drawn bus', () => {
  const sizes = { edgeLabels: [], groupTitles: [] };
  const draw = (d: DiagramDoc): Geometry => {
    const boxes = {
      nodes: d.nodes.map(n => ({
        id: n.id,
        x: n.x ?? 0,
        y: n.y ?? 0,
        w: n.w ?? 0,
        h: n.h ?? 0,
      })),
      groups: [],
    };
    return {
      nodes: boxes.nodes,
      groups: [],
      edges: routeDoc(d, boxes, sizes),
      bounds: { x: 0, y: 0, w: 0, h: 0 },
    };
  };

  it('finds the shared run of each member, and the checks pass it', () => {
    const d = doc([line('x', 'a'), line('y', 'b'), line('z', 'c')]);
    const g = draw(d);
    const runs = busRuns(d, g, shapes);
    for (const id of ['x', 'y', 'z']) expect(runs.get(id)?.length).toBe(1);
    // The member straight ahead shares only its lead.
    expect(runs.get('y')?.[0]?.points).toHaveLength(2);
    expect(overlappingSegments(d, g)).toEqual([]);
    expect(crowdedSides(d, g)).toEqual([]);
  });

  it('still reports an overlap outside the shared run', () => {
    const d = doc([line('x', 'a'), line('y', 'c')]);
    const g = draw(d);
    // Make y rejoin x's line after the two parted: a fault.
    const x = g.edges.find(e => e.id === 'x');
    const y = g.edges.find(e => e.id === 'y');
    if (!x || !y) throw new Error('not drawn');
    y.points = [...y.points.slice(0, 2), ...x.points.slice(2)];
    expect(overlappingSegments(d, g)).not.toEqual([]);
  });

  it('keeps labels off the shared run', () => {
    const d = doc([
      line('x', 'a', { label: 'one' }),
      line('y', 'c', { label: 'two' }),
    ]);
    const boxes = {
      nodes: d.nodes.map(n => ({
        id: n.id,
        x: n.x ?? 0,
        y: n.y ?? 0,
        w: 120,
        h: 50,
      })),
      groups: [],
    };
    const edges = routeDoc(d, boxes, {
      edgeLabels: [
        { id: 'x', label: { w: 30, h: 16 } },
        { id: 'y', label: { w: 30, h: 16 } },
      ],
      groupTitles: [],
    });
    const g = {
      nodes: boxes.nodes,
      groups: [],
      edges,
      bounds: { x: 0, y: 0, w: 0, h: 0 },
    };
    expect(labelsOnOtherLines(g, d)).toEqual([]);
    const runs = busRuns(d, g, shapes);
    for (const e of edges) {
      const l = e.label;
      if (!l) throw new Error('no label');
      for (const r of runs.get(e.id) ?? [])
        for (let k = 1; k < r.points.length; k++) {
          const a = r.points[k - 1] as { x: number; y: number };
          const b = r.points[k] as { x: number; y: number };
          const inside =
            Math.max(a.x, b.x) > l.x &&
            Math.min(a.x, b.x) < l.x + l.w &&
            Math.max(a.y, b.y) > l.y &&
            Math.min(a.y, b.y) < l.y + l.h;
          expect(inside).toBe(false);
        }
    }
  });

  it('is told from a fault by the router checks only with the input', () => {
    const d = doc([line('x', 'a'), line('y', 'c')]);
    const g = draw(d);
    const routes = g.edges.map(e => ({ id: e.id, points: e.points }));
    expect(overlapPairs(routes)).not.toEqual([]);
  });
});

describe('plain lines on a named side', () => {
  const sizes = { edgeLabels: [], groupTitles: [] };
  const boxesOf = (d: DiagramDoc) => ({
    nodes: d.nodes.map(n => ({
      id: n.id,
      x: n.x ?? 0,
      y: n.y ?? 0,
      w: 120,
      h: 50,
    })),
    groups: [],
  });

  it('puts a bus at one point and spreads the other ends', () => {
    const d = doc([
      line('x', 'a', { routing: 'straight' }),
      line('y', 'c', { routing: 'straight' }),
      {
        id: 'in',
        from: 'b',
        to: 'p',
        fromPort: 'top',
        toPort: 'bottom',
        routing: 'straight',
      },
    ]);
    const edges = routeDoc(d, boxesOf(d), sizes);
    const at = (id: string, end: 0 | -1) =>
      edges.find(e => e.id === id)?.points.at(end);
    expect(at('x', 0)).toEqual(at('y', 0));
    expect(at('x', 0)?.y).toBe(50);
    expect(
      Math.abs((at('in', -1)?.x ?? 0) - (at('x', 0)?.x ?? 0))
    ).toBeGreaterThanOrEqual(8);
  });

  it('draws a step too small to draw straight', () => {
    const d: DiagramDoc = {
      version: 1,
      nodes: [node('a', 0, 0), node('b', 6, 200)],
      edges: [
        {
          id: 'ab',
          from: 'a',
          to: 'b',
          fromPort: 'bottom',
          toPort: 'top',
          routing: 'straight',
        },
      ],
    };
    const [ab] = routeDoc(d, boxesOf(d), sizes);
    expect(ab?.points).toEqual([
      { x: 63, y: 50 },
      { x: 63, y: 200 },
    ]);
  });
});
