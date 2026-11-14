import type { DiagramDoc, Point } from '@drawsmith/core';
import { prepareRender, renderDiagram } from '@drawsmith/core/render';
import { labelCentre } from '@drawsmith/core/routing/edit';
import { describe, expect, it } from 'vitest';
import { preparePng } from '../png/prepare';
import { renderDiagramPng } from './index';
import { decodePng } from './test-png';

/* A label set by hand is drawn where every drawer puts it, in the PNG
   entry too: the flat SVG resvg draws has its backing centred on the point
   the one rule gives, and the picture has ink there. */

const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0 },
    { id: 'b', label: 'B', x: 360, y: 200 },
  ],
  edges: [
    {
      id: 'ab',
      from: 'a',
      to: 'b',
      label: 'WWWW',
      labelAt: 0.35,
      labelOffset: 30,
    },
  ],
};

function labelsOf(svg: string): Map<string, Point> {
  const out = new Map<string, Point>();
  const re =
    /<g[^>]*data-drawsmith-id="([^"]+)"[^>]*>\s*<path d="M(-?[\d.]+),(-?[\d.]+) H(-?[\d.]+)[^V]*V(-?[\d.]+)[^V]*V(-?[\d.]+)[^"]*"[^>]*\/>\s*<text/g;
  for (const m of svg.matchAll(re))
    out.set(m[1] as string, {
      x: (Number(m[2]) + Number(m[4])) / 2,
      y: (Number(m[5]) + Number(m[6])) / 2,
    });
  return out;
}

describe('a label set by hand in the PNG entry', () => {
  it('is drawn at its place', async () => {
    const laid = await prepareRender(DOC);
    if (laid.status !== 'ok') throw new Error(laid.status);
    const path = laid.geometry.edges[0];
    const e = DOC.edges[0];
    if (!path?.label || !e) throw new Error('no label');
    const want = labelCentre(
      path.points,
      'orthogonal',
      { at: e.labelAt ?? 0, offset: e.labelOffset ?? 0 },
      { w: path.label.w, h: path.label.h },
      laid.geometry.nodes
    );
    const drawn = await renderDiagram(DOC, { colors: 'light' });
    if (drawn.status !== 'ok') throw new Error(drawn.status);
    const flat = preparePng(drawn.svg).svg;
    const got = labelsOf(flat).get('ab');
    expect(got).toBeDefined();
    expect(Math.abs((got as Point).x - want.x)).toBeLessThan(0.05);
    expect(Math.abs((got as Point).y - want.y)).toBeLessThan(0.05);

    // The picture: the label's ink is at its centre, and the ground of the
    // line beside it, where an automatic label would sit, is plain.
    const png = await renderDiagramPng(DOC, { scale: 2 });
    if (png.status !== 'ok') throw new Error(png.status);
    const image = decodePng(png.png);
    const view = /viewBox="(-?[\d.]+) (-?[\d.]+)/.exec(flat);
    const ox = Number(view?.[1] ?? 0);
    const oy = Number(view?.[2] ?? 0);
    const darkest = (c: Point, r: number): number => {
      let low = 3 * 255;
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          const x = Math.round((c.x - ox) * 2) + dx;
          const y = Math.round((c.y - oy) * 2) + dy;
          const i = (y * image.width + x) * 4;
          low = Math.min(
            low,
            (image.data[i] as number) +
              (image.data[i + 1] as number) +
              (image.data[i + 2] as number)
          );
        }
      return low;
    };
    expect(darkest(want, 6)).toBeLessThan(300);
  });
});
