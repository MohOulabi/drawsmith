/* The pure functions inside the registry's editor parts, imported from
   the registry's source as a host's copy runs them: how the minimap maps
   the drawing into its picture, how the import dialog reads text, what the
   export dialog chooses and lists, the draw.io keys against the defaults,
   and what a double click on empty canvas places. Type-checked against the
   registry's own types (tsconfig.registry.json). */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fromMermaid } from '@drawsmith/core/mermaid';
import { MERMAID_WRITE_TYPES, toMermaid } from '@drawsmith/core/mermaid/write';
import {
  createKeymap,
  DEFAULT_BINDINGS,
  type DoubleClickRequest,
  findConflicts,
  type KeyBinding,
} from '@drawsmith/react/edit';
import { describe, expect, it } from 'vitest';
import { DRAWIO_BINDINGS } from '@/components/editor/drawio-bindings';
import {
  doubleClickNode,
  rememberedShape,
} from '@/components/editor/editor-shell';
import {
  choicesFor,
  DEFAULT_EXPORT_CHOICES,
  defaultExporters,
  EXPORT_MERMAID_TYPES,
  type ExportChoices,
  type ExportContext,
  type Exporter,
  type ExportResult,
  fitsLimits,
  inputsFor,
  largestFittingScale,
  mermaidLosses,
  pictureSize,
} from '@/components/editor/export-dialog';
import { readImport } from '@/components/editor/import-dialog';
import { EDITOR_LABELS, type EditorLabels } from '@/components/editor/labels';
import { EDITOR_LABELS_AR } from '@/components/editor/labels-ar';
import { fitMapping } from '@/components/editor/minimap';

