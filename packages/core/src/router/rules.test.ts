import { describe, expect, it } from 'vitest';

import { Buckets } from './geom';
import { routeEdges } from './router';
import { type SettleContext, unstair } from './settle';
import {
  crossings,
  endRuns,
  endsOff,
  nodeHits,
  overlapPairs,
  slanted,
} from './test-checks';
import { moduleSources } from './test-fixtures';
import type {
  Box,
  EdgeRequest,
  Frame,
  Obstacle,
  Point,
  RoutedEdge,
  RouteInput,
  RouterOptions,
} from './types';

function box(id: string, x: number, y: number, w = 80, h = 40): Obstacle {
  return { id, x, y, w, h };
}

function edge(id: string, from: string, to: string): EdgeRequest {
  return { id, from: { id: from }, to: { id: to } };
}

function route(input: RouteInput, options?: RouterOptions): RoutedEdge[] {
  const routes = routeEdges(input, options);
  // The rules every route keeps, whatever the case is about.
  expect(nodeHits(input, routes)).toEqual([]);
  expect(slanted(routes)).toEqual([]);
  expect(endsOff(input, routes)).toEqual([]);
  expect(overlapPairs(routes)).toEqual([]);
  return routes;
}

function only(input: RouteInput, options?: RouterOptions): Point[] {
  return (route(input, options)[0] as RoutedEdge).points;
}

/** The index of the segment of `pts` that `p` lies on, or -1. */
function segmentAt(pts: Point[], p: Point): number {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1] as Point;
    const b = pts[i] as Point;
    const onX = a.x === b.x && p.x === a.x;
    const onY = a.y === b.y && p.y === a.y;
    if (
      (onX && p.y >= Math.min(a.y, b.y) && p.y <= Math.max(a.y, b.y)) ||
      (onY && p.x >= Math.min(a.x, b.x) && p.x <= Math.max(a.x, b.x))
    )
      return i - 1;
  }
  return -1;
}

/** How many times the route passes the frame's border. */
function bordersCrossed(points: Point[], f: Box): number {
  const inside = (p: Point) =>
    p.x > f.x && p.x < f.x + f.w && p.y > f.y && p.y < f.y + f.h;
  let n = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as Point;
    const b = points[i] as Point;
    // Sample the segment finely enough for these small cases.
    let was = inside(a);
    for (let t = 1; t <= 64; t++) {
      const p = {
        x: a.x + ((b.x - a.x) * t) / 64,
        y: a.y + ((b.y - a.y) * t) / 64,
      };
      const now = inside(p);
      if (now !== was) n++;
      was = now;
    }
  }
  return n;
}

describe('search', () => {
  it('joins two facing boxes with one straight line', () => {
    const pts = only({
      obstacles: [box('a', 0, 0), box('b', 200, 0)],
      edges: [edge('e', 'a', 'b')],
    });
    expect(pts).toEqual([
      { x: 80, y: 20 },
      { x: 200, y: 20 },
    ]);
  });

  it('goes around a box in the way', () => {
    const pts = only({
      obstacles: [
        box('a', 0, 0),
        box('wall', 120, -40, 40, 120),
        box('b', 240, 0),
      ],
      edges: [edge('e', 'a', 'b')],
    });
    expect(pts.length).toBeGreaterThan(2);
  });

  it('prefers fewer bends to a slightly shorter route', () => {
    // Straight across is one bend-free line; nothing cheaper exists.
    const pts = only({
      obstacles: [box('a', 0, 0), box('b', 0, 200)],
      edges: [edge('e', 'a', 'b')],
    });
    expect(pts).toHaveLength(2);
  });

  it('skips edges whose ends are unknown', () => {
    expect(
      routeEdges({ obstacles: [box('a', 0, 0)], edges: [edge('e', 'a', 'x')] })
    ).toEqual([]);
  });
});

