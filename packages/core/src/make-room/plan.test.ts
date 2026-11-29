import { describe, expect, it } from 'vitest';
import type { Geometry, Rect } from '../geometry/types';
import type { DiagramDoc, DiagramGroup, DiagramNode } from '../model/types';
import { makeRoomPlan } from './plan';

/** A placed node of the given box. */
const node = (
  id: string,
  x: number,
  y: number,
  extra: Partial<DiagramNode> = {}
): DiagramNode => ({
  id,
  x,
  y,
  ...extra,
});

/** A document of `nodes` and `groups`, drawn at `boxes`. */
function drawn(
  nodes: DiagramNode[],
  boxes: Record<string, Rect>,
  groups: DiagramGroup[] = [],
  frames: Record<string, Rect> = {}
): { doc: DiagramDoc; geometry: Geometry } {
  const doc: DiagramDoc = {
    version: 1,
    nodes,
    edges: [],
    ...(groups.length > 0 ? { groups } : {}),
  };
  const geometry: Geometry = {
    nodes: nodes
      .filter(n => boxes[n.id])
      .map(n => ({ id: n.id, ...(boxes[n.id] as Rect) })),
    groups: Object.entries(frames).map(([id, b]) => ({ id, ...b })),
    edges: [],
    bounds: { x: 0, y: 0, w: 0, h: 0 },
  };
  return { doc, geometry };
}

const box = (x: number, y: number, w = 100, h = 40): Rect => ({ x, y, w, h });

/** `id` drawn at `before` grown by `by` at its bottom. */
const taller = (id: string, before: Rect, by: number) => ({
  id,
  before,
  after: { ...before, h: before.h + by },
});

