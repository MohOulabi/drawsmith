import { describe, expect, it } from 'vitest';

import { arrange } from './arrange';
import { arrangementProblems } from './test-checks';
import type {
  ArrangeBox,
  ArrangeFrame,
  ArrangeInput,
  Arrangement,
  Flow,
} from './types';

/* Properties over random boxes: whatever the input, the rules hold. Each
   case comes from a seed, so a failure names the seed that shows it. */

function random(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

const GAP = 12;
const FLOWS: Flow[] = ['TB', 'BT', 'LR', 'RL'];

/** Boxes scattered over a square, some pinned, some grown and, with
 *  `add`, some new, some in frames and some connected. Frames are made as
 *  clusters of boxes in cells of their own, so that a frame holding pinned
 *  boxes (which can never move) does not start over another one. */
function scatter(seed: number, n: number, options: { add?: boolean } = {}) {
  const rnd = random(seed);
  const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a));
  const cells = Math.ceil(Math.sqrt(n / 4));
  const cell = 400;
  const frames: ArrangeFrame[] = [];
  const boxes: ArrangeBox[] = [];
  for (let i = 0; i < n; i++) {
    const w = int(30, 120);
    const h = int(20, 70);
    const b: ArrangeBox = { id: `b${i}`, w, h };
    // Each box falls in a cell; with `add`, a cell of some seeds is a
    // frame, and boxes in it are its members.
    const c = int(0, cells * cells);
    const framed = options.add && c % 3 === 0;
    if (!options.add || rnd() < 0.7) {
      const spread = framed ? 160 : cell - 130;
      b.x = (c % cells) * cell + int(0, spread);
      b.y = Math.floor(c / cells) * cell + int(0, spread);
      const roll = rnd();
      if (roll < 0.25) b.pinned = true;
      else if (roll < 0.35) b.was = { w: Math.max(10, w - int(0, 40)), h };
    }
    if (framed) {
      b.frame = `f${c}`;
      if (!frames.some(f => f.id === b.frame))
        frames.push({ id: `f${c}`, pad: [24, 8, 8, 8], minW: 60 });
    }
    boxes.push(b);
  }
  const links = [];
  if (options.add)
    for (let i = 0; i < n; i++)
      links.push({ from: `b${int(0, n)}`, to: `b${int(0, n)}` });
  return {
    boxes,
    frames,
    links,
    flow: FLOWS[int(0, 4)] as Flow,
  } satisfies ArrangeInput;
}

