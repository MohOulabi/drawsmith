import { describe, expect, it } from 'vitest';
import { ARROW_HEADS, BUILTIN_SHAPES } from '../../model/constants';
import type { DiagramDoc, DiagramNode } from '../../model/types';
import type { IconSet } from '../../svg/icons';
import { createTheme, DEFAULT_THEME } from '../../theme';
import { type DrawioImported, fromDrawio } from '..';
import { DRAWIO_HEADS, writeHead, writeShape } from '../tables';
import { DRAWIO_FIXTURES, fixture } from '../test-helpers';
import { readXml, type XmlElement } from '../xml';
import { DRAWIO_WRITE_WARNING_CODES, toDrawio } from '.';

/** Every element of a tree, depth first. */
function all(el: XmlElement): XmlElement[] {
  return [el, ...el.children.flatMap(all)];
}

/** The page's cells, unwrapped: each mxCell with the id and label of its
 *  `UserObject` when it has one. */
function cells(text: string): Map<string, XmlElement> {
  const root = readXml(text).root as XmlElement;
  const out = new Map<string, XmlElement>();
  const list = all(root).find(e => e.name === 'root')?.children ?? [];
  for (const el of list) {
    const cell = el.name === 'mxCell' ? el : el.children[0];
    const id = el.attrs.get('id');
    if (cell && id !== undefined) out.set(id, cell);
  }
  return out;
}

/** The style of a cell as key and value pairs. */
function styleOf(cell: XmlElement | undefined): Map<string, string> {
  const out = new Map<string, string>();
  for (const part of (cell?.attrs.get('style') ?? '').split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0) out.set(part.slice(0, eq), part.slice(eq + 1));
    else if (part) out.set(part, '');
  }
  return out;
}

async function back(doc: DiagramDoc): Promise<DrawioImported> {
  const written = await toDrawio(doc, { themeColors: false });
  const read = await fromDrawio(written.text);
  expect(read.status).toBe('ok');
  return read as DrawioImported;
}

const placed = (nodes: DiagramNode[]): DiagramDoc => ({
  version: 1,
  nodes,
  edges: [],
});

