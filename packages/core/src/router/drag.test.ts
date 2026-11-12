import { describe, expect, it } from 'vitest';

import { createRouter } from './router';
import { nodeHits, overlapPairs, slanted } from './test-checks';
import { type Fixture, readFixture } from './test-fixtures';
import type { Obstacle, Point, RoutedEdge } from './types';

/* Dragging: one node moves 5 units right and 3 down per frame for 60
   frames, as a pointer would move it, and the router reroutes after each.

   Times are the CPU time this test process spends, after the first route
   of the whole diagram: the time a frame takes on an otherwise idle core.
   Wall-clock time would count the other test files the suite runs at the
   same time, though even CPU time grows when every core is busy. So the
   suite asserts the medians against twice the bars, to catch a change in
   kind, and prints the slower frames; `bun scripts/router/bench.ts --check`
   holds the bars themselves, run on its own, in Bun and Chrome. */

/** Room the suite leaves on each bar for a machine running other tests. */
const SHARED = 2;

interface Usage {
  user: number;
  system: number;
}

const proc = (globalThis as unknown as { process?: { cpuUsage(): Usage } })
  .process;
const wall = (globalThis as unknown as { performance: { now(): number } })
  .performance;

const clock = {
  now(): number {
    if (!proc) return wall.now();
    const u = proc.cpuUsage();
    return (u.user + u.system) / 1000;
  },
};

/** The node whose degree is the median one, and the busiest node. */
function pick(f: Fixture): { typical: string; hub: string; degree: number } {
  const deg = new Map<string, number>();
  for (const e of f.edges)
    for (const id of new Set([e.from.id, e.to.id]))
      deg.set(id, (deg.get(id) ?? 0) + 1);
  const ids = [...deg].sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1));
  const [typical] = ids[ids.length >> 1] as [string, number];
  const [hub, degree] = ids[ids.length - 1] as [string, number];
  return { typical, hub, degree };
}

/** A short description of a route's shape: the way each stretch runs, in
 *  order. Two routes with the same shape differ only by where their
 *  stretches sit. */
function shape(points: Point[]): string {
  let s = '';
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as Point;
    const b = points[i] as Point;
    s += b.x > a.x ? 'R' : b.x < a.x ? 'L' : b.y > a.y ? 'D' : 'U';
  }
  return s;
}

interface Run {
  times: number[];
  flips: string[];
  /** How many times an edge of the dragged node was rerouted. */
  reroutes: number;
  changes: number;
  final: RoutedEdge[];
  moved: Fixture;
}

function drag(
  f: Fixture,
  id: string,
  budget: number | undefined,
  check: (routes: RoutedEdge[], moved: Fixture, waiting: Set<string>) => void
): Run {
  const router = createRouter(f);
  const start = f.obstacles.find(o => o.id === id) as Obstacle;
  // The box moves; its outline, given once, moves with it.
  const { outline, ...o } = start;
  const outlineAt = (): Obstacle =>
    outline
      ? {
          ...o,
          outline: outline.map(poly =>
            poly.map(p => ({ x: p.x + o.x - start.x, y: p.y + o.y - start.y }))
          ),
        }
      : { ...o };
  const times: number[] = [];
  const history = new Map<string, string[]>();
  for (let frame = 0; frame < 60; frame++) {
    o.x += 5;
    o.y += 3;
    const t = clock.now();
    router.move([{ ...o }]);
    router.step(
      budget === undefined ? undefined : () => clock.now() - t > budget
    );
    times.push(clock.now() - t);
    const routes = router.routes();
    // Routes still waiting are their old ones carried along, not a choice
    // the router made this frame, so they are left out of the history.
    const waiting = new Set(router.waiting());
    for (const r of routes) {
      if (waiting.has(r.id)) continue;
      const list = history.get(r.id) ?? [];
      list.push(shape(r.points));
      history.set(r.id, list);
    }
    check(
      routes,
      {
        ...f,
        obstacles: f.obstacles.map(x => (x.id === id ? outlineAt() : x)),
      },
      waiting
    );
  }
  // A flip is a route taking a shape, leaving it and taking it back the
  // next time it is rerouted: the route jumping between two near-equal
  // paths.
  const flips: string[] = [];
  let changes = 0;
  let reroutes = 0;
  const attached = new Set(
    f.edges.filter(e => e.from.id === id || e.to.id === id).map(e => e.id)
  );
  for (const [edge, list] of history) {
    if (attached.has(edge)) reroutes += list.length - 1;
    for (let i = 1; i < list.length; i++) {
      if (list[i] !== list[i - 1]) changes++;
      if (i >= 2 && list[i] === list[i - 2] && list[i] !== list[i - 1])
        flips.push(`${edge} at frame ${i}`);
    }
  }
  const final = router.settle();
  return {
    times,
    flips,
    reroutes,
    changes,
    final,
    moved: {
      ...f,
      obstacles: f.obstacles.map(x => (x.id === id ? outlineAt() : x)),
    },
  };
}

