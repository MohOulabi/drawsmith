import { describe, expect, it } from 'vitest';
import { rotatedBounds, rotatedPolygons, toPage } from '../geometry/angle';
import { createDiagramIndex } from '../geometry/diagram-index';
import type { Geometry } from '../geometry/types';
import type { DiagramDoc, DiagramNode } from '../model/types';
import { type OutlineCache, placedOutline, placedPath } from './placed';
import { shapeRegistry } from './registry';

const SHAPES = shapeRegistry();
const NODE: DiagramNode = { id: 'n', shape: 'diamond' };

describe('placedOutline', () => {
  it('places an unturned outline at the box corner', () => {
    const polys = placedOutline(SHAPES.get('rect'), NODE, {
      x: 10,
      y: 20,
      w: 100,
      h: 40,
    });
    const xs = (polys[0] ?? []).map(p => p.x);
    const ys = (polys[0] ?? []).map(p => p.y);
    expect(Math.min(...xs)).toBe(10);
    expect(Math.max(...xs)).toBe(110);
    expect(Math.min(...ys)).toBe(20);
    expect(Math.max(...ys)).toBe(60);
  });

  it('gives back the same polygons for a box with no angle or angle 0', () => {
    const box = { x: 3, y: 4, w: 80, h: 50 };
    const plain = placedOutline(SHAPES.get('diamond'), NODE, box);
    expect(
      placedOutline(SHAPES.get('diamond'), NODE, { ...box, angle: 0 })
    ).toEqual(plain);
    expect(rotatedPolygons(plain, box)).toBe(plain);
  });

  it('turns the outline about the centre of the box', () => {
    const box = { x: 0, y: 0, w: 100, h: 40 };
    const turned = { ...box, angle: 30 };
    const plain = placedOutline(SHAPES.get('diamond'), NODE, box);
    const polys = placedOutline(SHAPES.get('diamond'), NODE, turned);
    expect(polys).toEqual(plain.map(poly => poly.map(p => toPage(turned, p))));
  });

  it('turns a rectangle by a quarter turn onto its bounds', () => {
    const box = { x: 0, y: 0, w: 100, h: 40, angle: 90 };
    const [poly] = placedOutline(SHAPES.get('rect'), NODE, box);
    const b = rotatedBounds(box);
    expect(b).toEqual({ x: 30, y: -30, w: 40, h: 100 });
    // Its corners may be rounded; its extent is the bounds exactly.
    const xs = (poly ?? []).map(p => p.x);
    const ys = (poly ?? []).map(p => p.y);
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([30, 70]);
    expect([Math.min(...ys), Math.max(...ys)]).toEqual([-30, 70]);
  });

  it('flattens each path once with a cache, wherever it is placed', () => {
    const cache: OutlineCache = new Map();
    const d = 'M0 0 L10 0 L10 10 Z';
    const a = placedPath(d, { x: 0, y: 0, w: 10, h: 10 }, cache);
    const b = placedPath(d, { x: 5, y: 5, w: 10, h: 10, angle: 45 }, cache);
    expect(cache.size).toBe(1);
    expect(a[0]?.[0]).toEqual({ x: 0, y: 0 });
    expect(b[0]?.[0]).not.toEqual({ x: 5, y: 5 });
  });
});

describe('the diagram index on a turned node', () => {
  // A long thin bar turned a quarter turn stands upright about its centre
  // (200, 100): its own box runs from x 150 to 250, its drawn one from
  // y 50 to 150.
  const doc: DiagramDoc = {
    version: 1,
    nodes: [
      { id: 'bar', x: 150, y: 90, w: 100, h: 20, angle: 90 },
      { id: 'tilt', shape: 'rect', x: 400, y: 80, w: 100, h: 40, angle: 30 },
    ],
    edges: [],
  };
  const geometry: Geometry = {
    nodes: [
      { id: 'bar', x: 150, y: 90, w: 100, h: 20, angle: 90 },
      { id: 'tilt', x: 400, y: 80, w: 100, h: 40, angle: 30 },
    ],
    groups: [],
    edges: [],
    bounds: { x: 150, y: 50, w: 350, h: 100 },
  };
  const index = createDiagramIndex(doc, geometry, { shapes: SHAPES });

  it('is hit where the turned outline is, not where the own box is', () => {
    expect(index.hitTest({ x: 200, y: 60 }, { tolerance: 0 })?.id).toBe('bar');
    expect(index.hitTest({ x: 160, y: 100 }, { tolerance: 0 })).toBeUndefined();
  });

  it('is hit on a slanted edge and missed just outside it', () => {
    const box = { x: 400, y: 80, w: 100, h: 40, angle: 30 };
    // The middle of the own top side, a little inside and outside.
    const inside = toPage(box, { x: 450, y: 82 });
    const outside = toPage(box, { x: 450, y: 74 });
    expect(index.hitTest(inside, { tolerance: 0 })?.id).toBe('tilt');
    expect(index.hitTest(outside, { tolerance: 0 })).toBeUndefined();
    // The own box's corner is off the turned shape.
    expect(index.hitTest({ x: 401, y: 81 }, { tolerance: 0 })).toBeUndefined();
  });

  it('takes the bounds for what lies inside a rectangle and what is in view', () => {
    // Holds the upright bar's drawn box but not its own box.
    const around = { x: 185, y: 45, w: 30, h: 110 };
    expect(index.inRect(around, { mode: 'inside' }).map(e => e.id)).toEqual([
      'bar',
    ]);
    // The own box's ends are not drawn: a rectangle there touches nothing.
    expect(index.inRect({ x: 150, y: 95, w: 10, h: 10 })).toEqual([]);
    const view = index.inView({ x: 190, y: 40, w: 20, h: 12 });
    expect(view.map(i => index.items[i]?.id)).toEqual(['bar']);
  });
});
