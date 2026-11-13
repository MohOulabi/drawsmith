import { describe, expect, it } from 'vitest';

import { arrange } from './arrange';
import { arrangementProblems, boxOf } from './test-checks';
import { moduleSources } from './test-fixtures';
import type {
  ArrangeBox,
  ArrangeInput,
  Arrangement,
  ArrangeOptions,
} from './types';

function at(id: string, x: number, y: number, w = 120, h = 50): ArrangeBox {
  return { id, x, y, w, h, pinned: true };
}

function fresh(id: string, w = 120, h = 50): ArrangeBox {
  return { id, w, h };
}

function run(input: ArrangeInput, options?: ArrangeOptions): Arrangement {
  const out = arrange(input, options);
  // The rules every arrangement keeps, whatever the case is about.
  expect(arrangementProblems(input, out)).toEqual([]);
  return out;
}

const centerY = (b: { y: number; h: number }) => b.y + b.h / 2;

describe('placing a new box', () => {
  it('puts a box between the two it sits between', () => {
    const out = run({
      boxes: [at('api', 0, 0), at('worker', 0, 200), fresh('queue')],
      links: [
        { from: 'api', to: 'queue' },
        { from: 'queue', to: 'worker' },
      ],
    });
    expect(boxOf(out, 'queue')).toMatchObject({ x: 0, y: 100 });
    expect(out.placed).toEqual(['queue']);
    expect(out.moved).toEqual([]);
  });

  it('puts it beside the two when there is no room between them', () => {
    const out = run({
      boxes: [at('api', 0, 0), at('worker', 0, 90), fresh('queue')],
      links: [
        { from: 'api', to: 'queue' },
        { from: 'queue', to: 'worker' },
      ],
    });
    const q = boxOf(out, 'queue');
    // Level with the gap between them, and off to one side.
    expect(centerY(q)).toBeGreaterThan(25);
    expect(centerY(q)).toBeLessThan(115);
    expect(Math.abs(q.x)).toBeGreaterThanOrEqual(160);
  });

  it('puts a box in line between two that may move, and pushes what follows', () => {
    const free = (id: string, x: number, y: number): ArrangeBox => ({
      id,
      x,
      y,
      w: 120,
      h: 50,
    });
    const out = run({
      boxes: [
        free('api', 0, 0),
        free('worker', 0, 90),
        free('db', 0, 180),
        free('side', 400, 90),
        fresh('queue'),
      ],
      links: [
        { from: 'api', to: 'queue' },
        { from: 'queue', to: 'worker' },
        { from: 'worker', to: 'db' },
      ],
    });
    // A rank after the API, in line with it; the worker and the database
    // pushed down just far enough, the box beside them left alone.
    expect(boxOf(out, 'queue')).toMatchObject({ x: 0, y: 106 });
    expect(boxOf(out, 'worker')).toMatchObject({ x: 0, y: 196 });
    expect(boxOf(out, 'db')).toMatchObject({ x: 0, y: 286 });
    expect(boxOf(out, 'side')).toMatchObject({ x: 400, y: 90 });
    expect(out.moved).toEqual(['db', 'worker']);
  });

  it('pushes along the flow when it runs left to right', () => {
    const out = run({
      boxes: [
        { id: 'a', x: 0, y: 0, w: 100, h: 50 },
        { id: 'b', x: 140, y: 0, w: 100, h: 50 },
        fresh('n', 100),
      ],
      links: [
        { from: 'a', to: 'n' },
        { from: 'n', to: 'b' },
      ],
      flow: 'LR',
    });
    expect(boxOf(out, 'n')).toMatchObject({ x: 156, y: 0 });
    expect(boxOf(out, 'b')).toMatchObject({ x: 296, y: 0 });
  });

  it('goes beside instead when the push would move a pinned box', () => {
    const out = run({
      boxes: [
        { id: 'api', x: 0, y: 0, w: 120, h: 50 },
        { id: 'worker', x: 0, y: 90, w: 120, h: 50 },
        at('db', 0, 180),
        fresh('queue'),
      ],
      links: [
        { from: 'api', to: 'queue' },
        { from: 'queue', to: 'worker' },
      ],
    });
    expect(out.moved).toEqual([]);
    expect(Math.abs(boxOf(out, 'queue').x)).toBeGreaterThanOrEqual(160);
  });

  it('puts a box after what points to it along the flow', () => {
    for (const [flow, dx, dy] of [
      ['TB', 0, 1],
      ['BT', 0, -1],
      ['LR', 1, 0],
      ['RL', -1, 0],
    ] as const) {
      const out = run({
        boxes: [at('a', 0, 0), fresh('b')],
        links: [{ from: 'a', to: 'b' }],
        flow,
      });
      const b = boxOf(out, 'b');
      expect(Math.sign(b.x) || 0).toBe(dx);
      expect(Math.sign(b.y) || 0).toBe(dy);
      // A rank along: the box size and the rank gap.
      if (dy) expect(Math.abs(b.y)).toBe(50 + 56);
      if (dx) expect(Math.abs(b.x)).toBe(120 + 56);
    }
  });

  it('puts a box before what it points to', () => {
    const out = run({
      boxes: [at('b', 0, 300), fresh('a')],
      links: [{ from: 'a', to: 'b' }],
    });
    expect(boxOf(out, 'a')).toMatchObject({ x: 0, y: 300 - 56 - 50 });
  });

  it('puts a box beside the siblings it shares a parent with', () => {
    const out = run({
      boxes: [
        at('p', 160, 0),
        at('c1', 0, 106),
        at('c2', 160, 106),
        at('c3', 320, 106),
        fresh('c4'),
      ],
      links: ['c1', 'c2', 'c3', 'c4'].map(c => ({ from: 'p', to: c })),
    });
    expect(boxOf(out, 'c4')).toMatchObject({ x: 480, y: 106 });
  });

  it('puts a box that connects to nothing beside the diagram', () => {
    const out = run({
      boxes: [at('a', 0, 0), at('b', 0, 200), fresh('c')],
    });
    expect(boxOf(out, 'c')).toMatchObject({ x: 160, y: 0 });
  });

  it('places the first box of an empty diagram at the origin', () => {
    const out = run({ boxes: [fresh('a')] });
    expect(boxOf(out, 'a')).toMatchObject({ x: 0, y: 0 });
  });

  it('grows a chain of new boxes from the box it hangs off', () => {
    const out = run({
      boxes: [at('a', 0, 0), fresh('b'), fresh('c'), fresh('d')],
      links: [
        { from: 'a', to: 'b' },
        { from: 'b', to: 'c' },
        { from: 'c', to: 'd' },
      ],
    });
    const ys = ['a', 'b', 'c', 'd'].map(id => boxOf(out, id).y);
    expect(ys).toEqual([0, 106, 212, 318]);
    expect(out.placed).toEqual(['b', 'c', 'd']);
  });

  it('places several new boxes the same whatever order they come in', () => {
    const boxes = [
      at('hub', 300, 0),
      at('x', 0, 200),
      fresh('n1'),
      fresh('n2', 80),
      fresh('n3', 200, 80),
      fresh('n4'),
      fresh('lonely'),
    ];
    const links = [
      { from: 'hub', to: 'n1' },
      { from: 'hub', to: 'n2' },
      { from: 'n2', to: 'n3' },
      { from: 'x', to: 'n3' },
      { from: 'n4', to: 'x' },
    ];
    const a = run({ boxes, links });
    const b = run({ boxes: [...boxes].reverse(), links: [...links].reverse() });
    const sorted = (o: Arrangement) =>
      JSON.stringify([...o.boxes].sort((p, q) => (p.id < q.id ? -1 : 1)));
    expect(sorted(b)).toBe(sorted(a));
  });

  it('never puts a new box on top of another', () => {
    const boxes: ArrangeBox[] = [];
    for (let i = 0; i < 5; i++)
      for (let j = 0; j < 5; j++) boxes.push(at(`b${i}${j}`, i * 160, j * 90));
    for (let i = 0; i < 6; i++) boxes.push(fresh(`n${i}`));
    const links = Array.from({ length: 6 }, (_, i) => ({
      from: 'b22',
      to: `n${i}`,
    }));
    run({ boxes, links });
  });
});