describe("the minimap's mapping", () => {
  it('fits the drawing in the picture with room round it, centred', async () => {
    const m = fitMapping({ x: 0, y: 0, w: 400, h: 100 }, 200, 140);
    // Ten pixels each side: the width decides.
    expect(m.scale).toBeCloseTo(180 / 400);
    expect(m.x).toBeCloseTo(10);
    expect(m.y).toBeCloseTo((140 - 100 * m.scale) / 2);
  });

  it('takes the drawing from where it starts, and a tall one by its height', async () => {
    const m = fitMapping({ x: -50, y: 30, w: 100, h: 400 }, 200, 140);
    expect(m.scale).toBeCloseTo(120 / 400);
    // The drawing's corner lands where centring puts it.
    expect(-50 * m.scale + m.x).toBeCloseTo((200 - 100 * m.scale) / 2);
    expect(30 * m.scale + m.y).toBeCloseTo(10);
  });

  it('centres on nothing when there is nothing drawn', async () => {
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

describe("the export dialog's choices", () => {
  const chosen: ExportChoices = {
    background: false,
    colors: 'dark',
    scale: 3,
    marks: false,
  };

  it('gives an exporter only the choices it takes, the rest as before', async () => {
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
    expect(pictureSize({ x: -20, y: -20, w: 300.004, h: 120.5 }, 3)).toEqual({
      units: { w: 300, h: 120.5 },
      pixels: { w: 900, h: 362 },
    });
  });

  it('names the largest scale within the limits, or none', async () => {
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

describe("an exporter's own inputs", () => {
  const context: Omit<ExportContext, 'inputs'> = {
    doc: { version: 1, nodes: [{ id: 'a' }], edges: [] },
    session: null,
    scene: null,
    colorMode: 'light',
    background: true,
    scale: 1,
  };
  const exporter: Pick<Exporter, 'inputs'> = {
    inputs: [
      {
        type: 'choice',
        id: 'detail',
        label: 'Detail',
        choices: [
          { value: 'short', label: 'Short' },
          { value: 'full', label: 'Full' },
        ],
        initial: 'full',
      },
      {
        type: 'choice',
        id: 'order',
        label: 'Order',
        choices: [
          { value: 'drawn', label: 'As drawn' },
          { value: 'named', label: 'By name' },
        ],
      },
      {
        type: 'choice',
        id: 'size',
        label: 'Size',
        choices: [
          { value: 'one', label: 'One' },
          { value: 'many', label: 'Many' },
        ],
        // Worked out from what is exported and the inputs before it.
        initial: async c =>
          c.doc.nodes.length > 1 || c.inputs.detail === 'short'
            ? 'many'
            : 'one',
      },
    ],
  };

  it('start at their initial value, or their first choice', async () => {
    expect(await inputsFor(exporter, context)).toEqual({
      detail: 'full',
      order: 'drawn',
      size: 'one',
    });
    expect(await inputsFor({}, context)).toEqual({});
    expect(await inputsFor(undefined, context)).toEqual({});
  });

  it('keep what was chosen while it is still one of the choices', async () => {
    expect(
      await inputsFor(exporter, context, { detail: 'short', order: 'named' })
    ).toEqual({ detail: 'short', order: 'named', size: 'many' });
    expect(
      await inputsFor(exporter, context, { detail: 'gone', size: 3 })
    ).toEqual({ detail: 'full', order: 'drawn', size: 'one' });
  });

  it('pass over an initial value that is not offered, and a kind not known', async () => {
    const odd = {
      inputs: [
        { ...exporter.inputs?.[0], initial: 'neither' },
        { type: 'number', id: 'margin', label: 'Margin' },
      ],
    } as unknown as Pick<Exporter, 'inputs'>;
    expect(await inputsFor(odd, context)).toEqual({ detail: 'short' });
  });

  it('are declared by no built-in exporter but Mermaid', async () => {
    expect(
      defaultExporters(EDITOR_LABELS)
        .filter(e => e.inputs?.length)
        .map(e => e.id)
    ).toEqual(['mermaid']);
  });
});

/** A warning of Mermaid's writer, as the dialog takes them. */
type WriteWarning = Parameters<typeof mermaidLosses>[0][number];
/** What a host shape loses, as the writer says it. */
type Loss = NonNullable<WriteWarning['hostShape']>;
/** An op of a step, as the shell reads them. */
type StepOp = Parameters<typeof rememberedShape>[1][number];
/** A shape's name, as a double click places it. */
type Shape = NonNullable<
  NonNullable<ReturnType<typeof doubleClickNode>>['shape']
>;

describe("the export dialog's Mermaid", () => {
  const doc: ExportContext['doc'] = {
    version: 1,
    nodes: [
      { id: 'a', label: 'A', shape: 'custom:step', meta: { s: 1 } },
      { id: 'b', label: 'B', shape: 'custom:step', meta: { s: 2 } },
      { id: 'c', label: 'C', shape: 'custom:step' },
      { id: 'd', label: 'D' },
    ],
    edges: [{ id: 'link:0', from: 'a', to: 'd' }],
  };
  const shapes: ExportContext['shapes'] = [
    {
      name: 'custom:step',
      size: { w: 100, h: 50 },
      outline: (w: number, h: number) => `M0 0H${w}V${h}H0Z`,
      standIn: 'round',
    },
  ];
  const context: ExportContext = {
    doc,
    session: null,
    scene: null,
    colorMode: 'light',
    background: true,
    scale: 1,
    shapes,
    inputs: {},
  };
  const names: Record<string, string> = {
    'custom:step': 'Step',
    round: 'Rounded rectangle',
  };

  it('says each grade: JSON and SVG keep everything, Mermaid the nearest it has', async () => {
    expect(defaultExporters(EDITOR_LABELS).map(e => [e.id, e.grade])).toEqual([
      ['json', 'whole'],
      ['mermaid', 'nearest'],
      ['svg', 'whole'],
    ]);
  });

  it("lists what a host shape loses in the dialog's words, from the writer's own warnings", async () => {
    const mermaid = async (words: EditorLabels) =>
      (await defaultExporters(words, n => names[n] ?? n)
        .find(e => e.id === 'mermaid')
        ?.create(context)) as ExportResult;
    const en = await mermaid(EDITOR_LABELS);
    expect(en.content).toContain('  a(A)');
    expect(en.content).toContain('class a,b,c drawsmith-custom-step');
    expect(en.warnings).toEqual([
      '3 nodes are drawn as plain shapes: Step as Rounded rectangle.',
      'Settings on 2 nodes are not carried.',
    ]);
    const ar = await mermaid(EDITOR_LABELS_AR);
    expect(ar.warnings).toEqual([
      `تُرسم ${(3).toLocaleString('ar')} عقد أشكالًا بسيطة: Step على هيئة Rounded rectangle.`,
      'لا تُحفظ إعدادات عقدتين.',
    ]);
  });

  it('offers every type the writer has, by name in both languages, starting at the one it would choose', async () => {
    expect([...EXPORT_MERMAID_TYPES]).toEqual([...MERMAID_WRITE_TYPES]);
    for (const words of [EDITOR_LABELS, EDITOR_LABELS_AR]) {
      const mermaid = defaultExporters(words).find(e => e.id === 'mermaid');
      const input = mermaid?.inputs?.[0];
      expect(mermaid?.inputs).toHaveLength(1);
      expect(input).toMatchObject({
        type: 'choice',
        id: 'type',
        label: words.mermaidType,
      });
      expect(input?.choices).toEqual(
        MERMAID_WRITE_TYPES.map(value => ({
          value,
          label: words.mermaidTypes[value],
        }))
      );
      expect(new Set(input?.choices.map(c => c.label)).size).toBe(12);
    }
    const mermaid = defaultExporters(EDITOR_LABELS).find(
      e => e.id === 'mermaid'
    );
    const { inputs: _, ...plain } = context;
    expect(await inputsFor(mermaid, plain)).toEqual({ type: 'flowchart' });
    const journey = fromMermaid('journey\n  section S\n    a: 3');
    if (journey.status !== 'ok') throw new Error(journey.status);
    expect(await inputsFor(mermaid, { ...plain, doc: journey.doc })).toEqual({
      type: 'journey',
    });
    // What was chosen before stays chosen.
    expect(
      await inputsFor(
        mermaid,
        { ...plain, doc: journey.doc },
        { type: 'state' }
      )
    ).toEqual({ type: 'state' });
  });

  it('writes the type chosen, and the text and what is lost follow it', async () => {
    const mermaid = defaultExporters(EDITOR_LABELS).find(
      e => e.id === 'mermaid'
    );
    const journey = fromMermaid('journey\n  section S\n    a: 3');
    if (journey.status !== 'ok') throw new Error(journey.status);
    const make = async (type?: string) =>
      (await mermaid?.create({
        ...context,
        doc: journey.doc,
        inputs: type === undefined ? {} : { type },
      })) as ExportResult;
    const own = toMermaid(journey.doc);
    // The type it would choose, and no type, give what the writer gives
    // unasked.
    for (const type of ['journey', undefined, 'not-a-type'])
      expect(await make(type)).toEqual({
        content: own.text,
        warnings: own.warnings.map(w => w.message),
      });
    for (const type of MERMAID_WRITE_TYPES) {
      if (type === 'journey') continue;
      const asked = toMermaid(journey.doc, { type });
      expect(await make(type)).toEqual({
        content: asked.text,
        warnings: asked.warnings.map(w => w.message),
      });
    }
    expect((await make('sequence')).content).toMatch(/^sequenceDiagram\n/);
    // Nothing is written to the document.
    expect(journey.doc.notation).toEqual({ name: 'mermaid', type: 'journey' });
  });

  it('gathers many shapes into one line per kind of loss, naming them while they are few', async () => {
    const loss = (
      shape: Loss['shape'],
      standIn: Loss['standIn'],
      n: number,
      named = true
    ): WriteWarning => ({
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
    const many = (['rect', 'round', 'diamond', 'ellipse'] as const).map(s =>
      loss(`custom:${s}`, s, 1, false)
    );
    expect(mermaidLosses(many, EDITOR_LABELS, name)).toEqual([
      '4 nodes of 4 shapes are drawn as plain shapes.',
      'Settings on 4 nodes are not carried.',
      'This format cannot name the shapes of 4 nodes, so they read back as plain shapes.',
    ]);
  });

  it('lists nothing for a diagram that loses nothing', async () => {
    const plain = (await defaultExporters(EDITOR_LABELS)
      .find(e => e.id === 'mermaid')
      ?.create({
        ...context,
        doc: {
          version: 1,
          kind: 'flowchart',
          nodes: [{ id: 'd', label: 'D' }],
          edges: [],
        },
      })) as ExportResult;
    expect(plain.warnings).toEqual([]);
  });
});

describe('the draw.io keys', () => {
  /** What a binding does, in one word. */
  const does = (b: KeyBinding) =>
    'command' in b
      ? b.command
      : b.action.type === 'host'
        ? b.action.name
        : b.action.type;

  it('meet the defaults on two chords, and win where they are on', async () => {
    for (const platform of ['apple', 'other'] as const) {
      const all = [...DEFAULT_BINDINGS, ...DRAWIO_BINDINGS];
      // Each conflict, decided: the list's binding comes later, so it is
      // the one in force.
      const conflicts = findConflicts(all, { platform })
        .map(c => c.bindings.map(does).join(' then '))
        .sort();
      expect(conflicts).toEqual([
        'setHidden then fit',
        'ungroup then toggleGrid',
      ]);
      const keymap = createKeymap(all, { platform });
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
      expect(press('H')).toEqual({ type: 'fit' });
      expect(press('U')).toMatchObject({ type: 'command', name: 'ungroup' });
      expect(press('I')).toEqual({ type: 'selectNodes' });
    }
  });

  it('are off by default', async () => {
    const keymap = createKeymap(DEFAULT_BINDINGS, {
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

describe('what a double click on empty canvas places', () => {
  const REQUEST: DoubleClickRequest = {
    client: { x: 10, y: 10 },
    at: { x: 100, y: 50 },
    input: 'pointer',
  };

  it('is the shape last added, text included, never an icon or a lifeline', async () => {
    const add = (shape?: Shape): StepOp => ({
      op: 'add',
      node: shape === undefined ? {} : { shape },
    });
    expect(rememberedShape('rect', [add('diamond')])).toBe('diamond');
    expect(rememberedShape('diamond', [add('text')])).toBe('text');
    expect(rememberedShape('text', [add()])).toBe('rect');
    for (const shape of ['icon', 'lifeline', 'fragment'] as const)
      expect(rememberedShape('ellipse', [add(shape)])).toBe('ellipse');
    expect(
      rememberedShape('ellipse', [{ op: 'update', id: 'a', set: {} } as StepOp])
    ).toBe('ellipse');
  });

  it('follows each value of placeOnDoubleClick', async () => {
    expect(doubleClickNode(true, REQUEST, 'cylinder')).toEqual({
      shape: 'cylinder',
    });
    expect(doubleClickNode('text', REQUEST, 'cylinder')).toEqual({
      shape: 'text',
    });
    expect(doubleClickNode(false, REQUEST, 'cylinder')).toBeNull();
    const host = (r: DoubleClickRequest): { shape: Shape } | undefined =>
      r.frame ? undefined : { shape: 'custom:step' };
    expect(doubleClickNode(host, REQUEST, 'rect')).toEqual({
      shape: 'custom:step',
    });
    expect(
      doubleClickNode(host, { ...REQUEST, frame: 'f' }, 'rect')
    ).toBeNull();
  });
});
