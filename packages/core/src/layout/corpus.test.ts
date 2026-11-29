import { describe, expect, it } from 'vitest';

import { layoutOf } from '../model/layout-of';
import { hasSeatingRegions, regionLines } from '../model/region';
import type { DiagramDoc } from '../model/types';
import { here, listFiles, readText } from '../schema/test-files';
import { shapeRegistry } from '../shapes/registry';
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

/* Documents with a mind map or a sequence diagram on a canvas, whose
   regions draw their own lines, are held apart below. */
const REGIONS = FILES.filter(([, d]) => hasSeatingRegions(d));
const WHOLE = FILES.filter(([, d]) => !hasSeatingRegions(d));
const GRAPHS = WHOLE.filter(([, d]) => !isSequence(d));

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
    expect(WHOLE.length - GRAPHS.length).toBeGreaterThanOrEqual(2);
    expect(REGIONS.length).toBeGreaterThanOrEqual(4);
  });

  it.each(GRAPHS)(
    '%s lays out cleanly',
    async (_, doc) => {
      const sizes = testSizes(doc);
      const out = await layoutDoc(doc, sizes);
      if (!out.ok) throw new Error(`not laid out: ${out.reason}`);
      expect(
        geometryProblems(doc, out.geometry, shapeRegistry(), sizes)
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
      expect(geometryProblems(d, out.geometry, shapeRegistry(), sizes)).toEqual(
        []
      );
    }
  );

  it.each(WHOLE.filter(([, d]) => isSequence(d)))(
    '%s lays out as a sequence diagram',
    async (_, doc) => {
      const out = await layoutDoc(doc, testSizes(doc));
      if (!out.ok) throw new Error(`not laid out: ${out.reason}`);
      expect(out.method).toBe('sequence');
      const placed = doc.nodes.every(n => n.x !== undefined);
      expect(sequenceProblems(doc, out.geometry, placed)).toEqual([]);
    }
  );

  it.each(REGIONS)(
    '%s lays out cleanly round its regions',
    async (_, doc) => {
      const sizes = testSizes(doc);
      const out = await layoutDoc(doc, sizes);
      if (!out.ok) throw new Error(`not laid out: ${out.reason}`);
      expect(out.method).toBe('positions');
      expect(out.notes.map(n => n.code)).toEqual([]);
      // Every region has a box, and the lines a region draws are its
      // rule's (held by the region tests); every other line ends on the
      // outline of its ends, and no box lies on another.
      expect((out.geometry.regions ?? []).length).toBe(
        (doc.groups ?? []).filter(g => g.layout).length
      );
      const own = regionLines(doc);
      expect(
        geometryProblems(
          { ...doc, edges: doc.edges.filter(e => !own.has(e.id)) },
          {
            ...out.geometry,
            edges: out.geometry.edges.filter(e => !own.has(e.id)),
          },
          shapeRegistry(),
          sizes
        )
      ).toEqual([]);
    },
    60_000
  );
});