describe('the file', () => {
  it('is one page of uncompressed XML that reads back whole', async () => {
    const doc: DiagramDoc = {
      version: 1,
      nodes: [
        { id: 'a', label: 'A' },
        { id: 'b', label: 'B' },
      ],
      edges: [{ id: 'e', from: 'a', to: 'b', label: 'goes' }],
    };
    const { text, warnings } = await toDrawio(doc);
    expect(warnings).toEqual([]);
    const xml = readXml(text);
    expect(xml.complete).toBe(true);
    expect(xml.root?.name).toBe('mxfile');
    const pages = xml.root?.children.filter(c => c.name === 'diagram') ?? [];
    expect(pages).toHaveLength(1);
    expect(pages[0]?.children[0]?.name).toBe('mxGraphModel');
    expect(text.endsWith('</mxfile>\n')).toBe(true);
    const read = (await fromDrawio(text)) as DrawioImported;
    expect(read.warnings).toEqual([]);
    expect(read.doc.nodes.map(n => [n.id, n.label])).toEqual([
      ['a', 'A'],
      ['b', 'B'],
    ]);
    expect(read.doc.edges[0]).toMatchObject({
      id: 'e',
      from: 'a',
      to: 'b',
      label: 'goes',
    });
  });

  it('places every node first, as a picture of the document is placed', async () => {
    const read = await back({
      version: 1,
      direction: 'LR',
      nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
      edges: [
        { id: 'ab', from: 'a', to: 'b' },
        { id: 'bc', from: 'b', to: 'c' },
      ],
    });
    const [a, b, c] = read.doc.nodes;
    for (const n of [a, b, c]) {
      expect(n?.x).toBeTypeOf('number');
      expect(n?.w).toBeGreaterThan(0);
    }
    expect((a?.x ?? 0) < (b?.x ?? 0) && (b?.x ?? 0) < (c?.x ?? 0)).toBe(true);
  });

  it('keeps places the document gives', async () => {
    const read = await back(
      placed([{ id: 'a', label: 'Here', x: 40, y: 60, w: 120, h: 50 }])
    );
    expect(read.doc.nodes[0]).toMatchObject({ x: 40, y: 60, w: 120, h: 50 });
  });

  it('gives the same bytes for the same document every time', async () => {
    const doc: DiagramDoc = {
      version: 1,
      nodes: [
        { id: 'a', label: 'A & B <c>', style: { fill: 'teal' } },
        { id: 'b', shape: 'diamond', label: 'Two\nlines' },
        { id: 'c', shape: 'cylinder', group: 'g' },
      ],
      edges: [
        { id: 'e1', from: 'a', to: 'b', fromLabel: '1', toLabel: '*' },
        { id: 'e2', from: 'b', to: 'c', toHead: 'diamond', dash: true },
      ],
      groups: [{ id: 'g', label: 'Group' }],
    };
    const one = await toDrawio(doc);
    const two = await toDrawio(structuredClone(doc));
    expect(two.text).toBe(one.text);
    expect(two.warnings).toEqual(one.warnings);
  });

  it('uses only elements and attributes the fixtures, real draw.io files, use', async () => {
    const pairs = new Set<string>();
    for (const name of DRAWIO_FIXTURES) {
      const root = readXml(fixture(name)).root as XmlElement;
      for (const el of all(root))
        for (const key of el.attrs.keys()) pairs.add(`${el.name} ${key}`);
    }
    const doc: DiagramDoc = {
      version: 1,
      background: '#fafafa',
      nodes: [
        { id: 'a', label: 'A', link: 'https://example.com', group: 'g' },
        { id: 'b', hidden: true },
        { id: 'c', compartments: [['x: int'], ['run()']], group: 'h' },
      ],
      edges: [{ id: 'e', from: 'a', to: 'c', fromLabel: '1', label: 'm' }],
      groups: [
        { id: 'g', label: 'Frame', collapsed: true },
        { id: 'h', frame: false },
      ],
    };
    const { text } = await toDrawio(doc);
    const root = readXml(text).root as XmlElement;
    for (const el of all(root))
      for (const key of el.attrs.keys())
        expect(pairs, `${el.name} ${key}`).toContain(`${el.name} ${key}`);
  });

  it('names the root and the layer so that no element shares their ids', async () => {
    const { text } = await toDrawio(
      placed([
        { id: '0', x: 0, y: 0 },
        { id: '1', x: 200, y: 0 },
      ])
    );
    const ids = [...cells(text).keys()];
    expect(new Set(ids).size).toBe(ids.length);
    const read = (await fromDrawio(text)) as DrawioImported;
    expect(read.doc.nodes.map(n => n.id)).toEqual(['0', '1']);
  });

  it('writes an empty page for a document with nothing in it', async () => {
    const out = await toDrawio({ version: 1, nodes: [], edges: [] });
    expect(out.warnings).toEqual([]);
    const read = (await fromDrawio(out.text)) as DrawioImported;
    expect(read.doc.nodes).toEqual([]);
  });

  it('never throws or rejects, and says why it wrote nothing', async () => {
    for (const junk of [null, undefined, 3, 'x', []]) {
      const out = await toDrawio(junk as unknown as DiagramDoc);
      expect((await fromDrawio(out.text)).status).toBe('ok');
      expect(out.warnings.map(w => w.code)).toContain('internal-error');
    }
    // What can be repaired into a document is written as one.
    const repaired = await toDrawio({ nodes: 1 } as unknown as DiagramDoc);
    expect((await fromDrawio(repaired.text)).status).toBe('ok');
  });

  it('reports only its own codes', async () => {
    const out = await toDrawio({
      version: 1,
      kind: 'sequence',
      meta: { x: 1 },
      nodes: [
        { id: 'a', shape: 'lifeline', name: 'A' },
        { id: 'b', shape: 'lifeline' },
      ],
      edges: [{ id: 'm', from: 'a', to: 'b', variant: 'message' }],
    });
    for (const w of out.warnings)
      expect(DRAWIO_WRITE_WARNING_CODES).toContain(w.code);
  });

  it('never writes where the document was read from', async () => {
    const out = await toDrawio({
      version: 1,
      notation: { name: 'mermaid', type: 'flowchart' },
      nodes: [{ id: 'a' }],
      edges: [],
    });
    expect(out.text).not.toMatch(/notation|mermaid/i);
  });
});

