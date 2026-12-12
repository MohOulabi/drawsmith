import { afterAll, describe, expect, it } from 'vitest';
import { coerceDoc } from '../coerce';
import { moveBy } from '../commands/geometry';
import { unitOf } from '../commands/model';
import { pure } from '../commands/test-commands';
import type { NodeBox } from '../geometry/types';
import { layoutDoc } from '../layout';
import { testSizes } from '../layout/test-sizes';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramNode,
  Point,
} from '../model/types';
import { validateDoc } from '../schema';
import { lineCrossings } from '../shapes/outline';
import { placedOutline } from '../shapes/placed';
import { shapeRegistry } from '../shapes/registry';
import {
  DRAWIO_WARNING_CODES,
  type DrawioImported,
  type DrawioResult,
  type DrawioWarningCode,
  fromDrawio,
} from '.';
import { startDrawio } from './start';
import {
  compressFile,
  compressPage,
  DRAWIO_FIXTURES,
  fixture,
} from './test-helpers';

/** Every code a test below met, to hold the list of codes to the tests. */
const seen = new Set<DrawioWarningCode>();

async function read(
  text: string,
  options?: Parameters<typeof fromDrawio>[1]
): Promise<DrawioResult> {
  const result = await fromDrawio(text, options);
  for (const w of result.warnings) seen.add(w.code);
  return result;
}

async function readOk(name: string): Promise<DrawioImported> {
  const result = await read(fixture(name));
  expect(result.status).toBe('ok');
  return result as DrawioImported;
}

function node(doc: DiagramDoc, id: string): DiagramNode {
  const found = doc.nodes.find(n => n.id === id);
  if (!found) throw new Error(`no node ${id}`);
  return found;
}

function edge(doc: DiagramDoc, id: string): DiagramEdge {
  const found = doc.edges.find(e => e.id === id);
  if (!found) throw new Error(`no edge ${id}`);
  return found;
}

function codesOf(result: DrawioResult, id?: string): string[] {
  return result.warnings
    .filter(w => id === undefined || w.id === id)
    .map(w => w.code);
}

describe('every fixture', () => {
  it.each(DRAWIO_FIXTURES)(
    '%s reads to a valid document that coerceDoc keeps',
    async name => {
      const { doc } = await readOk(name);
      // Every document says where it was read from.
      expect(doc.notation).toEqual({ name: 'drawio' });
      expect(validateDoc(doc).ok).toBe(true);
      const coerced = coerceDoc(doc);
      expect(coerced.notes).toEqual([]);
      expect(coerced.doc).toEqual(doc);
      // Every node is placed, so nothing is laid out afresh.
      for (const n of doc.nodes) {
        expect(n.x).toBeTypeOf('number');
        expect(n.y).toBeTypeOf('number');
      }
    }
  );

  it.each(DRAWIO_FIXTURES)(
    '%s compressed gives the same document',
    async name => {
      const plain = await read(fixture(name));
      const compressed = await read(await compressFile(fixture(name)));
      expect(compressed).toEqual(plain);
    }
  );
});