describe('removing overlaps', () => {
  it('moves overlapping boxes apart along the shorter way, as little as it can', () => {
    const input = {
      boxes: [
        { id: 'a', x: 0, y: 0, w: 100, h: 50 },
        { id: 'b', x: 80, y: 10, w: 100, h: 50 },
      ],
    };
    const out = run(input, { gap: 0 });
    // 20 of overlap along x, shared between the two.
    expect(boxOf(out, 'a').x).toBe(-10);
    expect(boxOf(out, 'b').x).toBe(90);
    expect(boxOf(out, 'a').y).toBe(0);
    expect(boxOf(out, 'b').y).toBe(10);
  });

  it('never moves a pinned box', () => {
    const out = run(
      {
        boxes: [
          { id: 'a', x: 0, y: 0, w: 100, h: 50, pinned: true },
          { id: 'b', x: 80, y: 10, w: 100, h: 50 },
        ],
      },
      { gap: 10 }
    );
    expect(boxOf(out, 'a')).toMatchObject({ x: 0, y: 0 });
    expect(boxOf(out, 'b')).toMatchObject({ x: 110, y: 10 });
    expect(out.moved).toEqual(['b']);
  });

  it('keeps the gap between boxes it moves', () => {
    const out = run({
      boxes: [
        { id: 'a', x: 0, y: 0, w: 100, h: 50, pinned: true },
        { id: 'b', x: 50, y: 0, w: 100, h: 50 },
        { id: 'c', x: 100, y: 0, w: 100, h: 50 },
      ],
    });
    expect(boxOf(out, 'b').x).toBe(140);
    expect(boxOf(out, 'c').x).toBe(280);
  });

  it('leaves boxes that were already close as close as they were', () => {
    const input = {
      boxes: [
        { id: 'a', x: 0, y: 0, w: 100, h: 50 },
        { id: 'b', x: 105, y: 0, w: 100, h: 50 },
        { id: 'c', x: 0, y: 52, w: 100, h: 50 },
      ],
    };
    const out = run(input);
    expect(out.moved).toEqual([]);
  });

  it('pushes a box that overlaps pinned boxes on both sides out of the way', () => {
    // b cannot fit between a and c along x; it is pushed off a along x as
    // far as c allows, and then clear of c along y.
    const out = run({
      boxes: [
        at('a', 0, 0, 100, 50),
        at('c', 120, 0, 100, 50),
        { id: 'b', x: 60, y: 0, w: 100, h: 50 },
      ],
    });
    expect(Math.abs(boxOf(out, 'b').y)).toBe(90);
  });
});

