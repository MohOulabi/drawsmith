import { describe, expect, it } from 'vitest';

import type { Geometry, NodeBox } from '../geometry/types';
import { layoutDoc } from '../layout/layout-doc';
import { testSizes } from '../layout/test-sizes';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramNode,
  Point,
} from '../model/types';
import { distanceToOutline } from '../shapes/outline';
import { placedOutline } from '../shapes/placed';
import { shapeRegistry } from '../shapes/registry';
import { createEditRouter } from './edit-router';
import { fixedEnd, fixedEndNear } from './end-point';

/* A flipped node keeps its sides and places as the content's own: a line
   that names the left side of a node mirrored across leaves by the right
   of its box. Unturned, it is routed as an unflipped node whose lines
   name the sides they are drawn on. */

const SHAPES = shapeRegistry();

async function laid(doc: DiagramDoc): Promise<Geometry> {
  const out = await layoutDoc(doc, testSizes(doc, SHAPES), { shapes: SHAPES });
  if (!out.ok) throw new Error(`not laid out: ${out.reason}`);
  return out.geometry;
}

type Swap = Record<string, string>;
const ACROSS: Swap = { left: 'right', right: 'left' };
const DOWN: Swap = { top: 'bottom', bottom: 'top' };

/** A node in the middle, with lines on named sides, places along them and
 *  a bus of two tails, as `flips` mirror it or, with `swap`, as the
 *  unflipped node whose lines name the sides they are drawn on. */
function around(
  flips: { flipX?: true; flipY?: true },
  swap?: Swap
): DiagramDoc {
  const side = (s: string) => (swap ? (swap[s] ?? s) : s);
  const at = (s: string, v: number) =>
    // A place along top or bottom runs the other way under a flip across,
    // and along left or right under a flip down.
    swap &&
    ((swap === ACROSS && (s === 'top' || s === 'bottom')) ||
      (swap === DOWN && (s === 'left' || s === 'right')))
      ? 1 - v
      : v;
  const edges: DiagramEdge[] = [
    { id: 'e1', from: 'n', to: 'l', fromPort: side('left') },
    { id: 'e2', from: 'n', to: 'r', fromPort: side('right') },
    {
      id: 'e3',
      from: 'n',
      to: 't',
      fromPort: side('top'),
      fromAt: at('top', 0.25),
    },
    {
      id: 'e4',
      from: 'n',
      to: 'u',
      fromPort: side('left'),
      fromAt: at('left', 0.2),
    },
    // Two tails on one side ride a bus.
    { id: 'b1', from: 'n', to: 'p', fromPort: side('bottom') },
    { id: 'b2', from: 'n', to: 'q', fromPort: side('bottom') },
  ];
  return {
    version: 1,
    nodes: [
      {
        id: 'n',
        label: 'n',
        x: 400,
        y: 300,
        w: 160,
        h: 80,
        ...(swap ? {} : flips),
      },
      { id: 'l', label: 'l', x: 0, y: 300, w: 120, h: 60 },
      { id: 'r', label: 'r', x: 800, y: 300, w: 120, h: 60 },
      { id: 't', label: 't', x: 400, y: 0, w: 120, h: 60 },
      { id: 'u', label: 'u', x: 0, y: 0, w: 120, h: 60 },
      { id: 'p', label: 'p', x: 200, y: 600, w: 120, h: 60 },
      { id: 'q', label: 'q', x: 700, y: 600, w: 120, h: 60 },
    ],
    edges,
  };
}

describe('lines at a flipped node that is not turned', () => {
  for (const [name, flips, swap] of [
    ['across', { flipX: true }, ACROSS],
    ['down', { flipY: true }, DOWN],
  ] as const)
    it(`are routed as at the unflipped node with its sides swapped, mirrored ${name}`, async () => {
      const flipped = await laid(around(flips));
      const plain = await laid(around({}, swap));
      expect(JSON.stringify(flipped.edges)).toBe(JSON.stringify(plain.edges));
      // The box carries its flip, and nothing else differs.
      const box = flipped.nodes.find(n => n.id === 'n');
      expect(box).toMatchObject(flips);
      expect(box?.angle).toBeUndefined();
    });
});

