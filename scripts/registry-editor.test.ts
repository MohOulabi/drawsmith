/* The pure functions inside the registry's editor parts, loaded from the
   registry's source as a host's copy runs them: how the minimap maps the
   drawing into its picture, and how the import dialog reads text. The
   modules are reached by path, so the type check of these scripts does
   not walk into the registry's React source. */
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const EDITOR = join(
  import.meta.dirname,
  '..',
  'registry',
  'src',
  'components',
  'editor'
);

interface Mapping {
  scale: number;
  x: number;
  y: number;
}
type Bounds = { x: number; y: number; w: number; h: number } | null;
interface MinimapModule {
  fitMapping(bounds: Bounds, width: number, height: number): Mapping;
}
type ReadImportResult =
  | {
      status: 'ok';
      format: 'mermaid' | 'json';
      kind: string;
      doc: { nodes: { id: string }[]; edges: unknown[] };
      warnings: readonly string[];
    }
  | { status: 'unsupported'; keyword: string }
  | { status: 'empty' }
  | { status: 'invalid' }
  | { status: 'too-large' };
interface ImportModule {
  readImport(text: string): Promise<ReadImportResult>;
}

const load = <T>(file: string): Promise<T> =>
  import(join(EDITOR, file)) as Promise<T>;

describe("the minimap's mapping", () => {
  it('fits the drawing in the picture with room round it, centred', async () => {
    const { fitMapping } = await load<MinimapModule>('minimap.tsx');
    const m = fitMapping({ x: 0, y: 0, w: 400, h: 100 }, 200, 140);
    // Ten pixels each side: the width decides.
    expect(m.scale).toBeCloseTo(180 / 400);
    expect(m.x).toBeCloseTo(10);
    expect(m.y).toBeCloseTo((140 - 100 * m.scale) / 2);
  });

  it('takes the drawing from where it starts, and a tall one by its height', async () => {
    const { fitMapping } = await load<MinimapModule>('minimap.tsx');
    const m = fitMapping({ x: -50, y: 30, w: 100, h: 400 }, 200, 140);
    expect(m.scale).toBeCloseTo(120 / 400);
    // The drawing's corner lands where centring puts it.
    expect(-50 * m.scale + m.x).toBeCloseTo((200 - 100 * m.scale) / 2);
    expect(30 * m.scale + m.y).toBeCloseTo(10);
  });

  it('centres on nothing when there is nothing drawn', async () => {
    const { fitMapping } = await load<MinimapModule>('minimap.tsx');
    expect(fitMapping(null, 200, 140)).toEqual({ scale: 1, x: 100, y: 70 });
    expect(fitMapping({ x: 0, y: 0, w: 0, h: 10 }, 200, 140)).toEqual({
      scale: 1,
      x: 100,
      y: 70,
    });
  });
});

describe("the import dialog's reader", () => {
  it('recognises Mermaid, even inside a reply', async () => {
    const { readImport } = await load<ImportModule>('import-dialog.tsx');
    const read = await readImport(
      'Here it is:\n\n```mermaid\nflowchart LR\n  a[Alpha] --> b[Beta]\n```\n'
    );
    expect(read.status).toBe('ok');
    if (read.status !== 'ok') return;
    expect(read.format).toBe('mermaid');
    expect(read.kind).toBe('flowchart');
    expect(read.doc.nodes.map(n => n.id)).toEqual(['a', 'b']);
    expect(read.doc.edges).toHaveLength(1);
  });

  it('recognises Drawsmith JSON and says what it repaired', async () => {
    const { readImport } = await load<ImportModule>('import-dialog.tsx');
    const read = await readImport(
      JSON.stringify({
        version: 1,
        nodes: [{ id: 'a', label: 'A', shape: 'no-such-shape' }],
        edges: [],
      })
    );
    expect(read.status).toBe('ok');
    if (read.status !== 'ok') return;
    expect(read.format).toBe('json');
    expect(read.kind).toBe('free');
    expect(read.doc.nodes.map(n => n.id)).toEqual(['a']);
    expect(read.warnings.length).toBeGreaterThan(0);
  });

  it('names a Mermaid type that cannot be drawn, and never throws', async () => {
    const { readImport } = await load<ImportModule>('import-dialog.tsx');
    expect(await readImport('gantt\n  title A plan\n')).toEqual({
      status: 'unsupported',
      keyword: 'gantt',
    });
    expect(await readImport('   ')).toEqual({ status: 'empty' });
    expect(await readImport('just some prose')).toEqual({ status: 'empty' });
    expect(await readImport('{ not json')).toEqual({ status: 'invalid' });
    expect(
      await readImport(JSON.stringify({ version: 1, nodes: [], edges: [] }))
    ).toEqual({ status: 'empty' });
    expect(await readImport('x'.repeat(3 * 1024 * 1024))).toEqual({
      status: 'too-large',
    });
  });
});