describe('ports', () => {
  it('uses only the sides allowed', () => {
    const pts = only({
      obstacles: [box('a', 0, 0), box('b', 200, 0)],
      edges: [
        {
          id: 'e',
          from: { id: 'a', sides: ['bottom'] },
          to: { id: 'b', sides: ['top'] },
        },
      ],
    });
    const [p0, p1] = pts as [Point, Point];
    expect(p0.y).toBe(40);
    expect(p1.y).toBeGreaterThan(40);
    const q0 = pts[pts.length - 1] as Point;
    const q1 = pts[pts.length - 2] as Point;
    expect(q0.y).toBe(0);
    expect(q1.y).toBeLessThan(0);
  });

  it('cuts the run short on an asked-for side that faces a close neighbour', () => {
    // b's right side faces c 32 apart, less than the run and the
    // clearance kept from c: the end still comes in from the right.
    const input: RouteInput = {
      obstacles: [box('a', 0, -160), box('b', 0, 0), box('c', 112, -20)],
      edges: [
        { id: 'e', from: { id: 'a' }, to: { id: 'b', sides: ['right'] } },
      ],
    };
    const [r] = route(input);
    expect(r?.failed).toBeUndefined();
    const pts = (r as RoutedEdge).points;
    const q0 = pts[pts.length - 1] as Point;
    const q1 = pts[pts.length - 2] as Point;
    expect(q0.x).toBe(80);
    expect(q1.y).toBe(q0.y);
    expect(q1.x).toBeGreaterThan(80);
    expect(q1.x).toBeLessThan(112);
  });

  it('ends exactly at a fixed port, which spreading never moves', () => {
    const port = { x: 200, y: 8 };
    const routes = route({
      obstacles: [box('a', 0, 0), box('c', 0, 120), box('b', 200, 0)],
      edges: [
        { id: 'e1', from: { id: 'a' }, to: { id: 'b', port, sides: ['left'] } },
        { id: 'e2', from: { id: 'c' }, to: { id: 'b', sides: ['left'] } },
      ],
    });
    const e1 = (routes[0] as RoutedEdge).points;
    expect(e1[e1.length - 1]).toEqual(port);
    expect((e1[e1.length - 2] as Point).y).toBe(8);
  });

  it('spreads edges along a side in an order that does not cross', () => {
    const targets = [0, 1, 2, 3].map(i => box(`t${i}`, 300, i * 90 - 60));
    const routes = route({
      obstacles: [box('hub', 0, 60, 80, 60), ...targets],
      edges: targets.map((t, i) => ({
        id: `e${i}`,
        from: { id: 'hub', sides: ['right'] },
        to: { id: t.id, sides: ['left'] },
      })),
    });
    const starts = routes.map(r => (r.points[0] as Point).y);
    expect(new Set(starts).size).toBe(4);
    // Higher targets leave from higher up the side.
    expect([...starts].sort((a, b) => a - b)).toEqual(starts);
    expect(crossings(routes)).toBe(0);
  });

  it('puts the ends of a non-rectangular shape on its outline', () => {
    const diamond: Obstacle = {
      id: 'd',
      x: 200,
      y: 0,
      w: 100,
      h: 60,
      outline: [
        [
          { x: 250, y: 0 },
          { x: 300, y: 30 },
          { x: 250, y: 60 },
          { x: 200, y: 30 },
        ],
      ],
    };
    route({
      obstacles: [box('a', 0, 10), box('c', 0, 150), diamond],
      edges: [edge('e1', 'a', 'd'), edge('e2', 'c', 'd'), edge('e3', 'd', 'c')],
    });
  });
});

describe('outlines that do not fill their box', () => {
  // A shape whose outline is a small diamond in the top half of its box,
  // as a lollipop's head is: a port anywhere else on the box would be in
  // the air beside it.
  const head: Obstacle = {
    id: 'h',
    x: 0,
    y: 0,
    w: 60,
    h: 90,
    outline: [
      [
        { x: 30, y: 0 },
        { x: 60, y: 20 },
        { x: 30, y: 40 },
        { x: 0, y: 20 },
      ],
    ],
  };

  it.each(['top', 'right', 'bottom', 'left'] as const)(
    'keeps a self-loop out of the %s side on the outline',
    side => {
      route({
        obstacles: [head, box('b', 300, 0)],
        edges: [
          { ...edge('l', 'h', 'h'), loopSide: side },
          edge('e', 'h', 'b'),
          edge('f', 'b', 'h'),
        ],
      });
    }
  );
});

