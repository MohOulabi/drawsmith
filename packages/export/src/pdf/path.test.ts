import { describe, expect, it } from 'vitest';
import { apply, invert, multiply, parseTransform } from './matrix';
import { parsePath, type Segment } from './path';

function end(s: Segment): [number, number] {
  return s.op === 'Z' ? [Number.NaN, Number.NaN] : [s.x, s.y];
}

describe('path data', () => {
  it('reads absolute and relative lines, with implicit repeats', () => {
    const p = parsePath('M10 10 L20 10 l0 10 H5 v-5 h1 V0 m1,1 2,2 z');
    expect(p.map(s => s.op).join('')).toBe('MLLLLLLMLZ');
    expect(p.map(end).slice(0, 7)).toEqual([
      [10, 10],
      [20, 10],
      [20, 20],
      [5, 20],
      [5, 15],
      [6, 15],
      [6, 0],
    ]);
    expect(end(p[7] as Segment)).toEqual([7, 1]);
    expect(end(p[8] as Segment)).toEqual([9, 3]);
  });

  it('turns a quadratic curve into the cubic it equals', () => {
    const [, c] = parsePath('M0 0 Q30 30 60 0');
    expect(c).toEqual({ op: 'C', x1: 20, y1: 20, x2: 40, y2: 20, x: 60, y: 0 });
    const t = parsePath('M0 0 Q30 30 60 0 T120 0');
    expect(t[2]).toMatchObject({ op: 'C', x1: 80, y1: -20, x: 120, y: 0 });
  });

  it('reflects the last control point for S', () => {
    const p = parsePath('M0 0 C0 10 10 10 10 0 S20 -10 20 0');
    expect(p[2]).toMatchObject({ x1: 10, y1: -10, x2: 20, y2: -10 });
  });

  it('draws a quarter arc as one cubic with the circle constant', () => {
    const p = parsePath('M10 0 A10 10 0 0 1 0 10');
    expect(p).toHaveLength(2);
    const c = p[1] as Extract<Segment, { op: 'C' }>;
    expect(c.x).toBe(0);
    expect(c.y).toBe(10);
    expect(c.x1).toBeCloseTo(10, 9);
    expect(c.y1).toBeCloseTo(5.5228, 4);
    expect(c.x2).toBeCloseTo(5.5228, 4);
  });

  it('splits a half turn into quarter turns and reads packed flags', () => {
    const p = parsePath('M0 0a5 5 0 105 5');
    expect(p.length).toBeGreaterThan(2);
    expect(end(p[p.length - 1] as Segment)).toEqual([5, 5]);
    const half = parsePath('M0 0 A10 10 0 0 0 20 0');
    expect(half).toHaveLength(3);
    // the sweep flag 0 goes through the point below the chord's middle in
    // SVG's y-down space
    const mid = half[1] as Extract<Segment, { op: 'C' }>;
    expect(mid.x).toBeCloseTo(10, 9);
    expect(mid.y).toBeCloseTo(10, 9);
  });

  it('grows radii too small to reach the end, as SVG does', () => {
    const p = parsePath('M0 0 A1 1 0 0 1 10 0');
    expect(end(p[p.length - 1] as Segment)).toEqual([10, 0]);
  });

  it('draws a zero-radius arc as a line', () => {
    expect(parsePath('M0 0 A0 5 0 0 1 4 4')[1]).toEqual({
      op: 'L',
      x: 4,
      y: 4,
    });
  });

  it('refuses data it cannot read', () => {
    expect(() => parsePath('M0 0 L5')).toThrow();
    expect(() => parsePath('5 5')).toThrow();
  });
});

describe('transforms', () => {
  it('reads each kind, in order', () => {
    expect(parseTransform('translate(10 20)')).toEqual([1, 0, 0, 1, 10, 20]);
    expect(parseTransform('scale(2)')).toEqual([2, 0, 0, 2, 0, 0]);
    expect(parseTransform('rotate(90)')).toEqual([0, 1, -1, 0, 0, 0]);
    const m = parseTransform('rotate(90 10 10)');
    expect(apply(m ?? [1, 0, 0, 1, 0, 0], 20, 10)).toEqual([10, 20]);
    expect(parseTransform('matrix(1 0 -0.25 1 3 0)')).toEqual([
      1, 0, -0.25, 1, 3, 0,
    ]);
    expect(parseTransform('translate(5) scale(2)')).toEqual([2, 0, 0, 2, 5, 0]);
    expect(parseTransform('wobble(3)')).toBeUndefined();
  });

  it('inverts', () => {
    const m = multiply([0, 1, -1, 0, 3, 4], [2, 0, 0, 2, 1, 1]);
    const back = invert(m);
    const [x, y] = apply(m, 7, 9);
    expect(apply(back ?? m, x, y).map(v => Math.round(v * 1e9) / 1e9)).toEqual([
      7, 9,
    ]);
  });
});
