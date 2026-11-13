import { describe, expect, it } from 'vitest';

import { fastest } from '../schema/test-timing';
import { straighten } from './straighten';
import { disturb, fixturePicture, settled } from './test-tidy';

/* Tidy up runs inside the command, so it must fit in a frame at 200
   nodes: 200 tables of the laid-out ERD, as laid out (rows a little out
   of line) and with nodes disturbed after a tidy. The 2,000-node picture
   is timed for the record, with a bound that only catches a change in
   kind. */

describe('Tidy up’s time', () => {
  const erd = fixturePicture('erd-300');
  const two = { name: '200', boxes: erd.boxes.slice(0, 200) };
  const tidied = {
    name: '200',
    boxes: settled(two.boxes, straighten(two.boxes)),
  };

  it('fits in a frame at 200 nodes', () => {
    expect(fastest(() => straighten(two.boxes))).toBeLessThan(16);
    const moved = disturb(tidied, 7).boxes;
    expect(fastest(() => straighten(moved))).toBeLessThan(16);
  });

  it('runs 2,000 nodes in well under a second', () => {
    const big = fixturePicture('services-2000');
    expect(fastest(() => straighten(big.boxes), { runs: 3 })).toBeLessThan(800);
  }, 30_000); // a few runs of the 2,000-node picture on a slow machine
});
