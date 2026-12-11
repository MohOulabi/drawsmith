import { fontSetForPage } from '@drawsmith/core/font-set';
import { MONO_FONT_SET } from '@drawsmith/core/font-set/mono';
import { prepareRender } from '@drawsmith/core/render';
import { describe, expect, it } from 'vitest';
import { renderDiagramPng } from '.';
import { decodePng, type Image } from './test-png';

const DOC = {
  version: 1 as const,
  direction: 'LR' as const,
  nodes: [
    {
      id: 'code',
      label: 'const total = 42;',
      style: { font: 'mono', fontWeight: 400 },
    },
    {
      id: 'arabic',
      label: 'مجموع الطلب ٤٢',
      style: { font: 'mono', fontWeight: 400 },
    },
    { id: 'plain', label: 'let rate = 7;', style: { font: 'mono' } },
    {
      id: 'bold',
      label: 'return total;',
      style: { font: 'mono', fontWeight: 700 },
    },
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

describe('the monospace set in a PNG from the server', () => {
  it('draws mono labels, Latin and Arabic, in its own files', async () => {
    const drawn = await renderDiagramPng(DOC, { fontSet: MONO_FONT_SET });
    // the same tables with no files: the flattener names the family, which
    // resvg then lacks and draws in the bundled face
    const bare = await renderDiagramPng(DOC, {
      fontSet: fontSetForPage(MONO_FONT_SET),
    });
    if (drawn.status !== 'ok' || bare.status !== 'ok')
      throw new Error('not drawn');
    expect(drawn.warnings).toEqual([]);
    expect(drawn.deterministic).toBe(true);
    expect([drawn.width, drawn.height]).toEqual([bare.width, bare.height]);
    const prepared = await prepareRender(DOC, { fontSet: MONO_FONT_SET });
    if (prepared.status !== 'ok') throw new Error(prepared.status);
    const vb = prepared.scene.viewBox;
    const a = decodePng(drawn.png);
    const b = decodePng(bare.png);
    for (const id of ['code', 'arabic', 'plain', 'bold']) {
      const n = prepared.geometry.nodes.find(g => g.id === id);
      if (!n) throw new Error(id);
      const box = { x: n.x - vb.x, y: n.y - vb.y, w: n.w, h: n.h };
      expect(crop(a, box), id).not.toBe(crop(b, box));
    }
  });

  it('draws a mono label at the default weight in the Medium face', async () => {
    const [family] = MONO_FONT_SET.families;
    if (!family) throw new Error('no family');
    const regular = family.faces.find(f => f.weight === 400)?.files;
    // the same set with the Regular file standing in for the Medium one
    const stood = {
      ...MONO_FONT_SET,
      families: [
        {
          ...family,
          faces: family.faces.map(f =>
            f.weight === 500 ? { ...f, files: regular } : f
          ),
        },
      ],
    };
    const drawn = await renderDiagramPng(DOC, { fontSet: MONO_FONT_SET });
    const other = await renderDiagramPng(DOC, { fontSet: stood });
    if (drawn.status !== 'ok' || other.status !== 'ok')
      throw new Error('not drawn');
    const prepared = await prepareRender(DOC, { fontSet: MONO_FONT_SET });
    if (prepared.status !== 'ok') throw new Error(prepared.status);
    const vb = prepared.scene.viewBox;
    const a = decodePng(drawn.png);
    const b = decodePng(other.png);
    for (const id of ['code', 'plain']) {
      const n = prepared.geometry.nodes.find(g => g.id === id);
      if (!n) throw new Error(id);
      const box = { x: n.x - vb.x, y: n.y - vb.y, w: n.w, h: n.h };
      const same = crop(a, box) === crop(b, box);
      // only the label at 500 is drawn from the Medium file
      expect(same, id).toBe(id === 'code');
    }
  });
});
