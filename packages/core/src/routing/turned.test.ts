import { describe, expect, it } from 'vitest';

import { rotatedBounds } from '../geometry/angle';
import type { Geometry, NodeBox } from '../geometry/types';
import { isSequence } from '../layout/graph';
import { layoutDoc } from '../layout/layout-doc';
import { testSizes } from '../layout/test-sizes';
import { anglesOf } from '../model/angle';
import { endOf } from '../model/ends';
import type { DiagramDoc, DiagramNode, Point } from '../model/types';
import { here, listFiles, readText } from '../schema/test-files';
import { distanceToOutline, insideOutline } from '../shapes/outline';
import { placedOutline } from '../shapes/placed';
import { shapeRegistry } from '../shapes/registry';
import type { ShapeDefinition } from '../shapes/types';
import { createEditRouter } from './edit-router';
import { routeDoc } from './route-doc';

/* Turned nodes are routed by their bounds and met at their turned
   outline, and a document whose nodes all say angle 0 is routed exactly
   as one that says nothing. */

const SHAPES = shapeRegistry();
const CORPUS = here('../../../../corpus');

/** The corpus documents that come with every node placed. */
const GIVEN = listFiles(`${CORPUS}/json`, '.json')
  .map(
    f =>
      [f.slice(CORPUS.length + 1), JSON.parse(readText(f))] as [
        string,
        DiagramDoc,
      ]
  )
  .filter(
    ([, d]) =>
      !isSequence(d) &&
      d.nodes.every(n => n.hidden || (n.x !== undefined && n.y !== undefined))
  );

/** `doc` with `angle` written on every node. */
function withAngle(doc: DiagramDoc, angle: (i: number) => number): DiagramDoc {
  return {
    ...doc,
    nodes: doc.nodes.map((n, i) => ({ ...n, angle: angle(i) })),
  };
}

async function laid(doc: DiagramDoc): Promise<Geometry> {
  const out = await layoutDoc(doc, testSizes(doc, SHAPES), { shapes: SHAPES });
  if (!out.ok) throw new Error(`not laid out: ${out.reason}`);
  return out.geometry;
}

const ANGLES = [30, 45, 90, 20, 135, 200, 315, 0];

/** How many free ends on turned nodes each document's test held. */
const ends = new Map<string, number>();

describe('routing turned nodes', () => {
  it('has documents to turn', () => {
    expect(GIVEN.length).toBeGreaterThanOrEqual(6);
  });

  it.each(GIVEN)(
    '%s routes the same with angle 0 on every node',
    async (_, doc) => {
      const zero = withAngle(doc, () => 0);
      const g = await laid(doc);
      expect(JSON.stringify(await laid(zero))).toBe(JSON.stringify(g));
      // Boxes that say angle 0 are routed as boxes that say nothing.
      const sizes = testSizes(doc, SHAPES);
      const boxes = {
        nodes: g.nodes.map(n => ({ ...n, angle: 0 })),
        groups: g.groups,
      };
      const plain = JSON.stringify(routeDoc(doc, g, sizes, { shapes: SHAPES }));
      expect(
        JSON.stringify(routeDoc(zero, boxes, sizes, { shapes: SHAPES }))
      ).toBe(plain);
      const edit = createEditRouter(zero, boxes, sizes, { shapes: SHAPES });
      expect(JSON.stringify(edit.paths())).toBe(plain);
    }
  );

  it.each(GIVEN)(
    '%s ends every free end on the turned outline',
    async (_name, doc) => {
      const turned = withAngle(doc, i => ANGLES[i % ANGLES.length] as number);
      const angles = anglesOf(turned, turned.nodes);
      const g = await laid(turned);
      const boxes = new Map(g.nodes.map(n => [n.id, n]));
      // The boxes carry the angles the document may draw, and no others.
      for (const n of g.nodes) expect(n.angle).toBe(angles.get(n.id));
      const nodes = new Map(turned.nodes.map(n => [n.id, n]));
      const off: string[] = [];
      let checked = 0;
      for (const path of g.edges) {
        const e = turned.edges.find(x => x.id === path.id);
        if (!e || e.from === e.to) continue;
        for (const which of ['from', 'to'] as const) {
          const { id, port } = endOf(e, which);
          const node = nodes.get(id);
          const box = boxes.get(id);
          if (!node || !box || port !== undefined || !box.angle) continue;
          const p = (
            which === 'from'
              ? path.points[0]
              : path.points[path.points.length - 1]
          ) as Point;
          const polys = placedOutline(SHAPES.get(node.shape), node, box);
          const d = distanceToOutline(polys, p);
          checked++;
          if (d > 0.05) off.push(`${e.id} ${which}: ${d.toFixed(2)} off`);
        }
      }
      expect(off).toEqual([]);
      ends.set(_name, checked);
    }
  );
});

