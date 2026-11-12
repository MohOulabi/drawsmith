import { describe, expect, it } from 'vitest';

import { BUILTIN_DEFINITIONS } from './builtins';
import {
  distanceToOutline,
  flattenPath,
  insideOutline,
  lineCrossings,
  type OutlinePoint,
  outlineBounds,
} from './outline';
import { ellipsePath, rectPath } from './path';

function radii(points: OutlinePoint[], cx: number, cy: number): number[] {
  return points.map(p => Math.sqrt((p.x - cx) ** 2 + (p.y - cy) ** 2));
}

describe('flattening path data', () => {
  it('reads straight lines, absolute and relative, with implicit repeats', () => {
    expect(flattenPath('M0,0 L10,0 10,10 Z')).toEqual([
      [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
      ],
    ]);
    expect(flattenPath('m5 5 h10 v10 l-10 0 z m20 0 10 0 0 10z')).toEqual([
      [
        { x: 5, y: 5 },
        { x: 15, y: 5 },
        { x: 15, y: 15 },
        { x: 5, y: 15 },
      ],
      [
        { x: 25, y: 5 },
        { x: 35, y: 5 },
        { x: 35, y: 15 },
      ],
    ]);
  });

  it('keeps every chord of a circle within a tenth of its true radius', () => {
    for (const r of [5, 36, 80, 300, 2_000]) {
      const [poly] = flattenPath(ellipsePath(r, r, r, r));
      for (const d of radii(poly ?? [], r, r))
        expect(Math.abs(d - r)).toBeLessThan(1e-9);
      // Chord midpoints stay close to the circle too.
      const p = poly ?? [];
      for (let i = 0; i < p.length; i++) {
        const a = p[i] as OutlinePoint;
        const b = p[(i + 1) % p.length] as OutlinePoint;
        const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        expect(r - (radii([m], r, r)[0] as number)).toBeLessThan(0.1);
      }
    }
  });

  it('goes the way the sweep flag says, for small and large arcs', () => {
    // A half circle above the chord from (0,0) to (20,0), then one below.
    const up = flattenPath('M0,0 A10,10 0 0 1 20,0 Z')[0] ?? [];
    expect(Math.min(...up.map(p => p.y))).toBeCloseTo(-10, 6);
    const down = flattenPath('M0,0 A10,10 0 0 0 20,0 Z')[0] ?? [];
    expect(Math.max(...down.map(p => p.y))).toBeCloseTo(10, 6);
    // Three quarters of a circle about (0,-10), round its left and top.
    const large = flattenPath('M0,0 A10,10 0 1 1 10,-10 Z')[0] ?? [];
    expect(Math.min(...large.map(p => p.x))).toBeCloseTo(-10, 6);
    expect(Math.min(...large.map(p => p.y))).toBeCloseTo(-20, 6);
  });

  it('scales up radii too small to reach, and reads packed arc flags', () => {
    const [poly] = flattenPath('M0,0 a1,1 0 0110,0 z');
    expect(Math.min(...(poly ?? []).map(p => p.y))).toBeCloseTo(-5, 6);
  });

  it('reads cubic, smooth cubic, quadratic and smooth quadratic curves', () => {
    const [c] = flattenPath('M0,0 C0,10 10,10 10,0 S20,-10 20,0 Z');
    expect(c?.[c.length - 1]).toEqual({ x: 20, y: 0 });
    expect(Math.max(...(c ?? []).map(p => p.y))).toBeCloseTo(7.5, 6);
    expect(Math.min(...(c ?? []).map(p => p.y))).toBeCloseTo(-7.5, 6);
    const [q] = flattenPath('M0,0 Q5,10 10,0 T20,0 Z');
    expect(Math.max(...(q ?? []).map(p => p.y))).toBeCloseTo(5, 6);
    expect(Math.min(...(q ?? []).map(p => p.y))).toBeCloseTo(-5, 6);
  });

  it('gives nothing for data that is not path data', () => {
    expect(flattenPath('10 10 L5')).toEqual([]);
    expect(flattenPath('M0,0 Lx,1')).toEqual([]);
    expect(flattenPath('')).toEqual([]);
  });

  it('flattens every built-in outline to polygons inside its box', () => {
    for (const d of BUILTIN_DEFINITIONS) {
      const { w, h } = d.size;
      const polys = flattenPath(
        d.outline(w, h, { id: 'n', shape: d.name as never })
      );
      expect(polys.length, d.name).toBeGreaterThan(0);
      const b = outlineBounds(polys);
      expect(b?.minX, d.name).toBeGreaterThanOrEqual(-0.01);
      expect(b?.minY, d.name).toBeGreaterThanOrEqual(-0.01);
      expect(b?.maxX, d.name).toBeLessThanOrEqual(w + 0.01);
      expect(b?.maxY, d.name).toBeLessThanOrEqual(h + 0.01);
    }
  });
});

describe('meeting lines with an outline', () => {
  const diamond = flattenPath('M50,0 L100,40 L50,80 L0,40 Z');

  it('finds where a line crosses, in order along it', () => {
    const t = lineCrossings(diamond, { x: 50, y: -10 }, { x: 0, y: 1 });
    expect(t).toEqual([10, 90]);
    const off = lineCrossings(diamond, { x: 75, y: -10 }, { x: 0, y: 1 });
    expect(off).toEqual([30, 70]);
    expect(lineCrossings(diamond, { x: 120, y: 0 }, { x: 0, y: 1 })).toEqual(
      []
    );
  });

  it('tells inside from outside, and measures the distance to the edge', () => {
    expect(insideOutline(diamond, { x: 50, y: 40 })).toBe(true);
    expect(insideOutline(diamond, { x: 95, y: 5 })).toBe(false);
    expect(distanceToOutline(diamond, { x: 50, y: 0 })).toBe(0);
    expect(
      distanceToOutline(flattenPath(rectPath(0, 0, 10, 10)), { x: 5, y: 12 })
    ).toBe(2);
  });
});
