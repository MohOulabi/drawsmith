import { describe, expect, it } from 'vitest';

import { layoutDoc } from '../layout/layout-doc';
import { corpusGraphs, measuredSizes, withPlaces } from '../layout/test-places';
import { shapeRegistry } from '../shapes/registry';
import { routeDoc } from './route-doc';

/* The toll for running beside a frame border is not paid on a line
   straight into or out of an end that lies beside a border: the end puts
   it there, and keeping off would cost bends. A line on the border itself
   still pays. Each case is a corpus document drawn from the places a
   fresh layout gives it. */

async function routed(name: string, id: string, borderCost?: number) {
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
  return routeDoc(placed, boxes, sizes, {
    shapes,
    ...(borderCost === undefined ? {} : { router: { borderCost } }),
  }).find(p => p.id === id)?.points;
}

describe('the frame border toll', () => {
  it('leaves a line into an end beside a border as it is with no toll', async () => {
    // The "no" line runs into its end 10 above the Production frame, and
    // goes straight down from the diamond's bottom point to it.
    const name = 'mermaid/flowchart/ci-cd-pipeline.mmd';
    const path = await routed(name, 'link:14');
    expect(path).toEqual(await routed(name, 'link:14', 0));
    expect(path).toHaveLength(3);
  });

  it('still keeps a line off a border its end lies on', async () => {
    // The line leaves the lead's bottom on the left border of the
    // backlog's frame, and is kept off it.
    const name = 'json/regions/stack-inside-tree.json';
    const path = await routed(name, 'a');
    expect(path).not.toEqual(await routed(name, 'a', 0));
    expect(path?.some(p => p.x === 0)).toBe(false);
  });
});
