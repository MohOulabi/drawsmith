/* Trees made up for tests and pictures. */

import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
} from '../../model/types';

/** A small deterministic pseudo-random sequence (a linear congruential
 *  generator), so the same seed always gives the same tree. */
function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** How a made-up tree is shaped. */
export interface TreeShape {
  /** Nodes in all. */
  n: number;
  seed?: number;
  /** Each node after the first takes a parent among the last `window`
   *  nodes before it: small for deep and narrow trees, large for wide and
   *  shallow ones. Absent: any earlier node. */
  window?: number;
  /** Several roots: every `roots`-th node starts a tree of its own. */
  roots?: number;
  /** Boxes of very different sizes. Absent: all 120 by 40. */
  mixed?: boolean;
  /** Every node a child of the first. */
  star?: boolean;
}

/** A tree document of `shape.n` nodes. */
export function makeTree(shape: TreeShape): DiagramDoc {
  const next = random(shape.seed ?? 7);
  const nodes: DiagramNode[] = [];
  const edges: DiagramEdge[] = [];
  for (let i = 0; i < shape.n; i++) {
    const node: DiagramNode = { id: `n${i}`, label: `Node ${i}` };
    if (shape.mixed) {
      node.w = 40 + Math.floor(next() * 200);
      node.h = 24 + Math.floor(next() * 80);
    } else {
      node.w = 120;
      node.h = 40;
    }
    nodes.push(node);
    if (i === 0 || (shape.roots && i % shape.roots === 0)) continue;
    const from = shape.window
      ? Math.max(0, i - shape.window)
      : shape.roots
        ? i - (i % shape.roots)
        : 0;
    const parent = shape.star ? 0 : from + Math.floor(next() * (i - from));
    edges.push({
      id: `e${i}`,
      from: `n${parent}`,
      to: `n${i}`,
      toHead: 'none',
    });
  }
  return { version: 1, layout: 'tree', nodes, edges };
}

/** Generated trees of every shape the checks run over. */
export function generatedTrees(): [string, DiagramDoc][] {
  return [
    ['single node', makeTree({ n: 1 })],
    ['one child chain', makeTree({ n: 30, window: 1 })],
    ['deep and narrow', makeTree({ n: 200, window: 3, seed: 3 })],
    ['wide and shallow', makeTree({ n: 200, window: 120, seed: 5 })],
    ['random', makeTree({ n: 300, seed: 11 })],
    ['mixed sizes', makeTree({ n: 150, mixed: true, seed: 13 })],
    [
      'mixed sizes, deep',
      makeTree({ n: 150, mixed: true, window: 4, seed: 17 }),
    ],
    ['forest', makeTree({ n: 60, roots: 12, seed: 19 })],
    ['star', makeTree({ n: 40, star: true })],
  ];
}

const n = (id: string, label: string, extra: Partial<DiagramNode> = {}) => ({
  id,
  label,
  ...extra,
});
const e = (from: string, to: string, extra: Partial<DiagramEdge> = {}) => ({
  id: `${from}-${to}`,
  from,
  to,
  ...extra,
});

/** Hand-made tree documents that are hard in one way each. */
export function treeFixtures(): [string, DiagramDoc][] {
  const groups: DiagramGroup[] = [
    { id: 'build', label: 'Build team' },
    { id: 'inner', label: 'Editor', group: 'build' },
    { id: 'odd', label: 'Not one subtree' },
  ];
  return [
    [
      'labels',
      {
        version: 1,
        layout: 'tree',
        nodes: [
          n('q', 'Is it raining?', { shape: 'diamond', w: 150, h: 80 }),
          n('a', 'Take an umbrella'),
          n('b', 'Is it cold?', { shape: 'diamond', w: 130, h: 70 }),
          n('b1', 'Wear a coat'),
          n('b2', 'Go as you are'),
        ],
        edges: [
          e('q', 'a', { label: 'yes' }),
          e('q', 'b', { label: 'no, not today' }),
          e('b', 'b1', { label: 'yes' }),
          e('b', 'b2', { label: 'no' }),
        ],
      },
    ],
    [
      'not a tree',
      {
        version: 1,
        layout: 'tree',
        nodes: [
          n('root', 'Root'),
          n('a', 'A'),
          n('b', 'B'),
          n('c', 'C'),
          n('d', 'D'),
          n('x', 'X'),
          n('y', 'Y'),
        ],
        edges: [
          e('root', 'a'),
          e('root', 'b'),
          e('a', 'c'),
          // A second parent, a cycle back to the root, and a loop.
          e('b', 'c'),
          e('c', 'root'),
          e('d', 'd'),
          // A tree with no way in: x and y point at each other.
          e('x', 'y'),
          e('y', 'x'),
          e('root', 'd'),
        ],
      },
    ],
    [
      'groups',
      {
        version: 1,
        layout: 'tree',
        nodes: [
          n('root', 'Product'),
          n('a', 'Build', { group: 'build' }),
          n('a1', 'Engine', { group: 'build' }),
          n('a2', 'Editor', { group: 'inner' }),
          n('a21', 'Panels', { group: 'inner' }),
          n('a22', 'Canvas', { group: 'inner' }),
          n('b', 'Sell'),
          n('b1', 'Pricing'),
          n('b2', 'Partners', { group: 'odd' }),
          n('c', 'Support', { group: 'odd' }),
          n('c1', 'Docs'),
        ],
        edges: [
          e('root', 'a', { label: 'first' }),
          e('a', 'a1'),
          e('a', 'a2', { label: 'then' }),
          e('a2', 'a21'),
          e('a2', 'a22'),
          e('root', 'b', { label: 'next' }),
          e('b', 'b1'),
          e('b', 'b2'),
          e('root', 'c'),
          e('c', 'c1'),
        ],
        groups,
      },
    ],
    [
      'stacked leaves',
      {
        version: 1,
        layout: 'tree',
        nodes: [
          n('p', 'Project'),
          n('d', 'Design'),
          ...[1, 2, 3, 4, 5].map(i => n(`d${i}`, `Design task ${i}`)),
          n('b', 'Build'),
          n('b1', 'Engine'),
          ...[1, 2, 3, 4].map(i => n(`b1${i}`, `Engine part ${i}`)),
          n('b2', 'Release'),
          n('t', 'Test'),
          n('t1', 'Plan'),
          n('t2', 'Run'),
        ],
        edges: [
          e('p', 'd'),
          ...[1, 2, 3, 4, 5].map(i => e('d', `d${i}`)),
          e('p', 'b'),
          e('b', 'b1'),
          ...[1, 2, 3, 4].map(i => e('b1', `b1${i}`)),
          e('b', 'b2'),
          e('p', 't'),
          e('t', 't1'),
          e('t', 't2', { label: 'then' }),
        ],
      },
    ],
    [
      'hidden',
      {
        version: 1,
        layout: 'tree',
        nodes: [
          n('r', 'R'),
          n('a', 'A'),
          n('b', 'B'),
          n('h', 'Hidden', { hidden: true }),
          n('c', 'C'),
        ],
        edges: [
          e('r', 'a'),
          e('a', 'b', { hidden: true }),
          e('r', 'h'),
          e('r', 'c'),
        ],
      },
    ],
  ];
}
