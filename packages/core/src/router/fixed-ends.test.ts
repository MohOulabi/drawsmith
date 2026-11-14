import { describe, expect, it } from 'vitest';

import { createRouter, routeEdges } from './router';
import {
  closeParallels,
  crowdedEnds,
  crowdedFixedEnds,
  endsOff,
  nodeHits,
  slanted,
} from './test-checks';
import type {
  EdgeEnd,
  EdgeRequest,
  Obstacle,
  Point,
  RoutedEdge,
  RouteInput,
} from './types';

/* Fixed ends and ends that wish the middle of their side, in spreading:
   a fixed end (an exact port) never moves and the others fit round it; an
   end on a side the document names, with no place, wishes the middle and
   shares it. */

function box(id: string, x: number, y: number, w = 80, h = 40): Obstacle {
  return { id, x, y, w, h };
}

function edge(
  id: string,
  from: string | EdgeEnd,
  to: string | EdgeEnd
): EdgeRequest {
  return {
    id,
    from: typeof from === 'string' ? { id: from } : from,
    to: typeof to === 'string' ? { id: to } : to,
  };
}

function route(input: RouteInput): RoutedEdge[] {
  const routes = routeEdges(input);
  expect(nodeHits(input, routes)).toEqual([]);
  expect(slanted(routes)).toEqual([]);
  expect(endsOff(input, routes)).toEqual([]);
  expect(routes.filter(r => r.failed).map(r => r.id)).toEqual([]);
  return routes;
}

const first = (r: RoutedEdge | undefined): Point => r?.points[0] as Point;

/** A hub 320 wide over eight nodes below it, its bottom side named by
 *  every edge; `fixed` gives some of them a place. */
function hub(fixed: Record<number, number>): RouteInput {
  const obstacles = [box('hub', 0, 0, 320, 60)];
  const edges: EdgeRequest[] = [];
  for (let i = 0; i < 8; i++) {
    obstacles.push(box(`n${i}`, i * 120 - 260, 260));
    const at = fixed[i];
    const from: EdgeEnd =
      at === undefined
        ? { id: 'hub', sides: ['bottom'], middle: true }
        : { id: 'hub', sides: ['bottom'], port: { x: at, y: 60 } };
    edges.push(edge(`e${i}`, from, `n${i}`));
  }
  return { obstacles, edges };
}