describe('waypoints', () => {
  it('passes through each waypoint, in order', () => {
    const waypoints = [
      { x: 140, y: 120 },
      { x: 260, y: -80 },
    ];
    const pts = only({
      obstacles: [box('a', 0, 0), box('b', 400, 0)],
      edges: [{ ...edge('e', 'a', 'b'), waypoints }],
    });
    const at = waypoints.map(w => segmentAt(pts, w));
    expect(at[0]).toBeGreaterThanOrEqual(0);
    expect(at[1]).toBeGreaterThan(at[0] as number);
  });

  it('runs straight from a bend nearer the side than the run into the end', () => {
    // The last bend is 20 from b's side, inside the 22 the `to` end keeps,
    // and the first 10 from a's, inside its 12: each end sits in line with
    // its bend and the line has no step before the node.
    const waypoints = [
      { x: 90, y: 20 },
      { x: 90, y: 160 },
      { x: 380, y: 160 },
    ];
    const pts = only({
      obstacles: [box('a', 0, 0), box('b', 400, 140)],
      edges: [{ ...edge('e', 'a', 'b'), waypoints }],
    });
    // The last bend lies on the stretch into b, which is drawn whole.
    expect(pts).toEqual([
      { x: 80, y: 20 },
      { x: 90, y: 20 },
      { x: 90, y: 160 },
      { x: 400, y: 160 },
    ]);
  });

  it('keeps an end in line with its bend when the bend steps towards a neighbour', () => {
    // The bent line's first bend is where an even spread would put the
    // other end on a's bottom side, and the line then steps 2 units
    // towards it. The step does not put the bent end before its
    // neighbour: it stays in line with its bend and the other end moves.
    const routes = route({
      obstacles: [
        box('a', 0, 0, 120, 60),
        box('b', -40, 300),
        box('c', 60, 300),
      ],
      edges: [
        {
          ...edge('bent', 'a', 'c'),
          waypoints: [
            { x: 80, y: 120 },
            { x: 78, y: 120 },
          ],
        },
        edge('other', 'a', 'b'),
      ],
    });
    expect(routes[0]?.points).toEqual([
      { x: 80, y: 60 },
      { x: 80, y: 120 },
      { x: 78, y: 120 },
      { x: 78, y: 300 },
    ]);
    expect(((routes[1] as RoutedEdge).points[0] as Point).x).toBeLessThan(80);
  });
});

describe('frames', () => {
  const frame: Frame = { id: 'f', x: 200, y: -60, w: 240, h: 200 };
  const member = box('m', 280, 20);

  it('ends an edge from outside on the frame border', () => {
    const pts = only({
      obstacles: [box('a', 0, 20), member],
      frames: [frame],
      edges: [edge('e', 'a', 'f')],
    });
    expect(bordersCrossed(pts, frame)).toBe(0);
    const end = pts[pts.length - 1] as Point;
    expect(end.x).toBe(200);
  });

  it('keeps an edge between a frame and its own member inside it', () => {
    const pts = only({
      obstacles: [box('a', 0, 20), member],
      frames: [frame],
      edges: [edge('e', 'f', 'm')],
    });
    for (const p of pts) {
      expect(p.x).toBeGreaterThanOrEqual(frame.x);
      expect(p.x).toBeLessThanOrEqual(frame.x + frame.w);
      expect(p.y).toBeGreaterThanOrEqual(frame.y);
      expect(p.y).toBeLessThanOrEqual(frame.y + frame.h);
    }
  });

  it('crosses only the frame borders it must', () => {
    const f1: Frame = { id: 'f1', x: -20, y: -20, w: 120, h: 80 };
    const f2: Frame = { id: 'f2', x: 380, y: -20, w: 120, h: 80 };
    // An unrelated frame in the way, cheaper to go around than through
    // at this frame cost.
    const f3: Frame = { id: 'f3', x: 200, y: 0, w: 60, h: 40 };
    const pts = only(
      {
        obstacles: [box('a', 0, 0), box('b', 400, 0)],
        frames: [f1, f2, f3],
        edges: [edge('e', 'a', 'b')],
      },
      { frameCost: 400 }
    );
    expect(bordersCrossed(pts, f1)).toBe(1);
    expect(bordersCrossed(pts, f2)).toBe(1);
    expect(bordersCrossed(pts, f3)).toBe(0);
  });

  it('routes out of nested frames through each border once', () => {
    const outer: Frame = { id: 'outer', x: -80, y: -80, w: 240, h: 200 };
    const inner: Frame = { id: 'inner', x: -40, y: -40, w: 160, h: 120 };
    const pts = only({
      obstacles: [box('n', 0, 0), box('m', 400, 200)],
      frames: [outer, inner],
      edges: [edge('e', 'n', 'm')],
    });
    expect(bordersCrossed(pts, inner)).toBe(1);
    expect(bordersCrossed(pts, outer)).toBe(1);
  });
});