describe('shapes', () => {
  it('writes every built-in in the form the reader reads, the nearest where draw.io has none', async () => {
    const shapes = BUILTIN_SHAPES.filter(s => s !== 'icon');
    const doc = placed(
      shapes.map((shape, i) => ({
        id: `n${i}`,
        shape,
        label: shape,
        x: (i % 10) * 160,
        y: Math.floor(i / 10) * 120,
        w: 120,
        h: 80,
      }))
    );
    const out = await toDrawio(doc);
    const read = (await fromDrawio(out.text)) as DrawioImported;
    shapes.forEach((shape, i) => {
      const node = read.doc.nodes.find(n => n.id === `n${i}`);
      const w = writeShape(shape);
      const to = w.row.to;
      const want =
        to === 'text' || to === 'rect' || to === 'frame' || to === 'image'
          ? undefined
          : to;
      expect(node?.shape, shape).toBe(want);
      if (w.fit === 'exact' && shape !== 'text' && shape !== 'rect')
        expect(node?.shape, shape).toBe(shape);
      const said = out.warnings.some(
        x => x.code === 'approximate' && x.id === `n${i}`
      );
      expect(said, shape).toBe(w.fit !== 'exact');
    });
  });

  it('writes the text shape as a label with no box', async () => {
    const read = await back(
      placed([{ id: 't', shape: 'text', label: 'Note', x: 0, y: 0 }])
    );
    expect(read.doc.nodes[0]?.style).toMatchObject({
      strokeWidth: 0,
      fill: '#ffffff00',
    });
  });

  it('writes a host shape as its stand-in, once per shape', async () => {
    const out = await toDrawio(
      placed([
        { id: 'a', shape: 'custom:gate', x: 0, y: 0 },
        { id: 'b', shape: 'custom:gate', x: 200, y: 0 },
        { id: 'c', shape: 'custom:other', x: 400, y: 0 },
      ]),
      {
        shapes: [
          {
            name: 'custom:gate',
            size: { w: 120, h: 60 },
            outline: (w, h) => `M0 0H${w}V${h}H0Z`,
            standIn: 'diamond',
          },
        ],
      }
    );
    const stands = out.warnings.filter(w => w.code === 'stand-in');
    expect(stands.map(w => w.id)).toEqual(['a', 'c']);
    // The shape and its stand-in, beside the sentence, for a host that
    // says it in its own words.
    expect(stands.map(w => [w.given, w.drawnAs])).toEqual([
      ['custom:gate', 'diamond'],
      ['custom:other', 'rect'],
    ]);
    const read = (await fromDrawio(out.text)) as DrawioImported;
    expect(read.doc.nodes.map(n => n.shape ?? 'rect')).toEqual([
      'diamond',
      'diamond',
      'rect',
    ]);
  });

  it('writes an actor figure as draw.io draws one, its name under it', async () => {
    const read = await back(
      placed([
        {
          id: 'u',
          shape: 'icon',
          icon: 'actor',
          label: 'Shopper',
          x: 0,
          y: 0,
          w: 84,
          h: 88,
        },
      ])
    );
    expect(read.doc.nodes[0]).toMatchObject({
      shape: 'icon',
      icon: 'actor',
      x: 0,
      y: 0,
      w: 84,
      h: 88,
    });
  });

  it('writes an icon it has the glyph of as a picture, and warns for one it has not', async () => {
    const icons: IconSet = {
      has: n => n === 'db',
      get: n =>
        n === 'db'
          ? {
              viewBox: [0, 0, 24, 24],
              paths: [{ d: 'M2 2h20v20H2z', paint: 'fill' }],
            }
          : undefined,
    };
    const out = await toDrawio(
      placed([
        { id: 'a', shape: 'icon', icon: 'db', label: 'DB', x: 0, y: 0 },
        { id: 'b', shape: 'icon', icon: 'nope', label: 'X', x: 200, y: 0 },
        { id: 'c', icon: 'db', label: 'Boxed', x: 400, y: 0 },
      ]),
      { icons }
    );
    const style = styleOf(cells(out.text).get('a'));
    expect(style.get('shape')).toBe('image');
    const svg = atob(
      (style.get('image') ?? '').replace('data:image/svg+xml,', '')
    );
    expect(svg).toContain('<path d="M2 2h20v20H2z"');
    expect(
      out.warnings.filter(w => w.code === 'dropped').map(w => w.id)
    ).toEqual(['b', 'c']);
  });

  it('writes compartments as draw.io class boxes, which read back as compartments', async () => {
    const read = await back(
      placed([
        {
          id: 'order',
          label: 'Order',
          compartments: [['+id: UUID', '+total: Money'], ['+pay()'], []],
          x: 0,
          y: 0,
        },
      ])
    );
    expect(read.doc.nodes).toHaveLength(1);
    expect(read.doc.nodes[0]).toMatchObject({
      label: 'Order',
      compartments: [['+id: UUID', '+total: Money'], ['+pay()'], []],
    });
  });

  it('writes a turned node with its rotation', async () => {
    const read = await back(
      placed([
        { id: 'a', label: 'Tilted', x: 0, y: 0, w: 100, h: 50, angle: 30 },
      ])
    );
    expect(read.doc.nodes[0]?.angle).toBe(30);
  });

  it('writes a mirrored node with its flips, beside its rotation', async () => {
    const out = await toDrawio(
      placed([
        { id: 'a', shape: 'trapezoid', x: 0, y: 0, w: 100, h: 50, flipX: true },
        {
          id: 'b',
          shape: 'trapezoid',
          x: 200,
          y: 0,
          w: 100,
          h: 50,
          flipY: true,
          angle: 30,
        },
        { id: 'c', x: 400, y: 0, w: 100, h: 50, flipX: false },
      ]),
      { themeColors: false }
    );
    const all = cells(out.text);
    expect(styleOf(all.get('a')).get('flipH')).toBe('1');
    expect(styleOf(all.get('a')).has('flipV')).toBe(false);
    expect(styleOf(all.get('b')).get('flipV')).toBe('1');
    expect(styleOf(all.get('b')).get('rotation')).toBe('30');
    expect(styleOf(all.get('c')).has('flipH')).toBe(false);
    const read = (await fromDrawio(out.text)) as DrawioImported;
    expect(read.doc.nodes.map(n => [n.flipX, n.flipY, n.angle])).toEqual([
      [true, undefined, undefined],
      [undefined, true, 30],
      [undefined, undefined, undefined],
    ]);
  });
});

