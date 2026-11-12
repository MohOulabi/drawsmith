import { describe, expect, it } from 'vitest';

import type { Geometry, Rect } from '../geometry/types';
import type { DiagramDoc, Direction, Point } from '../model/types';
import { here, readText } from '../schema/test-files';
import { layoutDoc } from './layout-doc';
import { overlaps } from './test-checks';
import { testSizes } from './test-sizes';

/* Group order on grouped graphs with cycles: the cases ELK's own cycle
   breakers get wrong. Each says where a reader of the source expects
   things, the way Mermaid draws the same source. */

function load(path: string): DiagramDoc {
  return JSON.parse(readText(here(path))) as DiagramDoc;
}

async function laidOut(doc: DiagramDoc): Promise<Geometry> {
  const out = await layoutDoc(doc, testSizes(doc));
  if (!out.ok) throw new Error(`not laid out: ${out.reason}`);
  return out.geometry;
}

function centre(r: Rect, axis: 'x' | 'y'): number {
  return axis === 'x' ? r.x + r.w / 2 : r.y + r.h / 2;
}

/** How far a box is from the nearest point of a route. */
function distanceToRoute(b: Rect, points: Point[]): number {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i] as Point;
    const c = points[i + 1] as Point;
    for (let k = 0; k <= 20; k++) {
      const x = a.x + ((c.x - a.x) * k) / 20;
      const y = a.y + ((c.y - a.y) * k) / 20;
      const dx = Math.max(b.x - x, 0, x - (b.x + b.w));
      const dy = Math.max(b.y - y, 0, y - (b.y + b.h));
      best = Math.min(best, Math.sqrt(dx * dx + dy * dy));
    }
  }
  return best;
}

const ARCHITECTURE = load(
  '../../../../corpus/json/flowchart/architecture.json'
);

describe.each([
  ['LR', 'x'],
  ['TB', 'y'],
] as [Direction, 'x' | 'y'][])(
  'the architecture sample, %s',
  (direction, axis) => {
    const doc: DiagramDoc = { ...ARCHITECTURE, direction };
    const geometry = laidOut(doc);
    const across = axis === 'x' ? 'y' : 'x';

    it('orders the groups Client, Edge, Services, Data', async () => {
      const g = await geometry;
      const order = [...g.groups]
        .sort((a, b) => centre(a, axis) - centre(b, axis))
        .map(x => x.id);
      expect(order).toEqual(['client', 'edge', 'services', 'data']);
    });

    it('keeps the groups apart along the flow', async () => {
      const g = await geometry;
      const sorted = [...g.groups].sort(
        (a, b) => centre(a, axis) - centre(b, axis)
      );
      for (let i = 0; i + 1 < sorted.length; i++) {
        const a = sorted[i] as Rect;
        const b = sorted[i + 1] as Rect;
        const end = axis === 'x' ? a.x + a.w : a.y + a.h;
        expect(end).toBeLessThanOrEqual(axis === 'x' ? b.x : b.y);
      }
    });

    it('keeps forward edges inside the band the groups cover', async () => {
      const g = await geometry;
      const lo = Math.min(...g.groups.map(x => (across === 'x' ? x.x : x.y)));
      const hi = Math.max(
        ...g.groups.map(x => (across === 'x' ? x.x + x.w : x.y + x.h))
      );
      const box = new Map(g.nodes.map(n => [n.id, n as Rect]));
      const outside: string[] = [];
      for (const e of doc.edges) {
        const from = box.get(e.from) as Rect;
        const to = box.get(e.to) as Rect;
        // Edges drawn against the flow may go round the groups.
        if (centre(to, axis) < centre(from, axis)) continue;
        const path = g.edges.find(p => p.id === e.id);
        if (path?.points.some(p => p[across] < lo - 1 || p[across] > hi + 1))
          outside.push(e.id);
      }
      expect(outside).toEqual([]);
    });

    it.each([
      ['e9', 'order.created'],
      ['e11', 'payment.settled'],
      ['e14', 'push'],
    ])('places the label of %s (%s) clear and next to its edge', async id => {
      const g = await geometry;
      const path = g.edges.find(p => p.id === id);
      const label = path?.label as Rect;
      expect(label).toBeDefined();
      expect(g.nodes.filter(n => overlaps(n, label)).map(n => n.id)).toEqual(
        []
      );
      const others = g.edges
        .filter(p => p.id !== id && p.label)
        .filter(p => overlaps(p.label as Rect, label));
      expect(others.map(p => p.id)).toEqual([]);
      expect(distanceToRoute(label, path?.points ?? [])).toBeLessThanOrEqual(
        12
      );
    });
  }
);

describe('nested groups with a cycle', () => {
  it('puts the load balancer above ingress in the cluster sample', async () => {
    const g = await laidOut(load('../layout/fixtures/k8s-cluster.json'));
    const y = (id: string) => g.nodes.find(n => n.id === id)?.y as number;
    expect(y('alb')).toBeLessThan(y('ingress'));
  });

  it('puts Fulfilment after Platform in the service mesh sample', async () => {
    const g = await laidOut(load('../layout/fixtures/microservices-mesh.json'));
    const x = (id: string) => g.groups.find(b => b.id === id)?.x as number;
    expect(x('fulfilment')).toBeGreaterThanOrEqual(x('platform'));
  });
});