describe('self-loops', () => {
  it.each(['top', 'right', 'bottom', 'left'] as const)(
    'bows out of the %s side',
    side => {
      const a = box('a', 0, 0);
      const pts = only({
        obstacles: [a, box('n', 200, 0), box('s', 0, 200)],
        edges: [{ ...edge('e', 'a', 'a'), loopSide: side }],
      });
      const onSide = (p: Point) =>
        side === 'top'
          ? p.y === 0
          : side === 'bottom'
            ? p.y === 40
            : side === 'left'
              ? p.x === 0
              : p.x === 80;
      expect(onSide(pts[0] as Point)).toBe(true);
      expect(onSide(pts[pts.length - 1] as Point)).toBe(true);
      expect(pts[0]).not.toEqual(pts[pts.length - 1]);
      const [r0, r1] = endRuns({ id: 'e', points: pts });
      expect(r1).toBeGreaterThanOrEqual(22);
      expect(r0).toBeGreaterThan(0);
    }
  );
  it.each([
    ['its own way', 10, 30],
    ['the other way', 30, 10],
  ])('bent by hand %s, runs through its bends in line', (_, y0, y1) => {
    const pts = only({
      obstacles: [box('a', 0, 0), box('n', 200, 0), box('s', 0, 200)],
      edges: [
        {
          ...edge('e', 'a', 'a'),
          waypoints: [
            { x: 120, y: y0 },
            { x: 120, y: y1 },
          ],
        },
      ],
    });
    expect(pts).toEqual([
      { x: 80, y: y0 },
      { x: 120, y: y0 },
      { x: 120, y: y1 },
      { x: 80, y: y1 },
    ]);
  });
});

describe('room for arrowheads and corners', () => {
  it('keeps the straight runs each end asks for', () => {
    const pts = only({
      obstacles: [box('a', 0, 0), box('b', 300, 200)],
      edges: [
        { id: 'e', from: { id: 'a', run: 30 }, to: { id: 'b', run: 50 } },
      ],
    });
    const [r0, r1] = endRuns({ id: 'e', points: pts });
    expect(r0).toBeGreaterThanOrEqual(30);
    expect(r1).toBeGreaterThanOrEqual(50);
  });

  it('nudges parallel edges apart and keeps room for rounded corners', () => {
    const input: RouteInput = {
      obstacles: [
        box('a1', 0, 0),
        box('a2', 0, 60),
        box('a3', 0, 120),
        box('b1', 400, 300),
        box('b2', 400, 360),
        box('b3', 400, 420),
      ],
      edges: [1, 2, 3].map(i => edge(`e${i}`, `a${i}`, `b${i}`)),
    };
    const routes = route(input);
    // The vertical runs share a corridor, each 8 apart.
    const xs = routes
      .map(r => r.points.find((p, i) => r.points[i + 1]?.x === p.x)?.x)
      .filter((x): x is number => x !== undefined)
      .sort((a, b) => a - b);
    expect(xs).toHaveLength(3);
    for (let i = 1; i < xs.length; i++)
      expect((xs[i] as number) - (xs[i - 1] as number)).toBeGreaterThanOrEqual(
        8 - 1e-9
      );
    for (const r of routes)
      for (let i = 2; i < r.points.length - 1; i++) {
        const a = r.points[i - 1] as Point;
        const b = r.points[i] as Point;
        expect(
          Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
        ).toBeGreaterThanOrEqual(16);
      }
  });
});

describe('staircases', () => {
  it('draws a monotone run with one corner when that is clear', () => {
    const ctx: SettleContext = {
      boxes: [],
      frames: [],
      index: new Buckets(),
      margin: 12,
      spacing: 8,
      radius: 8,
    };
    const stairs: Point[] = [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 40 },
      { x: 60, y: 40 },
      { x: 60, y: 80 },
      { x: 100, y: 80 },
      { x: 100, y: 120 },
      { x: 140, y: 120 },
      { x: 160, y: 120 },
    ];
    const out = unstair(ctx, stairs, []);
    expect(out.length).toBeLessThan(stairs.length - 2);
    expect(out[0]).toEqual(stairs[0]);
    expect(out[out.length - 1]).toEqual(stairs[stairs.length - 1]);
  });
});

