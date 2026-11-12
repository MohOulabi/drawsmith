import { describe, expect, it } from 'vitest';

import { simpleRoute } from './simple-route';

const A = { x: 0, y: 0, w: 100, h: 50 };

describe('the plain route', () => {
  it('runs straight between boxes side by side', () => {
    const b = { x: 200, y: 10, w: 100, h: 50 };
    expect(simpleRoute(A, b, { vertical: false })).toEqual([
      { x: 100, y: 30 },
      { x: 200, y: 30 },
    ]);
  });

  it('runs straight between boxes one above the other', () => {
    const b = { x: 20, y: 150, w: 100, h: 50 };
    expect(simpleRoute(A, b, { vertical: true })).toEqual([
      { x: 60, y: 50 },
      { x: 60, y: 150 },
    ]);
    expect(simpleRoute(b, A, { vertical: true })).toEqual([
      { x: 60, y: 150 },
      { x: 60, y: 50 },
    ]);
  });

  it('bends once between boxes that do not face each other', () => {
    const b = { x: 300, y: 200, w: 100, h: 50 };
    expect(simpleRoute(A, b, { vertical: true })).toEqual([
      { x: 50, y: 50 },
      { x: 50, y: 225 },
      { x: 300, y: 225 },
    ]);
    expect(simpleRoute(A, b, { vertical: false })).toEqual([
      { x: 100, y: 25 },
      { x: 350, y: 25 },
      { x: 350, y: 200 },
    ]);
  });

  it('leaves and arrives at the ports it is given', () => {
    const b = { x: 300, y: 200, w: 100, h: 50 };
    expect(
      simpleRoute(A, b, {
        vertical: false,
        fromAnchor: { x: 50, y: 50, side: 'bottom' },
        toAnchor: { x: 300, y: 225, side: 'left' },
      })
    ).toEqual([
      { x: 50, y: 50 },
      { x: 50, y: 225 },
      { x: 300, y: 225 },
    ]);
    expect(
      simpleRoute(A, b, {
        vertical: false,
        fromAnchor: { x: 100, y: 25, side: 'right' },
      })
    ).toEqual([
      { x: 100, y: 25 },
      { x: 350, y: 25 },
      { x: 350, y: 200 },
    ]);
  });

  it('passes through waypoints', () => {
    const b = { x: 300, y: 0, w: 100, h: 50 };
    expect(
      simpleRoute(A, b, { vertical: false, waypoints: [{ x: 200, y: -100 }] })
    ).toEqual([
      { x: 50, y: 0 },
      { x: 200, y: -100 },
      { x: 350, y: 0 },
    ]);
  });

  it('bows a self-loop out to the side it names', () => {
    expect(simpleRoute(A, A, { vertical: true })).toEqual([
      { x: 100, y: 12.5 },
      { x: 124, y: 12.5 },
      { x: 124, y: 37.5 },
      { x: 100, y: 37.5 },
    ]);
    expect(simpleRoute(A, A, { vertical: true, loopSide: 'left' })[1]).toEqual({
      x: -24,
      y: 12.5,
    });
  });

  it('joins a group to a member inside it', () => {
    const group = { x: -20, y: -40, w: 200, h: 120 };
    expect(simpleRoute(group, A, { vertical: true })).toEqual([
      { x: 50, y: -40 },
      { x: 50, y: 0 },
    ]);
  });

  it('arrives square on the side a port names, with room for the head', () => {
    // Right port to left port, the target lower and close by: a Z through
    // the gap, ending in a straight run of 22 into the left side, long
    // enough for a corner and an arrowhead.
    const a = { x: 0, y: 0, w: 100, h: 50 };
    const b = { x: 160, y: 120, w: 100, h: 50 };
    const route = simpleRoute(a, b, {
      vertical: false,
      fromAnchor: { x: 100, y: 25, side: 'right' },
      toAnchor: { x: 160, y: 145, side: 'left' },
    });
    expect(route).toEqual([
      { x: 100, y: 25 },
      { x: 138, y: 25 },
      { x: 138, y: 145 },
      { x: 160, y: 145 },
    ]);
  });
});
