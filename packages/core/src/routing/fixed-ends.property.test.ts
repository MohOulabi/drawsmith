import { describe, expect, it } from 'vitest';

import { mulberry32, pick } from '../coerce/test-docs';
import type { NodeBox } from '../geometry/types';
import { testSizes } from '../layout/test-sizes';
import { SIDES } from '../model/constants';
import type { DiagramDoc, DiagramEdge, DiagramNode } from '../model/types';
import { shapeRegistry } from '../shapes/registry';
import { roundPx } from '../text/rules';
import { fixedEnd } from './end-point';
import { routeDoc } from './route-doc';
import { slantedEdges } from './test-checks';

/* Documents with random sides and places on random shapes: every fixed
   end is drawn at its point, every route stays square, and the routes are
   the same every time. */

const SHAPES = ['rect', 'diamond', 'circle', 'cylinder', 'hexagon'] as const;
const shapes = shapeRegistry();

function randomDoc(seed: number): { doc: DiagramDoc; boxes: NodeBox[] } {
  const rand = mulberry32(seed);
  const nodes: DiagramNode[] = [];
  const boxes: NodeBox[] = [];
  const n = 4 + Math.floor(rand() * 8);
  for (let i = 0; i < n; i++) {
    const w = 80 + Math.round(rand() * 80);
    const h = 40 + Math.round(rand() * 50);
    const x = (i % 4) * 260 + Math.round(rand() * 40);
    const y = Math.floor(i / 4) * 220 + Math.round(rand() * 40);
    const node: DiagramNode = {
      id: `n${i}`,
      shape: pick(rand, SHAPES),
      x,
      y,
      w,
      h,
    };
    if (rand() < 0.3) node.style = { radius: 0 };
    nodes.push(node);
    boxes.push({ id: node.id, x, y, w, h });
  }
  const edges: DiagramEdge[] = [];
  const m = n + Math.floor(rand() * n);
  for (let i = 0; i < m; i++) {
    const from = pick(rand, nodes).id;
    let to = pick(rand, nodes).id;
    if (to === from)
      to = (nodes[(Number(from.slice(1)) + 1) % n] as DiagramNode).id;
    const e: DiagramEdge = { id: `e${i}`, from, to };
    if (rand() < 0.8) {
      e.fromPort = pick(rand, SIDES);
      if (rand() < 0.6) e.fromAt = pick(rand, [0, 0.1, 0.5, 0.9, 1, rand()]);
    }
    if (rand() < 0.8) {
      e.toPort = pick(rand, SIDES);
      if (rand() < 0.6) e.toAt = pick(rand, [0, 0.25, 0.75, rand()]);
    }
    edges.push(e);
  }
  return { doc: { version: 1, nodes, edges }, boxes };
}

describe('routes over random sides and places', () => {
  it('end every fixed end at its point, square, and the same every time', () => {
    let fixed = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const { doc, boxes } = randomDoc(seed);
      const sizes = testSizes(doc, shapes);
      const paths = routeDoc(doc, { nodes: boxes, groups: [] }, sizes, {
        shapes,
      });
      const box = new Map(boxes.map(b => [b.id, b]));
      const node = new Map(doc.nodes.map(x => [x.id, x]));
      for (const e of doc.edges) {
        const path = paths.find(p => p.id === e.id);
        expect(path, `${seed} ${e.id}`).toBeDefined();
        if (!path) continue;
        for (const end of ['from', 'to'] as const) {
          const id = end === 'from' ? e.from : e.to;
          const at = fixedEnd(
            shapes,
            node.get(id),
            box.get(id) as NodeBox,
            end === 'from' ? e.fromPort : e.toPort,
            end === 'from' ? e.fromAt : e.toAt
          );
          if (!at) continue;
          fixed++;
          const drawn =
            end === 'from'
              ? path.points[0]
              : path.points[path.points.length - 1];
          expect(drawn, `${seed} ${e.id} ${end}`).toEqual({
            x: roundPx(at.x) + 0,
            y: roundPx(at.y) + 0,
          });
        }
      }
      expect(
        slantedEdges(doc, {
          nodes: boxes,
          groups: [],
          edges: paths,
          bounds: { x: 0, y: 0, w: 0, h: 0 },
        }),
        String(seed)
      ).toEqual([]);
      const again = routeDoc(doc, { nodes: boxes, groups: [] }, sizes, {
        shapes,
      });
      expect(again).toEqual(paths);
    }
    expect(fixed).toBeGreaterThan(200);
  });
});