describe('rotated shapes', () => {
  it('come out turned by their angle, with their lines attached', async () => {
    const result = await readOk('rotated.drawio');
    const { doc } = result;
    expect(node(doc, 'tilt')).toMatchObject({
      x: 240,
      y: 50,
      w: 140,
      h: 70,
      angle: 30,
    });
    // draw.io's rotation is brought into 0 up to 360.
    expect(node(doc, 'ask').angle).toBe(315);
    expect(node(doc, 'side').angle).toBe(90);
    expect(node(doc, 'inside').angle).toBe(10);
    expect(node(doc, 'start').angle).toBeUndefined();
    // A node's flips are its own, beside its angle.
    expect(node(doc, 'flipped')).toMatchObject({ flipX: true });
    expect(node(doc, 'flipped')).not.toHaveProperty('flipY');
    expect(node(doc, 'mirror')).toMatchObject({
      flipX: true,
      flipY: true,
      angle: 30,
    });
    expect(node(doc, 'tilt')).not.toHaveProperty('flipX');
    // A node's rotation and flips are no longer dropped; a direction and a
    // group's rotation and flip still are, each named.
    for (const id of ['tilt', 'ask', 'side', 'inside', 'mirror'])
      expect(codesOf(result, id), id).toEqual([]);
    const said = (id: string) =>
      result.warnings.find(w => w.id === id && w.code === 'style-dropped')
        ?.message ?? '';
    expect(said('flipped')).not.toContain('the flip');
    expect(said('flipped')).toContain('direction=south');
    expect(said('tray')).toContain('the rotation');
    expect(said('tray')).toContain('the flip');
    expect(doc.groups?.find(g => g.id === 'tray')).not.toHaveProperty('flipX');
    expect(doc.groups?.find(g => g.id === 'tray')).not.toHaveProperty('angle');

    // Drawn from its places, every line ends on its node's turned outline.
    const out = await layoutDoc(doc, testSizes(doc));
    if (!out.ok) throw new Error(out.reason);
    const g = out.geometry;
    const box = (id: string) => g.nodes.find(n => n.id === id) as NodeBox;
    expect(box('tilt').angle).toBe(30);
    const shapes = shapeRegistry();
    for (const e of doc.edges) {
      expect(e.from).not.toBe('');
      const path = g.edges.find(x => x.id === e.id);
      if (!path) throw new Error(e.id);
      for (const [id, at, from] of [
        [e.from, path.points[0], path.points[1]],
        [e.to, path.points.at(-1), path.points.at(-2)],
      ] as const) {
        const n = node(doc, id);
        const polys = placedOutline(shapes.get(n.shape), n, box(id));
        const p = at as Point;
        const q = from as Point;
        const ts = lineCrossings(polys, q, { x: p.x - q.x, y: p.y - q.y });
        expect(
          ts.some(x => Math.abs(x - 1) < 0.01),
          `${e.id} at ${id}`
        ).toBe(true);
      }
    }
  });
});

describe('a flowchart', () => {
  it('keeps every box, line, label and position', async () => {
    const { doc, warnings, page, pages } = await readOk('flowchart.drawio');
    expect(page).toEqual({ index: 0, name: 'Order flow' });
    expect(pages).toHaveLength(1);
    expect(doc.nodes.map(n => n.id)).toEqual([
      'start',
      'check',
      'pack',
      'wait',
      'ship',
      'db',
      'done',
    ]);
    expect(doc.edges).toHaveLength(6);
    expect(node(doc, 'start')).toEqual({
      id: 'start',
      label: 'Order received',
      x: 160,
      y: 40,
      w: 160,
      h: 50,
      shape: 'stadium',
      style: { fill: '#d5e8d4', color: '#82b366', strokeWidth: 2 },
    });
    expect(node(doc, 'check').shape).toBe('diamond');
    expect(node(doc, 'pack')).toMatchObject({
      shape: 'round',
      style: { fontSize: 14, fontWeight: 700 },
    });
    // arcSize 50 is a pill.
    expect(node(doc, 'wait')).toMatchObject({
      shape: 'stadium',
      style: { textColor: '#994c00', align: 'left', valign: 'top' },
    });
    expect(node(doc, 'ship').shape).toBe('parallelogram');
    expect(node(doc, 'db').shape).toBe('cylinder');
    expect(node(doc, 'done').shape).toBe('ellipse');
    // A dashed outline is the node's own.
    expect(node(doc, 'done').style).toEqual({ dash: true });
    expect(edge(doc, 'e2')).toEqual({
      id: 'e2',
      from: 'check',
      to: 'pack',
      label: 'yes',
      routing: 'orthogonal',
    });
    expect(edge(doc, 'e3')).toMatchObject({
      dash: true,
      style: { color: '#b85450', textColor: '#b85450' },
    });
    // No edge style is a straight line; an open head stays open.
    expect(edge(doc, 'e5')).toMatchObject({
      routing: 'straight',
      toHead: 'open',
    });
    // A hollow block, a filled oval at the start.
    expect(edge(doc, 'e6')).toMatchObject({
      toHead: 'triangle',
      fromHead: 'dot',
    });
    expect(warnings).toEqual([]);
  });
});