describe('styles', () => {
  it('writes fills, outlines, text, fonts and opacity as the reader reads them', async () => {
    const read = await back(
      placed([
        {
          id: 'a',
          x: 0,
          y: 0,
          style: {
            fill: '#dae8fc',
            color: '#6c8ebf80',
            textColor: '#112233',
            strokeWidth: 2,
            fontSize: 18,
            fontWeight: 700,
            font: 'Georgia',
            align: 'left',
            valign: 'top',
          },
        },
        { id: 'b', x: 200, y: 0, style: { strokeWidth: 0, fill: '#ffffff00' } },
        { id: 'c', x: 400, y: 0, shape: 'round', style: { radius: 6 } },
      ])
    );
    const [a, b, c] = read.doc.nodes;
    expect(a?.style).toEqual({
      fill: '#dae8fc',
      color: '#6c8ebf80',
      textColor: '#112233',
      strokeWidth: 2,
      fontSize: 18,
      fontWeight: 700,
      font: 'Georgia',
      align: 'left',
      valign: 'top',
    });
    expect(b?.style).toEqual({ strokeWidth: 0, fill: '#ffffff00' });
    expect(c?.style?.radius).toBe(6);
  });

  it('writes a palette colour as the theme gives it, and says so once', async () => {
    const out = await toDrawio(
      placed([
        { id: 'a', x: 0, y: 0, style: { color: 'teal', fill: 'amber' } },
        { id: 'b', x: 200, y: 0, style: { color: 'rose' } },
      ])
    );
    const style = styleOf(cells(out.text).get('a'));
    expect(style.get('strokeColor')).toBe('#387e7e');
    expect(style.get('fillColor')).toBe('#a37734');
    expect(out.warnings.filter(w => w.code === 'approximate')).toHaveLength(1);
  });

  it('writes shadows, opacity and node padding in draw.io words', async () => {
    const out = await toDrawio(
      placed([
        {
          id: 'a',
          x: 0,
          y: 0,
          style: { shadow: 'low', opacity: 0.5, padding: 12 },
        },
      ])
    );
    const style = styleOf(cells(out.text).get('a'));
    expect(style.get('shadow')).toBe('1');
    expect(style.get('opacity')).toBe('50');
    expect(style.get('spacing')).toBe('12');
  });

  it('writes hidden and locked as draw.io has them, and links on a wrapper', async () => {
    const read = await back(
      placed([
        { id: 'a', x: 0, y: 0, hidden: true },
        { id: 'b', x: 200, y: 0, locked: true, link: 'https://example.com/b' },
      ])
    );
    const [a, b] = read.doc.nodes;
    expect(a?.hidden).toBe(true);
    expect(b).toMatchObject({ locked: true, link: 'https://example.com/b' });
  });
});

