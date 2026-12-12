import { describe, expect, it } from 'vitest';
import { createDiagramIndex } from '../../geometry/diagram-index';
import type { Geometry, Rect, Sizes } from '../../geometry/types';
import type { DiagramDoc, Id } from '../../model/types';
import { here, listFiles, readText } from '../../schema/test-files';
import { fastestOf } from '../../schema/test-timing';
import { shapeRegistry } from '../../shapes/registry';
import { measure } from '../../svg/measure/measure';
import { DEFAULT_FACES } from '../../text/faces/default';
import { createTableMeasurer } from '../../text/measure';
import type { ElkInstance } from '../elk-types';
import { prepare } from '../graph';
import { type LayoutDocResult, layoutDoc } from '../layout-doc';
import { geometryProblems } from '../test-checks';
import { testSizes } from '../test-sizes';
import { layoutTree } from './layout-tree';
import { mirrorProblems, treeProblems } from './test-checks';
import { generatedTrees, makeTree, treeFixtures } from './test-trees';

/** An ELK that must never be asked: proves no engine is loaded. */
const NO_ELK: ElkInstance = {
  layout() {
    throw new Error('ELK was asked');
  },
};

const CORPUS = here('../../../../corpus');
const MEASURER = createTableMeasurer(DEFAULT_FACES);
const DIRECTIONS = ['TB', 'BT', 'LR', 'RL'] as const;

function measured(d: DiagramDoc): Sizes {
  return measure(d, { shapes: shapeRegistry(), measurer: MEASURER }).sizes;
}

/** Lays `d` out and runs every check on it. */
async function checked(
  d: DiagramDoc,
  sizes: Sizes = testSizes(d),
  stackLeavesOver?: number
): Promise<LayoutDocResult & { ok: true }> {
  const out = await layoutDoc(d, sizes, {
    elk: NO_ELK,
    ...(stackLeavesOver !== undefined ? { stackLeavesOver } : {}),
  });
  if (!out.ok) throw new Error(`not laid out: ${out.reason}`);
  expect(out.method).toBe('tree');
  expect(geometryProblems(d, out.geometry, shapeRegistry(), sizes)).toEqual([]);
  expect(treeProblems(d, out.geometry, sizes, stackLeavesOver)).toEqual([]);
  return out;
}

function box(g: Geometry, id: Id): Rect {
  const b = g.nodes.find(n => n.id === id);
  if (!b) throw new Error(`no ${id}`);
  return b;
}

const TREE_FILES = listFiles(`${CORPUS}/json`, '.json')
  .map(
    f =>
      [f.slice(CORPUS.length + 1), JSON.parse(readText(f))] as [
        string,
        DiagramDoc,
      ]
  )
  // A tree with a stack in it is held by the stack tests.
  .filter(
    ([, d]) =>
      (d.layout === 'tree' || d.kind === 'org') &&
      !(d.groups ?? []).some(g => g.layout)
  )
  .map(
    ([name, d]) =>
      [
        name,
        {
          ...d,
          layout: 'tree',
          nodes: d.nodes.map(({ x: _x, y: _y, ...n }) => n),
        },
      ] as [string, DiagramDoc]
  );

describe('the corpus trees', () => {
  it('has trees to check', () => {
    expect(TREE_FILES.length).toBeGreaterThanOrEqual(8);
  });

  it.each(TREE_FILES)('%s lays out as a tree, every way', async (_, d) => {
    for (const direction of DIRECTIONS) {
      const doc = { ...d, direction };
      await checked(doc, measured(doc));
      await checked(doc, measured(doc), 2);
    }
  });
});

