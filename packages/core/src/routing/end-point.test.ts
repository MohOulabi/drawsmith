import { describe, expect, it } from 'vitest';
import type { Rect } from '../geometry/types';
import type { DiagramNode, Point } from '../model/types';
import { shapeRegistry } from '../shapes/registry';
import type { ShapeDefinition } from '../shapes/types';
import { outlinesFor } from './clip-ends';
import { fixedEnd, moveEndTo, placeOnSide } from './end-point';

const shapes = shapeRegistry();
const BOX: Rect = { x: 100, y: 50, w: 200, h: 100 };

function at(
  node: Partial<DiagramNode>,
  port: string | undefined,
  place: number | undefined,
  box: Rect = BOX
) {
  return fixedEnd(shapes, { id: 'n', ...node }, box, port, place);
}

describe('fixedEnd', () => {
  it('is nothing without a port, for a side with no place, or an unknown name', () => {
    expect(at({}, undefined, 0.5)).toBeUndefined();
    expect(at({}, 'top', undefined)).toBeUndefined();
    expect(at({}, 'nowhere', 0.5)).toBeUndefined();
    expect(fixedEnd(shapes, undefined, BOX, 'top', 0.5)).toBeUndefined();
  });

  it('measures a place along the box from its left or top end', () => {
    const r = { style: { radius: 0 } };
    expect(at(r, 'top', 0)).toEqual({ x: 100, y: 50, side: 'top' });
    expect(at(r, 'top', 0.25)).toEqual({ x: 150, y: 50, side: 'top' });
    expect(at(r, 'bottom', 1)).toEqual({ x: 300, y: 150, side: 'bottom' });
    expect(at(r, 'left', 0.5)).toEqual({ x: 100, y: 100, side: 'left' });
    expect(at(r, 'right', 0.1)).toEqual({ x: 300, y: 60, side: 'right' });
  });

  it('keeps a rounded corner off the end: the nearest place facing the side', () => {
    const end = at({}, 'top', 0) as Point;
    // On the corner's arc, where it turns 45 degrees from the side.
    expect(end.y).toBeGreaterThan(50);
    expect(end.x).toBeGreaterThan(100);
    const middle = at({}, 'top', 0.5);
    expect(middle).toEqual({ x: 200, y: 50, side: 'top' });
  });

  it('moves a place on a circle to where it faces the side within 45 degrees', () => {
    const circle = { shape: 'circle' as const };
    const box = { x: 0, y: 0, w: 100, h: 100 };
    const end = at(circle, 'top', 0, box) as Point;
    // 50 - 50 sin 45: the outline's chords are within a tenth of a unit.
    expect(end.x).toBeCloseTo(50 - 50 * Math.SQRT1_2, 0);
    expect(end.y).toBeCloseTo(50 - 50 * Math.SQRT1_2, 0);
    const top = at(circle, 'top', 0.5, box) as Point;
    expect(top.x).toBe(50);
    expect(top.y).toBeCloseTo(0, 6);
    // Inside the facing part, the place stands.
    const near = at(circle, 'top', 0.4, box) as Point;
    expect(near.x).toBeCloseTo(40, 6);
    expect(near.y).toBeCloseTo(50 - Math.sqrt(2500 - 100), 0);
  });

  it('meets a diamond on its slope, and at its corner when no part faces', () => {
    const square = { x: 0, y: 0, w: 100, h: 100 };
    const d = at({ shape: 'diamond' }, 'top', 0.25, square) as Point;
    expect(d.x).toBeCloseTo(25, 6);
    expect(d.y).toBeCloseTo(25, 6);
    const wide = { x: 0, y: 0, w: 100, h: 80 };
    expect(at({ shape: 'diamond' }, 'right', 0, wide)).toMatchObject({
      x: 100,
      y: 40,
    });
  });

  it('gives a named port its point and side, and ignores a place', () => {
    const gate: ShapeDefinition = {
      name: 'custom:gate',
      size: { w: 100, h: 60 },
      outline: (w, h) => `M0,0 L${w},0 L${w},${h} L0,${h} Z`,
      ports: [{ name: 'in', x: 0, y: 0.25, dir: 'left' }],
    };
    const own = shapeRegistry([gate]);
    const node: DiagramNode = { id: 'g', shape: 'custom:gate' };
    const box = { x: 10, y: 20, w: 100, h: 60 };
    expect(fixedEnd(own, node, box, 'in', 0.9)).toEqual({
      x: 10,
      y: 35,
      side: 'left',
    });
    expect(fixedEnd(own, node, box, 'in', undefined)).toEqual(
      fixedEnd(own, node, box, 'in', 0.9)
    );
  });

  it('is the same with the outline given or worked out', () => {
    const node: DiagramNode = { id: 'n', shape: 'cylinder' };
    const outline = outlinesFor(new Map([['n', node]]), shapes)('n', BOX);
    for (const side of ['top', 'right', 'bottom', 'left'])
      for (const t of [0, 0.1, 0.5, 0.9, 1])
        expect(fixedEnd(shapes, node, BOX, side, t, outline)).toEqual(
          fixedEnd(shapes, node, BOX, side, t)
        );
  });

  it('clamps the place to the side', () => {
    const box = { x: 0, y: 0, w: 10, h: 10 };
    expect(placeOnSide(box, undefined, 'left', 2)).toEqual({ x: 0, y: 10 });
    expect(placeOnSide(box, undefined, 'left', -1)).toEqual({ x: 0, y: 0 });
  });
});

describe('moveEndTo', () => {
  const end = { x: 120, y: 100, side: 'bottom' as const };

  it('slides the end stretch across when it leaves that side', () => {
    const route = [
      { x: 150, y: 100 },
      { x: 150, y: 140 },
      { x: 300, y: 140 },
      { x: 300, y: 200 },
    ];
    expect(moveEndTo(route, true, end)).toEqual([
      { x: 120, y: 100 },
      { x: 120, y: 140 },
      { x: 300, y: 140 },
      { x: 300, y: 200 },
    ]);
  });

  it('jogs halfway along a straight route, at either end', () => {
    const route = [
      { x: 150, y: 300 },
      { x: 150, y: 100 },
    ];
    expect(moveEndTo(route, false, end)).toEqual([
      { x: 150, y: 300 },
      { x: 150, y: 200 },
      { x: 120, y: 200 },
      { x: 120, y: 100 },
    ]);
  });

  it('joins a route that leaves another way with a run and a corner', () => {
    const route = [
      { x: 100, y: 80 },
      { x: 40, y: 80 },
      { x: 40, y: 300 },
    ];
    expect(moveEndTo(route, true, end)).toEqual([
      { x: 120, y: 100 },
      { x: 120, y: 112 },
      { x: 40, y: 112 },
      { x: 40, y: 300 },
    ]);
  });
});