describe('lines', () => {
  it('writes every arrowhead in the form the reader reads, the nearest where draw.io has none', async () => {
    const doc: DiagramDoc = {
      version: 1,
      nodes: [
        { id: 'a', x: 0, y: 0 },
        { id: 'b', x: 400, y: 0 },
      ],
      edges: ARROW_HEADS.map(head => ({
        id: `e-${head}`,
        from: 'a',
        to: 'b',
        toHead: head,
        fromHead: head,
      })),
    };
    const out = await toDrawio(doc);
    const read = (await fromDrawio(out.text)) as DrawioImported;
    for (const head of ARROW_HEADS) {
      const e = read.doc.edges.find(x => x.id === `e-${head}`);
      const w = writeHead(head);
      const row = DRAWIO_HEADS.find(r => r.drawio === w?.drawio);
      const want = w?.filled ? row?.filled : row?.hollow;
      expect(e?.toHead ?? 'solid', head).toBe(want);
      expect(e?.fromHead ?? 'none', head).toBe(want);
      if (w?.fit === 'exact') expect(want).toBe(head);
    }
  });

  it('writes the routing, the dash and the bends of each line', async () => {
    const doc: DiagramDoc = {
      version: 1,
      nodes: [
        { id: 'a', x: 0, y: 0, w: 100, h: 50 },
        { id: 'b', x: 300, y: 200, w: 100, h: 50 },
      ],
      edges: [
        { id: 'o', from: 'a', to: 'b', dash: true },
        { id: 's', from: 'a', to: 'b', routing: 'straight' },
        { id: 'c', from: 'a', to: 'b', routing: 'curved' },
      ],
    };
    const read = await back(doc);
    const [o, s, c] = read.doc.edges;
    expect(o).toMatchObject({ routing: 'orthogonal', dash: true });
    expect(o?.waypoints?.length).toBeGreaterThan(0);
    expect(s?.routing).toBe('straight');
    expect(c?.routing).toBe('curved');
  });

  it('fixes each end where the picture draws it', async () => {
    const out = await toDrawio({
      version: 1,
      nodes: [
        { id: 'a', x: 0, y: 0, w: 100, h: 60 },
        { id: 'b', x: 300, y: 0, w: 100, h: 60 },
      ],
      edges: [{ id: 'e', from: 'a', to: 'b', fromPort: 'right', fromAt: 0.25 }],
    });
    const style = styleOf(cells(out.text).get('e'));
    expect(style.get('exitX')).toBe('1');
    expect(style.get('exitY')).toBe('0.25');
    expect(style.get('entryX')).toBe('0');
    const read = (await fromDrawio(out.text)) as DrawioImported;
    expect(read.doc.edges[0]).toMatchObject({
      fromPort: 'right',
      fromAt: 0.25,
      toPort: 'left',
    });
  });

  it('writes a line on a turned node on its turned outline', async () => {
    const out = await toDrawio({
      version: 1,
      nodes: [
        { id: 'a', x: 0, y: 0, w: 100, h: 60, angle: 90 },
        { id: 'b', x: 300, y: 0, w: 100, h: 60 },
      ],
      edges: [{ id: 'e', from: 'a', to: 'b' }],
    });
    const style = styleOf(cells(out.text).get('e'));
    const x = Number(style.get('exitX'));
    const y = Number(style.get('exitY'));
    // Turned a quarter clockwise, the box's right side faces down, so a
    // line leaving to the right leaves from its top or bottom before
    // turning.
    expect(y === 0 || y === 1 || x === 0 || x === 1).toBe(true);
  });

  it('fixes an end on a mirrored node on the side its content names', async () => {
    const out = await toDrawio({
      version: 1,
      nodes: [
        { id: 'a', x: 0, y: 0, w: 100, h: 60, flipX: true },
        { id: 'b', x: 300, y: 0, w: 100, h: 60 },
      ],
      edges: [{ id: 'e', from: 'a', to: 'b', fromPort: 'left', fromAt: 0.25 }],
    });
    // Drawn on the right of the box, written on the left of the content,
    // which draw.io mirrors as the picture does.
    const style = styleOf(cells(out.text).get('e'));
    expect(style.get('exitX')).toBe('0');
    expect(style.get('exitY')).toBe('0.25');
    const read = (await fromDrawio(out.text)) as DrawioImported;
    expect(read.doc.edges[0]).toMatchObject({ fromPort: 'left', fromAt: 0.25 });
  });

  it('writes the labels of a line where they sit, middle and ends', async () => {
    const read = await back({
      version: 1,
      nodes: [
        { id: 'a', x: 0, y: 0, w: 100, h: 50 },
        { id: 'b', x: 400, y: 0, w: 100, h: 50 },
      ],
      edges: [
        {
          id: 'e',
          from: 'a',
          to: 'b',
          label: 'owns',
          fromLabel: '1',
          toLabel: 'many',
        },
      ],
    });
    expect(read.warnings).toEqual([]);
    expect(read.doc.edges[0]).toMatchObject({
      label: 'owns',
      fromLabel: '1',
      toLabel: 'many',
    });
  });

  it('writes a message on a lifeline from its stem', async () => {
    const out = await toDrawio({
      version: 1,
      kind: 'sequence',
      nodes: [
        { id: 'a', shape: 'lifeline', label: 'A' },
        { id: 'b', shape: 'lifeline', label: 'B' },
      ],
      edges: [{ id: 'm', from: 'a', to: 'b', variant: 'message', label: 'hi' }],
    });
    const style = styleOf(cells(out.text).get('m'));
    expect(style.get('exitX')).toBe('0.5');
    expect(style.get('exitPerimeter')).toBe('0');
    expect(styleOf(cells(out.text).get('a')).get('shape')).toBe('umlLifeline');
  });
});

