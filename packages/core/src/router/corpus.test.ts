import { describe, expect, it } from 'vitest';

import { routeEdges } from './router';
import {
  closeParallels,
  crowdedEnds,
  endRuns,
  endsOff,
  nodeHits,
  overlapPairs,
  slanted,
} from './test-checks';
import { fixtureNames, readFixture } from './test-fixtures';

/* Every corpus fixture, laid out by the real layout chain, routed from
   scratch. The rules that must hold on every one of them. The 500-node
   cut of the services stress file takes several seconds and is left to
   the bench and picture scripts, so the suite stays quick. */

const SUITE = fixtureNames().filter(n => n !== 'services-500');

/* Where lines still run nearer each other than the spacing, or ends sit
   nearer than it on a side with room for them all, with how many pairs
   of edges do. Each is a corridor or a side too crowded for the spacing,
   where nudging and spreading lay lines closer rather than on one line,
   or a stress diagram whose thousands of crossings leave no room. A
   count may fall; it may not rise. */
const CLOSE: Record<string, number> = {
  'cycles-claims-150': 1,
  'erd-300': 2300,
  'erd-300-placed': 6820,
  'fan-out-300': 10134,
  'services-200': 642,
};
const CROWDED: Record<string, number> = { 'services-200': 3 };

describe('routing the corpus', () => {
  it.each(SUITE)(
    '%s',
    name => {
      const f = readFixture(name);
      const routes = routeEdges(f, f.options);
      expect(routes.map(r => r.id)).toEqual(f.edges.map(e => e.id));
      expect(routes.filter(r => r.failed).map(r => r.id)).toEqual([]);
      // No edge passes through a node that is not one of its ends.
      expect(nodeHits(f, routes)).toEqual([]);
      expect(slanted(routes)).toEqual([]);
      expect(endsOff(f, routes, 0.01)).toEqual([]);
      // Parallel edges never lie on top of each other.
      expect(overlapPairs(routes, 1, f)).toEqual([]);
      // Nor nearer each other than the spacing, where there is room.
      const spacing = f.options.spacing ?? 8;
      const close = closeParallels(routes, spacing);
      if (CLOSE[name]) expect(close.length).toBeLessThanOrEqual(CLOSE[name]);
      else expect(close).toEqual([]);
      const crowded = crowdedEnds(f, routes, spacing);
      if (CROWDED[name])
        expect(crowded.length).toBeLessThanOrEqual(CROWDED[name]);
      else expect(crowded).toEqual([]);
      // The straight run each end asks for (its arrowhead's), or what a
      // narrow gap between neighbours leaves of it. Straight edges have
      // one stretch for both; self-loops and edges through waypoints are
      // the loop's and the waypoints'.
      const boxes = new Map(
        [...f.obstacles, ...f.frames].map(b => [b.id, b] as const)
      );
      const short = routes.filter((r, i) => {
        const e = f.edges[i];
        const a = e && boxes.get(e.from.id);
        const b = e && boxes.get(e.to.id);
        if (!e || !a || !b) return true;
        if (a === b || e.waypoints || r.points.length === 2) return false;
        const gap = Math.max(
          Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w),
          Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h)
        );
        let toRun = e.to.run ?? 22;
        let fromRun = e.from.run ?? 12;
        if (gap > 0 && gap < fromRun + toRun + 2) {
          toRun = Math.min(toRun, Math.max(1, gap - 2));
          fromRun = Math.max(1, Math.min(fromRun, gap - toRun - 1));
        }
        const [r0, r1] = endRuns(r);
        return r0 < fromRun - 1e-6 || r1 < toRun - 1e-6;
      });
      expect(short.map(r => r.id)).toEqual([]);
    },
    120_000
  );
});
