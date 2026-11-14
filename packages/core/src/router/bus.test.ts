import { describe, expect, it } from 'vitest';

import { createRouter, routeEdges } from './router';
import {
  closeParallels,
  crowdedEnds,
  endsOff,
  nodeHits,
  overlapPairs,
  sharedRuns,
  slanted,
} from './test-checks';
import type {
  EdgeRequest,
  Obstacle,
  Point,
  RoutedEdge,
  RouteInput,
} from './types';

function box(id: string, x: number, y: number, w = 120, h = 50): Obstacle {
  return { id, x, y, w, h };
}

/** A tail on the bottom of `from`, riding `bus`, to the top of `to`. */
function tail(
  id: string,
  from: string,
  to: string,
  bus = 'tails'
): EdgeRequest {
  return {
    id,
    from: { id: from, sides: ['bottom'], middle: true, run: 12, bus },
    to: { id: to, sides: ['top'], middle: true, run: 22, width: 10.4 },
  };
}

function route(input: RouteInput): RoutedEdge[] {
  const routes = routeEdges(input);
  expect(nodeHits(input, routes)).toEqual([]);
  expect(slanted(routes)).toEqual([]);
  expect(endsOff(input, routes)).toEqual([]);
  expect(routes.filter(r => r.failed)).toEqual([]);
  // Members on their shared run are one line; nothing else overlaps.
  expect(overlapPairs(routes, 1, input)).toEqual([]);
  expect(crowdedEnds(input, routes)).toEqual([]);
  return routes;
}

const first = (r: RoutedEdge): Point => r.points[0] as Point;

/** A hub over a row of `n` nodes, one tail to each. */
function hub(n: number, gap = 180): RouteInput {
  const width = n * gap;
  return {
    obstacles: [
      box('hub', width / 2 - 120, 0, 240, 60),
      ...Array.from({ length: n }, (_, i) => box(`n${i}`, i * gap, 300)),
    ],
    edges: Array.from({ length: n }, (_, i) => tail(`e${i}`, 'hub', `n${i}`)),
  };
}

