import { describe, expect, it } from 'vitest';

import type { EdgePath, NodeBox } from '../geometry/types';
import { AUTO_ROUTE_LIMIT } from '../layout/layered';
import { type LayoutDocResult, layoutDoc } from '../layout/layout-doc';
import { fromMermaid } from '../mermaid/from-mermaid';
import type { DiagramDoc } from '../model/types';
import { here, readText } from '../schema/test-files';
import { defaultShapeRegistry } from '../shapes/registry';
import { measure } from '../svg/measure/measure';
import { DEFAULT_FACES } from '../text/faces/default';
import { createTableMeasurer } from '../text/measure';
import {
  chooseRoutes,
  compareScores,
  type RouteScore,
  SCORE_ORDER,
  scoreRoutes,
} from './score';

const CORPUS = here('../../../../corpus');
const MEASURER = createTableMeasurer(DEFAULT_FACES);

function mermaid(path: string): DiagramDoc {
  const out = fromMermaid(readText(`${CORPUS}/mermaid/${path}`));
  if (out.status !== 'ok') throw new Error(`${path}: ${out.status}`);
  return out.doc;
}

async function laid(
  doc: DiagramDoc,
  routes: 'auto' | 'elk' | 'router'
): Promise<LayoutDocResult> {
  const { sizes } = measure(doc, {
    shapes: defaultShapeRegistry,
    measurer: MEASURER,
  });
  return layoutDoc(doc, sizes, { routes });
}

const ZERO: RouteScore = {
  throughNodes: 0,
  labelOverlaps: 0,
  crossings: 0,
  nearFrames: 0,
  labelsOnLines: 0,
  bends: 0,
  notStraight: 0,
};