describe('looks', () => {
  it('reads shadows and whole-shape opacity as the elements own, and says only what is still left out', async () => {
    const result = await readOk('looks.drawio');
    const { doc } = result;
    // draw.io's one shadow is the default theme's first, whatever its
    // colour, offset, blur and opacity keys say; no warning names it.
    for (const id of ['plan', 'shop', 'think'])
      expect(node(doc, id).style?.shadow, id).toBe('low');
    expect(result.warnings.filter(w => w.message.includes('shadow'))).toEqual([
      expect.objectContaining({ code: 'style-dropped', id: 'weigh' }),
    ]);
    // `opacity` is the element's; a colour keeps only its own opacity.
    expect(node(doc, 'faded').style).toMatchObject({
      fill: '#f8cecc80',
      color: '#b85450',
      opacity: 0.4,
    });
    expect(codesOf(result, 'faded')).toEqual([]);
    expect(doc.groups?.find(g => g.id === 'desk')?.style).toMatchObject({
      shadow: 'low',
      opacity: 0.7,
    });
    expect(codesOf(result, 'desk')).toEqual([]);
    // The label's ground is the line's own.
    expect(edge(doc, 'go').style).toEqual({
      opacity: 0.6,
      labelFill: '#cccccc',
    });
    expect(codesOf(result, 'go')).toEqual([]);
    // A line has no shadow, so it is still named.
    expect(edge(doc, 'weigh').style?.opacity).toBeUndefined();
    expect(codesOf(result, 'weigh')).toEqual(['style-dropped']);
  });

  it("reads draw.io's label inset as a node's padding", async () => {
    const { doc } = await readOk('looks.drawio');
    expect(node(doc, 'wide').style?.padding).toBe(12);
    // Each side's key is added to `spacing`, 2 when not written.
    expect(node(doc, 'left').style?.padding).toEqual({
      t: 0,
      r: 2,
      b: 2,
      l: 12,
    });
    expect(node(doc, 'plan').style?.padding).toBeUndefined();
  });

  it('names what the document still has no place for, one warning per cell', async () => {
    const result = await readOk('looks.drawio');
    const said = (id: string) =>
      result.warnings
        .filter(w => w.id === id)
        .map(w => [w.code, w.message.slice(w.message.indexOf(': ') + 2)]);
    // A fill that fades into a second colour is the node's own.
    for (const id of ['plan', 'shop', 'think'])
      expect(said(id), id).toEqual([]);
    expect(node(result.doc, 'plan').style).toMatchObject({
      fill: '#dae8fc',
      gradient: '#7ea6e0',
    });
    expect(node(result.doc, 'plan').style?.gradientDirection).toBeUndefined();
    // draw.io's italic is the style's own now
    expect(said('aside')).toEqual([]);
    expect(node(result.doc, 'aside').style?.italic).toBe(true);
    // A named family is kept as written, its source never read, and
    // nothing is said of it.
    expect(node(result.doc, 'plan').style?.font).toBe('Recursive');
    expect(result.warnings.some(w => /Recursive|font/i.test(w.message))).toBe(
      false
    );
  });

  it('reads each way a fill fades, and names what it cannot keep', async () => {
    const result = await readOk('gradients.drawio');
    const { doc } = result;
    const said = (id: string) =>
      result.warnings
        .filter(w => w.id === id)
        .map(w => w.message.slice(w.message.indexOf(': ') + 2));
    expect(node(doc, 'down').style).toMatchObject({
      fill: '#dae8fc',
      gradient: '#7ea6e0',
    });
    expect(node(doc, 'down').style?.gradientDirection).toBeUndefined();
    expect(node(doc, 'up').style?.gradientDirection).toBe('top');
    expect(node(doc, 'across').style?.gradientDirection).toBe('right');
    expect(node(doc, 'back').style?.gradientDirection).toBe('left');
    // The fill's opacity is the second colour's too.
    expect(node(doc, 'see-through').style).toMatchObject({
      fill: '#d5e8d480',
      gradient: '#97d07780',
    });
    // Nothing filled, nothing faded.
    expect(node(doc, 'bare').style?.gradient).toBeUndefined();
    for (const id of ['down', 'up', 'across', 'back', 'see-through', 'bare'])
      expect(said(id), id).toEqual([]);
    // A round gradient is drawn top to bottom and named.
    expect(node(doc, 'round').style?.gradient).toBe('#ffd966');
    expect(said('round')).toEqual(['gradientDirection=radial is not carried.']);
    // A plain container fades; a swimlane's band and a line do not.
    expect(doc.groups?.find(g => g.id === 'box')?.style).toMatchObject({
      fill: '#f5f5f5',
      gradient: '#b3b3b3',
      gradientDirection: 'right',
    });
    expect(said('box')).toEqual([]);
    expect(
      doc.groups?.find(g => g.id === 'lane')?.style?.gradient
    ).toBeUndefined();
    expect(said('lane')).toEqual(['the gradient is not carried.']);
    expect(said('line')).toEqual(['the gradient is not carried.']);
  });

  it('reads a group of draw.io round the whole page as a plain group that is not drawn', async () => {
    const { doc } = await readOk('looks.drawio');
    expect(doc.groups?.find(g => g.id === 'week')).toEqual({
      id: 'week',
      frame: false,
      x: 20,
      y: 20,
      w: 640,
      h: 420,
    });
    // Its members are placed absolutely, and nothing locks or hides them.
    expect(node(doc, 'plan')).toMatchObject({ group: 'week', x: 40, y: 40 });
    expect(doc.groups?.find(g => g.id === 'desk')).toMatchObject({
      group: 'week',
    });
    for (const n of doc.nodes) {
      expect(n.locked, n.id).toBeUndefined();
      expect(n.hidden, n.id).toBeUndefined();
    }
    // A press takes the group first, as draw.io's first click does;
    // inside it a shape is its own, and moves alone.
    expect(unitOf(doc, 'plan', null)).toBe('week');
    expect(unitOf(doc, 'plan', 'week')).toBe('plan');
    const moved = pure(
      doc,
      moveBy,
      { by: { x: 10, y: 5 } },
      {
        selection: ['plan'],
      }
    ).doc;
    expect(node(moved, 'plan')).toMatchObject({ x: 50, y: 45 });
    expect(node(moved, 'shop')).toMatchObject({ x: 260, y: 40 });
  });
});