describe('a fixed end on a flipped node', () => {
  const box: NodeBox = { id: 'n', x: 0, y: 0, w: 100, h: 50, flipX: true };
  const node: DiagramNode = { id: 'n', shape: 'rect' };

  it('is drawn on the side and place the content names, mirrored', () => {
    expect(fixedEnd(SHAPES, node, box, 'left', 0.3)).toMatchObject({
      x: 100,
      y: 15,
      side: 'right',
    });
    expect(fixedEnd(SHAPES, node, box, 'top', 0.3)).toMatchObject({
      x: 70,
      y: 0,
      side: 'top',
    });
  });

  it('is found again from where it is drawn as the content names it', () => {
    const near = fixedEndNear(SHAPES, node, box, { x: 104, y: 15 }, Infinity);
    expect(near).toMatchObject({ side: 'left', at: 0.3 });
    const top = fixedEndNear(SHAPES, node, box, { x: 70, y: -3 }, Infinity);
    expect(top).toMatchObject({ side: 'top', at: 0.3 });
  });
});

describe('the editing router and a flipped node', () => {
  const doc: DiagramDoc = {
    version: 1,
    nodes: [
      { id: 'a', x: 0, y: 0, w: 120, h: 60 },
      { id: 'd', shape: 'parallelogram', x: 300, y: 0, w: 120, h: 80 },
      { id: 'b', x: 520, y: 240, w: 120, h: 60 },
    ],
    edges: [
      { id: 'ad', from: 'a', to: 'd', toPort: 'left' },
      { id: 'db', from: 'd', to: 'b' },
      { id: 'ab', from: 'a', to: 'b' },
    ],
  };

  it('routes again the lines of a node that is only mirrored', async () => {
    const sizes = testSizes(doc, SHAPES);
    const g = await laid(doc);
    const r = createEditRouter(doc, g, sizes, { shapes: SHAPES });
    r.move([{ id: 'd', x: 300, y: 0, flipX: true }]);
    const changed = new Set(r.step().changed.map(p => p.id));
    for (const p of r.settle()) changed.add(p.id);
    // A line held on a named side is routed again; one that does not
    // pass the node is left as drawn.
    expect(changed.has('ad')).toBe(true);
    expect(changed.has('ab')).toBe(false);
    // The content's left side is now drawn on the right of the box.
    const ad = r.paths().find(p => p.id === 'ad');
    const end = ad?.points.at(-1) as Point;
    expect(end.x).toBeGreaterThan(400);
    const polys = placedOutline(
      SHAPES.get('parallelogram'),
      doc.nodes[1] as never,
      {
        x: 300,
        y: 0,
        w: 120,
        h: 80,
        flipX: true,
      }
    );
    expect(distanceToOutline(polys, end)).toBeLessThan(0.05);
    const db = r.paths().find(p => p.id === 'db');
    expect(distanceToOutline(polys, db?.points[0] as Point)).toBeLessThan(0.05);
    // Mirrored back, it leaves by the left again.
    r.move([{ id: 'd', x: 300, y: 0, flipX: false }]);
    r.settle();
    const back = r
      .paths()
      .find(p => p.id === 'ad')
      ?.points.at(-1) as Point;
    expect(back.x).toBeLessThan(320);
  });
});

describe('a fresh layered layout and a flipped node', () => {
  it("gives ELK the side a named end is drawn on, not the content's", async () => {
    const doc: DiagramDoc = {
      version: 1,
      direction: 'LR',
      nodes: [
        { id: 'n', label: 'n', shape: 'trapezoid', flipX: true },
        { id: 'm', label: 'm' },
      ],
      edges: [{ id: 'e', from: 'n', to: 'm', fromPort: 'left' }],
    };
    for (const routes of ['elk', 'router'] as const) {
      const out = await layoutDoc(doc, testSizes(doc, SHAPES), {
        shapes: SHAPES,
        routes,
      });
      if (!out.ok) throw new Error(out.reason);
      const n = out.geometry.nodes.find(b => b.id === 'n') as NodeBox;
      expect(n.flipX).toBe(true);
      const first = out.geometry.edges[0]?.points[0] as Point;
      // The content's left is the right of the box.
      expect(first.x, routes).toBeGreaterThan(n.x + n.w / 2);
    }
  });
});
