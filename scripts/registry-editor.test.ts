/* The pure functions inside the registry's editor parts, loaded from the
   registry's source as a host's copy runs them: how the minimap maps the
   drawing into its picture, and how the import dialog reads text. The
   modules are reached by path, so the type check of these scripts does
   not walk into the registry's React source. */
import { readFileSync } from 'node:fs';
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
      format: 'mermaid' | 'json' | 'drawio';
      kind: string;
      doc: { nodes: { id: string }[]; edges: unknown[] };
      warnings: readonly string[];
    }
  | { status: 'unsupported'; keyword: string }
  | { status: 'other-xml'; root: string }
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

  it('recognises a draw.io file, and names XML of another kind', async () => {
    const { readImport } = await load<ImportModule>('import-dialog.tsx');
    const file = readFileSync(
      join(
        import.meta.dirname,
        '../packages/core/src/drawio/fixtures/connections.drawio'
      ),
      'utf8'
    );
    const read = await readImport(file);
    expect(read.status).toBe('ok');
    if (read.status !== 'ok') return;
    expect(read.format).toBe('drawio');
    expect(read.kind).toBe('free');
    expect(read.doc.nodes.map(n => n.id)).toEqual(['n1', 'n2', 'n3', 'n4']);
    expect(read.warnings).toContain(
      'Cell c8: its end is not attached to a shape, which a Drawsmith line needs, so it was left out.'
    );
    expect(await readImport('<svg width="1"/>')).toEqual({
      status: 'other-xml',
      root: 'svg',
    });
    expect(await readImport('<mxfile></mxfile>')).toEqual({ status: 'empty' });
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

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Limits {
  maxPixels?: number;
  maxSide?: number;
}
interface Choices {
  background: boolean;
  colors: 'canvas' | 'light' | 'dark';
  scale: number;
  marks: boolean;
}
interface ExportModule {
  DEFAULT_EXPORT_CHOICES: Choices;
  choicesFor(
    exporter: { options?: readonly string[] } | undefined,
    chosen: Choices,
    canvas: 'light' | 'dark',
    marked: boolean
  ): {
    background: boolean;
    colorMode: 'light' | 'dark';
    scale: number;
    marks: boolean;
  };
  pictureSize(
    box: Box,
    scale: number
  ): { units: { w: number; h: number }; pixels: { w: number; h: number } };
  fitsLimits(box: Box, scale: number, exporter: Limits): boolean;
  largestFittingScale(box: Box, exporter: Limits): number | null;
  mermaidLosses(
    warnings: readonly unknown[],
    words: unknown,
    shapeName: (name: string) => string
  ): string[];
  defaultExporters(
    words: unknown,
    shapeName?: (name: string) => string
  ): {
    id: string;
    grade?: string;
    create(context: unknown): Promise<unknown> | unknown;
  }[];
}
interface LabelsModule {
  EDITOR_LABELS: unknown;
  EDITOR_LABELS_AR: unknown;
}

describe("the export dialog's choices", () => {
  const chosen: Choices = {
    background: false,
    colors: 'dark',
    scale: 3,
    marks: false,
  };

  it('gives an exporter only the choices it takes, the rest as before', async () => {
    const { choicesFor, DEFAULT_EXPORT_CHOICES } =
      await load<ExportModule>('export-dialog.tsx');
    expect(choicesFor({}, chosen, 'light', true)).toEqual({
      background: true,
      colorMode: 'light',
      scale: 1,
      marks: true,
    });
    expect(
      choicesFor(
        { options: ['background', 'colors', 'scale', 'marks'] },
        chosen,
        'light',
        true
      )
    ).toEqual({ background: false, colorMode: 'dark', scale: 3, marks: false });
    // Live states are drawn when the canvas has none to leave out.
    expect(
      choicesFor({ options: ['marks'] }, chosen, 'light', false).marks
    ).toBe(true);
    // As on the canvas follows the canvas.
    expect(
      choicesFor(
        { options: ['colors'] },
        { ...chosen, colors: 'canvas' },
        'dark',
        false
      ).colorMode
    ).toBe('dark');
    expect(DEFAULT_EXPORT_CHOICES).toEqual({
      background: true,
      colors: 'canvas',
      scale: 2,
      marks: true,
    });
  });

  it('sizes a picture as the SVG writes it and a PNG entry rounds it up', async () => {
    const { pictureSize } = await load<ExportModule>('export-dialog.tsx');
    expect(pictureSize({ x: -20, y: -20, w: 300.004, h: 120.5 }, 3)).toEqual({
      units: { w: 300, h: 120.5 },
      pixels: { w: 900, h: 362 },
    });
  });

  it('names the largest scale within the limits, or none', async () => {
    const { fitsLimits, largestFittingScale } =
      await load<ExportModule>('export-dialog.tsx');
    const box = { x: 0, y: 0, w: 3000, h: 2000 };
    const png = { maxPixels: 40_000_000, maxSide: 16_384 };
    expect(fitsLimits(box, 2, png)).toBe(true);
    expect(fitsLimits(box, 3, png)).toBe(false);
    expect(largestFittingScale(box, png)).toBe(2);
    expect(largestFittingScale({ ...box, w: 9000 }, png)).toBe(1);
    expect(largestFittingScale({ ...box, w: 17_000 }, png)).toBeNull();
    expect(largestFittingScale(box, {})).toBe(3);
  });
});

describe("the export dialog's Mermaid", () => {
  const doc = {
    version: 1,
    nodes: [
      { id: 'a', label: 'A', shape: 'custom:step', meta: { s: 1 } },
      { id: 'b', label: 'B', shape: 'custom:step', meta: { s: 2 } },
      { id: 'c', label: 'C', shape: 'custom:step' },
      { id: 'd', label: 'D' },
    ],
    edges: [{ id: 'link:0', from: 'a', to: 'd' }],
  };
  const shapes = [
    {
      name: 'custom:step',
      size: { w: 100, h: 50 },
      outline: (w: number, h: number) => `M0 0H${w}V${h}H0Z`,
      standIn: 'round',
    },
  ];
  const context = {
    doc,
    session: null,
    scene: null,
    colorMode: 'light',
    background: true,
    scale: 1,
    shapes,
  };
  const names: Record<string, string> = {
    'custom:step': 'Step',
    round: 'Rounded rectangle',
  };

  it('says each grade: JSON and SVG keep everything, Mermaid the nearest it has', async () => {
    const { defaultExporters } = await load<ExportModule>('export-dialog.tsx');
    const { EDITOR_LABELS } = await load<LabelsModule>('labels.tsx');
    expect(defaultExporters(EDITOR_LABELS).map(e => [e.id, e.grade])).toEqual([
      ['json', 'whole'],
      ['mermaid', 'nearest'],
      ['svg', 'whole'],
    ]);
  });

  it("lists what a host shape loses in the dialog's words, from the writer's own warnings", async () => {
    const { defaultExporters } = await load<ExportModule>('export-dialog.tsx');
    const { EDITOR_LABELS, EDITOR_LABELS_AR } =
      await load<LabelsModule>('labels.tsx');
    const mermaid = (words: unknown) =>
      defaultExporters(words, n => names[n] ?? n).find(
        e => e.id === 'mermaid'
      ) as {
        create(c: unknown): Promise<{ content: string; warnings: string[] }>;
      };
    const en = await mermaid(EDITOR_LABELS).create(context);
    expect(en.content).toContain('  a(A)');
    expect(en.content).toContain('class a,b,c drawsmith-custom-step');
    expect(en.warnings).toEqual([
      '3 nodes are drawn as plain shapes: Step as Rounded rectangle.',
      'Settings on 2 nodes are not carried.',
    ]);
    const ar = await mermaid(EDITOR_LABELS_AR).create(context);
    expect(ar.warnings).toEqual([
      `تُرسم ${(3).toLocaleString('ar')} عقد أشكالًا بسيطة: Step على هيئة Rounded rectangle.`,
      'لا تُحفظ إعدادات عقدتين.',
    ]);
  });

  it('gathers many shapes into one line per kind of loss, naming them while they are few', async () => {
    const { mermaidLosses } = await load<ExportModule>('export-dialog.tsx');
    const { EDITOR_LABELS } = await load<LabelsModule>('labels.tsx');
    const loss = (shape: string, standIn: string, n: number, named = true) => ({
      code: 'stand-in',
      message: '',
      hostShape: {
        shape,
        standIn,
        nodes: Array.from({ length: n }, (_, i) => `${shape}${i}`),
        settings: [`${shape}0`],
        ports: n > 1 ? [`${shape}1`] : [],
        named,
      },
    });
    const name = (s: string) => s.replace('custom:', '');
    expect(
      mermaidLosses(
        [
          loss('custom:Trigger', 'stadium', 1),
          loss('custom:Condition', 'diamond', 1),
          loss('custom:Action', 'rect', 2),
          loss('custom:Wait', 'rect', 1),
          loss('custom:End', 'stadium', 2),
          { code: 'dropped', message: 'A position was left out.' },
        ],
        EDITOR_LABELS,
        name
      )
    ).toEqual([
      '7 nodes are drawn as plain shapes: Trigger and End as stadium, Condition as diamond, Action and Wait as rect.',
      'Settings on 5 nodes are not carried.',
      'Lines at 2 nodes lose their connection points and end on the nearest side.',
      'A position was left out.',
    ]);
    const many = ['a', 'b', 'c', 'd'].map(s =>
      loss(`custom:${s}`, s, 1, false)
    );
    expect(mermaidLosses(many, EDITOR_LABELS, name)).toEqual([
      '4 nodes of 4 shapes are drawn as plain shapes.',
      'Settings on 4 nodes are not carried.',
      'This format cannot name the shapes of 4 nodes, so they read back as plain shapes.',
    ]);
  });

  it('lists nothing for a diagram that loses nothing', async () => {
    const { defaultExporters } = await load<ExportModule>('export-dialog.tsx');
    const { EDITOR_LABELS } = await load<LabelsModule>('labels.tsx');
    const mermaid = defaultExporters(EDITOR_LABELS).find(
      e => e.id === 'mermaid'
    ) as { create(c: unknown): Promise<{ warnings: string[] }> };
    const plain = await mermaid.create({
      ...context,
      doc: {
        version: 1,
        kind: 'flowchart',
        nodes: [{ id: 'd', label: 'D' }],
        edges: [],
      },
    });
    expect(plain.warnings).toEqual([]);
  });
});

interface Binding {
  keys: string;
  command?: string;
  action?: { type: string; name?: string };
  args?: unknown;
}
interface DrawioModule {
  DRAWIO_BINDINGS: readonly Binding[];
}
type Platform = 'apple' | 'other';
interface KeysModule {
  DEFAULT_BINDINGS: readonly Binding[];
  findConflicts(
    bindings: readonly Binding[],
    options: { platform: Platform }
  ): { label: string; bindings: Binding[] }[];
  createKeymap(
    bindings: readonly Binding[],
    options: { platform: Platform }
  ): (e: {
    key: string;
    shiftKey: boolean;
    altKey: boolean;
    ctrlKey: boolean;
    metaKey: boolean;
  }) => unknown;
}

const keysModule = (): Promise<KeysModule> =>
  import(
    join(
      import.meta.dirname,
      '..',
      'packages',
      'react',
      'src',
      'editor',
      'keys',
      'index.ts'
    )
  ) as Promise<KeysModule>;

describe('the draw.io keys', () => {
  /** What a binding does, in one word. */
  const does = (b: Binding) =>
    b.command ?? (b.action?.type === 'host' ? b.action.name : b.action?.type);

  it('meet the defaults on three chords, and win where they are on', async () => {
    const { DRAWIO_BINDINGS } = await load<DrawioModule>('drawio-bindings.ts');
    const keys = await keysModule();
    for (const platform of ['apple', 'other'] as const) {
      const all = [...keys.DEFAULT_BINDINGS, ...DRAWIO_BINDINGS];
      // Each conflict, decided: the list's binding comes later, so it is
      // the one in force. Alt+Shift+R is draw.io's and the default alike.
      const conflicts = keys
        .findConflicts(all, { platform })
        .map(c => c.bindings.map(does).join(' then '))
        .sort();
      expect(conflicts).toEqual([
        'clearWaypoints then clearWaypoints',
        'setHidden then fit',
        'ungroup then toggleGrid',
      ]);
      const keymap = keys.createKeymap(all, { platform });
      const mod = platform === 'apple' ? { metaKey: true } : { ctrlKey: true };
      const press = (key: string) =>
        keymap({
          key,
          shiftKey: true,
          altKey: false,
          ctrlKey: false,
          metaKey: false,
          ...mod,
        });
      expect(press('G')).toMatchObject({ type: 'command', name: 'toggleGrid' });
      expect(press('H')).toEqual({ type: 'host', name: 'fit' });
      expect(press('U')).toMatchObject({ type: 'command', name: 'ungroup' });
      expect(press('I')).toEqual({ type: 'selectNodes' });
    }
  });

  it('are off by default', async () => {
    const { DRAWIO_BINDINGS } = await load<DrawioModule>('drawio-bindings.ts');
    const keys = await keysModule();
    const keymap = keys.createKeymap(keys.DEFAULT_BINDINGS, {
      platform: 'other',
    });
    expect(
      keymap({
        key: 'U',
        shiftKey: true,
        altKey: false,
        ctrlKey: true,
        metaKey: false,
      })
    ).toBeNull();
    expect(DRAWIO_BINDINGS.length).toBeGreaterThan(10);
  });
});

type Spec = { shape?: string } | null;
interface DoubleClickRequestLike {
  client: { x: number; y: number };
  at: { x: number; y: number };
  frame?: string;
  input: 'pointer' | 'touch';
}
interface ShellModule {
  rememberedShape(
    previous: string,
    ops: readonly { op: string; node?: { shape?: string } }[]
  ): string;
  doubleClickNode(
    placing:
      | boolean
      | 'text'
      | ((r: DoubleClickRequestLike) => Spec | undefined),
    request: DoubleClickRequestLike,
    last: string
  ): Spec;
}

describe('what a double click on empty canvas places', () => {
  const REQUEST: DoubleClickRequestLike = {
    client: { x: 10, y: 10 },
    at: { x: 100, y: 50 },
    input: 'pointer',
  };

  it('is the shape last added, text included, never an icon or a lifeline', async () => {
    const { rememberedShape } = await load<ShellModule>('editor-shell.tsx');
    const add = (shape?: string) => ({
      op: 'add',
      node: shape === undefined ? {} : { shape },
    });
    expect(rememberedShape('rect', [add('diamond')])).toBe('diamond');
    expect(rememberedShape('diamond', [add('text')])).toBe('text');
    expect(rememberedShape('text', [add()])).toBe('rect');
    for (const shape of ['icon', 'lifeline', 'fragment'])
      expect(rememberedShape('ellipse', [add(shape)])).toBe('ellipse');
    expect(rememberedShape('ellipse', [{ op: 'update' }])).toBe('ellipse');
  });

  it('follows each value of placeOnDoubleClick', async () => {
    const { doubleClickNode } = await load<ShellModule>('editor-shell.tsx');
    expect(doubleClickNode(true, REQUEST, 'cylinder')).toEqual({
      shape: 'cylinder',
    });
    expect(doubleClickNode('text', REQUEST, 'cylinder')).toEqual({
      shape: 'text',
    });
    expect(doubleClickNode(false, REQUEST, 'cylinder')).toBeNull();
    const host = (r: DoubleClickRequestLike) =>
      r.frame ? undefined : { shape: 'custom:step' };
    expect(doubleClickNode(host, REQUEST, 'rect')).toEqual({
      shape: 'custom:step',
    });
    expect(
      doubleClickNode(host, { ...REQUEST, frame: 'f' }, 'rect')
    ).toBeNull();
  });
});