describe('makeRoomPlan', () => {
  it('moves a column down by the growth and leaves the side alone', () => {
    const { doc, geometry } = drawn(
      [
        node('a', 0, 0),
        node('b', 0, 80),
        node('c', 0, 200),
        node('side', 300, 80),
      ],
      { a: box(0, 0), b: box(0, 80), c: box(0, 200), side: box(300, 80) }
    );
    const plan = makeRoomPlan(doc, geometry, [taller('a', box(0, 0), 30)]);
    expect(plan.moves).toEqual([
      { id: 'b', by: { x: 0, y: 30 } },
      { id: 'c', by: { x: 0, y: 30 } },
    ]);
    expect(plan.stretches).toEqual([]);
  });

  it('follows a chain that leaves the grown node’s own column', () => {
    // b is under a, c is under b but not under a.
    const { doc, geometry } = drawn(
      [node('a', 0, 0), node('b', 60, 80), node('c', 140, 160)],
      {
        a: box(0, 0),
        b: box(60, 80),
        c: box(140, 160),
      }
    );
    const plan = makeRoomPlan(doc, geometry, [taller('a', box(0, 0), 20)]);
    expect(plan.moves).toEqual([
      { id: 'b', by: { x: 0, y: 20 } },
      { id: 'c', by: { x: 0, y: 20 } },
    ]);
  });

  it('keeps exactly the gap each shape had, rounding up to whole units', () => {
    const { doc, geometry } = drawn([node('a', 0, 0), node('b', 0, 57)], {
      a: box(0, 0, 100, 41.3),
      b: box(0, 57),
    });
    const plan = makeRoomPlan(doc, geometry, [
      { id: 'a', before: box(0, 0, 100, 41.3), after: box(0, 0, 100, 60.1) },
    ]);
    expect(plan.moves).toEqual([{ id: 'b', by: { x: 0, y: 19 } }]);
  });

  it('moves nothing for a shape beside or overlapping the grown one', () => {
    const { doc, geometry } = drawn(
      [node('a', 0, 0), node('beside', 100, 20), node('over', 50, 30)],
      {
        a: box(0, 0),
        beside: box(100, 20),
        over: box(50, 30),
      }
    );
    expect(
      makeRoomPlan(doc, geometry, [taller('a', box(0, 0), 40)]).moves
    ).toEqual([]);
  });

  it('moves nothing when nothing grew', () => {
    const { doc, geometry } = drawn([node('a', 0, 0), node('b', 0, 80)], {
      a: box(0, 0),
      b: box(0, 80),
    });
    const shorter = { id: 'a', before: box(0, 0), after: box(0, 0, 100, 20) };
    expect(makeRoomPlan(doc, geometry, [shorter])).toEqual({
      moves: [],
      stretches: [],
    });
  });

  it('counts a node grown wider as pushing over its new width', () => {
    const { doc, geometry } = drawn([node('a', 0, 0), node('b', 150, 80)], {
      a: box(0, 0),
      b: box(150, 80),
    });
    const plan = makeRoomPlan(doc, geometry, [
      { id: 'a', before: box(0, 0), after: box(0, 0, 200, 70) },
    ]);
    expect(plan.moves).toEqual([{ id: 'b', by: { x: 0, y: 30 } }]);
  });

  it('lets a locked shape stay and stops the chain behind it', () => {
    const { doc, geometry } = drawn(
      [
        node('a', 0, 0),
        node('lock', 0, 80, { locked: true }),
        node('behind', 0, 160),
        node('free', 200, 80),
      ],
      {
        a: box(0, 0, 300),
        lock: box(0, 80),
        behind: box(0, 160),
        free: box(200, 80),
      }
    );
    const plan = makeRoomPlan(doc, geometry, [taller('a', box(0, 0, 300), 30)]);
    expect(plan.moves).toEqual([{ id: 'free', by: { x: 0, y: 30 } }]);
  });

  it('treats a node in a locked group as locked', () => {
    const { doc, geometry } = drawn(
      [node('a', 0, 0), node('b', 0, 80, { group: 'g' })],
      { a: box(0, 0), b: box(0, 80) },
      [{ id: 'g', frame: false, locked: true }]
    );
    expect(
      makeRoomPlan(doc, geometry, [taller('a', box(0, 0), 30)]).moves
    ).toEqual([]);
  });

  it('ignores hidden shapes, backdrops and nodes with no place', () => {
    const { doc, geometry } = drawn(
      [
        node('a', 0, 0),
        node('hidden', 0, 80, { hidden: true }),
        node('back', 0, 80, { backdrop: true }),
        { id: 'loose' },
      ],
      // Hidden nodes are not drawn, so they have no box.
      { a: box(0, 0), back: box(0, 80, 100, 300), loose: box(0, 200) }
    );
    expect(
      makeRoomPlan(doc, geometry, [taller('a', box(0, 0), 30)]).moves
    ).toEqual([]);
  });

  it('moves a frame below whole, and not what it holds on its own', () => {
    const { doc, geometry } = drawn(
      [node('a', 0, 0), node('in', 20, 120, { group: 'f' })],
      { a: box(0, 0), in: box(20, 120) },
      [{ id: 'f', label: 'Frame' }],
      { f: box(0, 90, 160, 90) }
    );
    const plan = makeRoomPlan(doc, geometry, [taller('a', box(0, 0), 25)]);
    expect(plan.moves).toEqual([{ id: 'f', by: { x: 0, y: 25 } }]);
  });

  it('grows a fitted frame round a grown member and makes room below it', () => {
    const { doc, geometry } = drawn(
      [
        node('a', 20, 40, { group: 'f' }),
        node('b', 20, 100, { group: 'f' }),
        node('below', 0, 200),
      ],
      { a: box(20, 40), b: box(20, 100), below: box(0, 200) },
      [{ id: 'f' }],
      { f: box(0, 10, 140, 150) }
    );
    const plan = makeRoomPlan(doc, geometry, [taller('a', box(20, 40), 30)]);
    expect(plan.moves).toEqual([
      { id: 'b', by: { x: 0, y: 30 } },
      { id: 'below', by: { x: 0, y: 30 } },
    ]);
    expect(plan.stretches).toEqual([]);
  });

  it('leaves what is below a frame when its lowest member did not go lower', () => {
    // a grows but stays above the bottom of its taller neighbour.
    const { doc, geometry } = drawn(
      [
        node('a', 20, 40, { group: 'f' }),
        node('tall', 140, 40, { group: 'f' }),
        node('below', 0, 220),
      ],
      { a: box(20, 40), tall: box(140, 40, 100, 140), below: box(0, 220) },
      [{ id: 'f' }],
      { f: box(0, 10, 260, 190) }
    );
    const plan = makeRoomPlan(doc, geometry, [taller('a', box(20, 40), 50)]);
    expect(plan).toEqual({ moves: [], stretches: [] });
  });

  it('stretches a frame that keeps its own size by as much as its contents went down', () => {
    const { doc, geometry } = drawn(
      [node('a', 20, 40, { group: 'f' }), node('below', 0, 260)],
      { a: box(20, 40), below: box(0, 260) },
      [{ id: 'f', x: 0, y: 10, w: 200, h: 200 }],
      { f: box(0, 10, 200, 200) }
    );
    const plan = makeRoomPlan(doc, geometry, [taller('a', box(20, 40), 30)]);
    expect(plan.stretches).toEqual([
      { id: 'f', top: 0, right: 0, bottom: 30, left: 0 },
    ]);
    expect(plan.moves).toEqual([{ id: 'below', by: { x: 0, y: 30 } }]);
  });

  it('leaves a locked frame of its own size as it is', () => {
    const { doc, geometry } = drawn(
      [node('a', 20, 40, { group: 'f' }), node('below', 0, 260)],
      { a: box(20, 40), below: box(0, 260) },
      [{ id: 'f', x: 0, y: 10, w: 200, h: 200, locked: true }],
      { f: box(0, 10, 200, 200) }
    );
    expect(makeRoomPlan(doc, geometry, [taller('a', box(20, 40), 30)])).toEqual(
      {
        moves: [],
        stretches: [],
      }
    );
  });

  it('leaves the members of a stack to the stack, and moves the stack as one', () => {
    const { doc, geometry } = drawn(
      [node('a', 0, 0), { id: 's1', group: 's' }, { id: 's2', group: 's' }],
      { a: box(0, 0), s1: box(10, 100), s2: box(10, 156) },
      [{ id: 's', x: 0, y: 80, layout: { name: 'stack' } }],
      { s: box(0, 80, 120, 130) }
    );
    const plan = makeRoomPlan(doc, geometry, [taller('a', box(0, 0), 30)]);
    expect(plan.moves).toEqual([{ id: 's', by: { x: 0, y: 30 } }]);
  });

  it('does nothing for a stack member, whose stack moves what follows it', () => {
    const { doc, geometry } = drawn(
      [
        { id: 's1', group: 's' },
        { id: 's2', group: 's' },
      ],
      { s1: box(10, 10), s2: box(10, 66) },
      [{ id: 's', x: 0, y: 0, layout: { name: 'stack' } }],
      { s: box(0, 0, 120, 120) }
    );
    expect(
      makeRoomPlan(doc, geometry, [taller('s1', box(10, 10), 30)]).moves
    ).toEqual([]);
  });

  it('makes room below a stack that grew', () => {
    const { doc, geometry } = drawn(
      [{ id: 's1', group: 's' }, node('below', 0, 160)],
      { s1: box(10, 10), below: box(0, 160) },
      [{ id: 's', x: 0, y: 0, layout: { name: 'stack' } }],
      { s: box(0, 0, 120, 60) }
    );
    const plan = makeRoomPlan(doc, geometry, [
      taller('s', box(0, 0, 120, 60), 40),
    ]);
    expect(plan.moves).toEqual([{ id: 'below', by: { x: 0, y: 40 } }]);
  });

  it('leaves the members of a region whose rule seats them', () => {
    const { doc, geometry } = drawn(
      [node('a', 0, 0), { id: 'topic', group: 'map' }],
      { a: box(0, 0), topic: box(0, 120) },
      [{ id: 'map', x: 50, y: 140, frame: false, layout: { name: 'radial' } }]
    );
    geometry.regions = [
      { id: 'map', ...box(0, 100, 200, 80), origin: { x: 50, y: 140 } },
    ];
    const plan = makeRoomPlan(doc, geometry, [taller('a', box(0, 0), 30)]);
    expect(plan.moves).toEqual([{ id: 'map', by: { x: 0, y: 30 } }]);
  });

  it('moves nothing in a document a layout places', () => {
    const { doc, geometry } = drawn([node('a', 0, 0), node('b', 0, 80)], {
      a: box(0, 0),
      b: box(0, 80),
    });
    const mind: DiagramDoc = { ...doc, kind: 'mindmap' };
    expect(
      makeRoomPlan(mind, geometry, [taller('a', box(0, 0), 30)]).moves
    ).toEqual([]);
  });

  it('takes the larger push where two grown shapes reach one below', () => {
    const { doc, geometry } = drawn(
      [node('a', 0, 0), node('b', 120, 0), node('c', 50, 100, { w: 120 })],
      {
        a: box(0, 0),
        b: box(120, 0),
        c: box(50, 100, 120),
      }
    );
    const plan = makeRoomPlan(doc, geometry, [
      taller('a', box(0, 0), 10),
      taller('b', box(120, 0), 35),
    ]);
    expect(plan.moves).toEqual([{ id: 'c', by: { x: 0, y: 35 } }]);
  });
  /** A mind map region drawn at `region`, round its root's centre, with
   *  `others` placed round it. */
  const mapAmong = (
    region: Rect,
    others: Record<string, Rect>,
    extra: Partial<DiagramNode> = {}
  ) => {
    const { doc, geometry } = drawn(
      [
        { id: 'root', group: 'map' },
        ...Object.entries(others).map(([id, b]) =>
          node(id, b.x, b.y, id === 'lock' ? { locked: true, ...extra } : extra)
        ),
      ],
      { root: box(region.x + 40, region.y + 40), ...others },
      [
        {
          id: 'map',
          x: region.x + 90,
          y: region.y + 60,
          frame: false,
          layout: { name: 'radial' },
        },
      ]
    );
    geometry.regions = [
      { id: 'map', ...region, origin: { x: region.x + 90, y: region.y + 60 } },
    ];
    return { doc, geometry };
  };

  it('pushes away what lies on each side a region grew on, by that side’s growth', () => {
    const region = box(200, 200, 200, 120);
    const { doc, geometry } = mapAmong(region, {
      above: box(250, 100),
      below: box(250, 360),
      right: box(440, 220),
      left: box(60, 220),
    });
    // Grown 30 to the left, 20 to the right, 10 up and 40 down.
    const after = { x: 170, y: 190, w: 250, h: 170 };
    const plan = makeRoomPlan(doc, geometry, [
      { id: 'map', before: region, after },
    ]);
    expect(plan.moves).toEqual([
      { id: 'above', by: { x: 0, y: -10 } },
      { id: 'below', by: { x: 0, y: 40 } },
      { id: 'right', by: { x: 20, y: 0 } },
      { id: 'left', by: { x: -30, y: 0 } },
    ]);
  });

  it('pushes nothing on a side a region did not grow on', () => {
    const region = box(200, 200, 200, 120);
    const { doc, geometry } = mapAmong(region, {
      above: box(250, 100),
      left: box(60, 220),
      right: box(440, 220),
    });
    const after = { ...region, w: 260 };
    const plan = makeRoomPlan(doc, geometry, [
      { id: 'map', before: region, after },
    ]);
    expect(plan.moves).toEqual([{ id: 'right', by: { x: 60, y: 0 } }]);
  });

  it('follows a chain to the side, each keeping its gap, and stops at a locked shape', () => {
    const region = box(0, 0, 200, 140);
    const { doc, geometry } = mapAmong(region, {
      one: box(240, 90),
      two: box(380, 90),
      lock: box(240, 10),
      behind: box(380, 10),
    });
    const after = { ...region, w: 230 };
    const plan = makeRoomPlan(doc, geometry, [
      { id: 'map', before: region, after },
    ]);
    expect(plan.moves).toEqual([
      { id: 'one', by: { x: 30, y: 0 } },
      { id: 'two', by: { x: 30, y: 0 } },
    ]);
  });

  it('only pushes what overlaps the region across', () => {
    const region = box(200, 200, 200, 120);
    const { doc, geometry } = mapAmong(region, {
      corner: box(500, 400),
    });
    const after = { ...region, w: 240 };
    expect(
      makeRoomPlan(doc, geometry, [{ id: 'map', before: region, after }]).moves
    ).toEqual([]);
  });

  it('pushes a region beside a region as one box', () => {
    const { doc, geometry } = drawn(
      [
        { id: 'r1', group: 'a' },
        { id: 'r2', group: 'b' },
        node('free', 700, 20),
      ],
      { r1: box(40, 40), r2: box(440, 40), free: box(700, 20) },
      [
        { id: 'a', x: 90, y: 60, frame: false, layout: { name: 'radial' } },
        { id: 'b', x: 490, y: 60, frame: false, layout: { name: 'radial' } },
      ]
    );
    geometry.regions = [
      { id: 'a', ...box(0, 0, 300, 120), origin: { x: 90, y: 60 } },
      { id: 'b', ...box(400, 0, 200, 120), origin: { x: 490, y: 60 } },
    ];
    const plan = makeRoomPlan(doc, geometry, [
      { id: 'a', before: box(0, 0, 300, 120), after: box(0, 0, 350, 120) },
    ]);
    expect(plan.moves).toEqual([
      { id: 'free', by: { x: 50, y: 0 } },
      { id: 'b', by: { x: 50, y: 0 } },
    ]);
  });

  it('grows a frame of its own size on the side a region in it grew on', () => {
    const { doc, geometry } = drawn(
      [{ id: 'root', group: 'map' }, node('out', 380, 40)],
      { root: box(40, 40), out: box(380, 40) },
      [
        { id: 'f', x: 0, y: 0, w: 340, h: 200 },
        {
          id: 'map',
          group: 'f',
          x: 90,
          y: 60,
          frame: false,
          layout: { name: 'radial' },
        },
      ],
      { f: box(0, 0, 340, 200) }
    );
    geometry.regions = [
      { id: 'map', ...box(20, 20, 280, 120), origin: { x: 90, y: 60 } },
    ];
    const plan = makeRoomPlan(doc, geometry, [
      {
        id: 'map',
        before: box(20, 20, 280, 120),
        after: box(20, 20, 330, 120),
      },
    ]);
    expect(plan.stretches).toEqual([
      { id: 'f', top: 0, right: 50, bottom: 0, left: 0 },
    ]);
    expect(plan.moves).toEqual([{ id: 'out', by: { x: 50, y: 0 } }]);
  });

  it('keeps a node that grew wider to pushing down only', () => {
    const { doc, geometry } = drawn([node('a', 0, 0), node('right', 160, 0)], {
      a: box(0, 0),
      right: box(160, 0),
    });
    expect(
      makeRoomPlan(doc, geometry, [
        { id: 'a', before: box(0, 0), after: box(0, 0, 220, 40) },
      ])
    ).toEqual({ moves: [], stretches: [] });
  });
});
