import { describe, expect, it } from 'vitest';
import { BUILTIN_SHAPES } from '../model/constants';
import { mirroredPart, mirroredPath } from './mirror';
import { flattenPath } from './outline';
import { shapeRegistry } from './registry';

const X = { flipX: true } as const;
const Y = { flipY: true } as const;
const XY = { flipX: true, flipY: true } as const;

describe('mirroredPath', () => {
  it('gives the path back when it mirrors nothing', () => {
    const d = 'M0 0L10 0L10 5Z';
    expect(mirroredPath(d, 10, 5, undefined)).toBe(d);
    expect(mirroredPath(d, 10, 5, {})).toBe(d);
  });

  it('mirrors absolute commands about the middle of the box', () => {
    expect(mirroredPath('M0 0L10 0L10 5Z', 10, 5, X)).toBe('M10 0L0 0L0 5Z');
    expect(mirroredPath('M0 0L10 0L10 5Z', 10, 5, Y)).toBe('M0 5L10 5L10 0Z');
    expect(mirroredPath('M2 0H8V5', 10, 5, XY)).toBe('M8 5H2V0');
  });

  it('turns relative steps round, but not the first move', () => {
    expect(mirroredPath('m2 1l3 0h2v4', 10, 5, X)).toBe('m8 1l-3 0h-2v4');
    expect(mirroredPath('m2 1l3 0h2v4', 10, 5, Y)).toBe('m2 4l3 0h2v-4');
    // Pairs after the first move are steps from it.
    expect(mirroredPath('m2 1 3 0', 10, 5, X)).toBe('m8 1 -3 0');
  });

  it('mirrors curves through their control points', () => {
    expect(mirroredPath('M0 0C2 0 4 5 10 5', 10, 5, X)).toBe(
      'M10 0C8 0 6 5 0 5'
    );
    expect(mirroredPath('M0 0Q5 5 10 0T20 0', 20, 5, Y)).toBe(
      'M0 5Q5 0 10 5T20 5'
    );
  });

  it('turns an arc over under one mirror, and not under two', () => {
    // Sweep flipped and the ellipse's lean the other way.
    expect(mirroredPath('M0 5A5 3 30 0 1 10 5', 10, 10, X)).toBe(
      'M10 5A5 3 -30 0 0 0 5'
    );
    expect(mirroredPath('M0 5a5 3 30 1 0 10 0', 10, 10, Y)).toBe(
      'M0 5a5 3 -30 1 1 10 0'
    );
    // Both: a half turn.
    expect(mirroredPath('M0 5A5 3 30 0 1 10 5', 10, 10, XY)).toBe(
      'M10 5A5 3 30 0 1 0 5'
    );
  });

  it('draws every built-in outline onto its own mirror image', () => {
    const shapes = shapeRegistry();
    const w = 120;
    const h = 60;
    for (const name of BUILTIN_SHAPES) {
      const d = shapes.get(name).outline(w, h, { id: 'n' });
      if (d === '') continue;
      const once = mirroredPath(d, w, h, X);
      // Mirrored back, the same points.
      const back = flattenPath(mirroredPath(once, w, h, X));
      const was = flattenPath(d);
      expect(back?.length, name).toBe(was?.length);
      for (const [i, s] of (was ?? []).entries())
        for (const [j, p] of s.entries()) {
          const q = back?.[i]?.[j];
          expect(Math.abs((q?.x ?? Number.NaN) - p.x), name).toBeLessThan(0.01);
          expect(Math.abs((q?.y ?? Number.NaN) - p.y), name).toBeLessThan(0.01);
        }
    }
  });
});

describe('mirroredPart', () => {
  it('mirrors a line part and the point a text part hangs from', () => {
    expect(
      mirroredPart({ type: 'line', x1: 1, y1: 2, x2: 3, y2: 4 }, 10, 10, XY)
    ).toEqual({ type: 'line', x1: 9, y1: 8, x2: 7, y2: 6 });
    expect(
      mirroredPart(
        { type: 'text', x: 2, y: 3, text: 'A', anchor: 'start' },
        10,
        10,
        X
      )
    ).toEqual({ type: 'text', x: 8, y: 3, text: 'A', anchor: 'end' });
    // A flip down moves the words and keeps their anchor.
    expect(
      mirroredPart({ type: 'text', x: 2, y: 3, text: 'A' }, 10, 10, Y)
    ).toEqual({ type: 'text', x: 2, y: 7, text: 'A' });
  });
});
