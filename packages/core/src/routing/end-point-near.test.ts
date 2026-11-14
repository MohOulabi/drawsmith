import { describe, expect, it } from 'vitest';
import type { Rect } from '../geometry/types';
import type { DiagramNode, Point, ShapeName, Side } from '../model/types';
import { flattenPath } from '../shapes/outline';
import { type ShapeRegistry, shapeRegistry } from '../shapes/registry';
import type { ShapeDefinition } from '../shapes/types';
import { fixedEnd, fixedEndNear } from './end-point';

/** A host's own shape: a triangle pointing up, whose slanted sides face
 *  the left and the right more than the top. */
const TRIANGLE: ShapeDefinition = {
  name: 'custom:triangle',
  size: { w: 100, h: 100 },
  outline: (w, h) => `M${w / 2},0 L${w},${h} L0,${h} Z`,
};
const SHAPES = shapeRegistry([TRIANGLE]);

/** Points all round the outline of `node` at `box`, in order, about
 *  `step` units apart. */
function round(
  shapes: ShapeRegistry,
  node: DiagramNode,
  box: Rect,
  step = 2
): Point[] {
  const d = shapes.get(node.shape).outline(box.w, box.h, node);
  const out: Point[] = [];
  for (const poly of flattenPath(d))
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i] as Point;
      const b = poly[(i + 1) % poly.length] as Point;
      const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / step));
      for (let k = 0; k < n; k++)
        out.push({
          x: box.x + a.x + ((b.x - a.x) * k) / n,
          y: box.y + a.y + ((b.y - a.y) * k) / n,
        });
    }
  return out;
}

const CASES: readonly [ShapeName, number, number][] = [
  ['rect', 200, 100],
  ['round', 200, 100],
  ['diamond', 200, 100],
  ['diamond', 100, 100],
  ['circle', 100, 100],
  ['ellipse', 200, 100],
  ['cylinder', 120, 100],
  ['hexagon', 200, 100],
  ['parallelogram', 200, 100],
  ['stadium', 200, 80],
  ['custom:triangle', 100, 100],
];

describe('fixedEndNear', () => {
  it.each(CASES)(
    'on a %s of %d by %d, every point of the outline has a place drawn there',
    (shape, w, h) => {
      const node: DiagramNode = { id: 'n', shape };
      const box = { x: 40, y: 30, w, h };
      let last: Point | null = null;
      for (const p of round(SHAPES, node, box)) {
        const near = fixedEndNear(SHAPES, node, box, p, 12);
        if (!near) throw new Error(`no place near ${p.x},${p.y}`);
        // The place is drawn where fixedEnd draws it, and at the point.
        const drawn = fixedEnd(SHAPES, node, box, near.side, near.at);
        expect(
          Math.hypot((drawn?.x ?? 0) - near.x, (drawn?.y ?? 0) - near.y)
        ).toBeLessThan(0.01);
        expect(Math.hypot(near.x - p.x, near.y - p.y)).toBeLessThan(1);
        // Never a jump as the point moves round: the end follows it.
        if (last)
          expect(Math.hypot(near.x - last.x, near.y - last.y)).toBeLessThan(4);
        last = near;
        expect(Math.hypot(near.along.x, near.along.y)).toBeCloseTo(1, 6);
      }
    }
  );

  it('keeps a rectangle as it was: the place is the fraction along the side', () => {
    const node: DiagramNode = { id: 'n', shape: 'rect', style: { radius: 0 } };
    const box = { x: 100, y: 50, w: 200, h: 100 };
    expect(fixedEndNear(SHAPES, node, box, { x: 150, y: 50 }, 12)).toEqual({
      x: 150,
      y: 50,
      side: 'top',
      at: 0.25,
      along: { x: 1, y: 0 },
    });
    expect(fixedEndNear(SHAPES, node, box, { x: 306, y: 70 }, 12)).toEqual(
      expect.objectContaining({ side: 'right', at: 0.2, x: 300, y: 70 })
    );
    // Rounded once, to four places.
    expect(
      fixedEndNear(SHAPES, node, box, { x: 100 + 200 / 3, y: 52 }, 12)?.at
    ).toBe(0.3333);
  });

  it('keeps one side along each slanted edge of a diamond, its place changing with the point', () => {
    for (const [w, h] of [
      [200, 100],
      [100, 100],
    ]) {
      const node: DiagramNode = { id: 'd', shape: 'diamond' };
      const box = { x: 0, y: 0, w, h };
      // The four edges, from the left tip round by the top.
      const edges: [Point, Point, Side][] = [
        [{ x: 0, y: h / 2 }, { x: w / 2, y: 0 }, 'top'],
        [{ x: w / 2, y: 0 }, { x: w, y: h / 2 }, 'top'],
        [{ x: w, y: h / 2 }, { x: w / 2, y: h }, 'bottom'],
        [{ x: w / 2, y: h }, { x: 0, y: h / 2 }, 'bottom'],
      ];
      for (const [a, b, side] of edges) {
        let before: number | null = null;
        for (let t = 0.05; t < 1; t += 0.05) {
          const p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
          const near = fixedEndNear(SHAPES, node, box, p, 12);
          expect(near?.side).toBe(side);
          expect(near?.at).toBeCloseTo(p.x / w, 3);
          if (before !== null)
            expect(Math.abs((near?.at ?? 0) - before)).toBeLessThan(0.06);
          before = near?.at ?? null;
          // Along the edge, not square to the box.
          const ux = (b.x - a.x) / Math.hypot(b.x - a.x, b.y - a.y);
          expect(Math.abs(near?.along.x ?? 0)).toBeCloseTo(Math.abs(ux), 3);
        }
      }
      // A point a little outside the edge, or a little inside it, too.
      const out = fixedEndNear(
        SHAPES,
        node,
        box,
        { x: (3 * w) / 4 + 4, y: h / 4 - 4 },
        12
      );
      expect(out?.side).toBe('top');
      const inside = fixedEndNear(
        SHAPES,
        node,
        box,
        { x: (3 * w) / 4 - 3, y: h / 4 + 3 },
        12
      );
      expect(inside?.side).toBe('top');
    }
  });

  it('gives nothing beyond the reach, and only the side asked for with one', () => {
    const node: DiagramNode = { id: 'n', shape: 'circle' };
    const box = { x: 0, y: 0, w: 100, h: 100 };
    expect(
      fixedEndNear(SHAPES, node, box, { x: 50, y: -20 }, 12)
    ).toBeUndefined();
    expect(fixedEndNear(SHAPES, node, box, { x: 50, y: -8 }, 12)?.side).toBe(
      'top'
    );
    expect(
      fixedEndNear(SHAPES, node, box, { x: 50, y: 50 }, 12)
    ).toBeUndefined();
    const left = fixedEndNear(SHAPES, node, box, { x: 50, y: -8 }, 1e9, {
      side: 'left',
    });
    expect(left?.side).toBe('left');
    expect(left?.at).toBe(0);
  });
});
