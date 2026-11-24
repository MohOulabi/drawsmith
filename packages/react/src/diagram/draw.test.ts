import { builtinIconSet } from '@drawsmith/icons/all';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type DiagramProgress, drawDiagram } from './draw';
import { corpusFile, corpusFiles } from './test-files';

// Layout runs in this thread: there is no worker file to start here.
const OPTIONS = { worker: false } as const;

describe('drawDiagram', () => {
  it('draws a flowchart', async () => {
    const result = await drawDiagram(
      { source: 'flowchart LR\n  a[Start] --> b{Ok?}\n  b -->|yes| c[Done]' },
      OPTIONS
    );
    expect(result?.status).toBe('ok');
    if (result?.status !== 'ok') return;
    const nodes = result.scene.items.filter(i => i.kind === 'node');
    expect(nodes.map(n => n.id)).toEqual(['a', 'b', 'c']);
    expect(result.doc.edges).toHaveLength(2);
    expect(result.scene.viewBox.w).toBeGreaterThan(0);
  });

  it('draws icons from the set it is given', async () => {
    const icons = {
      has: (name: string) => name === 'server',
      get: () => ({
        viewBox: [0, 0, 24, 24] as const,
        paths: [{ d: 'M2 2h20v20H2z', paint: 'stroke' as const }],
      }),
    };
    const doc = {
      nodes: [{ id: 'a', label: 'Server', shape: 'icon', icon: 'server' }],
      edges: [],
    };
    const glyphs = async (options: object): Promise<number> => {
      const r = await drawDiagram({ doc }, { ...OPTIONS, ...options });
      if (r?.status !== 'ok') throw new Error('not drawn');
      return JSON.stringify(r.scene).split('drawsmith-icon').length - 1;
    };
    expect(await glyphs({ icons })).toBe(1);
    expect(await glyphs({})).toBe(0);
  });

  it('names an unsupported Mermaid type and gives its cleaned source', async () => {
    const reply =
      'Here is the plan:\n\n```mermaid\ngantt\n  title Launch\n  section A\n  Build :a1, 2026-01-01, 3d\n```\nHope it helps.';
    const result = await drawDiagram({ source: reply }, OPTIONS);
    expect(result).toMatchObject({
      status: 'unsupported',
      type: 'gantt',
      keyword: 'gantt',
    });
    if (result?.status !== 'unsupported') return;
    expect(result.source.startsWith('gantt')).toBe(true);
    expect(result.source).not.toContain('```');
    expect(result.source).not.toContain('Hope it helps');
  });

  it('reports text with no diagram in it as not Mermaid', async () => {
    const result = await drawDiagram(
      { source: '}{ ]]] --> ((( this is not a diagram' },
      OPTIONS
    );
    expect(result).toMatchObject({ status: 'empty', reason: 'not-mermaid' });
  });

  it('reports empty text and no input as empty', async () => {
    expect(await drawDiagram({ source: '' }, OPTIONS)).toMatchObject({
      status: 'empty',
      reason: 'empty',
    });
    expect(await drawDiagram({ source: '  \n ' }, OPTIONS)).toMatchObject({
      status: 'empty',
    });
    expect(await drawDiagram({}, OPTIONS)).toMatchObject({
      status: 'empty',
      reason: 'empty',
    });
  });

  it('reports a flowchart header with nothing under it as empty', async () => {
    expect(
      await drawDiagram({ source: 'flowchart TD' }, OPTIONS)
    ).toMatchObject({ status: 'empty', reason: 'empty' });
  });

  it('draws a document, and repairs one that needs it', async () => {
    const doc = JSON.parse(corpusFile('json/flowchart/architecture.json'));
    const result = await drawDiagram(
      { doc },
      { ...OPTIONS, icons: builtinIconSet }
    );
    expect(result?.status).toBe('ok');
    expect(result?.warnings).toEqual([]);

    // The same document with no icon set says which icons are not drawn.
    const bare = await drawDiagram({ doc }, OPTIONS);
    expect(bare?.status).toBe('ok');
    expect(new Set(bare?.warnings.map(w => w.code))).toEqual(
      new Set(['icon-not-drawn'])
    );

    const sloppy = await drawDiagram(
      { doc: { nodes: [{ id: 'a', label: 'A' }, { label: 'B' }], edges: [] } },
      OPTIONS
    );
    expect(sloppy?.status).toBe('ok');
    expect(
      sloppy?.warnings.filter(w => w.from === 'document').map(w => w.code)
    ).toContain('added-version');
  });

  it('says which custom shapes no definition draws', async () => {
    const doc = {
      version: 1,
      nodes: [
        { id: 'a', label: 'A', shape: 'custom:card' },
        { id: 'b', label: 'B', shape: 'custom:badge' },
      ],
      edges: [],
    };
    const bare = await drawDiagram({ doc }, OPTIONS);
    expect(bare?.status).toBe('ok');
    expect(bare?.warnings).toEqual([
      expect.objectContaining({
        from: 'layout',
        code: 'shape-not-drawn',
        id: 'a',
      }),
      expect.objectContaining({
        from: 'layout',
        code: 'shape-not-drawn',
        id: 'b',
      }),
    ]);

    const given = await drawDiagram(
      { doc },
      {
        ...OPTIONS,
        shapes: [
          {
            name: 'custom:card',
            size: { w: 120, h: 60 },
            outline: (w: number, h: number) => `M0 0H${w}V${h}H0Z`,
          },
        ],
      }
    );
    expect(given?.warnings).toEqual([
      expect.objectContaining({ code: 'shape-not-drawn', id: 'b' }),
    ]);
  });

  it('reads a document given as JSON text', async () => {
    const result = await drawDiagram(
      { doc: '{"version":1,"nodes":[{"id":"a","label":"A"}],"edges":[]}' },
      OPTIONS
    );
    expect(result?.status).toBe('ok');
  });

  it('reports bad JSON and things that are not documents as errors', async () => {
    const bad = await drawDiagram({ doc: '{"nodes": [' }, OPTIONS);
    expect(bad?.status).toBe('error');
    if (bad?.status === 'error') expect(bad.message).toMatch(/JSON/);
    expect((await drawDiagram({ doc: 42 }, OPTIONS))?.status).toBe('error');
    expect((await drawDiagram({ doc: [1, 2] }, OPTIONS))?.status).toBe('error');
  });

  it('reports a document with nothing in it as empty', async () => {
    expect(
      await drawDiagram({ doc: { version: 1, nodes: [], edges: [] } }, OPTIONS)
    ).toMatchObject({ status: 'empty', reason: 'empty' });
  });

  it('draws a sequence document', async () => {
    const result = await drawDiagram(
      {
        doc: {
          version: 1,
          kind: 'sequence',
          nodes: [
            { id: 'a', label: 'A', shape: 'lifeline' },
            { id: 'b', label: 'B', shape: 'lifeline' },
          ],
          edges: [{ id: 'm', from: 'a', to: 'b' }],
        },
      },
      OPTIONS
    );
    expect(result?.status).toBe('ok');
  });

  it('resolves to null when cancelled', async () => {
    const controller = new AbortController();
    const pending = drawDiagram(
      { source: 'flowchart TD\n  a --> b' },
      { ...OPTIONS, signal: controller.signal }
    );
    controller.abort();
    expect(await pending).toBeNull();
  });

  it('never throws on any Mermaid file in the corpus', async () => {
    const files = corpusFiles('mermaid', '.mmd');
    expect(files.length).toBeGreaterThanOrEqual(48);
    for (const [name, text] of files) {
      const result = await drawDiagram({ source: text }, OPTIONS);
      expect(result, name).not.toBeNull();
      expect(result?.status, name).not.toBe('error');
      if (name.includes('/flowchart/') || name.includes('/architecture/'))
        expect(result?.status, name).toBe('ok');
    }
  }, 60_000);

  it('never throws on any prefix of a corpus file', async () => {
    const text = corpusFile('mermaid/flowchart/k8s-cluster.mmd');
    for (let end = 0; end <= text.length; end += 37) {
      const result = await drawDiagram({ source: text.slice(0, end) }, OPTIONS);
      expect(result?.status).not.toBe('error');
    }
  }, 60_000);

  it('says each step as it starts, with the counts once known', async () => {
    const steps: DiagramProgress[] = [];
    const result = await drawDiagram(
      { source: 'flowchart LR\n  a --> b\n  b --> c' },
      { ...OPTIONS, onProgress: p => steps.push(p) }
    );
    expect(result?.status).toBe('ok');
    expect(steps).toEqual([
      { step: 'reading' },
      { step: 'measuring', nodes: 3, edges: 2 },
      { step: 'laying-out', nodes: 3, edges: 2 },
      { step: 'drawing', nodes: 3, edges: 2 },
    ]);
  });

  it('says only that it read input with nothing to draw', async () => {
    const steps: DiagramProgress[] = [];
    await drawDiagram(
      { source: 'Just prose.' },
      { ...OPTIONS, onProgress: p => steps.push(p) }
    );
    expect(steps).toEqual([{ step: 'reading' }]);
  });
});

describe('drawDiagram, when a Mermaid reader cannot be loaded', () => {
  afterEach(() => {
    vi.doUnmock('@drawsmith/core/mermaid/load');
    vi.resetModules();
  });

  it('ends as an error with the note, never a throw', async () => {
    vi.resetModules();
    vi.doMock('@drawsmith/core/mermaid/load', () => ({
      loadMermaid: async () => ({
        status: 'empty',
        reason: 'not-mermaid',
        warnings: [
          {
            code: 'reader-not-loaded',
            severity: 'warning',
            message:
              'The reader for flowchart diagrams could not be loaded: offline.',
            start: 0,
            end: 0,
            line: 1,
            column: 1,
            endLine: 1,
            endColumn: 1,
          },
        ],
      }),
    }));
    const { drawDiagram: draw } = await import('./draw');
    const result = await draw({ source: 'flowchart LR\n  a --> b' }, OPTIONS);
    expect(result).toMatchObject({
      status: 'error',
      message:
        'The reader for flowchart diagrams could not be loaded: offline.',
    });
  });
});