// Laying out the corpus diagrams takes seconds on a busy machine.
describe('choosing between ELK and router routes', { timeout: 60_000 }, () => {
  it('weighs what hurts reading first', () => {
    expect(SCORE_ORDER).toEqual([
      'throughNodes',
      'labelOverlaps',
      'crossings',
      'labelsOnLines',
      'bends',
      'nearFrames',
      'notStraight',
    ]);
    // One crossing outweighs any number of bends.
    expect(
      compareScores({ ...ZERO, crossings: 1 }, { ...ZERO, bends: 1000 })
    ).toBeGreaterThan(0);
    // A label on another line outweighs bends, but not a crossing.
    expect(
      compareScores({ ...ZERO, labelsOnLines: 1 }, { ...ZERO, bends: 40 })
    ).toBeGreaterThan(0);
    expect(
      compareScores({ ...ZERO, labelsOnLines: 5 }, { ...ZERO, crossings: 1 })
    ).toBeLessThan(0);
    // A bend outweighs an edge along a frame's border, which outweighs
    // edges that are not straight.
    expect(
      compareScores({ ...ZERO, bends: 1 }, { ...ZERO, nearFrames: 9 })
    ).toBeGreaterThan(0);
    expect(
      compareScores({ ...ZERO, nearFrames: 1 }, { ...ZERO, notStraight: 9 })
    ).toBeGreaterThan(0);
    expect(compareScores(ZERO, ZERO)).toBe(0);
  });

  it('keeps ELK routes on a tie', () => {
    const doc: DiagramDoc = {
      version: 1,
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ id: 'ab', from: 'a', to: 'b' }],
    };
    const nodes: NodeBox[] = [
      { id: 'a', x: 0, y: 0, w: 50, h: 40 },
      { id: 'b', x: 200, y: 0, w: 50, h: 40 },
    ];
    const edges: EdgePath[] = [
      {
        id: 'ab',
        points: [
          { x: 50, y: 20 },
          { x: 200, y: 20 },
        ],
      },
    ];
    expect(chooseRoutes(doc, { nodes, edges }, { nodes, edges })).toBe('elk');
  });

  it('counts a crossing, a bend and an edge through a node', () => {
    const doc: DiagramDoc = {
      version: 1,
      nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'm' }],
      edges: [
        { id: 'ab', from: 'a', to: 'b' },
        { id: 'cd', from: 'c', to: 'd' },
      ],
    };
    const nodes: NodeBox[] = [
      { id: 'm', x: 90, y: -10, w: 20, h: 20 },
      { id: 'a', x: -40, y: -10, w: 40, h: 20 },
    ];
    const score = scoreRoutes(doc, {
      nodes,
      edges: [
        {
          id: 'ab',
          points: [
            { x: 0, y: 0 },
            { x: 200, y: 0 },
          ],
        },
        {
          id: 'cd',
          points: [
            { x: 50, y: -50 },
            { x: 50, y: 50 },
            { x: 150, y: 50 },
          ],
        },
      ],
    });
    expect(score).toEqual({
      throughNodes: 1,
      labelOverlaps: 0,
      crossings: 1,
      nearFrames: 0,
      labelsOnLines: 0,
      bends: 1,
      notStraight: 1,
    });
  });

  it('counts an edge running beside a frame border once per frame', () => {
    const doc: DiagramDoc = {
      version: 1,
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [
        { id: 'near', from: 'a', to: 'b' },
        { id: 'clear', from: 'a', to: 'b' },
        { id: 'across', from: 'a', to: 'b' },
      ],
    };
    const frame = { x: 0, y: 0, w: 200, h: 100 };
    const line = (id: string, points: [number, number][]): EdgePath => ({
      id,
      points: points.map(([x, y]) => ({ x, y })),
    });
    const score = scoreRoutes(doc, {
      nodes: [],
      groups: [frame],
      edges: [
        // Inside, 6 from the bottom border, then 4 outside the right one.
        line('near', [
          [20, 94],
          [204, 94],
          [204, 40],
        ]),
        // 12 outside the top border: the clearance, so not near.
        line('clear', [
          [0, -12],
          [200, -12],
        ]),
        // Straight through both side borders.
        line('across', [
          [-50, 50],
          [250, 50],
        ]),
      ],
    });
    expect(score.nearFrames).toBe(1);
  });

  it('keeps the edges of the cluster sample off its frame borders', async () => {
    const doc = mermaid('flowchart/k8s-cluster.mmd');
    for (const routes of ['auto', 'elk', 'router'] as const) {
      const out = await laid(doc, routes);
      if (!out.ok) throw new Error(out.reason);
      // The edge from the cluster's frame to Loki leaves it square and
      // does not run along it.
      const logs = out.geometry.edges.find(e => e.id === 'link:17');
      const eks = out.geometry.groups.find(g => g.id === 'eks');
      if (!logs || !eks) throw new Error('missing');
      const [a, b] = logs.points as [
        EdgePath['points'][0],
        EdgePath['points'][0],
      ];
      const onSide = a.x === eks.x || a.x === eks.x + eks.w;
      expect(onSide ? a.y === b.y : a.x === b.x).toBe(true);
      expect(
        scoreRoutes(doc, { ...out.geometry, edges: [logs] }).nearFrames
      ).toBe(0);
    }
    const auto = await laid(doc, 'auto');
    if (!auto.ok) throw new Error(auto.reason);
    expect(scoreRoutes(doc, auto.geometry)).toMatchObject({
      crossings: 1,
      nearFrames: 2,
    });
  });

  it('keeps ELK routes for the microservices mesh', async () => {
    const out = await laid(mermaid('flowchart/microservices-mesh.mmd'), 'auto');
    expect(out.ok && out.routes).toBe('elk');
  });

  it('takes the router for the ER billing diagram', async () => {
    const doc = mermaid('er/saas-billing.mmd');
    const auto = await laid(doc, 'auto');
    const router = await laid(doc, 'router');
    expect(auto.ok && auto.routes).toBe('router');
    // The same geometry as asking for the router outright.
    expect(JSON.stringify(auto.ok && auto.geometry)).toBe(
      JSON.stringify(router.ok && router.geometry)
    );
  });

  it('says whose routes it used when asked for one', async () => {
    const doc = mermaid('er/saas-billing.mmd');
    for (const routes of ['elk', 'router'] as const) {
      const out = await laid(doc, routes);
      expect(out.ok && out.routes).toBe(routes);
    }
  });

  it('keeps ELK routes above the limit without trying the router', async () => {
    const n = AUTO_ROUTE_LIMIT + 1;
    const doc: DiagramDoc = {
      version: 1,
      nodes: Array.from({ length: n + 1 }, (_, i) => ({ id: `n${i}` })),
      edges: Array.from({ length: n }, (_, i) => ({
        id: `e${i}`,
        from: `n${i}`,
        to: `n${i + 1}`,
      })),
    };
    const out = await laid(doc, 'auto');
    expect(out.ok && out.routes).toBe('elk');
  }, 20_000);

  it('stops between ELK and the router when aborted', async () => {
    const doc = mermaid('er/saas-billing.mmd');
    const { sizes } = measure(doc, {
      shapes: defaultShapeRegistry,
      measurer: MEASURER,
    });
    /* The call is cancelled once ELK has answered and layout has taken
       its answer: the first look at the signal after that still says no,
       every later one yes, so only a look between ELK and the router can
       see it. */
    let answered = false;
    let looks = 0;
    const signal = {
      get aborted() {
        if (answered) looks++;
        return looks > 1;
      },
      addEventListener() {},
      removeEventListener() {},
    };
    const elk = {
      async layout(graph: unknown) {
        const { default: ELK } = await import('elkjs/lib/elk.bundled.js');
        const out = await new ELK().layout(graph as never);
        answered = true;
        return out;
      },
    };
    const out = await layoutDoc(doc, sizes, {
      elk: elk as never,
      signal: signal as never,
    });
    expect(out.ok).toBe(false);
    expect(!out.ok && out.reason).toBe('aborted');
  });
});
