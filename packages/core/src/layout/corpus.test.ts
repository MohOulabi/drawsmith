import { describe, expect, it } from 'vitest';

import { layoutOf } from '../model/layout-of';
import type { DiagramDoc } from '../model/types';
import { here, listFiles, readText } from '../schema/test-files';
import { defaultShapeRegistry } from '../shapes/registry';
import { isSequence } from './graph';
import { layoutDoc } from './layout-doc';
import { sequenceProblems } from './sequence/test-checks';
import { geometryProblems } from './test-checks';
import { testSizes } from './test-sizes';

/* Every graph-shaped JSON document in the corpus lays out cleanly: no node
   on another, no label on a node, every member inside its frame, every edge
   ending on the outline of its ends, no NaN and no negative size. The two
   largest stress files take seconds each and are timed separately. */

const CORPUS = here('../../../../corpus');
const SLOW = ['services-2000.json', 'deps-5000.json'];
const FILES = [
  ...listFiles(`${CORPUS}/json`, '.json'),
  ...listFiles(`${CORPUS}/stress`, '.json').filter(
    f => !SLOW.some(s => f.endsWith(s))
  ),
].map(
  f =>
    [f.slice(CORPUS.length + 1), JSON.parse(readText(f))] as [
      string,
      DiagramDoc,
    ]
);

/** The notes a corpus file is written to give. */
const NOTED: Record<string, string[]> = {
  // A designer with a second lead: the tree routes that edge round itself.
  'json/tree/matrix-team.json': ['tree-not-a-tree'],
};

const GRAPHS = FILES.filter(([, d]) => !isSequence(d));

/** The same document with every position taken out, so it goes through
 *  layered layout too. */
function unplaced(doc: DiagramDoc): DiagramDoc {
  return {
    ...doc,
    nodes: doc.nodes.map(({ x: _x, y: _y, ...n }) => n),
    edges: doc.edges.map(({ waypoints: _w, ...e }) => e),
    ...(doc.groups
      ? { groups: doc.groups.map(({ x: _x, y: _y, w: _w, h: _h, ...g }) => g) }
      : {}),
  };
}

describe('the corpus', () => {
  it('has graph documents and sequence documents', () => {
    expect(GRAPHS.length).toBeGreaterThanOrEqual(25);
    expect(FILES.length - GRAPHS.length).toBeGreaterThanOrEqual(2);
  });

  it.each(GRAPHS)(
    '%s lays out cleanly',
    async (_, doc) => {
      const sizes = testSizes(doc);
      const out = await layoutDoc(doc, sizes);
      if (!out.ok) throw new Error(`not laid out: ${out.reason}`);
      expect(
        geometryProblems(doc, out.geometry, defaultShapeRegistry, sizes)
      ).toEqual([]);
      expect(out.notes.map(n => n.code)).toEqual(NOTED[_] ?? []);
    },
    60_000
  );

  const placed = GRAPHS.filter(([, d]) => d.nodes.some(n => n.x !== undefined));
  it.each(placed)(
    '%s lays out cleanly without its positions',
    async (_, doc) => {
      const d = unplaced(doc);
      const sizes = testSizes(d);
      const out = await layoutDoc(d, sizes);
      if (!out.ok) throw new Error(`not laid out: ${out.reason}`);
      // An org chart that is a forest is drawn as a tree by default.
      expect(out.method).toBe(layoutOf(d) === 'tree' ? 'tree' : 'layered');
      expect(
        geometryProblems(d, out.geometry, defaultShapeRegistry, sizes)
      ).toEqual([]);
    }
  );

  it.each(FILES.filter(([, d]) => isSequence(d)))(
    '%s lays out as a sequence diagram',
    async (_, doc) => {
      const out = await layoutDoc(doc, testSizes(doc));
      if (!out.ok) throw new Error(`not laid out: ${out.reason}`);
      expect(out.method).toBe('sequence');
      const placed = doc.nodes.every(n => n.x !== undefined);
      expect(sequenceProblems(doc, out.geometry, placed)).toEqual([]);
    }
  );
});
