import { describe, expect, it } from 'vitest';
import type { Rect } from '../geometry/types';
import { fromMermaid } from '../mermaid/from-mermaid';
import type { DiagramDoc, Point } from '../model/types';
import { here, listFiles, readText } from '../schema/test-files';
import { defaultShapeRegistry } from '../shapes/registry';
import { measure } from '../svg/measure/measure';
import { DEFAULT_FACES } from '../text/faces/default';
import { createTableMeasurer } from '../text/measure';
import { layoutDoc } from './layout-doc';
import { geometryProblems } from './test-checks';

/* The corpus flowcharts the way a page draws them: imported from Mermaid,
   measured with the real text tables, then laid out. The same checks as
   the JSON corpus, with real sizes in place of the test estimates. */

const CORPUS = here('../../../../corpus');
const MEASURER = createTableMeasurer(DEFAULT_FACES);
const FILES = listFiles(`${CORPUS}/mermaid/flowchart`, '.mmd').map(
  f => [f.slice(CORPUS.length + 1), readText(f)] as [string, string]
);

/** How far a box is from the nearest point of a route. */
function boxToRoute(b: Rect, points: Point[]): number {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i] as Point;
    const c = points[i + 1] as Point;
    for (let k = 0; k <= 32; k++) {
      const x = a.x + ((c.x - a.x) * k) / 32;
      const y = a.y + ((c.y - a.y) * k) / 32;
      const dx = Math.max(b.x - x, 0, x - (b.x + b.w));
      const dy = Math.max(b.y - y, 0, y - (b.y + b.h));
      best = Math.min(best, Math.sqrt(dx * dx + dy * dy));
    }
  }
  return best;
}

function imported(text: string): DiagramDoc | undefined {
  const out = fromMermaid(text);
  return out.status === 'ok' ? out.doc : undefined;
}

describe('the Mermaid flowcharts, measured', () => {
  it('has flowcharts to check', () => {
    expect(FILES.length).toBeGreaterThanOrEqual(15);
  });

  it.each(FILES)('%s lays out cleanly', async (_, text) => {
    const doc = imported(text);
    if (!doc) throw new Error('not imported');
    const { sizes } = measure(doc, {
      shapes: defaultShapeRegistry,
      measurer: MEASURER,
    });
    for (const direction of [
      doc.direction,
      doc.direction === 'LR' ? 'TB' : 'LR',
    ] as const) {
      const d = direction === doc.direction ? doc : { ...doc, direction };
      const out = await layoutDoc(d, sizes);
      if (!out.ok) throw new Error(`not laid out: ${out.reason}`);
      expect(
        geometryProblems(d, out.geometry, defaultShapeRegistry, sizes)
      ).toEqual([]);
      expect(out.notes).toEqual([]);
      // Each middle label is on its line or just beside it.
      const far = out.geometry.edges
        .filter(e => e.label && boxToRoute(e.label, e.points) > 12)
        .map(e => e.id);
      expect(far).toEqual([]);
    }
  });
});
