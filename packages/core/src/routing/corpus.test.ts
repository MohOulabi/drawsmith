import { describe, expect, it } from 'vitest';

import type { Geometry } from '../geometry/types';
import { isSequence } from '../layout/graph';
import { layoutDoc } from '../layout/layout-doc';
import { geometryProblems } from '../layout/test-checks';
import { testSizes } from '../layout/test-sizes';
import { fromMermaid } from '../mermaid/from-mermaid';
import type { DiagramDoc } from '../model/types';
import { here, listFiles, readText } from '../schema/test-files';
import { shapeRegistry } from '../shapes/registry';
import { measure } from '../svg/measure/measure';
import { DEFAULT_FACES } from '../text/faces/default';
import { createTableMeasurer } from '../text/measure';
import {
  closeLines,
  crowdedSides,
  labelsOnOtherLines,
  routingProblems,
} from './test-checks';

/* Every document the router draws in the corpus: the JSON documents that
   come with positions, drawn as given, and every graph-shaped document
   laid out by ELK and then drawn again as if its author had placed every
   node where ELK put it. Each must route with no edge through a node,
   no two edges on top of each other, every end on its outline with room
   for its head, and every label clear of nodes, labels and frames. */

const CORPUS = here('../../../../corpus');
const MEASURER = createTableMeasurer(DEFAULT_FACES);

const JSON_DOCS = [
  ...listFiles(`${CORPUS}/json`, '.json'),
  `${CORPUS}/stress/cycles-claims-150.json`,
  `${CORPUS}/stress/erd-300.json`,
]
  .map(
    f =>
      [f.slice(CORPUS.length + 1), JSON.parse(readText(f))] as [
        string,
        DiagramDoc,
      ]
  )
  .filter(([, d]) => !isSequence(d));

const MERMAID_DOCS = [
  'flowchart',
  'architecture',
  'class',
  'er',
  'state',
].flatMap(dir =>
  listFiles(`${CORPUS}/mermaid/${dir}`, '.mmd').flatMap(f => {
    const out = fromMermaid(readText(f));
    return out.status === 'ok'
      ? [[f.slice(CORPUS.length + 1), out.doc] as [string, DiagramDoc]]
      : [];
  })
);

const GIVEN = JSON_DOCS.filter(([, d]) =>
  d.nodes.every(n => n.hidden || (n.x !== undefined && n.y !== undefined))
);

/** The document with every node and group where `g` put it, so it is
 *  drawn as given; old waypoints belong to old positions and go. */
function asPlaced(doc: DiagramDoc, g: Geometry): DiagramDoc {
  const nodes = new Map(g.nodes.map(n => [n.id, n]));
  const groups = new Map(g.groups.map(x => [x.id, x]));
  return {
    ...doc,
    nodes: doc.nodes.map(n => {
      const b = nodes.get(n.id);
      return b ? { ...n, x: b.x, y: b.y, w: b.w, h: b.h } : n;
    }),
    edges: doc.edges.map(({ waypoints: _w, ...e }) => e),
    ...(doc.groups
      ? {
          groups: doc.groups.map(x => {
            const b = groups.get(x.id);
            return b ? { ...x, x: b.x, y: b.y, w: b.w, h: b.h } : x;
          }),
        }
      : {}),
  };
}

function sizesOf(doc: DiagramDoc, real: boolean) {
  return real
    ? measure(doc, { shapes: shapeRegistry(), measurer: MEASURER }).sizes
    : testSizes(doc);
}

/* Documents where lines still run nearer each other than the router's
   spacing, or ends sit nearer than it on a side with room for them all,
   with how many: corridors too narrow for the spacing, where nudging lays
   lines closer rather than on one line, and a stress diagram. A count may
   fall; it may not rise. */
const CLOSE: Record<string, number> = {
  'mermaid/flowchart/markdown-strings.mmd': 1,
  'stress/erd-300.json': 6701,
};
const CROWDED: Record<string, number> = { 'stress/erd-300.json': 10 };

function hold(found: string[], most: number | undefined): void {
  if (most) expect(found.length).toBeLessThanOrEqual(most);
  else expect(found).toEqual([]);
}

async function check(
  name: string,
  doc: DiagramDoc,
  real: boolean
): Promise<void> {
  const sizes = sizesOf(doc, real);
  const out = await layoutDoc(doc, sizes);
  if (!out.ok) throw new Error(`not laid out: ${out.reason}`);
  expect(out.method).toBe('positions');
  expect(geometryProblems(doc, out.geometry, shapeRegistry(), sizes)).toEqual(
    []
  );
  expect(routingProblems(doc, out.geometry)).toEqual([]);
  hold(closeLines(doc, out.geometry), CLOSE[name]);
  hold(crowdedSides(doc, out.geometry), CROWDED[name]);
}

describe('the router over the corpus', () => {
  it('has documents with positions and documents to lay out', () => {
    expect(GIVEN.length).toBeGreaterThanOrEqual(6);
    expect(JSON_DOCS.length + MERMAID_DOCS.length).toBeGreaterThanOrEqual(40);
  });

  it.each(GIVEN)('%s routes cleanly as given', async (name, doc) => {
    await check(name, doc, false);
    await check(name, doc, true);
  });

  it.each([...JSON_DOCS, ...MERMAID_DOCS])(
    '%s routes cleanly where layout placed it',
    async (name, doc) => {
      const real = name.startsWith('mermaid/');
      const sizes = sizesOf(doc, real);
      const laid = await layoutDoc(
        { ...doc, nodes: doc.nodes.map(({ x: _x, y: _y, ...n }) => n) },
        sizes
      );
      if (!laid.ok) throw new Error(`not laid out: ${laid.reason}`);
      await check(name, asPlaced(doc, laid.geometry), real);
    },
    // The 300-node ER diagram takes over 20 s on a busy machine.
    120_000
  );

  it('keeps labels off other edges in the documents with positions', async () => {
    for (const [, doc] of GIVEN) {
      const out = await layoutDoc(doc, sizesOf(doc, true));
      if (!out.ok) throw new Error('not laid out');
      expect(labelsOnOtherLines(out.geometry, doc)).toEqual([]);
    }
  });
});