describe('the editing router and a turned node', () => {
  const doc: DiagramDoc = {
    version: 1,
    nodes: [
      { id: 'a', x: 0, y: 0, w: 120, h: 60 },
      { id: 'd', shape: 'diamond', x: 300, y: 0, w: 120, h: 80 },
      { id: 'b', x: 300, y: 240, w: 120, h: 60 },
    ],
    edges: [
      { id: 'ad', from: 'a', to: 'd' },
      { id: 'db', from: 'd', to: 'b' },
    ],
  };

  it('routes again when a node only turns, ending on its new outline', async () => {
    const sizes = testSizes(doc, SHAPES);
    const g = await laid(doc);
    const r = createEditRouter(doc, g, sizes, { shapes: SHAPES });
    const before = r.paths();
    r.move([{ id: 'd', x: 300, y: 0, angle: 30 }]);
    const changed = new Set(r.step().changed.map(p => p.id));
    for (const p of r.settle()) changed.add(p.id);
    expect([...changed].sort()).toEqual(['ad', 'db']);
    const box: NodeBox = { id: 'd', x: 300, y: 0, w: 120, h: 80, angle: 30 };
    const polys = placedOutline(
      SHAPES.get('diamond'),
      doc.nodes[1] as never,
      box
    );
    const ad = r.paths().find(p => p.id === 'ad');
    const db = r.paths().find(p => p.id === 'db');
    expect(
      distanceToOutline(polys, ad?.points[ad.points.length - 1] as Point)
    ).toBeLessThan(0.05);
    expect(distanceToOutline(polys, db?.points[0] as Point)).toBeLessThan(0.05);
    expect(r.paths()).not.toEqual(before);
    // Turned back, its lines end on the outline before turning.
    r.move([{ id: 'd', x: 300, y: 0, angle: 0 }]);
    r.settle();
    const flat = placedOutline(SHAPES.get('diamond'), doc.nodes[1] as never, {
      ...box,
      angle: 0,
    });
    const back = r.paths().find(p => p.id === 'ad');
    expect(
      distanceToOutline(flat, back?.points[back.points.length - 1] as Point)
    ).toBeLessThan(0.05);
  });

  it('keeps a turned node in the way by its bounds', async () => {
    const between: DiagramDoc = {
      version: 1,
      nodes: [
        { id: 'a', x: 0, y: 0, w: 120, h: 60 },
        { id: 'd', x: 300, y: 0, w: 120, h: 60, angle: 45 },
        { id: 'c', x: 600, y: 0, w: 120, h: 60 },
      ],
      edges: [{ id: 'ac', from: 'a', to: 'c' }],
    };
    const g = await laid(between);
    const bounds = rotatedBounds(g.nodes[1] as NodeBox);
    expect(bounds.h).toBeGreaterThan(120);
    const ac = g.edges[0]?.points ?? [];
    expect(ac.length).toBeGreaterThan(2);
    for (let i = 1; i < ac.length; i++) {
      const p = ac[i - 1] as Point;
      const q = ac[i] as Point;
      const through =
        Math.min(p.x, q.x) < bounds.x + bounds.w - 0.5 &&
        Math.max(p.x, q.x) > bounds.x + 0.5 &&
        Math.min(p.y, q.y) < bounds.y + bounds.h - 0.5 &&
        Math.max(p.y, q.y) > bounds.y + 0.5;
      expect(through).toBe(false);
    }
  });
});