describe('containers', () => {
  it('reads containers, swimlanes and groups with their members placed absolutely', async () => {
    const result = await readOk('containers.drawio');
    const { doc } = result;
    expect(doc.groups?.map(g => g.id)).toEqual([
      'lane',
      'shelf',
      'billing',
      'grp',
      'archive',
      'zone',
    ]);
    const lane = doc.groups?.find(g => g.id === 'lane');
    expect(lane).toEqual({
      id: 'lane',
      label: 'Warehouse',
      x: 40,
      y: 40,
      w: 300,
      h: 200,
      style: { color: '#6c8ebf', fill: '#f5f9ff' },
    });
    // Nested: the shelf is in the lane, the bin in the shelf, each place
    // made absolute through both.
    expect(doc.groups?.find(g => g.id === 'shelf')).toMatchObject({
      group: 'lane',
      x: 200,
      y: 90,
    });
    expect(node(doc, 'bin')).toMatchObject({ group: 'shelf', x: 210, y: 130 });
    expect(node(doc, 'pick')).toMatchObject({ group: 'lane', x: 60, y: 90 });
    expect(node(doc, 'invoice')).toMatchObject({
      group: 'billing',
      x: 420,
      y: 80,
      shape: 'document',
    });
    // A group of draw.io's is a group that is not drawn.
    expect(doc.groups?.find(g => g.id === 'grp')).toMatchObject({
      frame: false,
    });
    expect(node(doc, 'b')).toMatchObject({ group: 'grp', x: 160, y: 320 });
    // A bend inside a group is relative to the group.
    expect(edge(doc, 'ab').waypoints).toEqual([{ x: 140, y: 410 }]);
    expect(doc.groups?.find(g => g.id === 'archive')).toMatchObject({
      collapsed: true,
    });
    expect(edge(doc, 'e2')).toMatchObject({ from: 'b', to: 'lane' });
    expect(edge(doc, 'e2').toPort).toBeUndefined();
    expect(codesOf(result, 'e2')).toEqual(['connection-point-dropped']);
    expect(codesOf(result, 'zone')).toEqual(['approximate-container']);
    expect(codesOf(result, 'lane')).toEqual(['style-dropped']);
  });
});