describe('making room', () => {
  const row = (grown: number): ArrangeInput => ({
    boxes: [
      { id: 'a', x: 0, y: 0, w: grown, h: 50, was: { w: 100, h: 50 } },
      { id: 'b', x: 140, y: 0, w: 100, h: 50 },
      { id: 'c', x: 280, y: 0, w: 100, h: 50 },
      { id: 'far', x: 600, y: 0, w: 100, h: 50 },
      { id: 'below', x: 0, y: 90, w: 100, h: 50 },
    ],
  });

  it('pushes the neighbours of a box that grew just far enough', () => {
    const out = run(row(200));
    expect(boxOf(out, 'a')).toMatchObject({ x: 0, y: 0, w: 200 });
    expect(boxOf(out, 'b')).toMatchObject({ x: 240, y: 0 });
    // The push travels on to c, and stops before the box far away.
    expect(boxOf(out, 'c')).toMatchObject({ x: 380, y: 0 });
    expect(boxOf(out, 'far')).toMatchObject({ x: 600, y: 0 });
    expect(boxOf(out, 'below')).toMatchObject({ x: 0, y: 90 });
    expect(out.moved).toEqual(['b', 'c']);
  });

  it('pushes as far as it has to', () => {
    const out = run(row(600));
    expect(boxOf(out, 'b').x).toBe(640);
    expect(boxOf(out, 'c').x).toBe(780);
    expect(boxOf(out, 'far').x).toBe(920);
  });

  it('pushes the box below away when a box grows taller', () => {
    const out = run({
      boxes: [
        { id: 'a', x: 0, y: 0, w: 100, h: 120, was: { w: 100, h: 50 } },
        { id: 'below', x: 0, y: 90, w: 100, h: 50 },
      ],
    });
    expect(boxOf(out, 'below')).toMatchObject({ x: 0, y: 160 });
  });

  it('moves nothing when a box shrinks', () => {
    const out = run(row(60));
    expect(out.moved).toEqual([]);
  });

  it('does not push a pinned neighbour', () => {
    const input = row(200);
    (input.boxes[1] as ArrangeBox).pinned = true;
    const out = run(input);
    expect(boxOf(out, 'b')).toMatchObject({ x: 140, y: 0 });
    // The box that grew has to give way instead.
    expect(out.moved).not.toContain('b');
  });
});

