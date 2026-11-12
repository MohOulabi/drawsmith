import { describe, expect, it } from 'vitest';
import { MAX_PATH_LENGTH, readPath, writePath } from './glyph-path';

function place(d: string, k: number, dx: number, dy: number): string {
  const c = readPath(d);
  if (!c) throw new Error(`not read: ${d}`);
  return writePath(c, k, dx, dy);
}

describe('glyph path data', () => {
  it('scales and moves absolute commands, and only scales relative ones', () => {
    expect(place('M1 2L3 4H5V6Z', 2, 10, 20)).toBe('M12 24 L16 28 H20 V32 Z');
    expect(place('M1 2l3 4h5v6z', 2, 10, 20)).toBe('M12 24 l6 8 h10 v12 z');
  });

  it('reads a leading relative move as absolute, and the pairs after it as lines', () => {
    expect(place('m1 1 2 2', 1, 5, 5)).toBe('M6 6 l2 2');
  });

  it('keeps an arc rotation and its flags, scaling the radii', () => {
    expect(place('M0 0a2 2 30 0 1 4 4A2 3 0 1 0 8 8', 2, 1, 1)).toBe(
      'M1 1 a4 4 30 0 1 8 8 A4 6 0 1 0 17 17'
    );
  });

  it('reads arc flags written without separators', () => {
    expect(place('M0 0a2 2 0 011.5 1', 1, 0, 0)).toBe('M0 0 a2 2 0 0 1 1.5 1');
  });

  it('reads repeated sets, exponents and compact numbers', () => {
    expect(place('M0,0L1-1.5.5 2e1', 1, 0, 0)).toBe('M0 0 L1 -1.5 0.5 20');
  });

  it.each([
    ['empty', ''],
    ['not starting with a move', 'L1 1'],
    ['an unknown command', 'M0 0X1 1'],
    ['a missing number', 'M0 0L1'],
    ['markup', 'M0 0"/><script>alert(1)</script>'],
    ['a bad arc flag', 'M0 0a1 1 0 2 1 3 3'],
    ['not a number', 'M0 0LNaN 1'],
    ['too long', `M0 0${'L1 1'.repeat(MAX_PATH_LENGTH / 4)}`],
    ['too many numbers', `M0 0${'l1 1'.repeat(4_200)}`],
  ])('refuses %s', (_, d) => {
    expect(readPath(d)).toBeUndefined();
  });
});
