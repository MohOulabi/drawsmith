import { afterAll, describe, expect, it } from 'vitest';
import { coerceDoc } from '../coerce';
import type { DiagramDoc, DiagramEdge, DiagramNode } from '../model/types';
import { validateDoc } from '../schema';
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
    expect(warnings.map(w => [w.code, w.id])).toEqual([
      ['style-dropped', 'done'],
    ]);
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
    expect(codesOf(result, 'docs')).toEqual([
      'style-dropped',
      'unsupported-feature',
    ]);
    expect(node(doc, 'bad-link').link).toBeUndefined();
    expect(codesOf(result, 'bad-link')).toEqual(['unsafe-link']);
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
    expect(node(doc, 'hex').shape).toBe('hexagon');
    expect(codesOf(result, 'hex')).toEqual(['style-dropped']);
    // Opacity goes into the fill's alpha; the theme's outline cannot take it.
    expect(node(doc, 'note')).toMatchObject({
      shape: 'note',
      style: { fill: '#fff2cc80' },
    });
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
    expect(node(doc, 'table').compartments).toEqual([['PK  id', 'name']]);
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