describe('connections', () => {
  it('maps fixed points, bends, heads, routing and labels along a line', async () => {
    const result = await readOk('connections.drawio');
    const { doc } = result;
    expect(edge(doc, 'c1')).toEqual({
      id: 'c1',
      from: 'n1',
      to: 'n2',
      label: 'places',
      fromPort: 'right',
      fromAt: 0.25,
      toPort: 'left',
      toAt: 0.75,
      routing: 'orthogonal',
    });
    // A point inside the box is left to the router; a point on a side kept.
    expect(edge(doc, 'c2').fromPort).toBeUndefined();
    expect(edge(doc, 'c2')).toMatchObject({ toPort: 'top', toAt: 0.25 });
    expect(codesOf(result, 'c2')).toEqual(['connection-point-dropped']);
    expect(edge(doc, 'c3')).toMatchObject({
      fromPort: 'right',
      fromAt: 0.5,
      waypoints: [
        { x: 540, y: 70 },
        { x: 540, y: 270 },
      ],
    });
    expect(codesOf(result, 'c3')).toEqual(['style-dropped']);
    expect(edge(doc, 'c4')).toMatchObject({
      routing: 'curved',
      label: 'has\nowns',
      fromLabel: '1',
      toLabel: '*',
      waypoints: [{ x: 260, y: 200 }],
    });
    expect(codesOf(result, 'c4')).toEqual(['labels-joined']);
    expect(edge(doc, 'c5')).toMatchObject({
      routing: 'orthogonal',
      fromHead: 'one',
      toHead: 'zeroOrMany',
    });
    expect(codesOf(result, 'c5')).toEqual(['approximate-routing']);
    // A loose end on a border is anchored there; one in open space, or on
    // another line, leaves the line out.
    expect(edge(doc, 'c7')).toMatchObject({
      from: 'n2',
      fromPort: 'bottom',
      fromAt: 0.5,
      to: 'n4',
      toHead: 'diamondFilled',
    });
    expect(doc.edges.map(e => e.id)).not.toContain('c6');
    expect(doc.edges.map(e => e.id)).not.toContain('c8');
    expect(codesOf(result, 'c6')).toEqual(['free-end']);
    expect(codesOf(result, 'c8')).toEqual(['free-end']);
    expect(edge(doc, 'c9')).toMatchObject({ fromHead: 'oneOrMany' });
    expect(edge(doc, 'c9').toHead).toBeUndefined();
    expect(codesOf(result, 'c9')).toEqual([
      'approximate-routing',
      'approximate-head',
      'approximate-head',
    ]);
  });
});

