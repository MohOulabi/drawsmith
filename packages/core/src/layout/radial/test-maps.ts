/* Mind maps made up for tests. */

import type { DiagramDoc, DiagramEdge, DiagramNode } from '../../model/types';

/** A small deterministic pseudo-random sequence (a linear congruential
 *  generator), so the same seed always gives the same map. */
function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const WORDS = [
  'Plan',
  'Research the market',
  'Budget',
  'Hire two engineers for the platform team',
  'Docs',
  'Launch',
  'Risks and how we handle them',
  'Q3',
  'Design review',
  'Customer interviews',
];

/**
 * A mind map of `n` nodes: a root with a handful of branches, each node
 * taking a random earlier node as its parent, with labels of very
 * different lengths and sizes to match (wide nodes for long labels, some
 * two lines tall).
 */
export function mindMap(n: number, seed = 7): DiagramDoc {
  const next = random(seed);
  const nodes: DiagramNode[] = [];
  const edges: DiagramEdge[] = [];
  for (let i = 0; i < n; i++) {
    const label = `${WORDS[i % WORDS.length]} ${i}`;
    const wide = label.length > 20;
    const node: DiagramNode = {
      id: `n${i}`,
      label,
      shape: i === 0 ? 'circle' : 'round',
      w: i === 0 ? 140 : wide ? 180 : 40 + label.length * 7,
      h: i === 0 ? 140 : wide ? 52 : 36,
    };
    nodes.push(node);
    if (i === 0) continue;
    // The first few hang off the root; later ones anywhere earlier.
    const parent = i <= 6 ? 0 : 1 + Math.floor(next() * (i - 1));
    edges.push({
      id: `e${i}`,
      from: `n${parent}`,
      to: `n${i}`,
      toHead: 'none',
    });
  }
  return { version: 1, kind: 'mindmap', nodes, edges };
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

/** Hand-made radial documents that are hard in one way each. */
export function radialFixtures(): [string, DiagramDoc][] {
  return [
    [
      'long labels',
      {
        version: 1,
        kind: 'mindmap',
        nodes: [
          n('root', 'A root with a long title', {
            shape: 'circle',
            w: 200,
            h: 200,
          }),
          n('a', 'Short'),
          n('a1', 'A very long label that makes a wide node', {
            w: 320,
            h: 40,
          }),
          n('a2', 'Tall\nnode\nhere', { h: 90 }),
          n('b', 'A first-level branch with a lot to say', { w: 300, h: 60 }),
          n('b1', 'x', { w: 30, h: 30 }),
          n('c', 'C'),
          n('d', 'D'),
          n('d1', 'D one'),
          n('d2', 'D two'),
          n('d3', 'D three', { w: 260, h: 120 }),
        ],
        edges: [
          e('root', 'a'),
          e('a', 'a1'),
          e('a', 'a2'),
          e('root', 'b'),
          e('b', 'b1'),
          e('root', 'c'),
          e('root', 'd'),
          e('d', 'd1'),
          e('d', 'd2'),
          e('d', 'd3'),
        ],
      },
    ],
    [
      'not a tree',
      {
        version: 1,
        kind: 'mindmap',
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
      'forest',
      {
        version: 1,
        layout: 'radial',
        nodes: [
          n('r1', 'First'),
          n('r1a', 'One'),
          n('r1b', 'Two'),
          n('r2', 'Second', { shape: 'circle' }),
          n('r2a', 'Three'),
          n('alone', 'On its own'),
        ],
        edges: [e('r1', 'r1a'), e('r1', 'r1b'), e('r2', 'r2a')],
      },
    ],
    [
      'groups and labels',
      {
        version: 1,
        kind: 'mindmap',
        nodes: [
          n('root', 'Product', { shape: 'circle' }),
          n('a', 'Build', { group: 'build' }),
          n('a1', 'Engine', { group: 'build' }),
          n('a2', 'Editor', { group: 'inner' }),
          n('a21', 'Panels', { group: 'inner' }),
          n('b', 'Sell'),
          n('b1', 'Pricing'),
          n('b2', 'Partners', { group: 'odd' }),
          n('c', 'Support', { group: 'odd' }),
        ],
        edges: [
          e('root', 'a', { label: 'first' }),
          e('a', 'a1'),
          e('a', 'a2', { label: 'then the editor' }),
          e('a2', 'a21'),
          e('root', 'b'),
          e('b', 'b1', { label: 'how much' }),
          e('b', 'b2'),
          e('root', 'c'),
        ],
        groups: [
          { id: 'build', label: 'Build team' },
          { id: 'inner', label: 'Editor', parent: 'build' },
          { id: 'odd', label: 'Not one branch' },
        ],
      },
    ],
  ];
}