describe('the turned corpus', () => {
  it('held a good number of free ends on turned outlines', () => {
    const held = [...ends.values()];
    expect(held.length).toBe(GIVEN.length);
    expect(held.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(30);
  });
});

describe('plain lines and named sides at a turned node', () => {
  const doc: DiagramDoc = {
    version: 1,
    nodes: [
      { id: 'a', x: 0, y: 0, w: 120, h: 60 },
      { id: 'd', shape: 'diamond', x: 300, y: 100, w: 120, h: 80, angle: 20 },
      { id: 'c', shape: 'cylinder', x: 0, y: 300, w: 100, h: 80, angle: 90 },
    ],
    edges: [
      { id: 'straight', from: 'a', to: 'd', routing: 'straight' },
      { id: 'curved', from: 'c', to: 'd', routing: 'curved' },
      { id: 'side', from: 'a', to: 'c', fromPort: 'bottom', toPort: 'top' },
      { id: 'placed', from: 'd', to: 'c', fromPort: 'left', fromAt: 0.3 },
    ],
  };

  it('end plain lines on the turned outline and route named sides', async () => {
    const g = await laid(doc);
    const box = (id: string) => g.nodes.find(n => n.id === id) as NodeBox;
    const outline = (id: string) =>
      placedOutline(
        SHAPES.get(doc.nodes.find(n => n.id === id)?.shape),
        doc.nodes.find(n => n.id === id) as never,
        box(id)
      );
    const path = (id: string) => g.edges.find(p => p.id === id)?.points ?? [];
    const last = (id: string) => path(id)[path(id).length - 1] as Point;
    expect(distanceToOutline(outline('d'), last('straight'))).toBeLessThan(
      0.05
    );
    expect(distanceToOutline(outline('d'), last('curved'))).toBeLessThan(0.05);
    expect(
      distanceToOutline(outline('c'), path('curved')[0] as Point)
    ).toBeLessThan(0.05);
    // Named sides are drawn, whichever way the shape faces.
    expect(path('side').length).toBeGreaterThanOrEqual(2);
    expect(path('placed').length).toBeGreaterThanOrEqual(2);
  });
});

describe('a plain self loop on a turned node', () => {
  it('bows out from the side of its own, turned with it', async () => {
    for (const routing of ['straight', 'curved'] as const)
      for (const loopSide of ['right', 'left'] as const) {
        const doc: DiagramDoc = {
          version: 1,
          nodes: [{ id: 'n', x: 100, y: 100, w: 120, h: 60, angle: 90 }],
          edges: [{ id: 'loop', from: 'n', to: 'n', routing, loopSide }],
        };
        const g = await laid(doc);
        const own = g.nodes[0] as NodeBox;
        const points = g.edges[0]?.points ?? [];
        expect(points).toHaveLength(4);
        // Its far corners are 24 units out from the node's own side,
        // which a quarter turn faces down (right) or up (left).
        const far = points[1] as Point;
        const middle = { x: own.x + own.w / 2, y: own.y + own.h / 2 };
        const bounds = rotatedBounds(own);
        if (loopSide === 'right')
          expect(far.y).toBeCloseTo(bounds.y + bounds.h + 24, 1);
        else expect(far.y).toBeCloseTo(bounds.y - 24, 1);
        expect(Math.abs(far.x - middle.x)).toBeLessThan(own.h / 2 + 0.01);
        // Both ends lie on the turned outline.
        const outline = placedOutline(
          SHAPES.get(undefined),
          doc.nodes[0] as never,
          own
        );
        for (const p of [points[0], points[3]] as Point[])
          expect(distanceToOutline(outline, p)).toBeLessThan(0.05);
      }
  });
});

describe('named sides, ports and a loop on a node turned full circle', () => {
  const plug: ShapeDefinition = {
    name: 'custom:plug',
    size: { w: 160, h: 80 },
    outline: (w, h) => `M0,0 L${w},0 L${w},${h} L0,${h} Z`,
    ports: [
      { name: 'in', x: 0, y: 0.25, dir: 'left' },
      { name: 'out', x: 1, y: 0.5 },
    ],
  };
  const shapes = shapeRegistry([plug]);
  const doc = (angle: number): DiagramDoc => ({
    version: 1,
    nodes: [
      { id: 't', shape: 'custom:plug', x: 400, y: 300, w: 160, h: 80, angle },
      { id: 'a', x: 300, y: 0, w: 120, h: 60 },
      { id: 'e', x: 560, y: 0, w: 120, h: 60 },
      { id: 'b', x: 800, y: 320, w: 120, h: 60 },
      { id: 'c', x: 420, y: 640, w: 120, h: 60 },
      { id: 'd', x: 0, y: 300, w: 120, h: 60 },
    ],
    edges: [
      { id: 'top1', from: 'a', to: 't', toPort: 'top' },
      { id: 'top2', from: 'e', to: 't', toPort: 'top' },
      { id: 'placed', from: 't', to: 'b', fromPort: 'right', fromAt: 0.3 },
      { id: 'in', from: 'c', to: 't', toPort: 'in' },
      { id: 'out', from: 't', to: 'd', fromPort: 'out' },
      { id: 'loop', from: 't', to: 't', loopSide: 'left' },
    ],
  });
  /** The ends at `t` of every line, by name: the point and the next one. */
  const endsAtT = (g: { edges: { id: string; points: Point[] }[] }) => {
    const out: [string, Point, Point][] = [];
    for (const p of g.edges) {
      const e = doc(0).edges.find(x => x.id === p.id);
      if (!e) continue;
      const n = p.points.length;
      if (e.from === 't')
        out.push([`${e.id}:from`, p.points[0] as Point, p.points[1] as Point]);
      if (e.to === 't')
        out.push([
          `${e.id}:to`,
          p.points[n - 1] as Point,
          p.points[n - 2] as Point,
        ]);
    }
    return out;
  };
  /** The page side a stretch from `p` to `q` leaves by. */
  const sideOf = (p: Point, q: Point): string => {
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'right' : 'left';
    return dy >= 0 ? 'bottom' : 'top';
  };

  it('ends every line on the turned outline, never through the node, with no flicker between sides', () => {
    const base = doc(0);
    const sizes = testSizes(base, shapes);
    const sides = new Map<string, string[]>();
    const problems: string[] = [];
    for (let angle = 0; angle < 360; angle++) {
      const d = doc(angle);
      const t = d.nodes[0] as DiagramNode;
      const box: NodeBox = {
        id: 't',
        x: 400,
        y: 300,
        w: 160,
        h: 80,
        ...(angle === 0 ? {} : { angle }),
      };
      const nodes: NodeBox[] = [
        box,
        ...d.nodes.slice(1).map(n => ({
          id: n.id,
          x: n.x as number,
          y: n.y as number,
          w: n.w as number,
          h: n.h as number,
        })),
      ];
      const paths = routeDoc(d, { nodes, groups: [] }, sizes, { shapes });
      const polys = placedOutline(plug, t, box);
      const ends = endsAtT({ edges: paths });
      expect(ends.length).toBe(7);
      for (const [name, p, q] of ends) {
        const off = distanceToOutline(polys, p);
        if (off > 0.5)
          problems.push(`${angle}° ${name}: ${off.toFixed(2)} off`);
        // The first stretch stays out of the node's own body.
        for (const k of [0.25, 0.5, 0.75, 1])
          if (
            insideOutline(polys, {
              x: p.x + (q.x - p.x) * k,
              y: p.y + (q.y - p.y) * k,
            })
          ) {
            problems.push(`${angle}° ${name}: leaves through the node`);
            break;
          }
        const list = sides.get(name) ?? [];
        list.push(sideOf(p, q));
        sides.set(name, list);
      }
    }
    expect(problems).toEqual([]);
    // The side an end leaves by changes at most once in any quarter turn,
    // round the whole circle.
    for (const [name, list] of sides) {
      const changes: number[] = [];
      for (let a = 0; a < 360; a++)
        if (list[a] !== list[(a + 359) % 360]) changes.push(a);
      expect(changes.length, `${name}: ${changes}`).toBeLessThanOrEqual(4);
      for (const a of changes) {
        const within = changes.filter(b => (b - a + 360) % 360 < 90);
        expect(within.length, `${name} changes at ${changes}`).toBe(1);
      }
    }
  });
});