describe('HTML labels', () => {
  it('reduces HTML to text and line breaks, with one warning', async () => {
    const result = await readOk('html-labels.drawio');
    const { doc } = result;
    expect(node(doc, 'title').label).toBe('Payment service\nv2');
    expect(node(doc, 'lines').label).toBe(
      'First line\nSecond line\nTom & Jerry <3'
    );
    expect(node(doc, 'plain').label).toBe('Plain\ntwo lines <not a tag>');
    expect(node(doc, 'list')).toMatchObject({
      label: 'one\ntwo',
      style: { strokeWidth: 0, fill: '#ffffff00', align: 'left' },
    });
    expect(node(doc, 'list').shape).toBeUndefined();
    expect(edge(doc, 'arrow').label).toBe('calls');
    expect(
      result.warnings.filter(w => w.code === 'formatting-reduced')
    ).toHaveLength(1);
    // A wrapper's id, label and link are read; an unsafe link is not.
    expect(node(doc, 'docs')).toMatchObject({
      label: 'Docs',
      shape: 'note',
      link: 'https://example.com/docs',
    });
    expect(codesOf(result, 'docs')).toEqual(['unsupported-feature']);
    expect(node(doc, 'bad-link').link).toBeUndefined();
    expect(codesOf(result, 'bad-link')).toEqual(['unsafe-link']);
  });

  it('gives a node the first link of its label and says of the others', async () => {
    const value =
      '&lt;a href=&quot;https://example.com/a&quot;&gt;A&lt;/a&gt; or &lt;a href=&quot;https://example.com/b&quot;&gt;B&lt;/a&gt;';
    const result = (await read(
      `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="two" value="${value}" style="html=1;" vertex="1" parent="1"><mxGeometry width="80" height="40" as="geometry"/></mxCell></root></mxGraphModel>`
    )) as DrawioImported;
    expect(node(result.doc, 'two').link).toBe('https://example.com/a');
    expect(node(result.doc, 'two').labelRuns).toEqual([
      { text: 'A or ' },
      { text: 'B', link: 'https://example.com/b' },
    ]);
    expect(codesOf(result, 'two')).toEqual(['extra-links']);
  });
});

describe('pages and layers', () => {
  it('reads the first page, flattens layers and keeps their visibility', async () => {
    const result = await readOk('pages-layers.drawio');
    const { doc } = result;
    expect(result.pages.map(p => p.name)).toEqual([
      'Overview',
      'Details',
      'Empty',
    ]);
    expect(doc.nodes.map(n => n.id)).toEqual(['web', 'api', 'hint', 'draft']);
    expect(node(doc, 'hint').locked).toBe(true);
    expect(node(doc, 'draft').hidden).toBe(true);
    expect(doc.background).toBe('#ffffff');
    expect(codesOf(result)).toEqual(['other-pages', 'layers-flattened']);
    expect(result.warnings[0]?.message).toContain('"Details", "Empty"');
  });

  it('reads a page chosen by index or name', async () => {
    const byIndex = (await read(fixture('pages-layers.drawio'), {
      page: 1,
    })) as DrawioImported;
    expect(byIndex.page).toEqual({ index: 1, name: 'Details' });
    expect(byIndex.doc.nodes.map(n => n.id)).toEqual(['db']);
    const byName = await read(fixture('pages-layers.drawio'), {
      page: 'Details',
    });
    expect(byName).toEqual(byIndex);
    const empty = (await read(fixture('pages-layers.drawio'), {
      page: 'Empty',
    })) as DrawioImported;
    expect(empty.doc.nodes).toEqual([]);
  });

  it('reads the first page when the one asked for is not there', async () => {
    const result = (await read(fixture('pages-layers.drawio'), {
      page: 'Nope',
    })) as DrawioImported;
    expect(result.page.index).toBe(0);
    expect(codesOf(result)[0]).toBe('page-not-found');
    const out = (await read(fixture('pages-layers.drawio'), {
      page: 7,
    })) as DrawioImported;
    expect(out.page.index).toBe(0);
  });
});

