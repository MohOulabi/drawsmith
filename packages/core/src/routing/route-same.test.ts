import { describe, expect, it } from 'vitest';

import { layoutDoc } from '../layout/layout-doc';
import { corpusGraphs, measuredSizes, withPlaces } from '../layout/test-places';
import { shapeRegistry } from '../shapes/registry';
import { createEditRouter } from './edit-router';

/* A diagram saved with every node placed is drawn on a page as the editor
   drew it: the routes layout gives a document drawn from its places are
   the first routes of an editing router over the same boxes, frames or
   none. A region is laid out by its rule each time, and a line that
   crosses its edge is routed among every other line, as the editor routes
   it. */

const PLACED = corpusGraphs();

describe('a document drawn from its places', () => {
  it('covers the corpus', () => {
    expect(PLACED.length).toBeGreaterThanOrEqual(90);
  });

  it.each(PLACED)(
    '%s is routed as the editor routes it',
    async (_name, doc) => {
      const sizes = measuredSizes(doc);
      const fresh = await layoutDoc(doc, sizes, { positions: 'fresh' });
      if (!fresh.ok) throw new Error(`not laid out: ${fresh.reason}`);
      const placed = withPlaces(doc, fresh.geometry);
      const shapes = shapeRegistry();
      const shown = await layoutDoc(placed, sizes, { shapes });
      if (!shown.ok) throw new Error(`not laid out: ${shown.reason}`);
      const editor = createEditRouter(
        placed,
        { nodes: shown.geometry.nodes, groups: shown.geometry.groups },
        sizes,
        { shapes }
      ).paths();
      expect(shown.geometry.edges).toEqual(editor);
    },
    // The 300-node ER diagram takes many seconds on a busy machine.
    120_000
  );
});
