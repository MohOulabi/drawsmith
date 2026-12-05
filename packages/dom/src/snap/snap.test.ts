import { describe, expect, it } from 'vitest';

import { snapPort } from './port';
import { createSnap } from './snap';
import type {
  AlignGuide,
  GapGuide,
  SizeGuide,
  SnapBox,
  SnapGuide,
} from './types';

function box(id: string, x: number, y: number, w = 100, h = 50): SnapBox {
  return { id, x, y, w, h };
}

function aligns(guides: readonly SnapGuide[]): AlignGuide[] {
  return guides.filter((g): g is AlignGuide => g.type === 'align');
}

function gapsOf(guides: readonly SnapGuide[]): GapGuide[] {
  return guides.filter((g): g is GapGuide => g.type === 'gap');
}

function sizesOf(guides: readonly SnapGuide[]): SizeGuide[] {
  return guides.filter((g): g is SizeGuide => g.type === 'size');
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
        type: 'align',
        axis: 'x',
        at: 300,
        from: 0,
        to: 240,
        side: 'start',
        boxes: [{ id: 'b', side: 'start' }],
      },
      {
        type: 'align',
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
      side: 'center',
      at: 25,
      boxes: [{ id: 'a', side: 'center' }],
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
    // a's middle down is at 25; a bottom dragged to 27 stays there. a is
    // in the resized box's row, so its height is kept out of it.
    const out = snap.resize(box('m', 300, -20, 60, 20), 's', 0, 27, {
      sameSize: false,
    });
    expect(out.box.h).toBe(47);
    expect(out.y).toBeNull();
  });

  it('lines up centres, and names every box on the line', () => {
    const snap = createSnap([box('a', 0, 0), box('b', 0, 200)]);
    // A box 40 wide whose centre asks for x = 52.
    const out = snap.move([box('m', 200, 100, 40, 40)], -168, 0);
    expect(out.dx).toBe(-170);
    const [x] = aligns(out.guides);
    expect(x).toMatchObject({ axis: 'x', at: 50, side: 'center' });
    expect(x?.boxes).toEqual([
      { id: 'a', side: 'center' },
      { id: 'b', side: 'center' },
    ]);
    expect([x?.from, x?.to]).toEqual([0, 250]);
  });

  it('shows all three lines for a box of the same width', () => {
    const snap = createSnap([box('a', 0, 0)]);
    // Under a, three to the right of standing square with it.
    const out = snap.move([box('m', 0, 200, 100, 40)], 3, 0);
    expect(out.dx).toBe(0);
    expect(out.x).toBe('align');
    expect(out.guides).toEqual([
      {
        type: 'align',
        axis: 'x',
        at: 0,
        from: 0,
        to: 240,
        side: 'start',
        boxes: [{ id: 'a', side: 'start' }],
      },
      {
        type: 'align',
        axis: 'x',
        at: 50,
        from: 0,
        to: 240,
        side: 'center',
        boxes: [{ id: 'a', side: 'center' }],
      },
      {
        type: 'align',
        axis: 'x',
        at: 100,
        from: 0,
        to: 240,
        side: 'end',
        boxes: [{ id: 'a', side: 'end' }],
      },
    ]);
  });

  it('shows only the lines that hold', () => {
    const snap = createSnap([box('a', 0, 0)]);
    // Narrower than a: its left edge can stand on a's, and then neither
    // its centre nor its right edge does.
    const left = snap.move([box('m', 0, 200, 60, 40)], 3, 0);
    expect(left.dx).toBe(0);
    expect(aligns(left.guides).map(g => g.side)).toEqual(['start']);
    // An odd width under an even one: the centres are half a unit apart
    // when the left edges meet, and that line is not drawn.
    const odd = snap.move([box('m', 0, 200, 99, 40)], -2, 0);
    expect(odd.dx).toBe(0);
    expect(aligns(odd.guides).map(g => g.side)).toEqual(['start']);
  });

  it('shows a line and gaps when both hold', () => {
    const snap = createSnap([box('a', 0, 0), box('b', 200, 0)]);
    // After b, two short of a's gap along the row and three below it.
    const out = snap.move([box('m', 398, 3)], 0, 0);
    expect(out).toMatchObject({ dx: 2, dy: -3, x: 'spacing', y: 'align' });
    expect(gapsOf(out.guides)).toMatchObject([
      { axis: 'x', size: 100, gaps: [{ before: 'a' }, { before: 'b' }] },
    ]);
    expect(aligns(out.guides)).toMatchObject([
      { axis: 'y', side: 'start', at: 0, from: 0, to: 500 },
      { axis: 'y', side: 'center', at: 25 },
      { axis: 'y', side: 'end', at: 50 },
    ]);
    // Every line across before every one down, lines before gaps.
    expect(out.guides.map(g => `${g.axis} ${g.type}`)).toEqual([
      'x gap',
      'y align',
      'y align',
      'y align',
    ]);
  });

  it('gives one line for a point', () => {
    const snap = createSnap([box('a', 0, 0)]);
    const point = { x: 0, y: 200, w: 0, h: 0 };
    // Its start and its end are one place, and so one line on a's edge.
    const edge = snap.move([point], 3, 0);
    expect(edge.dx).toBe(0);
    expect(aligns(edge.guides)).toMatchObject([
      { axis: 'x', side: 'start', at: 0, boxes: [{ id: 'a', side: 'start' }] },
    ]);
    const middle = snap.move([point], 52, 0);
    expect(middle.dx).toBe(50);
    expect(aligns(middle.guides)).toMatchObject([
      { axis: 'x', side: 'center', at: 50 },
    ]);
    // A line of some length still has both its ends.
    const upright = snap.move([{ x: 0, y: 200, w: 0, h: 50 }], 3, 0);
    expect(aligns(upright.guides).map(g => `${g.axis} ${g.side}`)).toEqual([
      'x start',
    ]);
    const lying = snap.move([{ x: 0, y: 200, w: 100, h: 0 }], 3, 0);
    expect(aligns(lying.guides).map(g => `${g.axis} ${g.side}`)).toEqual([
      'x start',
      'x center',
      'x end',
    ]);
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
        type: 'gap',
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
        type: 'gap',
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
      ['center', 750],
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
        // The width of the boxes above it, two of them twins.
        snap.resize(box('r', 0, 600, 60, 50), 'e', 38, 0),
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

  it('takes the width of a box in its column, and marks both', () => {
    const s2 = createSnap([box('a', 0, 0, 140, 50)]);
    // Under a and starting further right: three short of a's width.
    const out = s2.resize(box('m', 20, 200), 'e', 37, 0);
    expect(out.box).toEqual({ x: 20, y: 200, w: 140, h: 50 });
    expect(out).toMatchObject({ x: 'size', y: null });
    expect(out.guides).toEqual([
      {
        type: 'size',
        axis: 'x',
        size: 140,
        boxes: [
          { id: null, start: 20, end: 160, at: 250 },
          { id: 'a', start: 0, end: 140, at: 50 },
        ],
      },
    ]);
  });

  it('takes the height of a box in its row', () => {
    const s2 = createSnap([box('a', 0, 0, 100, 80)]);
    const out = s2.resize(box('m', 200, 10), 's', 0, 27);
    expect(out.box).toEqual({ x: 200, y: 10, w: 100, h: 80 });
    expect(out).toMatchObject({ x: null, y: 'size' });
    expect(out.guides).toEqual([
      {
        type: 'size',
        axis: 'y',
        size: 80,
        boxes: [
          { id: null, start: 10, end: 90, at: 300 },
          { id: 'a', start: 0, end: 80, at: 100 },
        ],
      },
    ]);
  });

  it('takes a size with the left or the top edge too, the far edge holding', () => {
    const s2 = createSnap([box('a', 0, 0, 140, 80)]);
    const left = s2.resize(box('m', 20, 200), 'w', -37, 0);
    expect(left.box).toEqual({ x: -20, y: 200, w: 140, h: 50 });
    expect(left.x).toBe('size');
    const top = s2.resize(box('m', 200, 20), 'n', 0, -27);
    expect(top.box).toEqual({ x: 200, y: -10, w: 100, h: 80 });
    expect(top.y).toBe('size');
    // A corner takes both, each from the boxes in line on its own axis.
    const s3 = createSnap([
      box('a', 0, 0, 140, 50),
      box('c', 400, 190, 60, 80),
    ]);
    const corner = s3.resize(box('m', 20, 200), 'se', 37, 28);
    expect(corner.box).toEqual({ x: 20, y: 200, w: 140, h: 80 });
    expect(corner).toMatchObject({ x: 'size', y: 'size' });
    expect(sizesOf(corner.guides).map(g => `${g.axis} ${g.size}`)).toEqual([
      'x 140',
      'y 80',
    ]);
  });

  it('ignores the size of a box in no shared row or column', () => {
    const s2 = createSnap([box('a', 0, 0, 140, 50)]);
    const out = s2.resize(box('m', 300, 200), 'e', 37, 0);
    expect(out.box.w).toBe(137);
    expect(out.x).toBeNull();
    expect(out.guides).toEqual([]);
    // Touching is not sharing: a ends where the resized box starts.
    const touching = s2.resize(box('m', 140, 200), 'e', 37, 0);
    expect(touching.box.w).toBe(137);
  });

  it('reads the row and the column from the box the pointer asked for', () => {
    // a is to the right of where the box starts, and above it only once
    // its right edge has been dragged under a.
    const s2 = createSnap([box('a', 330, 0, 140, 50)]);
    const m = box('m', 200, 200);
    expect(s2.resize(m, 'e', 17, 0).box.w).toBe(117);
    const under = s2.resize(m, 'e', 37, 0);
    expect(under.box.w).toBe(140);
    expect(sizesOf(under.guides)[0]?.boxes.map(b => b.id)).toEqual([null, 'a']);
  });

  it('takes alignment before size on a tie, and shows both', () => {
    // a is straight above, so its right edge and its width are one place.
    const s2 = createSnap([box('a', 0, 0, 140, 50)]);
    const out = s2.resize(box('m', 0, 200), 'e', 37, 0);
    expect(out.box.w).toBe(140);
    expect(out.x).toBe('align');
    expect(out.guides.map(g => g.type)).toEqual(['align', 'size']);
  });

  it('takes size before spacing on a tie, and shows both', () => {
    // A gap of 50 on each side, and the width of d below, both at 350.
    const s2 = createSnap([
      box('a', 0, 0),
      box('c', 400, 0),
      box('d', 100, 200, 200, 50),
    ]);
    const out = s2.resize(box('m', 150, 0, 150, 50), 'e', 47, 0);
    expect(out.box.w).toBe(200);
    expect(out.x).toBe('size');
    expect(out.guides.map(g => g.type)).toEqual(['size', 'gap']);
    // The nearer of two stops wins, whichever kind it is.
    const s3 = createSnap([box('a', 0, 0), box('c', 400, 0)]);
    const near = s3.resize(box('m', 150, 0, 150, 50), 'e', 47, 0);
    expect(near).toMatchObject({ x: 'spacing', box: { w: 200 } });
  });

  it('marks the nearest match each way and no more', () => {
    const still: SnapBox[] = [];
    for (const [id, x, y] of [
      ['l2', -300, 0],
      ['l1', -150, 0],
      ['r1', 150, 0],
      ['r2', 300, 0],
      ['u2', 0, -200],
      ['u1', 0, -100],
      ['d1', 0, 100],
      ['d2', 0, 200],
    ] as const)
      still.push(box(id, x, y));
    const out = createSnap(still).resize(box('m', 0, 0, 60, 50), 'e', 37, 0);
    expect(out.box.w).toBe(100);
    expect(sizesOf(out.guides)).toHaveLength(1);
    expect(sizesOf(out.guides)[0]?.boxes.map(b => b.id)).toEqual([
      null,
      'l1',
      'r1',
      'u1',
      'd1',
    ]);
  });

  it('never takes a size while moving, or with the switch off', () => {
    const s2 = createSnap([box('a', 0, 0, 140, 50)]);
    const off = s2.resize(box('m', 20, 200), 'e', 37, 0, { sameSize: false });
    expect(off.box.w).toBe(137);
    expect(off.guides).toEqual([]);
    const moved = s2.move([box('m', 20, 200, 137, 50)], 0, 0);
    expect(moved.x).toBeNull();
    expect(sizesOf(moved.guides)).toEqual([]);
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
