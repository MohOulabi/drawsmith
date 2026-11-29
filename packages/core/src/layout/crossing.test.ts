import { describe, expect, it } from 'vitest';
import type { EdgePath, Geometry, Rect } from '../geometry/types';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  Point,
} from '../model/types';
import { crossingLines } from './crossing';
import { layoutDoc } from './layout-doc';
import { sizesOf } from './test-regions';

/* A line from outside a region to a member inside it is routed once more
   when every box is final, by the ordinary router: it ends on the member,
   goes round every node, and stays out of a sequence region's body, so it
   never cuts through the messages. */

const MAP_NODES: DiagramNode[] = [
  { id: 'root', label: 'Launch', group: 'map' },
  { id: 'a', label: 'Design', group: 'map' },
  { id: 'b', label: 'Build', group: 'map' },
  { id: 'c', label: 'Docs', group: 'map' },
  { id: 'd', label: 'Ship', group: 'map' },
];
const MAP_LINES: DiagramEdge[] = [
  { id: 't1', from: 'root', to: 'a', toHead: 'none' },
  { id: 't2', from: 'root', to: 'b', toHead: 'none' },
  { id: 't3', from: 'b', to: 'c', toHead: 'none' },
  { id: 't4', from: 'root', to: 'd', toHead: 'none' },
];
const TALK_NODES: DiagramNode[] = [
  { id: 'ann', shape: 'lifeline', label: 'Ann', group: 'talk' },
  { id: 'bob', shape: 'lifeline', label: 'Bob', group: 'talk' },
  { id: 'cat', shape: 'lifeline', label: 'Cat', group: 'talk' },
];
const TALK_LINES: DiagramEdge[] = [
  { id: 'm1', from: 'ann', to: 'bob', variant: 'message', label: 'Ask' },
  { id: 'm2', from: 'bob', to: 'cat', variant: 'message', label: 'Pass' },
  {
    id: 'm3',
    from: 'cat',
    to: 'ann',
    variant: 'message',
    messageType: 'return',
    label: 'Answer',
  },
];
const MAP: DiagramGroup = {
  id: 'map',
  frame: false,
  layout: { name: 'radial' },
  x: 0,
  y: 0,
  w: 1,
  h: 1,
};
const TALK: DiagramGroup = {
  id: 'talk',
  frame: false,
  layout: { name: 'sequence' },
  x: 700,
  y: -100,
  w: 1,
  h: 1,
};

function canvas(
  nodes: DiagramNode[],
  edges: DiagramEdge[],
  groups: DiagramGroup[] = [MAP, TALK]
): DiagramDoc {
  return {
    version: 1,
    nodes: [...MAP_NODES, ...TALK_NODES, ...nodes],
    edges: [...MAP_LINES, ...TALK_LINES, ...edges],
    groups,
  };
}

async function laid(doc: DiagramDoc): Promise<Geometry> {
  const out = await layoutDoc(doc, sizesOf(doc).sizes, { worker: false });
  if (!out.ok) throw new Error(JSON.stringify(out.notes));
  return out.geometry;
}

function box(g: Geometry, id: string): Rect {
  const b =
    g.nodes.find(n => n.id === id) ??
    g.groups.find(n => n.id === id) ??
    g.regions?.find(n => n.id === id);
  if (!b) throw new Error(`no box for ${id}`);
  return b;
}

function path(g: Geometry, id: string): EdgePath {
  const p = g.edges.find(e => e.id === id);
  if (!p) throw new Error(`no path for ${id}`);
  return p;
}

/** Whether `p` lies on or within `slack` of `r`. */
function near(p: Point, r: Rect, slack = 1.5): boolean {
  return (
    p.x >= r.x - slack &&
    p.x <= r.x + r.w + slack &&
    p.y >= r.y - slack &&
    p.y <= r.y + r.h + slack
  );
}

/** Whether the line `e` passes through the inside of `r`, kept `inset`
 *  clear of its border. */
function through(e: EdgePath, r: Rect, inset = 1): boolean {
  const inner = {
    x: r.x + inset,
    y: r.y + inset,
    w: r.w - 2 * inset,
    h: r.h - 2 * inset,
  };
  for (let i = 0; i + 1 < e.points.length; i++) {
    const a = e.points[i] as Point;
    const b = e.points[i + 1] as Point;
    for (let k = 0; k <= 64; k++) {
      const x = a.x + ((b.x - a.x) * k) / 64;
      const y = a.y + ((b.y - a.y) * k) / 64;
      if (
        x > inner.x &&
        x < inner.x + inner.w &&
        y > inner.y &&
        y < inner.y + inner.h
      )
        return true;
    }
  }
  return false;
}

/** A sequence region's body: below its headers, as wide as the region. */
function body(g: Geometry): Rect {
  const r = box(g, 'talk');
  const top = Math.max(
    ...['ann', 'bob', 'cat'].map(id => {
      const b = box(g, id);
      return b.y + b.h;
    })
  );
  return { x: r.x, y: top, w: r.w, h: r.y + r.h - top };
}

/** Every node box the line `id` must go round: all but its own ends. */
function others(g: Geometry, e: DiagramEdge): Rect[] {
  return g.nodes.filter(n => n.id !== e.from && n.id !== e.to);
}

