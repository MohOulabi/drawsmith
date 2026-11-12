import { describe, expect, it } from 'vitest';

import { arrange } from './arrange';
import { arrangementProblems, boxOf } from './test-checks';
import { readFixture } from './test-fixtures';
import type { ArrangeBox, ArrangeInput } from './types';

/* The keeper on laid-out corpus diagrams (see scripts/arrange/fixtures.ts):
   every box the layout placed is pinned, and new boxes are added the way a
   tool adds tables to a schema or services to a system. */

/** The fixture with every box pinned, plus `count` new boxes, each sized
 *  like an existing box, pointed to by one existing box, pointing to
 *  another, and in the frame of the first. */
function grown(name: string, count: number): Required<ArrangeInput> {
  const f = readFixture(name);
  const old = f.boxes.map(b => ({ ...b, pinned: true }));
  const boxes: ArrangeBox[] = [...old];
  const links = [...f.links];
  for (let i = 0; i < count; i++) {
    const like = old[(i * 37) % old.length] as ArrangeBox;
    const from = old[(i * 29 + 7) % old.length] as ArrangeBox;
    const to = old[(i * 53 + 11) % old.length] as ArrangeBox;
    const b: ArrangeBox = { id: `added_${i}`, w: like.w, h: like.h };
    if (from.frame) b.frame = from.frame;
    boxes.push(b);
    links.push({ from: from.id, to: b.id });
    if (i % 2 === 0) links.push({ from: b.id, to: to.id });
  }
  return { boxes, frames: f.frames, links, flow: f.flow };
}

function time(f: () => void): number {
  const runs: number[] = [];
  for (let i = 0; i < 5; i++) {
    const t = performance.now();
    f();
    runs.push(performance.now() - t);
  }
  return runs.sort((a, b) => a - b)[2] as number;
}

describe('on laid-out corpus diagrams', () => {
  it('adds ten tables to a 300-table ERD without moving any or overlapping', () => {
    const input = grown('erd-300', 10);
    const out = arrange(input);
    expect(arrangementProblems(input, out)).toEqual([]);
    expect(out.placed).toHaveLength(10);
    expect(out.moved).toEqual([]);
    // A new table that one table points to is near it; one that also
    // points to another table is between the two. Near is within a tenth
    // of the diagram, which is 11,000 wide and 57,000 tall, and so packed
    // that the nearest free spot can be a few tables away.
    const NEAR = 5000;
    for (let i = 0; i < 10; i++) {
      const ends = input.links
        .filter(l => l.to === `added_${i}` || l.from === `added_${i}`)
        .map(l => boxOf(out, l.from === `added_${i}` ? l.to : l.from));
      const b = boxOf(out, `added_${i}`);
      const x0 = Math.min(...ends.map(e => e.x)) - NEAR;
      const y0 = Math.min(...ends.map(e => e.y)) - NEAR;
      const x1 = Math.max(...ends.map(e => e.x + e.w)) + NEAR;
      const y1 = Math.max(...ends.map(e => e.y + e.h)) + NEAR;
      expect(b.x).toBeGreaterThan(x0);
      expect(b.y).toBeGreaterThan(y0);
      expect(b.x + b.w).toBeLessThan(x1);
      expect(b.y + b.h).toBeLessThan(y1);
    }
  });

  it('adds ten services to 2,000 in frames without moving any', () => {
    const input = grown('services-2000', 10);
    const out = arrange(input);
    expect(arrangementProblems(input, out)).toEqual([]);
    expect(out.placed).toHaveLength(10);
    expect(out.moved).toEqual([]);
  });

  it('is quick', () => {
    const erd = grown('erd-300', 10);
    const services = grown('services-2000', 10);
    // Generous bounds for slow machines; scripts/arrange/bench.ts prints
    // the real numbers.
    expect(time(() => arrange(erd))).toBeLessThan(50);
    expect(time(() => arrange(services))).toBeLessThan(250);
  });

  it('keeps every frame of a grouped diagram round its boxes when boxes grow', () => {
    for (const name of ['architecture', 'k8s-cluster', 'services-2000']) {
      const f = readFixture(name);
      // Every fifth box grew by half its width.
      const input: ArrangeInput = {
        ...f,
        boxes: f.boxes.map((b, i) =>
          i % 5 === 0 ? { ...b, w: b.w * 1.5, was: { w: b.w, h: b.h } } : b
        ),
      };
      const out = arrange(input);
      expect(`${name}: ${arrangementProblems(input, out).join(', ')}`).toBe(
        `${name}: `
      );
    }
  });

  it('moves nothing in a laid-out diagram that nothing was added to', () => {
    for (const name of ['erd-300', 'architecture', 'k8s-cluster']) {
      const out = arrange(readFixture(name));
      expect(`${name}: ${out.moved.join(', ')}`).toBe(`${name}: `);
    }
  });
});