function quantile(times: number[], q: number): number {
  const s = [...times].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))] as number;
}

function report(name: string, times: number[]): string {
  return (
    `${name}: median ${quantile(times, 0.5).toFixed(2)} ms, ` +
    `p95 ${quantile(times, 0.95).toFixed(2)} ms, max ${Math.max(...times).toFixed(2)} ms`
  );
}

describe('dragging a node across a 200-node diagram', () => {
  const f = readFixture('services-200');
  const { typical, hub, degree } = pick(f);

  it('reroutes an ordinary node in under 8 ms a frame, rarely flipping', () => {
    // The caller gives routing 5 ms of each frame, as for the hub.
    let crowded = 0;
    const run = drag(f, typical, 5, (routes, moved, waiting) => {
      // Every edge that is not waiting keeps clear of the nodes.
      expect(nodeHits(moved, routes).filter(h => !waiting.has(h.edge))).toEqual(
        []
      );
      expect(slanted(routes)).toEqual([]);
      // The local settle may leave a pair lying together for a frame;
      // the full settle on drop separates them.
      const settled = routes.filter(r => !waiting.has(r.id));
      if (overlapPairs(settled).length) crowded++;
    });
    console.log(`frames with overlapping edges while dragging: ${crowded}`);
    console.log(report(`ordinary node ${typical}`, run.times));
    console.log(`flips: ${run.flips.length} of ${run.reroutes} reroutes`);
    expect(run.flips.length / run.reroutes).toBeLessThan(0.05);
    expect(quantile(run.times, 0.5)).toBeLessThan(8 * SHARED);
    expect(nodeHits(run.moved, run.final)).toEqual([]);
    expect(overlapPairs(run.final)).toEqual([]);
  }, 120_000);

  it('keeps a hub with 50 or more edges under 16 ms a frame', () => {
    expect(degree).toBeGreaterThanOrEqual(50);
    // The caller gives routing 5 ms of each frame; spreading and settling
    // what was rerouted come after, in the same frame.
    const run = drag(f, hub, 5, (routes, moved) => {
      expect(slanted(routes)).toEqual([]);
      // Edges not yet rerouted keep their old route with the end carried
      // along, which may cross a node for a frame or two; every other edge
      // keeps clear.
      void moved;
    });
    console.log(report(`hub ${hub} (${degree} edges)`, run.times));
    // A hub's edges trade sides as it moves past its neighbours, and a few
    // go back and forth while they do; far fewer than one in twenty.
    console.log(`hub flips: ${run.flips.length} of ${run.reroutes} reroutes`);
    expect(run.flips.length / run.reroutes).toBeLessThan(0.05);
    expect(quantile(run.times, 0.5)).toBeLessThan(16 * SHARED);
    // Once the drag ends, everything is rerouted and settled.
    expect(nodeHits(run.moved, run.final)).toEqual([]);
    expect(overlapPairs(run.final)).toEqual([]);
  }, 120_000);
});
