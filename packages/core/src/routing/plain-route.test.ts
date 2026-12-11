import { describe, expect, it } from 'vitest';

import { curvePieces } from '../geometry/curve';
import type { DiagramDoc, DiagramEdge, Point } from '../model/types';
import { endRuns } from './ends';
import { simpleRoute } from './plain-route';
import { routeDoc } from './route-doc';

const A = { x: 0, y: 0, w: 100, h: 50 };

describe('the plain route', () => {
  it('runs straight between boxes side by side', () => {
    const b = { x: 200, y: 10, w: 100, h: 50 };
    expect(simpleRoute(A, b, { vertical: false })).toEqual([
      { x: 100, y: 30 },
      { x: 200, y: 30 },
    ]);
  });

  it('runs straight between boxes one above the other', () => {
    const b = { x: 20, y: 150, w: 100, h: 50 };
    expect(simpleRoute(A, b, { vertical: true })).toEqual([
      { x: 60, y: 50 },
      { x: 60, y: 150 },
    ]);
    expect(simpleRoute(b, A, { vertical: true })).toEqual([
      { x: 60, y: 150 },
      { x: 60, y: 50 },
    ]);
  });

  it('bends once between boxes that do not face each other', () => {
    const b = { x: 300, y: 200, w: 100, h: 50 };
    expect(simpleRoute(A, b, { vertical: true })).toEqual([
      { x: 50, y: 50 },
      { x: 50, y: 225 },
      { x: 300, y: 225 },
    ]);
    expect(simpleRoute(A, b, { vertical: false })).toEqual([
      { x: 100, y: 25 },
      { x: 350, y: 25 },
      { x: 350, y: 200 },
    ]);
  });

  it('leaves and arrives at the ports it is given', () => {
    const b = { x: 300, y: 200, w: 100, h: 50 };
    expect(
      simpleRoute(A, b, {
        vertical: false,
        fromAnchor: { x: 50, y: 50, side: 'bottom' },
        toAnchor: { x: 300, y: 225, side: 'left' },
      })
    ).toEqual([
      { x: 50, y: 50 },
      { x: 50, y: 225 },
      { x: 300, y: 225 },
    ]);
    expect(
      simpleRoute(A, b, {
        vertical: false,
        fromAnchor: { x: 100, y: 25, side: 'right' },
      })
    ).toEqual([
      { x: 100, y: 25 },
      { x: 350, y: 25 },
      { x: 350, y: 200 },
    ]);
  });

  it('passes through waypoints', () => {
    const b = { x: 300, y: 0, w: 100, h: 50 };
    expect(
      simpleRoute(A, b, { vertical: false, waypoints: [{ x: 200, y: -100 }] })
    ).toEqual([
      { x: 50, y: 0 },
      { x: 200, y: -100 },
      { x: 350, y: 0 },
    ]);
  });

  it('bows a self-loop out to the side it names', () => {
    expect(simpleRoute(A, A, { vertical: true })).toEqual([
      { x: 100, y: 12.5 },
      { x: 124, y: 12.5 },
      { x: 124, y: 37.5 },
      { x: 100, y: 37.5 },
    ]);
    expect(simpleRoute(A, A, { vertical: true, loopSide: 'left' })[1]).toEqual({
      x: -24,
      y: 12.5,
    });
  });

  it('joins a group to a member inside it', () => {
    const group = { x: -20, y: -40, w: 200, h: 120 };
    expect(simpleRoute(group, A, { vertical: true })).toEqual([
      { x: 50, y: -40 },
      { x: 50, y: 0 },
    ]);
  });

  it('arrives square on the side a port names, with room for the head', () => {
    // Right port to left port, the target lower and close by: a Z through
    // the gap, ending in a straight run of 22 into the left side, long
    // enough for a corner and an arrowhead.
    const a = { x: 0, y: 0, w: 100, h: 50 };
    const b = { x: 160, y: 120, w: 100, h: 50 };
    const route = simpleRoute(a, b, {
      vertical: false,
      fromAnchor: { x: 100, y: 25, side: 'right' },
      toAnchor: { x: 160, y: 145, side: 'left' },
    });
    expect(route).toEqual([
      { x: 100, y: 25 },
      { x: 138, y: 25 },
      { x: 138, y: 145 },
      { x: 160, y: 145 },
    ]);
  });
});

describe('plain lines merged at one point', () => {
  const box = (id: string, x: number, y: number) => ({
    id,
    label: id,
    x,
    y,
    w: 120,
    h: 50,
  });
  const nodes = [
    box('s1', 0, 0),
    box('s2', 200, 0),
    box('s3', 400, 0),
    box('t', 300, 400),
  ];
  const boxes = { nodes, groups: [] };
  const sizes = { edgeLabels: [], groupTitles: [] };
  const lines = (
    routing: 'straight' | 'curved',
    more: Partial<DiagramEdge> = {}
  ): DiagramDoc => ({
    version: 1,
    nodes,
    edges: ['s1', 's2', 's3'].map((from, i) => ({
      id: `e${i}`,
      from,
      to: 't',
      toPort: 'top' as const,
      toAt: 0.5,
      toHead: 'diamond' as const,
      routing,
      ...more,
    })),
  });

  it('run a curved line straight into the point, the last piece shared', () => {
    const paths = routeDoc(lines('curved'), boxes, sizes);
    const end = { x: 360, y: 400 };
    const last = paths.map(p => curvePieces(p.points).at(-1));
    for (const p of paths) expect(p.points.at(-1)).toEqual(end);
    // The last piece is straight down the line into the point.
    for (const piece of last) {
      expect(piece?.c1.x).toBe(end.x);
      expect(piece?.c2.x).toBe(end.x);
      expect(piece?.c1.y).toBeLessThan(end.y);
    }
    expect(last[1]).toEqual(last[0]);
    expect(last[2]).toEqual(last[0]);
  });

  it("keep the head's run straight before a merged end", () => {
    // From the right, square into the left side of the box below, the
    // corner stays the head's run away, wider here than a plain stub.
    const placed = [box('a', 0, 0), box('b', 0, 100), box('t', 200, 300)];
    const d: DiagramDoc = {
      version: 1,
      nodes: placed,
      edges: ['a', 'b'].map((from, i) => ({
        id: `e${i}`,
        from,
        fromPort: 'right' as const,
        to: 't',
        toPort: 'left' as const,
        toAt: 0.5,
        toHead: 'zeroOrMany' as const,
        routing: 'straight' as const,
      })),
    };
    const run = endRuns(d.edges[0] as DiagramEdge).to;
    expect(run).toBeGreaterThan(22);
    for (const p of routeDoc(d, { nodes: placed, groups: [] }, sizes)) {
      const [corner, end] = p.points.slice(-2) as [Point, Point];
      expect(end).toEqual({ x: 200, y: 325 });
      expect(corner).toEqual({ x: 200 - run, y: 325 });
    }
  });
});
