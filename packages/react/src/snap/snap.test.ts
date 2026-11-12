import { describe, expect, it } from 'vitest';

import { snapPort } from './port';
import { createSnap } from './snap';
import type { AlignGuide, GapGuide, SnapBox, SnapGuide } from './types';

function box(id: string, x: number, y: number, w = 100, h = 50): SnapBox {
  return { id, x, y, w, h };
}

function aligns(guides: readonly SnapGuide[]): AlignGuide[] {
  return guides.filter((g): g is AlignGuide => g.kind === 'align');
}

function gapsOf(guides: readonly SnapGuide[]): GapGuide[] {
  return guides.filter((g): g is GapGuide => g.kind === 'gap');
}

describe('moving', () => {
  it('returns the movement unchanged when nothing is in reach', () => {
    const snap = createSnap([box('a', 0, 0)]);
    const out = snap.move([box('m', 300, 300, 50, 50)], 7, 3);
    expect(out).toEqual({ dx: 7, dy: 3, x: null, y: null, guides: [] });
  });

  it('snaps each axis on its own, to different boxes', () => {
    const snap = createSnap([box('a', 0, 0), box('b', 300, 200, 80, 40)]);
    // The moving box asks for (303, 2): its left edge is 3 from b's, its
    // top 2 from a's.
    const out = snap.move([box('m', 150, 100, 60, 30)], 153, -98);
    expect(out.dx).toBe(150);
    expect(out.dy).toBe(-100);
    expect(out.x).toBe('align');
    expect(out.y).toBe('align');
    expect(out.guides).toEqual([
      {
        kind: 'align',
        axis: 'x',
        at: 300,
        from: 0,
        to: 240,
        side: 'start',
        boxes: [{ id: 'b', side: 'start' }],
      },
      {
        kind: 'align',
        axis: 'y',
        at: 0,
        from: 0,
        to: 360,
        side: 'start',
        boxes: [{ id: 'a', side: 'start' }],
      },
    ]);
  });

  it('pairs an edge with an edge and a centre with a centre only', () => {
    // a's middle down is at y = 25. A box 40 high whose top asks for
    // y = 27 would meet that middle, and does not; its middle meets it.
    const snap = createSnap([box('a', 0, 0)]);
    const top = snap.move([box('m', 300, 100, 60, 40)], 0, -73);
    expect(top.dy).toBe(-73);
    expect(top.y).toBeNull();
    expect(aligns(top.guides)).toEqual([]);
    const middle = snap.move([box('m', 300, 100, 60, 40)], 0, -93);
    expect(middle.dy).toBe(-95);
    expect(aligns(middle.guides)[0]).toMatchObject({
      side: 'centre',
      at: 25,
      boxes: [{ id: 'a', side: 'centre' }],
    });
    // A top meets a top or a bottom.
    const tops = snap.move([box('m', 300, 100, 60, 40)], 0, -98);
    expect(tops.dy).toBe(-100);
    expect(aligns(tops.guides)[0]).toMatchObject({
      side: 'start',
      boxes: [{ id: 'a', side: 'start' }],
    });
    const under = snap.move([box('m', 300, 100, 60, 40)], 0, -52);
    expect(under.dy).toBe(-50);
    expect(aligns(under.guides)[0]).toMatchObject({
      side: 'start',
      boxes: [{ id: 'a', side: 'end' }],
    });
  });

  it('snaps a resized edge to no centre line', () => {
    const snap = createSnap([box('a', 0, 0)]);
    // a's middle down is at 25; a bottom dragged to 27 stays there.
    const out = snap.resize(box('m', 300, -20, 60, 20), 's', 0, 27);
    expect(out.box.h).toBe(47);
    expect(out.y).toBeNull();
  });

  it('lines up centres, and names every box on the line', () => {
    const snap = createSnap([box('a', 0, 0), box('b', 0, 200)]);
    // A box 40 wide whose centre asks for x = 52.
    const out = snap.move([box('m', 200, 100, 40, 40)], -168, 0);
    expect(out.dx).toBe(-170);
    const [x] = aligns(out.guides);
    expect(x).toMatchObject({ axis: 'x', at: 50, side: 'centre' });
    expect(x?.boxes).toEqual([
      { id: 'a', side: 'centre' },
      { id: 'b', side: 'centre' },
    ]);
    expect([x?.from, x?.to]).toEqual([0, 250]);
  });

  it('takes the nearest candidate, and never jumps further than the reach', () => {
    const snap = createSnap([box('a', 0, 400), box('b', 110, 400)]);
    // Left edge asks for 104: a's right edge (100) is 4 away, b's left
    // edge (110) is 6 away.
    const near = snap.move([box('m', 0, 0, 30, 30)], 104, 0);
    expect(near.dx).toBe(100);
    const far = snap.move([box('m', 0, 0, 30, 30)], 104, 0, { distance: 3 });
    expect(far.dx).toBe(104);
    expect(far.x).toBe(null);
  });

  it('breaks a tie towards the lower coordinate', () => {
    const snap = createSnap([box('a', 0, 400, 96), box('b', 104, 400)]);
    const out = snap.move([box('m', 0, 0, 30, 30)], 100, 0);
    expect(out.dx).toBe(96);
  });

  it('spaces a box equally between two others', () => {
    const snap = createSnap([box('a', 0, 0), box('c', 300, 0)]);
    const out = snap.move([box('m', 150, 200)], 3, -200);
    expect(out.dx).toBe(0);
    expect(out.x).toBe('spacing');
    expect(gapsOf(out.guides)).toEqual([
      {
        kind: 'gap',
        axis: 'x',
        size: 50,
        gaps: [
          { before: 'a', after: null, start: 100, end: 150, at: 25 },
          { before: null, after: 'c', start: 250, end: 300, at: 25 },
        ],
      },
    ]);
  });

  it('continues a row of three', () => {
    const snap = createSnap([box('a', 0, 0), box('b', 150, 0)]);
    const out = snap.move([box('m', 0, 300)], 302, -300);
    expect(out.dx).toBe(300);
    expect(out.x).toBe('spacing');
    expect(gapsOf(out.guides)).toEqual([
      {
        kind: 'gap',
        axis: 'x',
        size: 50,
        gaps: [
          { before: 'a', after: 'b', start: 100, end: 150, at: 25 },
          { before: 'b', after: null, start: 250, end: 300, at: 25 },
        ],
      },
    ]);
  });

  it('continues a longer row backwards, showing every equal gap', () => {
    const snap = createSnap([
      box('a', 0, 0),
      box('b', 130, 0),
      box('c', 260, 0),
    ]);
    // Before a, with a gap of 30: the left edge goes to -130.
    const out = snap.move([box('m', 0, 300)], -128, -300);
    expect(out.dx).toBe(-130);
    const [g] = gapsOf(out.guides);
    expect(g?.size).toBe(30);
    expect(g?.gaps.map(x => [x.before, x.after])).toEqual([
      [null, 'a'],
      ['a', 'b'],
      ['b', 'c'],
    ]);
  });

  it('continues a column', () => {
    const snap = createSnap([box('a', 0, 0), box('b', 0, 80)]);
    // b ends at 130 and the gap is 30, so the top goes to 160.
    const out = snap.move([box('m', 400, 400)], -400, -243);
    expect(out.dy).toBe(-240);
    expect(out.y).toBe('spacing');
    expect(gapsOf(out.guides)[0]).toMatchObject({ axis: 'y', size: 30 });
  });

  it('moves several boxes as one set', () => {
    const snap = createSnap([box('a', 700, 300)]);
    const moving = [box('m1', 500, 500, 40, 40), box('m2', 560, 520, 40, 40)];
    // The set spans 500 to 600 across; asked 3 past a's lines.
    const out = snap.move(moving, 203, 0);
    expect(out.dx).toBe(200);
    expect(aligns(out.guides).map(g => [g.side, g.at])).toEqual([
      ['start', 700],
      ['centre', 750],
      ['end', 800],
    ]);
    expect(aligns(out.guides)[0]).toMatchObject({ from: 300, to: 560 });
  });

  it('prefers a guide over the grid when both are in reach', () => {
    const snap = createSnap([box('a', 103, 400)], { grid: 20 });
    const moving = [box('m', 0, 0, 50, 50)];
    const guide = snap.move(moving, 101, 0);
    expect([guide.dx, guide.x]).toEqual([103, 'align']);
    const grid = snap.move(moving, 101, 0, { align: false });
    expect([grid.dx, grid.x]).toEqual([100, 'grid']);
    expect(grid.guides).toEqual([]);
    // Away from any box only the grid is in reach, on both axes.
    const free = snap.move(moving, 503, 197);
    expect(free).toMatchObject({ dx: 500, dy: 200, x: 'grid', y: 'grid' });
    // The grid reaches no further than any other snap.
    expect(snap.move(moving, 510, 190).x).toBe(null);
  });

  it('measures the reach in screen pixels', () => {
    const snap = createSnap([box('a', 100, 400)]);
    const moving = [box('m', 0, 0, 30, 30)];
    expect(snap.move(moving, 110, 0).dx).toBe(110);
    expect(snap.move(moving, 110, 0, { zoom: 0.5 }).dx).toBe(100);
    expect(snap.move(moving, 104, 0).dx).toBe(100);
    expect(snap.move(moving, 104, 0, { zoom: 2 }).dx).toBe(104);
  });

  it('turns off while the modifier is held', () => {
    const snap = createSnap([box('a', 100, 400)], { grid: 10 });
    const out = snap.move([box('m', 0, 0, 30, 30)], 101, 3, { off: true });
    expect(out).toEqual({ dx: 101, dy: 3, x: null, y: null, guides: [] });
  });

  it('turns each kind of snapping off on its own', () => {
    const snap = createSnap([box('a', 0, 0), box('b', 150, 0)]);
    const moving = [box('m', 0, 300)];
    expect(snap.move(moving, 302, -300, { spacing: false }).dx).toBe(302);
    // The tops still line up when only spacing is off.
    expect(snap.move(moving, 302, -298, { spacing: false }).dy).toBe(-300);
    expect(snap.move(moving, 302, -298, { align: false }).dy).toBe(-298);
  });

  it('leaves out boxes far outside the view', () => {
    const still = [box('a', 100, 400), box('far', 5000, 400)];
    const view = { x: 0, y: 0, w: 1000, h: 800 };
    const snap = createSnap(still, { view });
    const moving = [box('m', 0, 0, 30, 30)];
    expect(snap.move(moving, 102, 0).dx).toBe(100);
    expect(snap.move(moving, 5002, 0).dx).toBe(5002);
    expect(createSnap(still).move(moving, 5002, 0).dx).toBe(5000);
  });

  it('gives the same bytes whatever the order of the still boxes', () => {
    const still: SnapBox[] = [];
    for (let i = 0; i < 40; i++)
      still.push(box(`n${i}`, (i % 8) * 130, ((i / 8) | 0) * 90, 100, 50));
    still.push(box('twin', 0, 0, 100, 50));
    const moving = [box('m', 1200, 1000)];
    const answer = (boxes: SnapBox[]) => {
      const snap = createSnap(boxes);
      return JSON.stringify([
        snap.move(moving, -160, -1000 + 2),
        snap.move(moving, -1200 + 1042, -1000 + 452),
        snap.resize(box('r', 300, 600), 'nw', -2, -1),
      ]);
    };
    const first = answer(still);
    expect(first).toContain('"twin"');
    let seed = 7;
    for (let t = 0; t < 5; t++) {
      const shuffled = [...still];
      for (let i = shuffled.length - 1; i > 0; i--) {
        seed = (seed * 16807) % 2147483647;
        const j = seed % (i + 1);
        [shuffled[i], shuffled[j]] = [
          shuffled[j] as SnapBox,
          shuffled[i] as SnapBox,
        ];
      }
      expect(answer(shuffled)).toBe(first);
    }
  });
});

