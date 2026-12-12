import { describe, expect, it } from 'vitest';
import type { DiagramDoc } from '../model/types';
import { createTheme, DEFAULT_THEME } from '../theme';
import { fromDrawio } from '.';
import { DRAWIO_JUMP_SIZE } from './tables';
import { toDrawio } from './write';
import { there } from './write/test-helpers';

/** A page holding one line from `a` to `b` with the given style. */
function page(style: string): string {
  return `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>
<mxCell id="a" value="A" style="rounded=0;" vertex="1" parent="1"><mxGeometry x="0" y="0" width="80" height="40" as="geometry"/></mxCell>
<mxCell id="b" value="B" style="rounded=0;" vertex="1" parent="1"><mxGeometry x="200" y="0" width="80" height="40" as="geometry"/></mxCell>
<mxCell id="ab" style="html=1;edgeStyle=orthogonalEdgeStyle;${style}" edge="1" parent="1" source="a" target="b"><mxGeometry relative="1" as="geometry"/></mxCell>
</root></mxGraphModel>`;
}

async function read(text: string) {
  const r = await fromDrawio(text);
  if (r.status !== 'ok') throw new Error(r.status);
  return r;
}

describe('line jumps in draw.io', () => {
  it('reads jumpStyle as the line style jumps', async () => {
    for (const [given, jumps] of [
      ['arc', 'arc'],
      ['gap', 'gap'],
      ['none', undefined],
    ] as const) {
      const r = await read(page(`jumpStyle=${given};jumpSize=10;`));
      expect(r.doc.edges[0]?.style?.jumps).toBe(jumps);
      expect(r.warnings).toEqual([]);
    }
  });

  it('draws sharp and any other jump as an arc, and names its shape and its size', async () => {
    for (const given of ['sharp', 'zigzag']) {
      const r = await read(page(`jumpStyle=${given};jumpSize=6;`));
      expect(r.doc.edges[0]?.style?.jumps).toBe('arc');
      expect(r.warnings).toEqual([
        expect.objectContaining({
          code: 'style-dropped',
          id: 'ab',
          given: 'jumpStyle, jumpSize',
        }),
      ]);
    }
  });

  it('says nothing of a jump size on a line that does not jump', async () => {
    const r = await read(page('jumpStyle=none;jumpSize=6;'));
    expect(r.doc.edges[0]?.style).toBeUndefined();
    expect(r.warnings).toEqual([]);
  });

  it("reads the default theme's size without a word", () => {
    expect(DRAWIO_JUMP_SIZE).toBe(DEFAULT_THEME.edge.jumpSize);
  });

  it('writes a line that jumps, and reads it back', async () => {
    const doc: DiagramDoc = {
      version: 1,
      nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
      edges: [
        { id: 'ab', from: 'a', to: 'b', style: { jumps: 'gap' } },
        { id: 'bc', from: 'b', to: 'c' },
        {
          id: 'ca',
          from: 'c',
          to: 'a',
          routing: 'curved',
          style: { jumps: 'arc' },
        },
      ],
    };
    const out = await toDrawio(doc);
    expect(out.text).toContain('jumpStyle=gap;jumpSize=10');
    expect(out.text.match(/jumpStyle/g)).toHaveLength(1);
    const back = await read(out.text);
    expect(back.doc.edges.map(e => e.style?.jumps)).toEqual([
      'gap',
      undefined,
      undefined,
    ]);
    expect(await there(doc)).toEqual([]);
  });

  it("writes the theme's jumps on every line that says nothing", async () => {
    const doc: DiagramDoc = {
      version: 1,
      nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
      edges: [
        { id: 'ab', from: 'a', to: 'b' },
        { id: 'bc', from: 'b', to: 'c', style: { jumps: 'none' } },
      ],
    };
    const theme = createTheme({ edge: { jumps: 'arc', jumpSize: 14 } });
    const out = await toDrawio(doc, { theme });
    expect(out.text).toContain('jumpStyle=arc;jumpSize=14');
    expect(out.text.match(/jumpStyle/g)).toHaveLength(1);
  });
});
