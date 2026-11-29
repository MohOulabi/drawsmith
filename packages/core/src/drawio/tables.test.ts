import { describe, expect, it } from 'vitest';
import { ARROW_HEADS, BUILTIN_SHAPES, ROUTINGS } from '../model/constants';
import { type DrawioImported, fromDrawio } from '.';
import {
  DRAWIO_HEADS,
  DRAWIO_NEAREST,
  DRAWIO_ROUTINGS,
  DRAWIO_SHAPES,
  DRAWIO_STYLE_STARTS,
  type DrawioShapeRow,
  writeHead,
  writeRouting,
  writeShape,
} from './tables';

/** A page with one vertex per style, side by side. */
function page(styles: string[]): string {
  const cells = styles
    .map(
      (style, i) =>
        `<mxCell id="v${i}" value="v${i}" style="${style}" vertex="1" parent="1"><mxGeometry x="${i * 100}" width="80" height="60" as="geometry"/></mxCell>`
    )
    .join('');
  return `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells}</root></mxGraphModel>`;
}

function styleOf(row: DrawioShapeRow): string {
  return `shape=${row.drawio};${row.rounded ? 'rounded=1;' : ''}`;
}

/** What the document draws for each row: its shape, or the frame. */
async function drawn(rows: readonly DrawioShapeRow[]): Promise<string[]> {
  const result = (await fromDrawio(page(rows.map(styleOf)))) as DrawioImported;
  return rows.map((_, i) => {
    const id = `v${i}`;
    if (result.doc.groups?.some(g => g.id === id)) return 'frame';
    const node = result.doc.nodes.find(n => n.id === id);
    if (!node) return 'missing';
    if (node.style?.strokeWidth === 0 && node.style.fill === '#ffffff00')
      return 'text';
    return node.shape ?? 'rect';
  });
}

