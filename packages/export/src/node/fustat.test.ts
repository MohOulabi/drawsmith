import { createFontSet } from '@drawsmith/core/font-set';
import { prepareRender } from '@drawsmith/core/render';
import { describe, expect, it } from 'vitest';
import { flattenSvg } from '../flatten/flatten';
import { renderDiagramPng } from '.';
import {
  FUSTAT_FAMILY,
  fustatFace,
  fustatInstance,
  fustatSet,
} from './test-fustat';
import { decodePng, type Image } from './test-png';

// Building Fustat's tables and instances, then drawing twice.
const SLOW = 120_000;

const DOC = {
  version: 1 as const,
  direction: 'LR' as const,
  nodes: [
    { id: 'f', label: 'Payment service', style: { font: FUSTAT_FAMILY } },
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
      // Fustat is the bundled family too, so a file of its own regular
      // would draw the very pixels the bundled face draws. The set's
      // regular is given its bold instance as its file instead, which only
      // that file can draw: the layout, measured from the tables, is the
      // same either way.
      const regular = fustatFace(400);
      const withFiles = createFontSet({
        faces: [
          {
            face: {
              ...regular,
              tables: regular.tables.slice(0, 1),
              unicodeRange: regular.unicodeRange?.slice(0, 1) ?? [],
            },
            file: [await fustatInstance('latin', 700)],
          },
        ],
      });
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
      // the set's file where its family is named, the bundled face where not
      expect(crop(a, box('f'))).not.toBe(crop(b, box('f')));
      expect(crop(a, box('d'))).toBe(crop(b, box('d')));
      const svg = await import('@drawsmith/core/render').then(r =>
        r.renderDiagram(DOC, { fontSet: withFiles, colors: 'light' })
      );
      if (svg.status !== 'ok') throw new Error(svg.status);
      expect(
        flattenSvg(svg.svg, { families: { available: [FUSTAT_FAMILY] } })
      ).toContain(
        `font-family="'${FUSTAT_FAMILY}', Fustat, 'Inter Arabic', 'Noto Emoji'"`
      );
    },
    SLOW
  );
});
