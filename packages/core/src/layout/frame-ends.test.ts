import { describe, expect, it } from 'vitest';

import type { Point } from '../model/types';
import { endOnFrame } from './frame-ends';

const pts = (list: [number, number][]): Point[] =>
  list.map(([x, y]) => ({ x, y }));

describe('an end on a group moved onto its fitted frame', () => {
  const frame = { x: 114, y: 562, w: 451, h: 799 };

  it('starts where a route to a member first enters the frame', () => {
    // ELK's route from its own, wider box for the group.
    const route = pts([
      [621, 1405],
      [621, 1095],
      [464, 1095],
      [464, 1173],
    ]);
    expect(endOnFrame(route, true, frame, false)).toEqual(
      pts([
        [565, 1095],
        [464, 1095],
        [464, 1173],
      ])
    );
  });

  it('carries a route out of the frame on along its end segment', () => {
    const route = pts([
      [600, 900],
      [800, 900],
    ]);
    expect(endOnFrame(route, true, frame, true)).toEqual(
      pts([
        [565, 900],
        [800, 900],
      ])
    );
  });

  it('gives nothing when the end cannot meet the frame square to it', () => {
    // Below the frame and running away from it, past its side.
    const route = pts([
      [700, 1500],
      [700, 1700],
    ]);
    expect(endOnFrame(route, true, frame, true)).toBeUndefined();
  });
});