describe('fixed ends in spreading', () => {
  it('holds two fixed ends of a hub where they are given, the others round them', () => {
    const input = hub({ 2: 40, 5: 260 });
    const routes = route(input);
    expect(first(routes[2])).toEqual({ x: 40, y: 60 });
    expect(first(routes[5])).toEqual({ x: 260, y: 60 });
    // Every end on the side keeps the spacing from the others, fixed ones
    // included, since the side has room for them all.
    expect(crowdedEnds(input, routes)).toEqual([]);
    expect(crowdedFixedEnds(input, routes)).toEqual([]);
    expect(closeParallels(routes)).toEqual([]);
  });

  it('squeezes only the ends that may move on a side too short', () => {
    const obstacles = [box('hub', 0, 0, 60, 40)];
    const edges: EdgeRequest[] = [];
    const ports = [6, 18, 30, 42, 54];
    for (let i = 0; i < 9; i++) {
      obstacles.push(box(`n${i}`, i * 100 - 400, 240));
      const at = i < ports.length ? ports[i] : undefined;
      edges.push(
        edge(
          `e${i}`,
          at === undefined
            ? { id: 'hub', sides: ['bottom'], middle: true }
            : { id: 'hub', sides: ['bottom'], port: { x: at, y: 40 } },
          `n${i}`
        )
      );
    }
    // This returns: the spreading loop cannot ask a fixed end to let go.
    const routes = routeEdges({ obstacles, edges });
    ports.forEach((x, i) => {
      expect(first(routes[i])).toEqual({ x, y: 40 });
    });
    for (const r of routes.slice(ports.length)) {
      const p = first(r);
      expect(p.y).toBe(40);
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(60);
    }
  });

  it('draws fixed ends that coincide as given, and counts them apart', () => {
    const port = { x: 40, y: 40 };
    const input: RouteInput = {
      obstacles: [box('a', 0, 0), box('b', -100, 200), box('c', 100, 200)],
      edges: [
        edge('x', { id: 'a', sides: ['bottom'], port }, 'b'),
        edge('y', { id: 'a', sides: ['bottom'], port }, 'c'),
      ],
    };
    const routes = route(input);
    expect(first(routes[0])).toEqual(port);
    expect(first(routes[1])).toEqual(port);
    expect(crowdedEnds(input, routes)).toEqual([]);
    expect(crowdedFixedEnds(input, routes)).toEqual([
      { box: 'a', side: 'bottom', a: 'x', b: 'y', gap: 0 },
    ]);
  });

  it('cuts a fixed end’s run short before a neighbour rather than fail', () => {
    // The right side of `a`, with `c` 16 units off it: a full run and its
    // clearance would not fit before `c`.
    const input: RouteInput = {
      obstacles: [
        box('a', 0, 0, 80, 120),
        box('c', 96, 0, 80, 120),
        box('b', 300, 300),
      ],
      edges: [
        edge('e', { id: 'a', sides: ['right'], port: { x: 80, y: 60 } }, 'b'),
      ],
    };
    const r = routeEdges(input)[0] as RoutedEdge;
    expect(r.failed).toBeUndefined();
    expect(first(r)).toEqual({ x: 80, y: 60 });
    expect((r.points[1] as Point).y).toBe(60);
    expect(slanted([r])).toEqual([]);
  });

  it('keeps a failed route at its fixed end', () => {
    // `b` walled in by obstacles all round, so nothing reaches it.
    const obstacles = [
      box('a', 0, 0),
      box('b', 400, 400),
      box('w1', 360, 360, 160, 30),
      box('w2', 360, 450, 160, 30),
      box('w3', 360, 360, 30, 120),
      box('w4', 490, 360, 30, 120),
    ];
    const r = routeEdges({
      obstacles,
      edges: [
        edge('e', { id: 'a', sides: ['bottom'], port: { x: 20, y: 40 } }, 'b'),
      ],
    })[0] as RoutedEdge;
    expect(first(r)).toEqual({ x: 20, y: 40 });
  });
});

