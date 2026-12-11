import { describe, expect, it } from 'vitest';
import type { DiagramDoc } from '../model/types';
import { fromDrawio } from '.';
import { DRAWIO_DOT } from './tables';
import { toDrawio } from './write';

const cell = (id: string, style: string, extra = '') =>
  `<mxCell id="${id}" style="${style}" ${extra} parent="1"><mxGeometry x="0" y="0" width="80" height="40" as="geometry"/></mxCell>`;

/** A file with two shapes and a line between them, each in `style`. */
function file(style: string): string {
  return `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cell(
    'a',
    `rounded=0;${style}`,
    'vertex="1"'
  )}${cell('b', 'rounded=0;', 'vertex="1"')}<mxCell id="e" style="${style}" edge="1" source="a" target="b" parent="1"><mxGeometry relative="1" as="geometry"/></mxCell></root></mxGraphModel>`;
}

async function read(text: string): Promise<DiagramDoc> {
  const r = await fromDrawio(text);
  if (r.status !== 'ok') throw new Error(r.status);
  return r.doc;
}

describe('dotted lines and outlines in draw.io', () => {
  it("reads draw.io's dotted patterns as dotted", async () => {
    for (const pattern of ['1 1', '1 2', '1 4']) {
      const doc = await read(file(`dashed=1;dashPattern=${pattern};`));
      expect(doc.nodes[0]?.style?.dashStyle).toBe('dotted');
      expect(doc.edges[0]).toMatchObject({ dash: true, dashStyle: 'dotted' });
    }
  });

  it('reads any other pattern, and none, as dashed, as it did before', async () => {
    for (const style of [
      'dashed=1;',
      'dashed=1;dashPattern=8 8;',
      'dashed=1;dashPattern=4 4;',
    ]) {
      const doc = await read(file(style));
      expect(doc.nodes[0]?.style).toEqual({ dash: true });
      expect(doc.edges[0]?.dash).toBe(true);
      expect(doc.edges[0]?.dashStyle).toBeUndefined();
    }
    // A pattern without `dashed=1` draws nothing dashed in draw.io.
    const solid = await read(file('dashPattern=1 2;'));
    expect(solid.nodes[0]?.style).toBeUndefined();
    expect(solid.edges[0]?.dash).toBeUndefined();
  });

  it('writes dots that read back dotted', async () => {
    const doc: DiagramDoc = {
      version: 1,
      groups: [
        { id: 'g', label: 'G', style: { dash: true, dashStyle: 'dotted' } },
      ],
      nodes: [
        { id: 'a', group: 'g', style: { dash: true, dashStyle: 'dotted' } },
        { id: 'b', style: { dash: true } },
      ],
      edges: [
        { id: 'e1', from: 'a', to: 'b', dash: true, dashStyle: 'dotted' },
        { id: 'e2', from: 'b', to: 'a', dash: true },
      ],
    };
    const written = await toDrawio(doc, { themeColors: false });
    expect(written.text).toContain(`dashPattern=${DRAWIO_DOT}`);
    const back = await read(written.text);
    const node = (id: string) => back.nodes.find(n => n.id === id);
    expect(node('a')?.style?.dashStyle).toBe('dotted');
    expect(node('b')?.style?.dashStyle).toBeUndefined();
    expect(back.groups?.find(g => g.id === 'g')?.style?.dashStyle).toBe(
      'dotted'
    );
    const line = (id: string) => back.edges.find(e => e.id === id);
    expect(line('e1')).toMatchObject({ dash: true, dashStyle: 'dotted' });
    expect(line('e2')?.dashStyle).toBeUndefined();
  });
});
