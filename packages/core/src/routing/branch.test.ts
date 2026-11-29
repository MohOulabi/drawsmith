import { describe, expect, it } from 'vitest';
import type { Geometry, Rect } from '../geometry/types';
import type { DiagramDoc, Point } from '../model/types';
import { prepareRender } from '../render/render';

/* A mind map's branches reach every topic, wherever it stands round the
   root: in a ring of topics placed by hand, and laid out afresh, written
   left to right and right to left. */

const ROOT = { w: 90, h: 90 };
const TOPIC = { w: 138, h: 56 };

function ring(
  radius: number,
  count: number,
  label: string,
  idea: string,
  direction?: 'RL'
): DiagramDoc {
  const topics = Array.from({ length: count }, (_, k) => {
    const a = (2 * Math.PI * k) / count;
    return {
      id: `topic${k}`,
      label,
      x: Math.round(radius * Math.cos(a) - TOPIC.w / 2),
      y: Math.round(radius * Math.sin(a) - TOPIC.h / 2),
    };
  });
  return {
    version: 1,
    kind: 'mindmap',
    ...(direction ? { direction } : {}),
    nodes: [
      {
        id: 'root',
        label: idea,
        shape: 'circle',
        x: -ROOT.w / 2,
        y: -ROOT.h / 2,
        w: ROOT.w,
        h: ROOT.h,
      },
      ...topics,
    ],
    edges: topics.map((t, n) => ({
      id: `link:${n}`,
      from: 'root',
      to: t.id,
      toHead: 'none',
    })),
  };
}

function unplaced(doc: DiagramDoc): DiagramDoc {
  return {
    ...doc,
    nodes: doc.nodes.map(({ x: _x, y: _y, w: _w, h: _h, ...n }) => n),
  };
}

async function geometryOf(doc: DiagramDoc): Promise<Geometry> {
  const r = await prepareRender(doc);
  if (r.status !== 'ok') throw new Error(`not drawn: ${r.status}`);
  return r.geometry;
}

function inside(r: Rect, p: Point, by: number): boolean {
  return (
    p.x > r.x + by &&
    p.x < r.x + r.w - by &&
    p.y > r.y + by &&
    p.y < r.y + r.h - by
  );
}

function onEdge(r: Rect, p: Point, slack: number): boolean {
  const near =
    p.x >= r.x - slack &&
    p.x <= r.x + r.w + slack &&
    p.y >= r.y - slack &&
    p.y <= r.y + r.h + slack;
  return near && !inside(r, p, slack);
}

/** What is wrong with each branch: an end off its box, a point inside
 *  either box, a turn of a right angle or more, or a detour. */
function faults(g: Geometry): string[] {
  const box = new Map(g.nodes.map(n => [n.id, n]));
  const root = box.get('root') as Rect;
  const out: string[] = [];
  for (const e of g.edges) {
    const child = box.get(`topic${e.id.slice('link:'.length)}`) as Rect;
    const p = e.points;
    const a = p[0] as Point;
    const b = p[p.length - 1] as Point;
    /* The root is drawn as an ellipse in its box: 1 on its outline. */
    const round = (q: Point) =>
      ((q.x - root.x - root.w / 2) / (root.w / 2)) ** 2 +
      ((q.y - root.y - root.h / 2) / (root.h / 2)) ** 2;
    if (Math.abs(round(a) - 1) > 0.04) out.push(`${e.id} leaves off the root`);
    if (!onEdge(child, b, 1.5)) out.push(`${e.id} ends off its topic`);
    for (const q of p.slice(1, -1))
      if (round(q) < 0.97 || inside(child, q, 1))
        out.push(`${e.id} runs through a box`);
    for (let i = 1; i < p.length - 1; i++) {
      const u = p[i] as Point;
      const v = p[i - 1] as Point;
      const w = p[i + 1] as Point;
      const dot = (u.x - v.x) * (w.x - u.x) + (u.y - v.y) * (w.y - u.y);
      if (!(dot > 0)) out.push(`${e.id} turns back at ${i}`);
    }
    let length = 0;
    for (let i = 1; i < p.length; i++) {
      const u = p[i] as Point;
      const v = p[i - 1] as Point;
      length += Math.sqrt((u.x - v.x) ** 2 + (u.y - v.y) ** 2);
    }
    const chord = Math.sqrt((b.x - a.x) ** 2 + (b.y - a.y) ** 2);
    if (chord < 4) out.push(`${e.id} is a stub`);
    if (length > chord * 1.6 + 8) out.push(`${e.id} takes a detour`);
  }
  return out;
}

const WORDS = [
  { name: 'left to right', label: 'Topic', idea: 'Main idea' },
  {
    name: 'right to left',
    label: 'موضوع',
    idea: 'الفكرة الرئيسية',
    direction: 'RL' as const,
  },
];

describe('mind map branches round the root', () => {
  for (const w of WORDS)
    for (const radius of [130, 170, 240])
      it(`reach a ring of sixteen topics ${radius} out, placed, ${w.name}`, async () => {
        const g = await geometryOf(
          ring(radius, 16, w.label, w.idea, w.direction)
        );
        expect(g.edges).toHaveLength(16);
        expect(faults(g)).toEqual([]);
      });

  for (const w of WORDS)
    for (const count of [4, 6, 8, 12])
      it(`reach ${count} topics laid out round the root, ${w.name}, and again from their places`, async () => {
        const fresh = await geometryOf(
          unplaced(ring(200, count, w.label, w.idea, w.direction))
        );
        expect(faults(fresh)).toEqual([]);
        const doc = ring(200, count, w.label, w.idea, w.direction);
        const at = new Map(fresh.nodes.map(n => [n.id, n]));
        const placed: DiagramDoc = {
          ...doc,
          nodes: doc.nodes.map(n => {
            const b = at.get(n.id) as Rect;
            return { ...n, x: b.x, y: b.y, w: b.w, h: b.h };
          }),
        };
        const again = await geometryOf(placed);
        expect(faults(again)).toEqual([]);
        // Drawn from its places, a map's branches are the ones it was
        // laid out with, but for rounding.
        for (const [i, e] of again.edges.entries()) {
          const f = fresh.edges[i];
          expect(e.points).toHaveLength(f?.points.length ?? -1);
          for (const [k, p] of e.points.entries()) {
            const q = f?.points[k] as Point;
            expect(Math.abs(p.x - q.x) + Math.abs(p.y - q.y)).toBeLessThan(
              0.05
            );
          }
        }
      });
});
