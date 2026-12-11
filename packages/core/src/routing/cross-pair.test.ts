import { describe, expect, it } from 'vitest';

import type { EdgePath } from '../geometry/types';
import { layoutDoc } from '../layout/layout-doc';
import { corpusGraphs, measuredSizes, withPlaces } from '../layout/test-places';
import type { Point } from '../model/types';
import { shapeRegistry } from '../shapes/registry';
import { createEditRouter } from './edit-router';
import { routeDoc } from './route-doc';

/* A line routed early never sees one routed after it. When the later
   line still crosses it after its own second search, the early line is
   searched again with the later one held as drawn, and keeps its new way
   when that way crosses nothing more and costs less with the two taken
   together. The case is a corpus document drawn from the places a fresh
   layout gives it. */

async function drawn(name: string) {
  const found = corpusGraphs().find(([n]) => n === name);
  if (!found) throw new Error(`no corpus document ${name}`);
  const doc = found[1];
  const sizes = measuredSizes(doc);
  const fresh = await layoutDoc(doc, sizes, { positions: 'fresh' });
  if (!fresh.ok) throw new Error(`not laid out: ${fresh.reason}`);
  const placed = withPlaces(doc, fresh.geometry);
  const shapes = shapeRegistry();
  const shown = await layoutDoc(placed, sizes, { shapes });
  if (!shown.ok) throw new Error(`not laid out: ${shown.reason}`);
  const boxes = { nodes: shown.geometry.nodes, groups: shown.geometry.groups };
  return { placed, boxes, sizes, shapes };
}

/** How many times two paths cross, away from their stretches' ends. */
function crossings(a: readonly Point[], b: readonly Point[]): number {
  let n = 0;
  for (let i = 1; i < a.length; i++)
    for (let j = 1; j < b.length; j++) {
      let [p, q, r, s] = [a[i - 1], a[i], b[j - 1], b[j]] as Point[] as [
        Point,
        Point,
        Point,
        Point,
      ];
      if (p.x === q.x && r.y === s.y) [p, q, r, s] = [r, s, p, q];
      else if (!(p.y === q.y && r.x === s.x)) continue;
      if (
        r.x > Math.min(p.x, q.x) &&
        r.x < Math.max(p.x, q.x) &&
        p.y > Math.min(r.y, s.y) &&
        p.y < Math.max(r.y, s.y)
      )
        n++;
    }
  return n;
}

function pathOf(paths: readonly EdgePath[], id: string): Point[] {
  const p = paths.find(x => x.id === id);
  if (!p) throw new Error(`no path ${id}`);
  return p.points;
}

describe('a line searched again for one that crosses it', () => {
  it('takes the dashed line to Secrets Manager off the logs line', async () => {
    // e12 is routed first and keeps off a frame border by a small toll;
    // e14, routed later, then crosses it, where e12 had a way as cheap
    // but for that toll that does not.
    const { placed, boxes, sizes, shapes } = await drawn(
      'json/network/aws-three-tier.json'
    );
    const paths = routeDoc(placed, boxes, sizes, { shapes });
    expect(crossings(pathOf(paths, 'e12'), pathOf(paths, 'e14'))).toBe(0);
    // The editing router routes a fresh picture the same way.
    const edit = createEditRouter(placed, boxes, sizes, { shapes });
    expect(edit.paths()).toEqual(paths);
  });
});