describe('tree layout', () => {
  it.each(treeFixtures())('lays out "%s" cleanly every way', async (_, d) => {
    for (const direction of DIRECTIONS)
      for (const stack of [undefined, 0, 3])
        await checked({ ...d, direction }, testSizes(d), stack);
  });

  it.each(generatedTrees())('lays out a generated %s tree', async (_, d) => {
    for (const direction of DIRECTIONS)
      await checked({ ...d, direction }, testSizes(d));
    await checked(d, testSizes(d), 2);
  });

  it.each(['curved', 'straight'] as const)(
    'lays out %s edges cleanly',
    async routing => {
      for (const [, d] of [
        ...treeFixtures(),
        ...generatedTrees().slice(0, 6),
      ]) {
        const doc = {
          ...d,
          edges: d.edges.map(e => ({ ...e, routing })),
        };
        for (const direction of DIRECTIONS)
          await checked({ ...doc, direction }, testSizes(doc));
      }
    }
  );

  it('mirrors top to bottom and left to right', async () => {
    // Frame titles stay at the top whichever way the tree grows, so trees
    // with frames are not mirror images.
    for (const [, d] of [...treeFixtures(), ...generatedTrees()]) {
      if (d.groups) continue;
      const sizes = testSizes(d);
      const lay = async (direction: (typeof DIRECTIONS)[number]) =>
        (await checked({ ...d, direction }, sizes)).geometry;
      expect(mirrorProblems(await lay('TB'), await lay('BT'), true)).toEqual(
        []
      );
      expect(mirrorProblems(await lay('LR'), await lay('RL'), false)).toEqual(
        []
      );
    }
  });

  it('packs subtrees under a wide neighbour as closely as their contours allow', async () => {
    // A wide parent with one deep, narrow child, and a sibling whose
    // children tuck in under the parent's narrow top.
    const d: DiagramDoc = {
      version: 1,
      layout: 'tree',
      nodes: [
        { id: 'r', w: 100, h: 40 },
        { id: 'a', w: 100, h: 40 },
        { id: 'a1', w: 400, h: 40 },
        { id: 'b', w: 100, h: 40 },
        { id: 'b1', w: 100, h: 40 },
      ],
      edges: [
        { id: 'e1', from: 'r', to: 'a' },
        { id: 'e2', from: 'a', to: 'a1' },
        { id: 'e3', from: 'r', to: 'b' },
        { id: 'e4', from: 'b', to: 'b1' },
      ],
    };
    const g = (await checked(d)).geometry;
    // a and b are as close as the wide a1 below a allows, no closer.
    const a1 = box(g, 'a1');
    const b1 = box(g, 'b1');
    expect(b1.x - (a1.x + a1.w)).toBeCloseTo(36, 1);
  });

  it('centres a small subtree between two large ones', async () => {
    const big = (p: string) => [
      { id: p, w: 100, h: 40 },
      ...[1, 2, 3, 4].map(i => ({ id: `${p}${i}`, w: 100, h: 40 })),
    ];
    const d: DiagramDoc = {
      version: 1,
      layout: 'tree',
      nodes: [{ id: 'r' }, ...big('a'), { id: 's', w: 40, h: 40 }, ...big('b')],
      edges: [
        { id: 'ra', from: 'r', to: 'a' },
        { id: 'rs', from: 'r', to: 's' },
        { id: 'rb', from: 'r', to: 'b' },
        ...[1, 2, 3, 4].flatMap(i => [
          { id: `a${i}e`, from: 'a', to: `a${i}` },
          { id: `b${i}e`, from: 'b', to: `b${i}` },
        ]),
      ],
    };
    const g = (await checked(d)).geometry;
    const a = box(g, 'a');
    const s = box(g, 's');
    const b = box(g, 'b');
    const left = s.x - (a.x + a.w);
    const right = b.x - (s.x + s.w);
    expect(Math.abs(left - right)).toBeLessThan(0.05);
  });

  it('reads a graph that is not a tree, with a note, and routes the rest', async () => {
    const [, d] = treeFixtures().find(([name]) => name === 'not a tree') as [
      string,
      DiagramDoc,
    ];
    const out = await checked(d);
    expect(out.notes.map(n => n.code)).toEqual(['tree-not-a-tree']);
    expect(out.notes[0]?.message).toContain('4 edges');
    expect(out.geometry.edges.map(e => e.id)).toEqual(d.edges.map(e => e.id));
    // The cycle with no way in is a tree of its own, beside the first.
    const g = out.geometry;
    expect(box(g, 'x').y).toBe(box(g, 'root').y);
    expect(box(g, 'x').x).toBeGreaterThan(box(g, 'd').x);
  });

  it('frames a group that holds a subtree, and says when one does not', async () => {
    const [, d] = treeFixtures().find(([name]) => name === 'groups') as [
      string,
      DiagramDoc,
    ];
    const out = await checked(d);
    expect(out.notes).toEqual([
      expect.objectContaining({ code: 'tree-group-not-subtree', id: 'odd' }),
    ]);
    expect(out.geometry.groups.map(x => x.id).sort()).toEqual([
      'build',
      'inner',
      'odd',
    ]);
  });

  it('stacks leaves only when asked, and only above the number given', async () => {
    const [, d] = treeFixtures().find(
      ([name]) => name === 'stacked leaves'
    ) as [string, DiagramDoc];
    const row = (await checked(d)).geometry;
    expect(box(row, 'd1').y).toBe(box(row, 'd5').y);
    const stacked = (await checked(d, testSizes(d), 4)).geometry;
    // Five design tasks stand in a column; four engine parts do not.
    expect(box(stacked, 'd1').x).toBe(box(stacked, 'd5').x);
    expect(box(stacked, 'd5').y).toBeGreaterThan(box(stacked, 'd1').y);
    expect(box(stacked, 'b11').y).toBe(box(stacked, 'b14').y);
    // A stack is narrower than the row it replaces.
    expect(stacked.bounds.w).toBeLessThan(row.bounds.w);
  });

  it('draws a bus: one stem, one line along, one drop to each child', async () => {
    const d = makeTree({ n: 4, star: true });
    const g = (await checked(d)).geometry;
    const [left, middle, right] = ['e1', 'e2', 'e3'].map(
      id => g.edges.find(e => e.id === id)?.points
    );
    expect(left).toHaveLength(4);
    expect(right).toHaveLength(4);
    // The middle child is right under its parent: a straight line.
    expect(middle).toHaveLength(2);
    expect(left?.[0]).toEqual(right?.[0]);
    expect(left?.[1]).toEqual(right?.[1]);
    expect(left?.[2]?.y).toBe(left?.[1]?.y);
  });

  it('hits only the edge of a child on its drop, and the top one on the shared trunk', async () => {
    const d = makeTree({ n: 4, star: true });
    const g = (await checked(d)).geometry;
    const index = createDiagramIndex(d, g, { shapes: shapeRegistry() });
    const path = (id: string) =>
      g.edges.find(e => e.id === id)?.points as { x: number; y: number }[];
    // Halfway down the drop to the first child: only its edge is there.
    const [, , corner, end] = path('e1');
    const drop = {
      x: corner?.x ?? 0,
      y: ((corner?.y ?? 0) + (end?.y ?? 0)) / 2,
    };
    expect(index.hitTestAll(drop).map(h => h.id)).toEqual(['e1']);
    // On the stem every child's edge lies; the one painted last is taken,
    // and its whole line is the one selected.
    const [start, bend] = path('e3');
    const stem = {
      x: start?.x ?? 0,
      y: ((start?.y ?? 0) + (bend?.y ?? 0)) / 2,
    };
    expect(index.hitTestAll(stem).map(h => h.id)).toEqual(['e3', 'e2', 'e1']);
    expect(index.hitTest(stem)?.id).toBe('e3');
  });

  it('lets hidden edges shape the tree without drawing them', async () => {
    const [, d] = treeFixtures().find(([name]) => name === 'hidden') as [
      string,
      DiagramDoc,
    ];
    const g = (await checked(d)).geometry;
    expect(g.edges.map(e => e.id)).toEqual(['r-a', 'r-c']);
    expect(g.nodes.map(n => n.id)).toEqual(['r', 'a', 'b', 'c']);
    expect(box(g, 'b').y).toBeGreaterThan(box(g, 'a').y);
  });

  it('lays out a one-node document', async () => {
    const one = await checked({
      version: 1,
      layout: 'tree',
      nodes: [{ id: 'only', w: 100, h: 40 }],
      edges: [],
    });
    expect(one.geometry.nodes).toEqual([
      { id: 'only', x: -50, y: 0, w: 100, h: 40 },
    ]);
  });

  it('never changes its input', async () => {
    const d = treeFixtures()[2]?.[1] as DiagramDoc;
    const before = JSON.stringify(d);
    await checked(d);
    await checked(d, testSizes(d), 0);
    expect(JSON.stringify(d)).toBe(before);
  });

  it('gives the same bytes on every run', async () => {
    const d = makeTree({ n: 400, mixed: true, seed: 3 });
    const sizes = testSizes(d);
    const a = JSON.stringify(await layoutDoc(d, sizes));
    const b = JSON.stringify(await layoutDoc(d, sizes));
    expect(a).toBe(b);
  });
});

describe('tree layout time', () => {
  it('lays out 5,000 nodes well under 100 ms, in near-linear time', {
    timeout: 60_000,
  }, async () => {
    const run = (n: number, window?: number) => {
      const d = makeTree({ n, mixed: true, seed: 5, window });
      const sizes = testSizes(d);
      const p = prepare(d, sizes, shapeRegistry(), []);
      return () => {
        void layoutTree(d, p, sizes, shapeRegistry(), []);
      };
    };
    // Random trees, deep and narrow ones, and long chains.
    for (const window of [undefined, 3, 1]) {
      const pair = [run(5000, window), run(500, window)];
      let [big, small] = fastestOf(pair) as [number, number];
      // Ten times the nodes take about ten times as long, not a hundred;
      // a pair over the bar is measured again.
      for (
        let again = 0;
        again < 3 && (big >= 100 || big / Math.max(0.05, small) >= 25);
        again++
      )
        [big, small] = fastestOf(pair) as [number, number];
      // Typically a few milliseconds in CPU time, the fastest of five.
      expect(big).toBeLessThan(100);
      expect(big / Math.max(0.05, small)).toBeLessThan(25);
    }
  });
});
