import { describe, expect, it } from 'vitest';

import type { DiagramDoc, Direction } from '../model/types';
import { frameMinWidth } from './graph';
import { layoutDoc } from './layout-doc';
import {
  corpusGraphs,
  measuredSizes,
  nestedDiagram,
  placesProblems,
  turned,
} from './test-places';
import { testSizes } from './test-sizes';

/* A fresh layout and a drawing from the places it gives agree: once the
   node places are written into the document, every frame is fitted where
   the fresh layout drew it, so nothing changes size the moment places are
   written, with or without edges. `bun scripts/layout/places.ts` runs the
   same over more generated diagrams. */

const DIRECTIONS: Direction[] = ['TB', 'BT', 'LR', 'RL'];
const TITLE = 'a title much wider than what it holds';

/** The smallest document that showed a frame narrower than its title. */
const WIDE_TITLE: DiagramDoc = {
  version: 1,
  nodes: [{ id: 'a' }, { id: 'b', group: 'g' }, { id: 'c' }],
  edges: [
    { id: 'ab', from: 'a', to: 'b' },
    { id: 'ac', from: 'a', to: 'c' },
  ],
  groups: [{ id: 'g', label: TITLE }],
};

/** Wide titles at three depths, one of them collapsed and one with bounds
 *  of its own. */
const NESTED: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a' },
    { id: 'b', group: 'inner' },
    { id: 'c', group: 'middle' },
    { id: 'd', group: 'folded' },
    { id: 'e' },
  ],
  edges: [],
  groups: [
    { id: 'outer', label: `${TITLE} and wider again at the top` },
    { id: 'middle', label: TITLE, parent: 'outer' },
    { id: 'inner', label: TITLE, parent: 'middle', x: 0, y: 0, w: 90, h: 60 },
    { id: 'folded', label: TITLE, parent: 'outer', collapsed: true },
  ],
};

async function problems(doc: DiagramDoc, measured = false) {
  const sizes = measured ? measuredSizes(doc) : testSizes(doc);
  const p = await placesProblems(doc, sizes);
  if (!p) throw new Error('not laid out layered');
  return p;
}

describe('a frame laid out afresh', () => {
  it.each(DIRECTIONS)('is as wide as its title needs, %s', async direction => {
    const doc = turned(WIDE_TITLE, direction);
    const sizes = testSizes(doc);
    const out = await layoutDoc(doc, sizes, { positions: 'fresh' });
    if (!out.ok) throw new Error(out.reason);
    const title = sizes.groupTitles.find(t => t.id === 'g');
    const frame = out.geometry.groups.find(g => g.id === 'g');
    expect(frame?.w).toBeGreaterThanOrEqual(frameMinWidth(title));
    expect(frame?.h).toBeLessThan(frameMinWidth(title));
  });

  it.each(DIRECTIONS)(
    'keeps its box once its places are written, %s',
    async direction => {
      const p = await problems(turned(WIDE_TITLE, direction));
      expect(p).toEqual({
        narrow: [],
        differed: [],
        grew: [],
        strangers: [],
        nonMembers: [],
      });
    }
  );

  it.each(DIRECTIONS)(
    'keeps its box at every depth, collapsed or not, %s',
    async direction => {
      const p = await problems(turned(NESTED, direction), true);
      expect(p).toEqual({
        narrow: [],
        differed: [],
        grew: [],
        strangers: [],
        nonMembers: [],
      });
    }
  );
});

describe('generated nested diagrams', () => {
  const SEEDS = Array.from({ length: 40 }, (_, i) => i);

  /* Edges change nothing: the fresh layout fits its frames round the nodes
     as a drawing from places does, so both drawings agree with or without
     them. */
  it.each(DIRECTIONS)(
    'keep every frame without edges, %s',
    async direction => {
      for (const seed of SEEDS) {
        const doc = turned({ ...nestedDiagram(seed), edges: [] }, direction);
        const p = await problems(doc);
        expect({ seed, ...p }).toEqual({
          seed,
          narrow: [],
          differed: [],
          grew: [],
          strangers: [],
          nonMembers: [],
        });
      }
    },
    30_000
  );

  it.each(DIRECTIONS)(
    'keep every frame with edges, %s',
    async direction => {
      for (const seed of SEEDS) {
        const p = await problems(turned(nestedDiagram(seed), direction));
        expect({ seed, ...p }).toEqual({
          seed,
          narrow: [],
          differed: [],
          grew: [],
          strangers: [],
          nonMembers: [],
        });
      }
    },
    30_000
  );
});

describe('the corpus', () => {
  const GROUPED = corpusGraphs().filter(([, d]) => (d.groups ?? []).length > 0);

  it('has grouped diagrams', () => {
    expect(GROUPED.length).toBeGreaterThanOrEqual(15);
  });

  it.each(GROUPED)(
    '%s keeps its frames once its places are written',
    async (_, doc) => {
      for (const direction of DIRECTIONS) {
        const d = turned(doc, direction);
        const p = await placesProblems(d, measuredSizes(d));
        if (!p) continue;
        expect({ direction, ...p }).toEqual({
          direction,
          narrow: [],
          differed: [],
          grew: [],
          strangers: [],
          nonMembers: [],
        });
      }
    },
    60_000
  );
});
