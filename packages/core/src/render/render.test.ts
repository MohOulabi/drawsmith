import { describe, expect, it } from 'vitest';
import { here, listFiles, readText } from '../schema/test-files';
import { prepareRender, renderDiagram, writePrepared } from './render';

const FLOW = 'flowchart LR\n  A[Start] --> B{Ready?}\n  B -- yes --> C[Ship]';

describe('renderDiagram', () => {
  it('draws Mermaid text to a standalone SVG with its description', async () => {
    const result = await renderDiagram(FLOW);
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(
      result.svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')
    ).toBe(true);
    expect(result.svg).toContain(`width="${result.width}"`);
    expect(result.svg).toContain('<title id="');
    expect(result.description.title).toBe('Flowchart');
    expect(result.svg).toContain(result.description.summary);
    expect(result.doc.nodes.map(n => n.id)).toEqual(['A', 'B', 'C']);
  });

  it('lays an org chart out as a tree, stacking leaves when asked', async () => {
    const doc = {
      version: 1,
      kind: 'org',
      nodes: ['h', 'a', 'b', 'c'].map(id => ({ id, label: id })),
      edges: ['a', 'b', 'c'].map(id => ({ id: `e${id}`, from: 'h', to: id })),
    };
    const row = await prepareRender(doc);
    const stacked = await prepareRender(doc, { stackLeavesOver: 2 });
    if (row.status !== 'ok' || stacked.status !== 'ok') throw new Error('no');
    const x = (g: typeof row.geometry, id: string) =>
      g.nodes.find(n => n.id === id)?.x;
    expect(x(row.geometry, 'a')).not.toBe(x(row.geometry, 'c'));
    expect(x(stacked.geometry, 'a')).toBe(x(stacked.geometry, 'c'));
  });

  it('gives the same bytes every time', async () => {
    const a = await renderDiagram(FLOW);
    const b = await renderDiagram(FLOW);
    expect(a.status === 'ok' && b.status === 'ok').toBe(true);
    if (a.status === 'ok' && b.status === 'ok') expect(a.svg).toBe(b.svg);
  });

  it('reads a document, as an object or as JSON text', async () => {
    const doc = {
      version: 1,
      nodes: [
        { id: 'a', label: 'One' },
        { id: 'b', label: 'Two' },
      ],
      edges: [{ id: 'e', from: 'a', to: 'b' }],
    };
    const fromObject = await renderDiagram(doc);
    const fromText = await renderDiagram(JSON.stringify(doc));
    expect(fromObject.status).toBe('ok');
    if (fromObject.status === 'ok' && fromText.status === 'ok')
      expect(fromText.svg).toBe(fromObject.svg);
  });

  it('says which Mermaid type it does not draw yet', async () => {
    const result = await renderDiagram(
      'gantt\n  title Plan\n  section A\n  Task :a1, 2024-01-01, 3d'
    );
    expect(result).toMatchObject({ status: 'unsupported', keyword: 'gantt' });
  });

  it('says when there is nothing to draw', async () => {
    expect(await renderDiagram('')).toMatchObject({
      status: 'empty',
      reason: 'empty',
    });
    expect(await renderDiagram('Just a sentence.')).toMatchObject({
      status: 'empty',
      reason: 'not-mermaid',
    });
    expect(
      await renderDiagram({ version: 1, nodes: [], edges: [] })
    ).toMatchObject({ status: 'empty' });
  });

  it('says why JSON it cannot read is an error, and never throws', async () => {
    const broken = await renderDiagram('{ "nodes": [ }');
    expect(broken.status).toBe('error');
    if (broken.status === 'error')
      expect(broken.message).toMatch(/not valid JSON/);
    const notADoc = await renderDiagram('[1, 2]', { format: 'json' });
    expect(notADoc.status).toBe('error');
  });

  it('writes the colours it is asked for', async () => {
    const page = await renderDiagram(FLOW, { colors: 'page' });
    const system = await renderDiagram(FLOW, { colors: 'system' });
    const dark = await renderDiagram(FLOW, { colors: 'dark' });
    if (page.status !== 'ok' || system.status !== 'ok' || dark.status !== 'ok')
      throw new Error('not drawn');
    expect(page.svg).not.toContain('<style>');
    expect(page.svg).toContain('var(--drawsmith-');
    expect(system.svg).toContain('prefers-color-scheme:dark');
    expect(dark.svg).toContain('<style>');
    expect(dark.svg).not.toContain('prefers-color-scheme');
  });

  it('takes a title, an id prefix and a direction', async () => {
    const result = await renderDiagram(FLOW, {
      title: 'Release flow',
      idPrefix: 'page-1',
      direction: 'TB',
    });
    if (result.status !== 'ok') throw new Error('not drawn');
    expect(result.svg).toContain('id="page-1"');
    expect(result.svg).toContain(
      '<title id="page-1-title">Release flow</title>'
    );
    expect(result.doc.direction).toBe('TB');
    const across = await renderDiagram(FLOW);
    if (across.status !== 'ok') throw new Error('not drawn');
    expect(result.height).toBeGreaterThan(across.height);
  });

  // Lays out the whole corpus in this thread.
  it('draws every Mermaid file of the corpus or says why not', {
    timeout: 120_000,
  }, async () => {
    const files = listFiles(here('../../../../corpus/mermaid'), '.mmd');
    expect(files.length).toBeGreaterThan(40);
    for (const file of files) {
      const result = await renderDiagram(readText(file));
      expect(['ok', 'unsupported', 'empty'], file).toContain(result.status);
    }
  });
});

describe('prepareRender and writePrepared', () => {
  it('write the bytes renderDiagram writes, for each colour mode, from one layout', async () => {
    const prepared = await prepareRender(FLOW);
    expect(prepared.status).toBe('ok');
    if (prepared.status !== 'ok') return;
    expect(prepared.geometry.nodes.map(n => n.id)).toEqual(['A', 'B', 'C']);
    for (const colors of ['system', 'light', 'dark', 'page'] as const) {
      const whole = await renderDiagram(FLOW, { colors, title: 'Flow' });
      if (whole.status !== 'ok') throw new Error('not drawn');
      expect(writePrepared(prepared, { colors, title: 'Flow' })).toBe(
        whole.svg
      );
    }
  });

  it('say what renderDiagram says for input that cannot be drawn', async () => {
    expect((await prepareRender('gantt\n  title Plan')).status).toBe(
      'unsupported'
    );
    expect((await prepareRender('')).status).toBe('empty');
    expect((await prepareRender('{"version":')).status).toBe('error');
  });

  it('keep the scene and the geometry out of what renderDiagram returns', async () => {
    const result = await renderDiagram(FLOW);
    expect(Object.keys(result)).not.toContain('scene');
    expect(Object.keys(result)).not.toContain('geometry');
  });
});

describe('nodeSize', () => {
  it('sizes nodes the document gives no size', async () => {
    const prepared = await prepareRender(FLOW, {
      nodeSize: node => (node.id === 'A' ? { w: 200, h: 120 } : undefined),
    });
    if (prepared.status !== 'ok') throw new Error('not drawn');
    const a = prepared.geometry.nodes.find(n => n.id === 'A');
    expect([a?.w, a?.h]).toEqual([200, 120]);
  });
});