describe('frames and groups', () => {
  it('writes frames and groups as containers with their members inside them', async () => {
    const doc: DiagramDoc = {
      version: 1,
      nodes: [
        { id: 'a', label: 'A', group: 'inner' },
        { id: 'b', label: 'B', group: 'outer' },
        { id: 'c', label: 'C', group: 'loose' },
        { id: 'd', label: 'D', group: 'loose' },
      ],
      edges: [{ id: 'ab', from: 'a', to: 'b' }],
      groups: [
        { id: 'outer', label: 'Outer' },
        { id: 'inner', label: 'Inner', group: 'outer' },
        { id: 'loose', frame: false },
      ],
    };
    const out = await toDrawio(doc);
    const c = cells(out.text);
    expect(c.get('a')?.attrs.get('parent')).toBe('inner');
    expect(c.get('inner')?.attrs.get('parent')).toBe('outer');
    expect(c.get('b')?.attrs.get('parent')).toBe('outer');
    expect(c.get('c')?.attrs.get('parent')).toBe('loose');
    expect(styleOf(c.get('loose')).has('group')).toBe(true);
    const read = (await fromDrawio(out.text)) as DrawioImported;
    const groups = new Map(read.doc.groups?.map(g => [g.id, g]));
    expect(groups.get('inner')).toMatchObject({
      label: 'Inner',
      group: 'outer',
    });
    expect(groups.get('loose')?.frame).toBe(false);
    expect(read.doc.nodes.map(n => [n.id, n.group])).toEqual([
      ['a', 'inner'],
      ['b', 'outer'],
      ['c', 'loose'],
      ['d', 'loose'],
    ]);
  });

  it('writes a stack as it is laid out, with its rule left out', async () => {
    const out = await toDrawio({
      version: 1,
      nodes: [
        { id: 'a', label: 'One', group: 's' },
        { id: 'b', label: 'Two', group: 's' },
      ],
      edges: [],
      groups: [
        { id: 's', label: 'Stack', x: 0, y: 0, layout: { name: 'stack' } },
      ],
    });
    // Its whole effect is in the places written, so nothing is said.
    expect(out.warnings).toEqual([]);
    const read = (await fromDrawio(out.text)) as DrawioImported;
    const [a, b] = read.doc.nodes;
    expect(a?.x).toBe(b?.x);
    expect((b?.y ?? 0) > (a?.y ?? 0)).toBe(true);
  });

  it('says a hidden frame is written as a group that is not drawn', async () => {
    const out = await toDrawio({
      version: 1,
      nodes: [{ id: 'a', group: 'g' }],
      edges: [],
      groups: [{ id: 'g', label: 'G', hidden: true }],
    });
    expect(out.warnings.find(w => w.code === 'not-reimported')?.id).toBe('g');
    const read = (await fromDrawio(out.text)) as DrawioImported;
    expect(read.doc.nodes[0]?.hidden).toBeUndefined();
  });

  it("says a locked group's members read back locked", async () => {
    const out = await toDrawio({
      version: 1,
      nodes: [{ id: 'a', group: 'g' }],
      edges: [],
      groups: [{ id: 'g', locked: true }],
    });
    expect(out.warnings.map(w => w.code)).toContain('not-reimported');
    const read = (await fromDrawio(out.text)) as DrawioImported;
    expect(read.doc.nodes[0]?.locked).toBe(true);
    expect(read.doc.groups?.[0]?.locked).toBe(true);
  });
});