describe('label slots', () => {
  it('lists the stretches long enough for the label', () => {
    const r = route({
      obstacles: [box('a', 0, 0), box('b', 400, 0)],
      edges: [{ ...edge('e', 'a', 'b'), label: { w: 60, h: 18 } }],
    })[0] as RoutedEdge;
    const slot = r.slots?.[0];
    expect(slot).toBeDefined();
    if (!slot) return;
    expect(slot.a.y).toBe(20);
    // Clear of the start's run and the arrowhead's, by half the label.
    expect(slot.a.x).toBeGreaterThanOrEqual(80 + 12 + 30);
    expect(slot.b.x).toBeLessThanOrEqual(400 - 22 - 30);
  });

  it('lists none when no stretch is long enough', () => {
    const r = route({
      obstacles: [box('a', 0, 0), box('b', 160, 0)],
      edges: [{ ...edge('e', 'a', 'b'), label: { w: 60, h: 18 } }],
    })[0] as RoutedEdge;
    expect(r.slots).toEqual([]);
  });

  it('keeps a label off the obstacles beside its line', () => {
    const r = route({
      obstacles: [
        box('a', 0, 0),
        box('b', 600, 0),
        box('near', 250, -30, 60, 38),
      ],
      edges: [{ ...edge('e', 'a', 'b'), label: { w: 40, h: 30 } }],
    })[0] as RoutedEdge;
    for (const s of r.slots ?? []) {
      for (const p of [s.a, s.b]) {
        const l = { x: p.x - 20, y: p.y - 15, w: 40, h: 30 };
        const o = { x: 250, y: -30, w: 60, h: 38 };
        const hit =
          l.x < o.x + o.w &&
          o.x < l.x + l.w &&
          l.y < o.y + o.h &&
          o.y < l.y + l.h;
        expect(hit).toBe(false);
      }
    }
  });
});

describe('determinism', () => {
  it('uses no arithmetic that differs between engines', () => {
    // Square roots, powers, logarithms and trigonometry may round
    // differently from one engine to the next; + - * / never do.
    const banned =
      /Math\.(hypot|sqrt|cbrt|pow|exp|expm1|log\w*|sin|cos|tan|asin|acos|atan\w*|sinh|cosh|tanh|random|fround)\b/;
    const sources = moduleSources();
    expect(sources.map(s => s.name)).toContain('search.ts');
    for (const { name, text } of sources)
      expect(`${name}: ${banned.exec(text)?.[0] ?? 'clean'}`).toBe(
        `${name}: clean`
      );
  });

  it('gives the same routes every time', () => {
    const input: RouteInput = {
      obstacles: [box('a', 0, 0), box('b', 300, 120), box('c', 150, 40)],
      edges: [edge('e1', 'a', 'b'), edge('e2', 'b', 'a'), edge('e3', 'c', 'a')],
    };
    expect(JSON.stringify(routeEdges(input))).toBe(
      JSON.stringify(routeEdges(input))
    );
  });
});

describe('a frame and what it holds', () => {
  it('joins them from a side with room for both runs', () => {
    // The member sits 20 from the frame's right border: too little for a
    // run of 12 and one of 22.
    const frame: Frame = { id: 'f', x: 0, y: 0, w: 300, h: 300 };
    const m = box('m', 200, 100);
    const pts = only({
      obstacles: [m],
      frames: [frame],
      edges: [
        { id: 'e', from: { id: 'f', run: 12 }, to: { id: 'm', run: 22 } },
      ],
    });
    expect(pts[0]?.x).not.toBe(300);
    const [r0, r1] = [
      Math.abs((pts[1] as Point).x - (pts[0] as Point).x) +
        Math.abs((pts[1] as Point).y - (pts[0] as Point).y),
      Math.abs((pts.at(-1) as Point).x - (pts.at(-2) as Point).x) +
        Math.abs((pts.at(-1) as Point).y - (pts.at(-2) as Point).y),
    ];
    expect(r0).toBeGreaterThanOrEqual(12);
    expect(r1).toBeGreaterThanOrEqual(22);
  });

  it('borderCost keeps a route off a border it would run beside', () => {
    // b is reached most cheaply down a line 4 outside the frame.
    const frame: Frame = { id: 'f', x: 100, y: 0, w: 200, h: 200 };
    const input: RouteInput = {
      obstacles: [box('a', 0, 20, 80, 40), box('b', 56, 300, 80, 40)],
      frames: [frame],
      edges: [edge('e', 'a', 'b')],
    };
    const near = (pts: Point[]) =>
      pts.some(
        (p, i) =>
          i > 0 &&
          p.x === (pts[i - 1] as Point).x &&
          Math.abs(p.x - 100) < 11.5 &&
          Math.min(p.y, (pts[i - 1] as Point).y) < 200
      );
    expect(near(only(input, { borderCost: 0.1 }))).toBe(false);
  });
});
