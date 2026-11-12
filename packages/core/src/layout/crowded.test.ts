import { describe, expect, it } from 'vitest';

import type { DiagramDoc } from '../model/types';
import { here, readText } from '../schema/test-files';
import { defaultShapeRegistry } from '../shapes/registry';
import { CROWDED_GRAPH_EDGES, rootOptions } from './elk-options';
import { layoutDoc } from './layout-doc';
import { geometryProblems } from './test-checks';
import { testSizes } from './test-sizes';

const BETWEEN_LAYERS = 'elk.layered.spacing.edgeEdgeBetweenLayers';

describe('crowded graphs', () => {
  it('change nothing at or below the edge count', () => {
    const at = rootOptions('flowchart', 'LR', 2_000, undefined, 2_000);
    expect(at).toEqual(rootOptions('flowchart', 'LR', 2_000));
    const above = rootOptions('flowchart', 'LR', 2_000, undefined, 2_001);
    expect(above[BETWEEN_LAYERS]).toBe('6');
    expect(CROWDED_GRAPH_EDGES).toBe(2_000);
  });

  /* With these sizes the 2,000-service map was 107,000 by 102,000 units,
     fitting a 1,200 by 800 view at 0.78 percent; it is now about 83,000
     by 94,000, at 0.85 percent, with a third less area. */
  it('lays the 2,000-service map out smaller', async () => {
    const doc = JSON.parse(
      readText(here('../../../../corpus/stress/services-2000.json'))
    ) as DiagramDoc;
    const sizes = testSizes(doc);
    const out = await layoutDoc(doc, sizes, { worker: false });
    if (!out.ok) throw new Error(`not laid out: ${out.reason}`);
    expect(
      geometryProblems(doc, out.geometry, defaultShapeRegistry, sizes)
    ).toEqual([]);
    const { w, h } = out.geometry.bounds;
    expect(Math.min(1_200 / w, 800 / h)).toBeGreaterThan(0.0082);
    expect(w * h).toBeLessThan(9e9);
  }, 60_000); // ELK takes about 4 s on this map, more on a busy machine
});
