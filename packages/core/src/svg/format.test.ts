import { describe, expect, it } from 'vitest';
import { fmt, fmtPoint, round2 } from './format';

describe('the number format', () => {
  it('rounds half up to two decimals and drops trailing zeros', () => {
    expect(fmt(1)).toBe('1');
    expect(fmt(1.5)).toBe('1.5');
    expect(fmt(1.25)).toBe('1.25');
    expect(fmt(1.004)).toBe('1');
    // 1.125 is exact in binary, so this is a true tie.
    expect(fmt(1.125)).toBe('1.13');
    expect(fmt(-1.125)).toBe('-1.12');
    expect(fmt(100)).toBe('100');
    expect(fmt(-12.3456)).toBe('-12.35');
  });

  it('never writes -0', () => {
    expect(fmt(-0)).toBe('0');
    expect(fmt(-0.001)).toBe('0');
    expect(fmt(-0.004)).toBe('0');
    expect(Object.is(round2(-0.001), 0)).toBe(true);
  });

  it('never writes an exponent', () => {
    expect(fmt(1e-7)).toBe('0');
    expect(fmt(123456789.123)).toBe('123456789.12');
    expect(fmt(1e20)).toBe('100000000000000000000');
  });

  it('writes 0 for what is not a finite number', () => {
    expect(fmt(Number.NaN)).toBe('0');
    expect(fmt(Number.POSITIVE_INFINITY)).toBe('0');
  });

  it('writes points', () => {
    expect(fmtPoint(1.5, -0)).toBe('1.5,0');
  });
});