describe('a line that crosses a region edge', () => {
  it('names the lines that cross, and only those', () => {
    const doc = canvas(
      [{ id: 'start', label: 'Start', x: -400, y: 0 }],
      [
        { id: 'x1', from: 'start', to: 'b' },
        { id: 'x2', from: 'start', to: 'talk' },
        { id: 'x3', from: 'c', to: 'bob' },
      ]
    );
    expect(crossingLines(doc).map(e => e.id)).toEqual(['x1', 'x2', 'x3']);
  });

  it('runs from a flowchart node to a mind map topic, round the map', async () => {
    const line: DiagramEdge = { id: 'x', from: 'start', to: 'c' };
    const doc = canvas(
      [
        { id: 'start', label: 'Start', x: -420, y: -20 },
        { id: 'next', label: 'Next', x: -420, y: 120 },
      ],
      [{ id: 'f', from: 'start', to: 'next' }, line]
    );
    const g = await laid(doc);
    const p = path(g, 'x');
    expect(near(p.points[0] as Point, box(g, 'start'))).toBe(true);
    expect(near(p.points.at(-1) as Point, box(g, 'c'))).toBe(true);
    for (const r of others(g, line)) expect(through(p, r)).toBe(false);
  });

  it('honours a named side on the member', async () => {
    const line: DiagramEdge = {
      id: 'x',
      from: 'start',
      to: 'c',
      toPort: 'top',
    };
    const doc = canvas(
      [{ id: 'start', label: 'Start', x: -420, y: -20 }],
      [line]
    );
    const g = await laid(doc);
    const end = path(g, 'x').points.at(-1) as Point;
    const c = box(g, 'c');
    expect(end.y).toBeCloseTo(c.y, 0);
    expect(end.x).toBeGreaterThan(c.x);
    expect(end.x).toBeLessThan(c.x + c.w);
  });

  it('reaches a lifeline header without cutting through the messages', async () => {
    const lines: DiagramEdge[] = [
      { id: 'x1', from: 'above', to: 'bob' },
      { id: 'x2', from: 'below', to: 'cat' },
      { id: 'x3', from: 'left', to: 'ann' },
      { id: 'x4', from: 'below', to: 'ann' },
    ];
    const doc = canvas(
      [
        { id: 'above', label: 'Above', x: 820, y: -320 },
        { id: 'below', label: 'Below', x: 820, y: 520 },
        { id: 'left', label: 'Left', x: 400, y: 260 },
      ],
      lines
    );
    const g = await laid(doc);
    const fence = body(g);
    expect(fence.h).toBeGreaterThan(100);
    for (const e of lines) {
      const p = path(g, e.id);
      expect(near(p.points.at(-1) as Point, box(g, e.to))).toBe(true);
      expect(through(p, fence)).toBe(false);
      for (const r of others(g, e)) expect(through(p, r)).toBe(false);
    }
  });

  it('ends on the region itself when the line names its group', async () => {
    const doc = canvas(
      [{ id: 'start', label: 'Start', x: 400, y: 600 }],
      [{ id: 'x', from: 'start', to: 'talk' }]
    );
    const g = await laid(doc);
    const end = path(g, 'x').points.at(-1) as Point;
    const r = box(g, 'talk');
    expect(near(end, r)).toBe(true);
    // On its border, not inside it.
    const inside =
      end.x > r.x + 2 &&
      end.x < r.x + r.w - 2 &&
      end.y > r.y + 2 &&
      end.y < r.y + r.h - 2;
    expect(inside).toBe(false);
  });

  it('runs between members of two regions', async () => {
    const line: DiagramEdge = { id: 'x', from: 'd', to: 'ann' };
    const doc = canvas([], [line]);
    const g = await laid(doc);
    const p = path(g, 'x');
    expect(near(p.points[0] as Point, box(g, 'd'))).toBe(true);
    expect(near(p.points.at(-1) as Point, box(g, 'ann'))).toBe(true);
    expect(through(p, body(g))).toBe(false);
    for (const r of others(g, line)) expect(through(p, r)).toBe(false);
  });

  it('reaches a topic of a region inside a plain frame', async () => {
    const line: DiagramEdge = { id: 'x', from: 'start', to: 'a' };
    const doc = canvas(
      [{ id: 'start', label: 'Start', x: -500, y: 300 }],
      [line],
      [{ id: 'frame', label: 'Plans' }, { ...MAP, group: 'frame' }, TALK]
    );
    const g = await laid(doc);
    const frame = box(g, 'frame');
    const map = box(g, 'map');
    expect(frame.x).toBeLessThan(map.x);
    expect(frame.y).toBeLessThan(map.y);
    expect(frame.x + frame.w).toBeGreaterThan(map.x + map.w);
    expect(frame.y + frame.h).toBeGreaterThan(map.y + map.h);
    const p = path(g, 'x');
    expect(near(p.points.at(-1) as Point, box(g, 'a'))).toBe(true);
    for (const r of others(g, line)) expect(through(p, r)).toBe(false);
  });

  it('keeps the lines of a canvas without crossing lines as they were', async () => {
    const doc = canvas(
      [
        { id: 'start', label: 'Start', x: -420, y: -20 },
        { id: 'next', label: 'Next', x: -420, y: 120 },
      ],
      [{ id: 'f', from: 'start', to: 'next' }]
    );
    expect(crossingLines(doc)).toEqual([]);
    const g = await laid(doc);
    expect(path(g, 'f').points.length).toBeGreaterThanOrEqual(2);
  });
});