describe('shapes', () => {
  it('maps known shapes, approximates some and draws unknown ones as rectangles', async () => {
    const result = await readOk('shapes.drawio');
    const { doc } = result;
    expect(node(doc, 'lambda').shape).toBeUndefined();
    expect(codesOf(result, 'lambda')).toEqual(['unknown-shape']);
    expect(result.warnings.find(w => w.id === 'lambda')?.message).toContain(
      'mxgraph.aws4.resourceIcon'
    );
    expect(node(doc, 'logo').shape).toBeUndefined();
    expect(codesOf(result, 'logo')).toEqual(['image-not-carried']);
    // The figure's box takes its label's row under it, about its middle.
    expect(node(doc, 'user')).toMatchObject({
      shape: 'icon',
      icon: 'actor',
      x: 273,
      y: 40,
      w: 84,
      h: 88,
    });
    expect(codesOf(result, 'user')).toEqual(['approximate-shape']);
    expect(node(doc, 'cloud').shape).toBe('cloud');
    expect(node(doc, 'hex')).toMatchObject({ shape: 'hexagon', angle: 90 });
    expect(codesOf(result, 'hex')).toEqual([]);
    // The whole shape's opacity and its shadow are the node's own.
    expect(node(doc, 'note')).toMatchObject({
      shape: 'note',
      style: { fill: '#fff2cc', opacity: 0.5, shadow: 'low' },
    });
    expect(codesOf(result, 'note')).not.toContain('style-dropped');
    expect(node(doc, 'pkg').shape).toBe('package');
    expect(node(doc, 'text')).toMatchObject({
      style: { strokeWidth: 0, fill: '#ffffff00' },
    });
    expect(codesOf(result, 'weird')).toEqual([
      'unknown-shape',
      'invalid-value',
    ]);
  });

  it('reads class and entity boxes as compartments, and lines to their rows to the box', async () => {
    const result = await readOk('shapes.drawio');
    const { doc } = result;
    expect(node(doc, 'class')).toEqual({
      id: 'class',
      label: 'Order',
      x: 40,
      y: 360,
      w: 160,
      h: 112,
      compartments: [['+ id: number'], ['+ total(): number', '+ ship(): void']],
      style: { fontWeight: 700 },
    });
    expect(node(doc, 'table').compartments).toEqual([['PK\tid', '\tname']]);
    expect(
      doc.nodes.some(n => n.id.startsWith('class-') || n.id.startsWith('row'))
    ).toBe(false);
    expect(edge(doc, 'has')).toMatchObject({
      from: 'class',
      to: 'table',
      fromHead: 'one',
      toHead: 'oneOrMany',
    });
    expect(codesOf(result, 'has')).toEqual([
      'end-moved',
      'end-moved',
      'approximate-routing',
    ]);
  });

  it('renames repeated and missing ids, and reads a parent loop at the top', async () => {
    const result = await readOk('shapes.drawio');
    const { doc } = result;
    const ids = doc.nodes.map(n => n.id);
    expect(ids).toContain('note:1');
    expect(ids).toContain('cell:2');
    expect(codesOf(result, 'note')).toContain('duplicate-id');
    expect(codesOf(result)).toContain('renamed-id');
    expect(codesOf(result, 'loop-a')).toEqual(['parent-cycle']);
    expect(node(doc, 'loop-b')).toMatchObject({
      group: 'loop-a',
      x: 20,
      y: 20,
    });
  });
});

