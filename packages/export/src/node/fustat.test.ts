import { prepareRender } from '@drawsmith/core/render';
import { describe, expect, it } from 'vitest';
import { flattenSvg } from '../flatten/flatten';
import { renderDiagramPng } from '.';
import { fustatSet } from './test-fustat';
import { decodePng, type Image } from './test-png';

// Building Fustat's tables and instances, then drawing twice.
const SLOW = 120_000;

const DOC = {
  version: 1 as const,
  direction: 'LR' as const,
  nodes: [
    { id: 'f', label: 'Payment service', style: { font: 'Fustat' } },
    { id: 'd', label: 'Payment service' },
  ],
  edges: [],
};

/** The pixels of a box of an image, as one string to compare. */
function crop(
  image: Image,
  box: { x: number; y: number; w: number; h: number }
): string {
  const rows: string[] = [];
  for (let y = Math.floor(box.y); y < Math.ceil(box.y + box.h); y++)
    rows.push(
      Buffer.from(
        image.data.subarray(
          (y * image.width + Math.floor(box.x)) * 4,
          (y * image.width + Math.ceil(box.x + box.w)) * 4
        )
      ).toString('hex')
    );
  return rows.join('\n');
}

describe('a font set in a PNG from the server', () => {
  it(
    "draws a block in the set's family from its file, and the rest as before",
    async () => {
      const withFiles = await fustatSet('latin');
      const without = await fustatSet('none');
      const drawn = await renderDiagramPng(DOC, { fontSet: withFiles });
      const bare = await renderDiagramPng(DOC, { fontSet: without });
      if (drawn.status !== 'ok' || bare.status !== 'ok')
        throw new Error('not drawn');
      // the same layout, measured from the same tables
      expect([drawn.width, drawn.height]).toEqual([bare.width, bare.height]);
      const prepared = await prepareRender(DOC, { fontSet: withFiles });
      if (prepared.status !== 'ok') throw new Error(prepared.status);
      const vb = prepared.scene.viewBox;
      const box = (id: string) => {
        const b = prepared.geometry.nodes.find(n => n.id === id);
        if (!b) throw new Error(id);
        return { x: b.x - vb.x, y: b.y - vb.y, w: b.w, h: b.h };
      };
      const a = decodePng(drawn.png);
      const b = decodePng(bare.png);
      // Fustat's outlines where its file is given, the bundled face where not
      expect(crop(a, box('f'))).not.toBe(crop(b, box('f')));
      expect(crop(a, box('d'))).toBe(crop(b, box('d')));
      const svg = await import('@drawsmith/core/render').then(r =>
        r.renderDiagram(DOC, { fontSet: withFiles, colors: 'light' })
      );
      if (svg.status !== 'ok') throw new Error(svg.status);
      expect(
        flattenSvg(svg.svg, { families: { available: ['Fustat'] } })
      ).toContain("font-family=\"Fustat, 'Inter Arabic', 'Noto Emoji'\"");
    },
    SLOW
  );
});