describe('the shape table', () => {
  it('names only built-in shapes, frames, text and images', () => {
    const targets = new Set<string>([
      ...BUILTIN_SHAPES,
      'frame',
      'text',
      'image',
    ]);
    for (const row of DRAWIO_SHAPES) expect(targets).toContain(row.to);
  });

  it('has each draw.io name once, or once more for rounded', () => {
    const keys = DRAWIO_SHAPES.map(
      r => `${r.drawio.toLowerCase()}${r.rounded ? ' rounded' : ''}`
    );
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('is what the reader draws, row by row', async () => {
    const got = await drawn(DRAWIO_SHAPES);
    const want = DRAWIO_SHAPES.map(r => (r.to === 'image' ? 'rect' : r.to));
    expect(got).toEqual(want);
  });

  it('warns for every approximate row and for none of the exact ones', async () => {
    const result = (await fromDrawio(
      page(DRAWIO_SHAPES.map(styleOf))
    )) as DrawioImported;
    DRAWIO_SHAPES.forEach((row, i) => {
      const codes = result.warnings
        .filter(w => w.id === `v${i}`)
        .map(w => w.code);
      if (row.fit === 'exact') expect(codes, row.drawio).toEqual([]);
      else
        expect(codes, row.drawio).toEqual([
          row.to === 'image' ? 'image-not-carried' : 'approximate-shape',
        ]);
    });
  });

  it('lists which draw.io shapes map exactly, approximately, or fall to a rectangle', async () => {
    const exact = DRAWIO_SHAPES.filter(r => r.fit === 'exact').map(
      r => r.drawio
    );
    const near = DRAWIO_SHAPES.filter(r => r.fit === 'approximate').map(
      r => r.drawio
    );
    expect(exact).toMatchSnapshot();
    expect(near).toMatchSnapshot();
    const result = (await fromDrawio(
      page(['shape=mxgraph.aws4.lambda', 'shape=mxgraph.bpmn.task'])
    )) as DrawioImported;
    expect(result.doc.nodes.map(n => n.shape ?? 'rect')).toEqual([
      'rect',
      'rect',
    ]);
    expect(result.warnings.map(w => w.code)).toEqual([
      'unknown-shape',
      'unknown-shape',
    ]);
    expect(result.warnings[0]?.message).toContain('mxgraph.aws4.lambda');
  });

  it('reads both ways: each built-in an exact row names reads back as itself', async () => {
    const first = new Map<string, DrawioShapeRow>();
    for (const row of DRAWIO_SHAPES)
      if (row.fit === 'exact' && !first.has(row.to)) first.set(row.to, row);
    const rows = [...first.values()];
    expect(await drawn(rows)).toEqual(rows.map(r => r.to));
  });

  it('reads a style name at the start of a style as draw.io does', async () => {
    const result = (await fromDrawio(
      page([
        'ellipse;whiteSpace=wrap;',
        'rhombus;',
        'triangle;',
        'text;html=1;',
      ])
    )) as DrawioImported;
    expect(result.doc.nodes.map(n => n.shape ?? 'rect')).toEqual([
      'ellipse',
      'diamond',
      'triangle',
      'rect',
    ]);
  });
});

describe('the arrowhead table', () => {
  it('is what the reader draws, filled and hollow', async () => {
    const edges = DRAWIO_HEADS.flatMap((row, i) =>
      [1, 0].map(
        fill =>
          `<mxCell id="e${i}-${fill}" style="endArrow=${row.drawio};endFill=${fill};" edge="1" parent="1" source="a" target="b"><mxGeometry relative="1" as="geometry"/></mxCell>`
      )
    ).join('');
    const xml = `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="a" vertex="1" parent="1"><mxGeometry width="10" height="10" as="geometry"/></mxCell><mxCell id="b" vertex="1" parent="1"><mxGeometry x="100" width="10" height="10" as="geometry"/></mxCell>${edges}</root></mxGraphModel>`;
    const result = (await fromDrawio(xml)) as DrawioImported;
    DRAWIO_HEADS.forEach((row, i) => {
      for (const [fill, want] of [
        [1, row.filled],
        [0, row.hollow],
      ] as const) {
        const e = result.doc.edges.find(x => x.id === `e${i}-${fill}`);
        expect(e?.toHead ?? 'solid', row.drawio).toBe(want);
      }
    });
  });

  it('defaults to a classic head at the end and none at the start', async () => {
    const result = (await fromDrawio(
      '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="a" vertex="1" parent="1"><mxGeometry width="10" height="10" as="geometry"/></mxCell><mxCell id="e" edge="1" parent="1" source="a" target="a"><mxGeometry relative="1" as="geometry"/></mxCell></root></mxGraphModel>'
    )) as DrawioImported;
    expect(result.doc.edges[0]).toEqual({
      id: 'e',
      from: 'a',
      to: 'a',
      routing: 'straight',
    });
  });
});

describe('the routing table', () => {
  it('is what the reader draws', async () => {
    const edges = DRAWIO_ROUTINGS.map(
      (row, i) =>
        `<mxCell id="e${i}" style="edgeStyle=${row.drawio};" edge="1" parent="1" source="a" target="a"><mxGeometry relative="1" as="geometry"/></mxCell>`
    ).join('');
    const xml = `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="a" vertex="1" parent="1"><mxGeometry width="10" height="10" as="geometry"/></mxCell>${edges}</root></mxGraphModel>`;
    const result = (await fromDrawio(xml)) as DrawioImported;
    expect(result.doc.edges.map(e => e.routing)).toEqual(
      DRAWIO_ROUTINGS.map(r => r.routing)
    );
  });
});

describe('the tables turned round, for writing', () => {
  it('give every built-in a row, exact where one names it and the nearest where none does', () => {
    for (const shape of BUILTIN_SHAPES) {
      const w = writeShape(shape);
      expect(DRAWIO_SHAPES, shape).toContain(w.row);
      if (w.fit === 'exact') expect(w.row.to, shape).toBe(shape);
      else
        expect(
          DRAWIO_SHAPES.some(r => r.fit === 'exact' && r.to === shape),
          shape
        ).toBe(false);
    }
    for (const name of Object.values(DRAWIO_NEAREST))
      expect(DRAWIO_SHAPES.map(r => r.drawio)).toContain(name);
  });

  it('start each style so the reader finds the row it was written from', async () => {
    const rows = BUILTIN_SHAPES.map(s => writeShape(s));
    const result = (await fromDrawio(
      page(rows.map(w => w.style))
    )) as DrawioImported;
    rows.forEach((w, i) => {
      const node = result.doc.nodes.find(n => n.id === `v${i}`);
      const to = w.row.to;
      const want =
        to === 'rect' || to === 'text' || to === 'image' ? undefined : to;
      expect(node?.shape, w.row.drawio).toBe(want);
    });
    for (const name of Object.keys(DRAWIO_STYLE_STARTS))
      expect(DRAWIO_SHAPES.map(r => r.drawio)).toContain(name);
  });

  it('give every arrowhead and routing a draw.io word the reader reads back', () => {
    for (const head of ARROW_HEADS) {
      const w = writeHead(head);
      const row = DRAWIO_HEADS.find(r => r.drawio === w?.drawio);
      expect(row, head).toBeDefined();
      if (w?.fit === 'exact')
        expect(w.filled ? row?.filled : row?.hollow).toBe(head);
    }
    for (const routing of ROUTINGS) {
      const name = writeRouting(routing);
      if (routing === 'curved') expect(name).toBeUndefined();
      else
        expect(DRAWIO_ROUTINGS.find(r => r.drawio === name)?.routing).toBe(
          routing
        );
    }
  });
});