describe('what is not a diagram', () => {
  it('says empty, not draw.io, or unsupported, and never throws', async () => {
    expect(await read('')).toEqual({
      status: 'empty',
      reason: 'empty',
      warnings: [],
    });
    expect(await read('flowchart LR\n a --> b')).toMatchObject({
      status: 'empty',
      reason: 'not-drawio',
    });
    expect(await read(fixture('wrong-root.xml'))).toEqual({
      status: 'unsupported',
      root: 'svg',
      warnings: [],
    });
    expect(await read(fixture('library.xml'))).toMatchObject({
      status: 'unsupported',
      root: 'mxlibrary',
    });
  });

  it('reads what a truncated file holds, with a warning', async () => {
    const result = (await read(fixture('truncated.drawio'))) as DrawioImported;
    expect(result.status).toBe('ok');
    expect(result.doc.nodes.map(n => n.id)).toEqual([
      'start',
      'check',
      'pack',
      'wait',
      'ship',
    ]);
    expect(codesOf(result)).toEqual(['malformed-xml']);
  });

  it('reads a page on its own, and draw.io clipboard text', async () => {
    const file = fixture('flowchart.drawio');
    const model = /<mxGraphModel[\s\S]*<\/mxGraphModel>/.exec(
      file
    )?.[0] as string;
    const whole = (await read(file)) as DrawioImported;
    const alone = (await read(model)) as DrawioImported;
    expect(alone.doc).toEqual(whole.doc);
    expect(
      ((await read(encodeURIComponent(model))) as DrawioImported).doc
    ).toEqual(whole.doc);
  });

  it('cuts a huge label to the limit', async () => {
    const huge = 'x'.repeat(50_000);
    const result = (await read(
      `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="a" value="${huge}" vertex="1" parent="1"><mxGeometry width="10" height="10" as="geometry"/></mxCell></root></mxGraphModel>`
    )) as DrawioImported;
    expect(result.doc.nodes[0]?.label).toHaveLength(10_000);
    expect(codesOf(result)).toEqual(['truncated']);
  });

  it('brings far positions within the limits', async () => {
    const result = (await read(
      '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="a" vertex="1" parent="1"><mxGeometry x="1e9" y="-1e9" width="5e7" height="10" as="geometry"/></mxCell></root></mxGraphModel>'
    )) as DrawioImported;
    expect(result.doc.nodes[0]).toMatchObject({
      x: 10_000_000,
      y: -10_000_000,
      w: 1_000_000,
    });
    expect(codesOf(result)).toEqual(['value-clamped']);
  });

  it('says when a compressed page cannot be read', async () => {
    const result = (await read(
      '<mxfile><diagram name="Broken">bm90IGRlZmxhdGVk</diagram></mxfile>'
    )) as DrawioImported;
    expect(result.status).toBe('ok');
    expect(result.doc.nodes).toEqual([]);
    expect(codesOf(result)).toEqual(['page-unreadable']);
    const notBase64 = await read(
      '<mxfile><diagram name="Broken">%%%</diagram></mxfile>'
    );
    expect(codesOf(notBase64)).toEqual(['page-unreadable']);
  });

  it('reads a compressed page that holds something else as unreadable', async () => {
    const result = await read(
      `<mxfile><diagram name="Odd">${await compressPage('<svg/>')}</diagram></mxfile>`
    );
    expect(codesOf(result)).toEqual(['page-unreadable']);
  });

  it('counts warnings past the most it lists', async () => {
    const cells = Array.from(
      { length: 600 },
      (_, i) =>
        `<mxCell id="v${i}" style="shape=nope" vertex="1" parent="1"><mxGeometry width="10" height="10" as="geometry"/></mxCell>`
    ).join('');
    const result = await read(
      `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells}</root></mxGraphModel>`
    );
    expect(result.warnings).toHaveLength(501);
    expect(result.warnings.at(-1)).toMatchObject({
      code: 'too-many-warnings',
      message: '100 more warnings not shown.',
    });
  });

  it('turns a failure inside the reader into a warning', async () => {
    const broken = {
      trim(): string {
        throw new Error('broken text');
      },
    } as unknown as string;
    const started = startDrawio(broken);
    expect('done' in started && started.done).toMatchObject({
      status: 'empty',
      reason: 'not-drawio',
      warnings: [{ code: 'internal-error' }],
    });
    if ('done' in started)
      for (const w of started.done.warnings) seen.add(w.code);
  });
});

afterAll(() => {
  // Every code is reported by some test above.
  expect([...DRAWIO_WARNING_CODES].filter(c => !seen.has(c))).toEqual([]);
});
