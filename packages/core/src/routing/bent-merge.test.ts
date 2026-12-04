import { describe, expect, it } from 'vitest';

import type { DiagramDoc, DiagramEdge, Point } from '../model/types';
import { shapeRegistry } from '../shapes/registry';
import { busesOf, busRuns } from './bus';
import { mergedPlaces } from './merged';
import { routeDoc } from './route-doc';

/* A line bent by hand stays merged: it shares the straight stretch into
   the point with the other lines there and keeps its bends, which the
   other lines do not follow. */

const shapes = shapeRegistry();
const sizes = { edgeLabels: [], groupTitles: [] };

const box = (id: string, x: number, y: number) => ({
  id,
  label: id,
  x,
  y,
  w: 120,
  h: 50,
});

function doc(bend: Point, ids = ['a', 'b', 'c']): DiagramDoc {
  return {
    version: 1,
    nodes: [
      box('a', 0, 0),
      box('b', 300, 0),
      box('c', 600, 0),
      box('d', 300, 400),
    ],
    edges: ids.map(
      (from): DiagramEdge => ({
        id: from,
        from,
        to: 'd',
        toPort: 'top',
        toAt: 0.5,
        ...(from === 'c' && { waypoints: [bend] }),
      })
    ),
  };
}

function route(d: DiagramDoc) {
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
  return routeDoc(d, boxes, sizes);
}

describe('a line bent by hand in a merge', () => {
  it('rides the bus with the others', () => {
    const d = doc({ x: 800, y: 250 });
    const buses = busesOf(d, shapes);
    expect(buses.get('c')?.to).toBeDefined();
    expect(buses.get('c')?.to).toBe(buses.get('a')?.to);
    expect(mergedPlaces(d).get('c')?.to).toBe(buses.get('c')?.to);
  });

  it('keeps its bend, ends on the point and shares the stretch into it', () => {
    const d = doc({ x: 800, y: 250 });
    const paths = route(d);
    const c = paths.find(p => p.id === 'c');
    expect(c?.points).toContainEqual({ x: 800, y: 250 });
    expect(c?.points.at(-1)).toEqual({ x: 360, y: 400 });
    expect(c?.points.at(-2)?.x).toBe(360);
    const runs = busRuns(d, { edges: paths }, shapes);
    expect(runs.get('c')?.[0]?.points[0]).toEqual({ x: 360, y: 400 });
  });

  it('leaves the bar of the others where it was', () => {
    const bent = route(doc({ x: 800, y: 250 }));
    const plain = route(doc({ x: 800, y: 250 }, ['a', 'b']));
    expect(bent.find(p => p.id === 'a')).toEqual(plain.find(p => p.id === 'a'));
  });

  it('merges with one other line', () => {
    const d = doc({ x: 200, y: 200 }, ['a', 'c']);
    const paths = route(d);
    const runs = busRuns(d, { edges: paths }, shapes);
    expect(runs.get('a')?.length).toBe(1);
    expect(runs.get('c')?.length).toBe(1);
    expect(paths.find(p => p.id === 'c')?.points).toContainEqual({
      x: 200,
      y: 200,
    });
  });
});
