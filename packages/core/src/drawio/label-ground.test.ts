import { describe, expect, it } from 'vitest';
import type { DiagramDoc } from '../model/types';
import { DEFAULT_THEME } from '../theme';
import { fromDrawio } from '.';
import { toDrawio } from './write';

/** A page holding one line from `a` to `b` with the given style, and
 *  label cells inside it. */
function page(style: string, labels: string[] = []): string {
  return `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>
<mxCell id="a" value="A" style="rounded=0;" vertex="1" parent="1"><mxGeometry x="0" y="0" width="80" height="40" as="geometry"/></mxCell>
<mxCell id="b" value="B" style="rounded=0;" vertex="1" parent="1"><mxGeometry x="200" y="0" width="80" height="40" as="geometry"/></mxCell>
<mxCell id="ab" value="go" style="html=1;${style}" edge="1" parent="1" source="a" target="b"><mxGeometry relative="1" as="geometry"/></mxCell>
${labels
  .map(
    (s, i) =>
      `<mxCell id="l${i}" value="end ${i}" style="edgeLabel;html=1;${s}" vertex="1" connectable="0" parent="ab"><mxGeometry x="0.8" relative="1" as="geometry"/></mxCell>`
  )
  .join('\n')}
</root></mxGraphModel>`;
}

async function read(text: string) {
  const r = await fromDrawio(text);
  if (r.status !== 'ok') throw new Error(r.status);
  return r;
}

describe("a line label's ground in draw.io", () => {
  it('reads labelBackgroundColor as the line style labelFill', async () => {
    const r = await read(page('labelBackgroundColor=#1E293B;'));
    expect(r.doc.edges[0]?.style?.labelFill).toBe('#1e293b');
    expect(r.warnings).toEqual([]);
  });

  it("leaves none and default to the theme's backing", async () => {
    for (const v of ['none', 'default']) {
      const r = await read(page(`labelBackgroundColor=${v};`));
      expect(r.doc.edges[0]?.style?.labelFill).toBeUndefined();
      expect(r.warnings).toEqual([]);
    }
  });

  it("takes a label cell's ground when the line gives none, and names one it cannot keep", async () => {
    const one = await read(page('', ['labelBackgroundColor=#fde68a;']));
    expect(one.doc.edges[0]?.style?.labelFill).toBe('#fde68a');
    const two = await read(
      page('labelBackgroundColor=#ffffff;', ['labelBackgroundColor=#000000;'])
    );
    expect(two.doc.edges[0]?.style?.labelFill).toBe('#ffffff');
    expect(two.warnings).toEqual([
      expect.objectContaining({
        code: 'style-dropped',
        id: 'ab',
        given: 'labelBackgroundColor',
      }),
    ]);
  });

  it('writes it on the line and on its end labels, and reads it back', async () => {
    const doc: DiagramDoc = {
      version: 1,
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [
        {
          id: 'ab',
          from: 'a',
          to: 'b',
          label: 'go',
          toLabel: 'end',
          style: { labelFill: 'amber' },
        },
      ],
    };
    const written = await toDrawio(doc, { themeColors: false });
    const amber = DEFAULT_THEME.light.palette.amber;
    expect(
      written.text
        .match(/labelBackgroundColor=([^;"]+)/g)
        ?.map(m => m.slice(21))
    ).toEqual([amber, amber]);
    const back = await read(written.text);
    expect(back.doc.edges[0]?.style?.labelFill).toBe(amber);
  });

  it('writes a translucent ground solid and says so', async () => {
    const doc: DiagramDoc = {
      version: 1,
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [
        {
          id: 'ab',
          from: 'a',
          to: 'b',
          label: 'go',
          style: { labelFill: '#1e293b80' },
        },
      ],
    };
    const written = await toDrawio(doc, { themeColors: false });
    expect(written.text).toContain('labelBackgroundColor=#1e293b;');
    expect(written.warnings).toEqual([
      expect.objectContaining({ code: 'approximate', id: 'ab' }),
    ]);
  });
});