function shuffled<T>(list: T[], seed: number): T[] {
  const rnd = random(seed);
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

function byId(out: Arrangement): string {
  const sort = <T extends { id: string }>(l: T[]) =>
    [...l].sort((a, b) => (a.id < b.id ? -1 : 1));
  return JSON.stringify({
    boxes: sort(out.boxes),
    frames: sort(out.frames),
    placed: out.placed,
    moved: out.moved,
  });
}

const SEEDS = Array.from({ length: 60 }, (_, i) => i + 1);

describe('over random boxes', () => {
  it('leaves no overlaps, moves no pinned box and keeps frames round their boxes', () => {
    for (const seed of SEEDS)
      for (const add of [false, true]) {
        const input = scatter(seed, 10 + (seed % 7) * 10, { add });
        const out = arrange(input, { gap: GAP });
        expect(`${seed}: ${arrangementProblems(input, out).join(', ')}`).toBe(
          `${seed}: `
        );
      }
  });

  it('keeps boxes in order along each axis', () => {
    // Two boxes that stood side by side keep their order along x, and two
    // that stood one above the other keep theirs along y: overlaps are
    // removed without boxes passing each other. A box hemmed in by boxes
    // that hold still (pinned, or grown) has no room where it is, and goes
    // to the nearest free spot instead, which may be past a neighbour:
    // HEMMED counts the pairs that pass so in each seed. A count may
    // fall; it may not rise.
    const HEMMED: Record<number, number> = {
      69: 1,
      83: 1,
      103: 3,
      109: 1,
      218: 1,
      242: 1,
      243: 1,
    };
    let pairs = 0;
    for (const seed of Array.from({ length: 300 }, (_, i) => i + 1)) {
      const input = scatter(seed, 40);
      const out = arrange(input, { gap: GAP });
      const at = new Map(out.boxes.map(b => [b.id, b]));
      const list = input.boxes as Required<ArrangeBox>[];
      let flipped = 0;
      for (let i = 0; i < list.length; i++)
        for (let j = i + 1; j < list.length; j++) {
          const a = list[i] as Required<ArrangeBox>;
          const b = list[j] as Required<ArrangeBox>;
          const p = at.get(a.id) as Required<ArrangeBox>;
          const q = at.get(b.id) as Required<ArrangeBox>;
          for (const [k, s, o, t] of [
            ['x', 'w', 'y', 'h'],
            ['y', 'h', 'x', 'w'],
          ] as const) {
            const apart = a[k] + a[s] <= b[k] || b[k] + b[s] <= a[k];
            const level = a[o] < b[o] + b[t] && b[o] < a[o] + a[t];
            if (!apart || !level) continue;
            pairs++;
            const before = a[k] - b[k];
            const after = p[k] + p[s] / 2 - (q[k] + q[s] / 2);
            if (Math.sign(before) !== Math.sign(after)) flipped++;
          }
        }
      expect(`${seed}: ${flipped}`).toBe(
        `${seed}: ${Math.min(flipped, HEMMED[seed] ?? 0)}`
      );
    }
    expect(pairs).toBeGreaterThan(25_000);
  });

  it('moves no box further than every box laid end to end', () => {
    for (const seed of SEEDS) {
      const input = scatter(seed, 40);
      const out = arrange(input, { gap: GAP });
      let bound = 0;
      for (const b of input.boxes) bound += b.w + b.h + 2 * GAP;
      const at = new Map(out.boxes.map(b => [b.id, b]));
      let total = 0;
      for (const b of input.boxes) {
        const p = at.get(b.id) as { x: number; y: number };
        const d =
          Math.abs(p.x - (b.x as number)) + Math.abs(p.y - (b.y as number));
        expect(d).toBeLessThanOrEqual(bound);
        total += d;
      }
      // Each overlap is cleared by moving its boxes about as far as the
      // overlap: far less than the bound summed over every box.
      expect(total).toBeLessThan(bound * 4);
    }
  });

  it('moves nothing when nothing overlaps', () => {
    for (const seed of SEEDS) {
      const input = scatter(seed, 30);
      const once = arrange(input, { gap: GAP });
      // Pinned boxes may have started over each other: they stay pinned.
      const settled: ArrangeInput = {
        boxes: once.boxes.map((b, i) => ({
          ...b,
          pinned: input.boxes[i]?.pinned === true,
        })),
      };
      expect(arrange(settled, { gap: GAP }).moved).toEqual([]);
    }
  });

  it('gives the same answer every time', () => {
    for (const seed of SEEDS.slice(0, 20)) {
      const input = scatter(seed, 50, { add: true });
      expect(JSON.stringify(arrange(input))).toBe(
        JSON.stringify(arrange(input))
      );
    }
  });

  it('gives the same answer whatever order the input comes in', () => {
    for (const seed of SEEDS.slice(0, 30))
      for (const add of [false, true]) {
        const input = scatter(seed, 40, { add });
        const again: ArrangeInput = {
          boxes: shuffled(input.boxes, seed + 1000),
          frames: shuffled(input.frames, seed + 2000),
          links: shuffled(input.links, seed + 3000),
          flow: input.flow,
        };
        expect(`${seed}: ${byId(arrange(again, { gap: GAP }))}`).toBe(
          `${seed}: ${byId(arrange(input, { gap: GAP }))}`
        );
      }
  });
});
