import { describe, expect, it } from 'vitest';
import { rotatedPath } from './rotated-path';

describe('rotatedPath', () => {
  it('turns each point about the rotation point, closing only what was closed', () => {
    const turn = { angle: 90, x: 10, y: 0 };
    expect(rotatedPath('M0 0H20V10H0Z', turn)).toBe(
      'M10 -10L10 10L0 10L0 -10Z'
    );
    // An open line stays open: a stroke gains no closing side.
    expect(rotatedPath('M0 0L20 0', turn)).toBe('M10 -10L10 10');
    expect(rotatedPath('M0 0L20 0M0 5L20 5Z', turn)).toBe(
      'M10 -10L10 10M5 -10L5 10Z'
    );
  });

  it('flattens curves into short lines', () => {
    const d = rotatedPath('M0 0C0 10 10 10 10 0', { angle: 45, x: 0, y: 0 });
    expect(d.startsWith('M0 0L')).toBe(true);
    expect(d.split('L').length).toBeGreaterThan(4);
  });

  it('gives the path as it is when there is no turn', () => {
    expect(rotatedPath('M0 0H20', { angle: 0, x: 3, y: 4 })).toBe('M0 0H20');
    expect(rotatedPath('M0 0H20', { angle: 360, x: 3, y: 4 })).toBe('M0 0H20');
  });
});
