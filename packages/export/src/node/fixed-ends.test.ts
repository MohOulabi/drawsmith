import type { DiagramDoc, Point } from '@drawsmith/core';
import { shapeRegistry } from '@drawsmith/core';
import { prepareRender, renderDiagram } from '@drawsmith/core/render';
import { fixedEnd } from '@drawsmith/core/routing/edit';
import { describe, expect, it } from 'vitest';
import { preparePng } from '../png/prepare';
import { renderDiagramPng } from './index';
import { decodePng } from './test-png';

/* A fixed end is drawn where every drawer puts it, in the PNG entry too:
   the flat SVG resvg draws ends each line at the point the one rule gives,
   and the picture has the line's colour just outside it. */

const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0, style: { radius: 0 } },
    { id: 'b', label: 'B', shape: 'circle', x: 260, y: 220, w: 90, h: 90 },
    { id: 'c', label: 'C', shape: 'diamond', x: -60, y: 260, w: 140, h: 70 },
  ],
  edges: [
    {
      id: 'ab',
      from: 'a',
      to: 'b',
      fromPort: 'right',
      fromAt: 0.25,
      toPort: 'top',
      toAt: 0.05,
      toHead: 'none',
    },
    {
      id: 'ac',
      from: 'a',
      to: 'c',
      fromPort: 'bottom',
      fromAt: 0.2,
      toPort: 'top',
      toAt: 0.3,
      toHead: 'none',
    },
  ],
};

const OUT: Record<string, Point> = {
  top: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
};

function ends(svg: string): Map<string, [Point, Point]> {
  const out = new Map<string, [Point, Point]>();
  const re =
    /<g[^>]*data-drawsmith-kind="edge"[^>]*data-drawsmith-id="([^"]+)"[^>]*>\s*<path[^>]* d="([^"]+)"/g;
  for (const m of svg.matchAll(re)) {
    const pairs = [...(m[2] as string).matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map(
      q => ({ x: Number(q[1]), y: Number(q[2]) })
    );
    out.set(m[1] as string, [
      pairs[0] as Point,
      pairs[pairs.length - 1] as Point,
    ]);
  }
  return out;
}

describe('a fixed end in the PNG entry', () => {
  it('is drawn at its point', async () => {
    const laid = await prepareRender(DOC);
    if (laid.status !== 'ok') throw new Error(laid.status);
    const shapes = shapeRegistry();
    const want = new Map<string, { at: Point; side: string }[]>();
    for (const e of DOC.edges) {
      const list = (['from', 'to'] as const).map(end => {
        const id = end === 'from' ? e.from : e.to;
        const box = laid.geometry.nodes.find(n => n.id === id);
        const p =
          box &&
          fixedEnd(
            shapes,
            DOC.nodes.find(n => n.id === id),
            box,
            end === 'from' ? e.fromPort : e.toPort,
            end === 'from' ? e.fromAt : e.toAt
          );
        if (!p) throw new Error(`no point for ${id}`);
        return {
          at: {
            x: Math.round(p.x * 100) / 100,
            y: Math.round(p.y * 100) / 100,
          },
          side: p.side,
        };
      });
      want.set(e.id, list);
    }
    const drawn = await renderDiagram(DOC, { colors: 'light' });
    if (drawn.status !== 'ok') throw new Error(drawn.status);
    const flat = preparePng(drawn.svg).svg;
    const got = ends(flat);
    for (const [id, list] of want)
      expect(got.get(id), id).toEqual(list.map(l => l.at));

    // The picture: just outside each end, along the way the line leaves,
    // the pixels are the line's, darker than the ground beside it.
    const png = await renderDiagramPng(DOC, { scale: 2 });
    if (png.status !== 'ok') throw new Error(png.status);
    const image = decodePng(png.png);
    const view = /viewBox="(-?[\d.]+) (-?[\d.]+)/.exec(flat);
    const ox = Number(view?.[1] ?? 0);
    const oy = Number(view?.[2] ?? 0);
    const shade = (p: Point): number => {
      const x = Math.round((p.x - ox) * 2);
      const y = Math.round((p.y - oy) * 2);
      const i = (y * image.width + x) * 4;
      return (
        (image.data[i] as number) +
        (image.data[i + 1] as number) +
        (image.data[i + 2] as number)
      );
    };
    for (const list of want.values())
      for (const { at, side } of list) {
        const d = OUT[side] as Point;
        const on = { x: at.x + d.x * 4, y: at.y + d.y * 4 };
        const off = { x: on.x + d.y * 8, y: on.y + d.x * 8 };
        expect(shade(on)).toBeLessThan(shade(off) - 60);
      }
  });
});