describe('a bus', () => {
  it.each([2, 3, 12])('draws %i tails as one lead and one bar', n => {
    const input = hub(n);
    const routes = route(input);
    const p0 = first(routes[0] as RoutedEdge);
    const hubBox = input.obstacles[0] as Obstacle;
    // One point, at the middle of the side.
    expect(p0).toEqual({ x: hubBox.x + hubBox.w / 2, y: hubBox.y + hubBox.h });
    for (const r of routes) expect(first(r)).toEqual(p0);
    // One bar, a run below the node, for every member that turns.
    const turned = routes.filter(r => r.points.length > 2);
    const bars = new Set(turned.map(r => (r.points[1] as Point).y));
    expect(bars.size).toBe(1);
    expect([...bars][0]).toBe(p0.y + 12);
    // Members turning one way share that half: none crosses another.
    for (const r of turned) {
      const p2 = r.points[2] as Point;
      const far = r.points.at(-1) as Point;
      expect(Math.sign(p2.x - p0.x)).toBe(Math.sign(far.x - p0.x));
    }
  });

  it('turns both halves of the bar from one point', () => {
    const routes = route(hub(4));
    const ways = routes.map(r =>
      Math.sign((r.points[2] as Point).x - (r.points[1] as Point).x)
    );
    expect(ways).toEqual([-1, -1, 1, 1]);
    // Each member runs on the bus with another.
    const runs = sharedRuns(hub(4), routes);
    for (const r of routes) expect(runs.get(r.id)?.length).toBe(1);
  });

  it('lets a member straight ahead go on along the lead', () => {
    const input: RouteInput = {
      obstacles: [box('p', 200, 0), box('a', 0, 300), box('b', 200, 300)],
      edges: [tail('pa', 'p', 'a'), tail('pb', 'p', 'b')],
    };
    const routes = route(input);
    const straight = routes.find(r => r.id === 'pb') as RoutedEdge;
    expect(straight.points).toEqual([
      { x: 260, y: 50 },
      { x: 260, y: 300 },
    ]);
  });

  it('staggers a member that cannot reach the common bar', () => {
    const input: RouteInput = {
      obstacles: [
        box('hub', 260, 60, 200, 60),
        box('left', 0, 300),
        box('right', 600, 300),
        box('near', 520, 150),
      ],
      edges: [
        tail('l', 'hub', 'left'),
        tail('r', 'hub', 'right'),
        {
          id: 'n',
          from: { id: 'hub', sides: ['bottom'], middle: true, bus: 'tails' },
          to: { id: 'near', sides: ['left'], middle: true, run: 22 },
        },
      ],
    };
    const routes = route(input);
    const bar = (id: string) =>
      ((routes.find(r => r.id === id) as RoutedEdge).points[1] as Point).y;
    // One member turns at its own depth, a spacing or more from the rest.
    const ys = ['l', 'r', 'n'].map(bar).sort((a, b) => a - b);
    expect(new Set(ys).size).toBeGreaterThan(1);
    for (let k = 1; k < ys.length; k++) {
      const d = (ys[k] as number) - (ys[k - 1] as number);
      if (d) expect(d).toBeGreaterThanOrEqual(8);
    }
    expect(closeParallels(routes)).toEqual([]);
  });

  it('holds on a side too short for its neighbours', () => {
    const input: RouteInput = {
      obstacles: [
        box('p', 300, 0, 24, 40),
        box('a', 0, 300),
        box('b', 500, 300),
      ],
      edges: [
        tail('pa', 'p', 'a'),
        tail('pb', 'p', 'b'),
        {
          id: 'x',
          from: { id: 'a', sides: ['right'] },
          to: { id: 'p', sides: ['bottom'], middle: true, width: 10.4 },
        },
      ],
    };
    const routes = routeEdges(input);
    expect(routes.filter(r => r.failed)).toEqual([]);
    expect(nodeHits(input, routes)).toEqual([]);
    const [pa, pb] = routes as [RoutedEdge, RoutedEdge];
    expect(first(pa)).toEqual(first(pb));
  });

  it('keeps clear of a fixed end beside it', () => {
    const input = hub(3);
    input.edges.push({
      id: 'fixed',
      from: { id: 'n0', sides: ['right'] },
      to: {
        id: 'hub',
        sides: ['bottom'],
        port: { x: 300, y: 60 },
        width: 10.4,
      },
    });
    const routes = route(input);
    const p0 = first(routes[0] as RoutedEdge);
    expect(Math.abs(p0.x - 300)).toBeGreaterThanOrEqual(8 + 10.4 / 2);
  });

  it('is one row among ends spread on its side', () => {
    const input = hub(3);
    const into = (id: string, from: string): EdgeRequest => ({
      id,
      from: { id: from, sides: ['top'], middle: true },
      to: { id: 'hub', sides: ['bottom'], middle: true, width: 10.4 },
    });
    input.obstacles.push(box('x', 0, 120), box('y', 420, 120));
    input.edges.push(into('xi', 'x'), into('yi', 'y'));
    const routes = route(input);
    const xs = new Set(
      routes.filter(r => r.id.startsWith('e')).map(r => first(r).x)
    );
    expect(xs.size).toBe(1);
    // The arrivals keep their own places, apart from the bus.
    const arrive = routes
      .filter(r => r.id.endsWith('i'))
      .map(r => (r.points.at(-1) as Point).x);
    for (const a of arrive) expect(Math.abs(a - [...xs][0])).toBeGreaterThan(8);
  });

  it('keeps two buses on one side apart', () => {
    const input = hub(4);
    // Two of the lines are triangles arriving from below: another bus.
    for (const k of [1, 2]) {
      input.edges[k] = {
        id: `e${k}`,
        from: { id: `n${k}`, sides: ['top'], middle: true, run: 12 },
        to: {
          id: 'hub',
          sides: ['bottom'],
          middle: true,
          run: 24,
          width: 13.4,
          bus: 'heads',
        },
      };
    }
    const routes = route(input);
    const byId = (id: string) => routes.find(r => r.id === id) as RoutedEdge;
    const tailAt = first(byId('e0'));
    expect(first(byId('e3'))).toEqual(tailAt);
    const headAt = byId('e1').points.at(-1) as Point;
    expect(byId('e2').points.at(-1)).toEqual(headAt);
    expect(Math.abs(headAt.x - tailAt.x)).toBeGreaterThanOrEqual(8);
  });

  it('rides a bus at each end of one line', () => {
    const input: RouteInput = {
      obstacles: [
        box('a', 0, 0),
        box('b', 400, 0),
        box('c', 0, 300),
        box('d', 600, 300),
      ],
      edges: [
        tail('ac', 'a', 'c', 'a'),
        tail('ad', 'a', 'd', 'a'),
        {
          id: 'bc',
          from: { id: 'b', sides: ['bottom'], middle: true, run: 12 },
          to: { id: 'c', sides: ['top'], middle: true, bus: 'c', width: 13.4 },
        },
      ],
    };
    (input.edges[0] as EdgeRequest).to.bus = 'c';
    const routes = route(input);
    const [ac, ad, bc] = routes as [RoutedEdge, RoutedEdge, RoutedEdge];
    expect(first(ac)).toEqual(first(ad));
    expect(ac.points.at(-1)).toEqual(bc.points.at(-1));
  });

  it('puts a moved member on its kin bar while dragging, then settles all', () => {
    const input = hub(3);
    const router = createRouter(input);
    const before = router.routes();
    const n2 = input.obstacles[3] as Obstacle;
    router.move([{ ...n2, x: n2.x + 40 }]);
    router.step();
    const dragged = router.routes();
    // The kin stay where they were; the moved member joins their bar.
    expect(dragged[0]?.points).toEqual(before[0]?.points);
    const bar = (r: RoutedEdge | undefined): number =>
      ((r as RoutedEdge).points[1] as Point).y;
    expect(bar(dragged[2])).toBe(bar(before[0]));
    const settled = router.settle();
    const moved = { ...input, obstacles: [...input.obstacles] };
    moved.obstacles[3] = { ...n2, x: n2.x + 40 };
    expect(overlapPairs(settled, 1, moved)).toEqual([]);
    const bars = new Set(
      settled
        .filter(r => r.points.length > 2)
        .map(r => (r.points[1] as Point).y)
    );
    expect(bars.size).toBe(1);
  });
});

describe('a step too small to draw', () => {
  it('is drawn straight, each end giving way by half', () => {
    const input: RouteInput = {
      obstacles: [box('a', 0, 0), box('b', 6, 200)],
      edges: [
        {
          id: 'ab',
          from: { id: 'a', sides: ['bottom'], middle: true },
          to: { id: 'b', sides: ['top'], middle: true, run: 22 },
        },
      ],
    };
    const [ab] = route(input) as [RoutedEdge];
    expect(ab.points).toEqual([
      { x: 63, y: 50 },
      { x: 63, y: 200 },
    ]);
  });

  it('is left as a step when it is not too small', () => {
    const input: RouteInput = {
      obstacles: [box('a', 0, 0), box('b', 30, 200)],
      edges: [
        {
          id: 'ab',
          from: { id: 'a', sides: ['bottom'], middle: true },
          to: { id: 'b', sides: ['top'], middle: true, run: 22 },
        },
      ],
    };
    const [ab] = route(input) as [RoutedEdge];
    expect(first(ab)).toEqual({ x: 60, y: 50 });
    expect(ab.points.at(-1)).toEqual({ x: 90, y: 200 });
  });
});