describe('resizing', () => {
  // Lines to snap to on every side of a 100 by 100 box at the origin:
  // q's left edge is at x = 203 and its top at y = 157; r's right edge is
  // at x = -52; s's bottom is at y = -42.
  const snap = createSnap([
    box('q', 203, 157, 40, 40),
    box('r', -62, 300, 10, 10),
    box('s', 400, -52, 10, 10),
  ]);
  const b = box('b', 0, 0, 100, 100);

  it.each([
    ['e', 100, 0, { x: 0, y: 0, w: 203, h: 100 }],
    ['w', -50, 0, { x: -52, y: 0, w: 152, h: 100 }],
    ['s', 0, 55, { x: 0, y: 0, w: 100, h: 157 }],
    ['n', 0, -40, { x: 0, y: -42, w: 100, h: 142 }],
    ['se', 100, 55, { x: 0, y: 0, w: 203, h: 157 }],
    ['nw', -50, -40, { x: -52, y: -42, w: 152, h: 142 }],
    ['ne', 100, -40, { x: 0, y: -42, w: 203, h: 142 }],
    ['sw', -50, 55, { x: -52, y: 0, w: 152, h: 157 }],
  ] as const)('snaps the %s handle', (handle, dx, dy, expected) => {
    const out = snap.resize(b, handle, dx, dy);
    expect(out.box).toEqual(expected);
    const moved = [
      handle.includes('w') || handle.includes('e'),
      /[ns]/.test(handle),
    ];
    expect([out.x, out.y]).toEqual(moved.map(m => (m ? 'align' : null)));
    expect(aligns(out.guides).map(g => g.axis)).toEqual(
      (['x', 'y'] as const).filter((_, a) => moved[a])
    );
  });

  it('holds the other edges and snaps no centre', () => {
    // The centre of q across is 223; a right edge at 246 would put the
    // centre at 123, nowhere near, and the right edge 3 from q's.
    const out = snap.resize(b, 'e', 146, 0);
    expect(out.box).toEqual({ x: 0, y: 0, w: 243, h: 100 });
    expect(aligns(out.guides)[0]).toMatchObject({ side: 'end', at: 243 });
  });

  it('matches the gap on the side that holds', () => {
    const s2 = createSnap([box('a', 0, 0), box('c', 400, 0)]);
    const out = s2.resize(box('m', 150, 0, 200, 50), 'e', -3, 0);
    expect(out.box.w).toBe(200);
    expect(out.x).toBe('spacing');
    expect(gapsOf(out.guides)[0]?.gaps.map(g => g.end - g.start)).toEqual([
      50, 50,
    ]);
  });

  it('continues a row with a resized edge', () => {
    const s2 = createSnap([box('n', 200, 0), box('c', 350, 0)]);
    const out = s2.resize(box('m', 0, 0, 100, 50), 'e', 47, 0);
    expect(out.box.w).toBe(150);
    expect(out.x).toBe('spacing');
  });

  it('never snaps a box to nothing', () => {
    const s2 = createSnap([box('a', 10, 400, 4, 10)]);
    const out = s2.resize(box('m', 0, 0, 10, 10), 'w', 9, 0);
    expect(out.box).toEqual({ x: 9, y: 0, w: 1, h: 10 });
  });

  it('turns off while the modifier is held', () => {
    const out = snap.resize(b, 'se', 100, 55, { off: true });
    expect(out).toEqual({
      box: { x: 0, y: 0, w: 200, h: 155 },
      x: null,
      y: null,
      guides: [],
    });
  });
});

describe('ports', () => {
  const ports = [
    { id: 'p', x: 10, y: 0 },
    { id: 'q', x: 0, y: 4 },
    { id: 'o', x: 0, y: -4 },
    { id: 'far', x: 100, y: 100 },
  ];

  it('attaches to the nearest port, ties in id order', () => {
    expect(snapPort({ x: 0, y: 0 }, ports)).toEqual({
      x: 0,
      y: -4,
      port: 'o',
      near: ['o', 'q'],
    });
  });

  it('measures the reach in screen pixels', () => {
    expect(snapPort({ x: 0, y: 0 }, ports, { zoom: 0.5 }).near).toEqual([
      'o',
      'q',
      'p',
    ]);
    expect(snapPort({ x: 0, y: 0 }, ports, { zoom: 2 }).port).toBe(null);
  });

  it('leaves the point where it was when nothing is in reach or it is off', () => {
    const none = { x: 50, y: 50, port: null, near: [] };
    expect(snapPort({ x: 50, y: 50 }, ports)).toEqual(none);
    expect(snapPort({ x: 1, y: 1 }, ports, { off: true })).toEqual({
      ...none,
      x: 1,
      y: 1,
    });
  });
});
