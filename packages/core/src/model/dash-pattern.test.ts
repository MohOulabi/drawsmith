import { describe, expect, it } from 'vitest';
import { isDotPattern } from './dash-pattern';

describe('isDotPattern', () => {
  it('takes short dashes with room between them as dots', () => {
    for (const p of ['1 2', '1 1', '1,4', '0 4', '1.5 3', '1px 3px', '1'])
      expect(isDotPattern(p, 1.5)).toBe(true);
  });

  it('leaves dashes longer than the longest dot, and patterns it cannot read', () => {
    for (const p of ['2 2', '4 4', '3', '1 2 4 2', '', 'none', '1 -2', '0 0'])
      expect(isDotPattern(p, 1.5)).toBe(false);
    // Dots longer than their gaps read as dashes.
    expect(isDotPattern('1 0.5', 1.5)).toBe(false);
  });

  it('reads the units it is given: one width in draw.io', () => {
    expect(isDotPattern('1 2', 1)).toBe(true);
    expect(isDotPattern('1.5 3', 1)).toBe(false);
  });
});