describe('text', () => {
  it('keeps every character a label has, entities and line breaks included', async () => {
    const label = 'a & b <c> "d"\nسطر ثانٍ 😀';
    const read = await back(placed([{ id: 'n', label, x: 0, y: 0 }]));
    expect(read.doc.nodes[0]?.label).toBe(label);
  });

  it('says once when a label has spaces draw.io does not keep', async () => {
    const out = await toDrawio(
      placed([
        { id: 'a', label: 'a  b\nc', x: 0, y: 0 },
        { id: 'b', label: ' x\n y', x: 200, y: 0 },
      ])
    );
    const said = out.warnings.filter(w => w.code === 'not-reimported');
    expect(said.map(w => w.id)).toEqual(['a']);
  });

  it('leaves out characters XML cannot hold, and says so', async () => {
    const out = await toDrawio(
      placed([{ id: 'a', label: 'bell\u0007', x: 0, y: 0 }])
    );
    expect(readXml(out.text).complete).toBe(true);
    expect(out.warnings.map(w => w.code)).toContain('dropped');
    const read = (await fromDrawio(out.text)) as DrawioImported;
    expect(read.doc.nodes[0]?.label).toBe('bell');
  });
});

describe('the colours the picture draws', () => {
  const doc: DiagramDoc = {
    version: 1,
    nodes: [
      { id: 'a', label: 'A', group: 'g' },
      { id: 'b', label: 'B', style: { color: 'teal', fill: '#ffeedd' } },
      { id: 't', shape: 'text', label: 'Note' },
      { id: 'c', label: 'Order', compartments: [['+id'], ['+pay()']] },
    ],
    edges: [{ id: 'e', from: 'a', to: 'b', label: 'goes' }],
    groups: [{ id: 'g', label: 'Frame' }],
  };

  it('are written by default for what the document leaves to the theme, from the theme given', async () => {
    const out = await toDrawio(doc);
    const c = cells(out.text);
    const a = styleOf(c.get('a'));
    expect(a.get('fillColor')).toMatch(/^#[0-9a-f]{6}$/);
    expect(a.get('strokeColor')).toBe(DEFAULT_THEME.light.palette.slate);
    expect(a.get('fontColor')).toBe(DEFAULT_THEME.light.ink);
    // What the document states wins over the picture.
    const b = styleOf(c.get('b'));
    expect(b.get('fillColor')).toBe('#ffeedd');
    expect(b.get('strokeColor')).toBe(DEFAULT_THEME.light.palette.teal);
    // A label with no box keeps no box.
    const t = styleOf(c.get('t'));
    expect([t.get('fillColor'), t.get('strokeColor')]).toEqual([
      'none',
      'none',
    ]);
    const frame = styleOf(c.get('g'));
    expect(frame.get('fillColor')).toMatch(/^#[0-9a-f]{6}$/);
    expect(frame.get('fontColor')).toMatch(/^#[0-9a-f]{6}$/);
    const e = styleOf(c.get('e'));
    expect(e.get('strokeColor')).toBe(DEFAULT_THEME.light.edge);
    expect(e.get('labelBackgroundColor')).toBe(DEFAULT_THEME.light.background);
    expect(styleOf(c.get('c')).get('swimlaneFillColor')).toMatch(/^#/);
    expect(out.text).toContain(
      `background="${DEFAULT_THEME.light.background}"`
    );

    const dark = createTheme({ light: { edge: '#123456' } });
    const themed = cells((await toDrawio(doc, { theme: dark })).text);
    expect(styleOf(themed.get('e')).get('strokeColor')).toBe('#123456');
  });

  it('read back stated in the document', async () => {
    const read = (await fromDrawio(
      (
        await toDrawio(doc)
      ).text
    )) as DrawioImported;
    expect(read.doc.nodes[0]?.style).toMatchObject({
      color: DEFAULT_THEME.light.palette.slate,
      textColor: DEFAULT_THEME.light.ink,
    });
  });

  it('are left to draw.io with themeColors off, as the document says them', async () => {
    const out = await toDrawio(doc, { themeColors: false });
    const a = styleOf(cells(out.text).get('a'));
    expect(
      a.has('fillColor') || a.has('strokeColor') || a.has('fontColor')
    ).toBe(false);
    expect(out.text).not.toContain('background=');
  });
});

describe('what is said to be lost', () => {
  it('says nothing of fields whose whole effect is in the places written', async () => {
    const out = await toDrawio({
      version: 1,
      kind: 'sequence',
      direction: 'LR',
      nodes: [
        { id: 'a', shape: 'lifeline', label: 'A', destroyAt: 1 },
        { id: 'b', shape: 'lifeline', label: 'B', createAt: 0 },
        {
          id: 'n',
          shape: 'note',
          label: 'Note',
          lifeline: 'a',
          noteSide: 'right',
        },
      ],
      edges: [
        {
          id: 'm',
          from: 'a',
          to: 'b',
          variant: 'message',
          messageType: 'async',
        },
        {
          id: 'r',
          from: 'b',
          to: 'a',
          variant: 'message',
          messageType: 'return',
        },
      ],
    });
    expect(out.warnings.filter(w => w.code === 'dropped')).toEqual([]);
  });

  it('still says what is really lost', async () => {
    const out = await toDrawio({
      version: 1,
      meta: { app: 1 },
      nodes: [
        { id: 'a', name: 'Alpha', x: 0, y: 0 },
        { id: 'b', backdrop: true, x: 200, y: 0 },
      ],
      edges: [],
    });
    const said = out.warnings
      .filter(w => w.code === 'dropped')
      .map(w => w.message);
    expect(said).toHaveLength(3);
    for (const what of ['meta', 'display names', 'backdrop'])
      expect(
        said.some(m => m.includes(what)),
        what
      ).toBe(true);
  });
});

describe('a fill that fades into a second colour', () => {
  const doc: DiagramDoc = {
    version: 1,
    groups: [
      {
        id: 'zone',
        label: 'Zone',
        style: {
          fill: '#fef3c7',
          gradient: '#fecaca',
          gradientDirection: 'right',
        },
      },
    ],
    nodes: [
      {
        id: 'down',
        group: 'zone',
        style: { fill: '#dae8fc', gradient: '#7ea6e0' },
      },
      {
        id: 'up',
        style: { fill: 'sky', gradient: 'violet', gradientDirection: 'top' },
      },
      {
        id: 'left',
        style: {
          fill: '#dae8fc',
          gradient: '#7ea6e0',
          gradientDirection: 'left',
        },
      },
      {
        id: 'clear',
        style: { fill: '#dae8fc80', gradient: '#7ea6e0' },
      },
      { id: 'soft', style: { gradient: '#7ea6e0' } },
    ],
    edges: [],
  };

  it('writes gradientColor and the side it reaches', async () => {
    const written = await toDrawio(doc);
    const c = cells(written.text);
    expect(styleOf(c.get('down')).get('gradientColor')).toBe('#7ea6e0');
    expect(styleOf(c.get('down')).has('gradientDirection')).toBe(false);
    expect(styleOf(c.get('up')).get('gradientDirection')).toBe('north');
    expect(styleOf(c.get('up')).get('gradientColor')).toBe(
      DEFAULT_THEME.light.palette.violet
    );
    expect(styleOf(c.get('left')).get('gradientDirection')).toBe('west');
    expect(styleOf(c.get('zone')).get('gradientDirection')).toBe('east');
    // A node with no fill of its own starts from the colour drawn.
    expect(styleOf(c.get('soft')).get('fillColor')).toMatch(/^#[0-9a-f]{6}$/);
    expect(styleOf(c.get('soft')).get('gradientColor')).toBe('#7ea6e0');
    // One opacity for both colours, said once.
    expect(
      written.warnings.filter(
        w => w.id === 'clear' && w.message.includes('second colour')
      )
    ).toHaveLength(1);
  });

  it('reads back as written', async () => {
    const written = await toDrawio(doc, { themeColors: false });
    const read = await fromDrawio(written.text);
    if (read.status !== 'ok') throw new Error(read.status);
    const style = (id: string) =>
      read.doc.nodes.find(n => n.id === id)?.style ?? {};
    expect(style('down')).toMatchObject({
      fill: '#dae8fc',
      gradient: '#7ea6e0',
    });
    expect(style('up')).toMatchObject({
      gradient: DEFAULT_THEME.light.palette.violet,
      gradientDirection: 'top',
    });
    expect(style('left').gradientDirection).toBe('left');
    expect(style('clear')).toMatchObject({
      fill: '#dae8fc80',
      gradient: '#7ea6e080',
    });
    expect(read.doc.groups?.find(g => g.id === 'zone')?.style).toMatchObject({
      gradient: '#fecaca',
      gradientDirection: 'right',
    });
  });
});