describe('frames', () => {
  const pad: [number, number, number, number] = [30, 10, 10, 10];

  it('fits a frame round what it holds', () => {
    const out = run({
      boxes: [
        { id: 'a', x: 0, y: 0, w: 100, h: 50, frame: 'f' },
        { id: 'b', x: 0, y: 100, w: 100, h: 50, frame: 'f' },
      ],
      frames: [{ id: 'f', pad, minW: 300 }],
    });
    expect(boxOf(out, 'f')).toEqual({
      id: 'f',
      x: -10,
      y: -30,
      w: 300,
      h: 190,
    });
  });

  it('places a new box of a frame inside it, and grows the frame', () => {
    const out = run({
      boxes: [
        { ...at('a', 0, 0), frame: 'f' },
        { ...at('b', 0, 100), frame: 'f' },
        { ...fresh('c'), frame: 'f' },
        at('outside', 400, 0),
      ],
      frames: [{ id: 'f', pad }],
      links: [{ from: 'a', to: 'c' }],
    });
    const f = boxOf(out, 'f');
    const c = boxOf(out, 'c');
    expect(c.x).toBeGreaterThanOrEqual(f.x);
    expect(c.x + c.w).toBeLessThanOrEqual(f.x + f.w);
    expect(f.w).toBeGreaterThan(140);
  });

  it('keeps a new box out of frames it does not belong to', () => {
    const out = run({
      boxes: [
        { ...at('a', 0, 0), frame: 'f' },
        { ...at('b', 0, 106), frame: 'f' },
        at('top', 0, -200),
        fresh('n'),
      ],
      frames: [{ id: 'f', pad }],
      links: [
        { from: 'top', to: 'n' },
        { from: 'n', to: 'b' },
      ],
    });
    expect(boxOf(out, 'n').y).toBeLessThan(-30);
  });

  it('pushes frames apart when one grows into another', () => {
    const out = run({
      boxes: [
        {
          id: 'a',
          x: 0,
          y: 0,
          w: 220,
          h: 50,
          was: { w: 100, h: 50 },
          frame: 'f',
        },
        { id: 'b', x: 160, y: 0, w: 100, h: 50, frame: 'g' },
        { id: 'c', x: 160, y: 100, w: 100, h: 50, frame: 'g' },
      ],
      frames: [
        { id: 'f', pad },
        { id: 'g', pad },
      ],
    });
    // g moves as one piece, its boxes with it.
    const b = boxOf(out, 'b');
    const c = boxOf(out, 'c');
    expect(b.x).toBe(c.x);
    expect(c.y - b.y).toBe(100);
    expect(out.moved).toEqual(['b', 'c']);
  });

  it('nests frames and grows them all', () => {
    const out = run({
      boxes: [
        { ...at('a', 0, 0), frame: 'inner' },
        { ...fresh('n'), frame: 'inner' },
      ],
      frames: [
        { id: 'outer', pad },
        { id: 'inner', pad, frame: 'outer' },
      ],
      links: [{ from: 'a', to: 'n' }],
    });
    expect(boxOf(out, 'n').y).toBe(106);
  });

  it('does not move a frame that holds a pinned box', () => {
    const out = run({
      boxes: [
        { ...at('a', 0, 0), frame: 'f' },
        { id: 'b', x: 100, y: 0, w: 120, h: 50, frame: 'g' },
      ],
      frames: [
        { id: 'f', pad },
        { id: 'g', pad },
      ],
    });
    expect(boxOf(out, 'f')).toMatchObject({ x: -10, y: -30 });
    expect(boxOf(out, 'b').x).toBeGreaterThan(130);
  });
});

describe('the module', () => {
  it('uses only arithmetic that is the same in every engine', () => {
    const banned =
      /Math\.(hypot|sqrt|cbrt|pow|exp|expm1|log\w*|sin|cos|tan|asin|acos|atan\w*|sinh|cosh|tanh|random|fround)\b/;
    const sources = moduleSources();
    expect(sources.map(s => s.name)).toContain('vpsc.ts');
    for (const { name, text } of sources)
      expect(`${name}: ${banned.exec(text)?.[0] ?? 'clean'}`).toBe(
        `${name}: clean`
      );
  });

  it('credits WebCola where its code is ported', () => {
    for (const { name, text } of moduleSources())
      if (name === 'vpsc.ts' || name === 'separate.ts')
        expect(text).toMatch(/WebCola[\s\S]*MIT licence/);
  });

  it('never changes its input', () => {
    const input: ArrangeInput = {
      boxes: [
        { id: 'a', x: 0, y: 0, w: 200, h: 50, was: { w: 100, h: 50 } },
        { id: 'b', x: 140, y: 0, w: 100, h: 50, frame: 'f' },
        fresh('c'),
      ],
      frames: [
        { id: 'f', pad: [1, 2, 3, 4], bounds: { x: 0, y: 0, w: 1, h: 1 } },
      ],
      links: [{ from: 'a', to: 'c' }],
    };
    const before = JSON.stringify(input);
    arrange(input);
    expect(JSON.stringify(input)).toBe(before);
  });
});