describe('a side with no place', () => {
  it('ends one line in the middle of its side', () => {
    const input: RouteInput = {
      obstacles: [box('a', 0, 0, 200, 40), box('b', 400, 300)],
      edges: [edge('e', { id: 'a', sides: ['bottom'], middle: true }, 'b')],
    };
    expect(first(route(input)[0])).toEqual({ x: 100, y: 40 });
  });

  it('shares the middle evenly among three lines named to one side', () => {
    const input: RouteInput = {
      obstacles: [
        box('a', 0, 0, 200, 40),
        box('b', -300, 300),
        box('c', 60, 300),
        box('d', 400, 300),
      ],
      edges: ['b', 'c', 'd'].map(to =>
        edge(`e${to}`, { id: 'a', sides: ['bottom'], middle: true }, to)
      ),
    };
    const xs = route(input)
      .map(r => first(r).x)
      .sort((p, q) => p - q);
    expect(xs.length).toBe(3);
    // About the middle, at one even gap.
    expect((xs[0] as number) + (xs[2] as number)).toBeCloseTo(200, 6);
    expect((xs[1] as number) - (xs[0] as number)).toBeCloseTo(
      (xs[2] as number) - (xs[1] as number),
      6
    );
    expect(xs[1]).toBeCloseTo(100, 6);
    expect((xs[1] as number) - (xs[0] as number)).toBeGreaterThanOrEqual(8);
  });

  it('keeps heads sharing the middle clear of each other; plain tails at the spacing', () => {
    const across = (width: number | undefined, count: number) => {
      const targets = ['b', 'c', 'd'].slice(0, count);
      const input: RouteInput = {
        obstacles: [
          box('a', 0, 0, 200, 40),
          box('b', -300, 300),
          box('c', 60, 300),
          box('d', 400, 300),
        ],
        edges: targets.map(to =>
          edge(
            `e${to}`,
            {
              id: 'a',
              sides: ['bottom'],
              middle: true,
              ...(width ? { width } : {}),
            },
            to
          )
        ),
      };
      return route(input)
        .map(r => first(r).x)
        .sort((p, q) => p - q);
    };
    // A hollow triangle at the default stroke: 13.36 across.
    for (const count of [2, 3]) {
      const xs = across(13.36, count);
      for (let k = 1; k < xs.length; k++) {
        const gap = (xs[k] as number) - (xs[k - 1] as number);
        // Half of each head, then the spacing: their boxes do not touch.
        expect(gap).toBeCloseTo(13.36 + 8, 6);
      }
      expect((xs[0] as number) + (xs.at(-1) as number)).toBeCloseTo(200, 6);
      const plain = across(undefined, count);
      for (let k = 1; k < plain.length; k++)
        expect((plain[k] as number) - (plain[k - 1] as number)).toBeCloseTo(
          16,
          6
        );
    }
  });

  it('keeps a head beside a fixed end clear of it', () => {
    const input: RouteInput = {
      obstacles: [
        box('a', 0, 0, 200, 40),
        box('b', -300, 300),
        box('c', 400, 300),
      ],
      edges: [
        edge(
          'x',
          { id: 'a', sides: ['bottom'], port: { x: 100, y: 40 }, width: 13.36 },
          'b'
        ),
        edge(
          'y',
          { id: 'a', sides: ['bottom'], middle: true, width: 13.36 },
          'c'
        ),
      ],
    };
    const [x, y] = route(input);
    expect(first(x)).toEqual({ x: 100, y: 40 });
    expect(Math.abs(first(y).x - 100)).toBeGreaterThanOrEqual(13.36 + 8 - 1e-6);
  });

  it('falls back to the spacing on a side too short for the heads', () => {
    const input: RouteInput = {
      obstacles: [
        box('a', 0, 0, 60, 40),
        box('b', -300, 300),
        box('c', 0, 300),
        box('d', 300, 300),
      ],
      edges: ['b', 'c', 'd'].map(to =>
        edge(
          `e${to}`,
          { id: 'a', sides: ['bottom'], middle: true, width: 13.36 },
          to
        )
      ),
    };
    const xs = route(input)
      .map(r => first(r).x)
      .sort((p, q) => p - q);
    expect(xs).toHaveLength(3);
    for (const x of xs) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(60);
    }
  });

  it('leaves an end with no side where the router puts it: straight', () => {
    const input: RouteInput = {
      obstacles: [box('a', 0, 0, 200, 40), box('b', 0, 300)],
      edges: [edge('e', 'a', 'b')],
    };
    const r = route(input)[0] as RoutedEdge;
    expect(r.points.length).toBe(2);
    expect(first(r).x).toBe(40);
  });
});

describe('a fixed end while things move', () => {
  it('never moves when other boxes are dragged past it', () => {
    const input = hub({ 1: 60, 6: 250 });
    const router = createRouter(structuredClone(input));
    for (let k = 0; k < 6; k++) {
      router.move([box('n3', -100 + k * 40, 200 - k * 20)]);
      router.step();
      const routes = router.routes();
      expect(first(routes[1])).toEqual({ x: 60, y: 60 });
      expect(first(routes[6])).toEqual({ x: 250, y: 60 });
    }
    const settled = router.settle();
    expect(first(settled[1])).toEqual({ x: 60, y: 60 });
    expect(first(settled[6])).toEqual({ x: 250, y: 60 });
    router.commit();
  });
});
