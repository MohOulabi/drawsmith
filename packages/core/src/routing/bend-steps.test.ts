import { describe, expect, it } from 'vitest';

import { isSequence } from '../layout/graph';
import { layoutDoc } from '../layout/layout-doc';
import { fromMermaid } from '../mermaid/from-mermaid';
import type { DiagramDoc } from '../model/types';
import { here, listFiles, readText } from '../schema/test-files';
import { shapeRegistry } from '../shapes/registry';
import { measure } from '../svg/measure/measure';
import { DEFAULT_FACES } from '../text/faces/default';
import { createTableMeasurer } from '../text/measure';
import { bentSteps } from './test-steps';

/* Every orthogonal line of the corpus bent through its own points, one at
   a time, and routed again fresh and in the editing router: the ends left
   a few units out of line with their nearest bend, a small step just
   before the node. Those left are ends routed again by the editing
   router on a side with no room at the side's gap beside a neighbour
   that holds its own place, as every line the edit did not touch does.
   The count may fall; it may not rise.
   `bun scripts/router/steps.ts` lists them. */

const STEPS = 4;

const CORPUS = here('../../../../corpus');
const shapes = shapeRegistry();
const measurer = createTableMeasurer(DEFAULT_FACES);

const DOCS: [string, DiagramDoc][] = [
  ...listFiles(`${CORPUS}/json`, '.json').map(
    f => [f, JSON.parse(readText(f)) as DiagramDoc] as [string, DiagramDoc]
  ),
  ...['flowchart', 'architecture', 'class', 'er', 'state'].flatMap(dir =>
    listFiles(`${CORPUS}/mermaid/${dir}`, '.mmd').flatMap(f => {
      const out = fromMermaid(readText(f));
      return out.status === 'ok' ? [[f, out.doc] as [string, DiagramDoc]] : [];
    })
  ),
].filter(([, d]) => !isSequence(d));

/** The steps `bentSteps` finds in one corpus diagram, laid out afresh. */
async function stepsIn(given: DiagramDoc): Promise<string[]> {
  const sizes = measure(given, { shapes, measurer }).sizes;
  const laid = await layoutDoc(given, sizes, { shapes });
  if (!laid.ok) return [];
  const at = new Map(laid.geometry.nodes.map(n => [n.id, n]));
  const doc: DiagramDoc = {
    ...given,
    nodes: given.nodes.map(n => {
      const b = at.get(n.id);
      return b ? { ...n, x: b.x, y: b.y, w: b.w, h: b.h } : n;
    }),
    edges: given.edges.map(({ waypoints: _w, ...e }) => e),
  };
  const out = await layoutDoc(doc, sizes, { shapes });
  return out.ok ? bentSteps(doc, out.geometry, sizes, shapes) : [];
}

describe('lines bent by hand', () => {
  it('stay in line with their bend beside a neighbour that presses them', async () => {
    // A straight neighbour a hundredth too close, from boxes rounded to
    // hundredths (aws-three-tier), and neighbours spread evenly or held
    // that would push the bent end aside (the other two).
    for (const name of [
      'json/network/aws-three-tier.json',
      'mermaid/state/media-player-concurrent.mmd',
      'json/regions/mind-map-beside-flowchart.json',
    ]) {
      const found = DOCS.find(([f]) => f.endsWith(name));
      expect(found).toBeDefined();
      expect(await stepsIn((found as [string, DiagramDoc])[1])).toEqual([]);
    }
  }, 60_000);

  it('as self loops, run through their bends as drawn', async () => {
    // Each drawn by layout from the end the router would reach last.
    for (const name of [
      'mermaid/flowchart/self-loop-polling.mmd',
      'mermaid/class/generics-lollipop-self.mmd',
      'mermaid/er/blog-cms-aliases.mmd',
    ]) {
      const found = DOCS.find(([f]) => f.endsWith(name));
      expect(found).toBeDefined();
      expect(await stepsIn((found as [string, DiagramDoc])[1])).toEqual([]);
    }
  }, 60_000);

  it('leave no more steps before a node than recorded', async () => {
    let count = 0;
    for (const [, given] of DOCS) count += (await stepsIn(given)).length;
    expect(DOCS.length).toBeGreaterThan(40);
    expect(count).toBeLessThanOrEqual(STEPS);
  }, 120_000);
});
