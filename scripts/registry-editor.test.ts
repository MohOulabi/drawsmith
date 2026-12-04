/* The pure functions inside the registry's editor parts, imported from
   the registry's source as a host's copy runs them: how the minimap maps
   the drawing into its picture, how the import dialog reads text, what the
   export dialog chooses and lists, the draw.io keys against the defaults,
   and what a double click on empty canvas places. Type-checked against the
   registry's own types (tsconfig.registry.json). */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { COERCE_CODES } from '@drawsmith/core';
import { DRAWIO_WARNING_CODES } from '@drawsmith/core/drawio';
import { DRAWIO_WRITE_WARNING_CODES } from '@drawsmith/core/drawio/write';
import { fromMermaid, IMPORT_WARNING_CODES } from '@drawsmith/core/mermaid';
import {
  MERMAID_WRITE_TYPES,
  toMermaid,
  WRITE_WARNING_CODES,
} from '@drawsmith/core/mermaid/write';
import { PLANTUML_WARNING_CODES } from '@drawsmith/core/plantuml';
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
  DOCK_CANVAS,
  doubleClickNode,
  EDITOR_NARROW,
  isNarrow,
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
import {
  importWarningLines,
  readImport,
} from '@/components/editor/import-dialog';
import { EDITOR_LABELS, type EditorLabels } from '@/components/editor/labels';
import { EDITOR_LABELS_AR } from '@/components/editor/labels-ar';
import { drawGeometry, fitMapping } from '@/components/editor/minimap';

describe('when the editor docks its side columns', () => {
  const ALL = 52 + 248 + 288;
  it('docks them only where the canvas keeps its room', () => {
    expect(isNarrow(1440, ALL)).toBe(false);
    expect(isNarrow(ALL + DOCK_CANVAS, ALL)).toBe(false);
    expect(isNarrow(ALL + DOCK_CANVAS - 1, ALL)).toBe(true);
    // A docs column: the canvas would keep about 250 pixels.
    expect(isNarrow(838, ALL)).toBe(true);
  });
  it('keeps the narrow layout below its width, with nothing docked', () => {
    expect(isNarrow(EDITOR_NARROW - 1, 0)).toBe(true);
    expect(isNarrow(EDITOR_NARROW, 52)).toBe(false);
  });
  it('counts a box not laid out yet as wide', () => {
    expect(isNarrow(0, ALL)).toBe(false);
  });
});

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

  it('draws an upright node as its box and a turned one by its four turned corners', () => {
    const calls: string[] = [];
    // The path's points, through the transform in force as each is added,
    // as a canvas takes them.
    let m = [1, 0, 0, 1, 0, 0] as number[];
    const at = (x: number, y: number): string => {
      const [a, b, c, d, e, f] = m as [
        number,
        number,
        number,
        number,
        number,
        number,
      ];
      return `${Math.round(a * x + c * y + e)} ${Math.round(b * x + d * y + f)}`;
    };
    const ctx = {
      setTransform: (...v: number[]) => {
        m = v;
      },
      translate: (x: number, y: number) => {
        m = [
          m[0],
          m[1],
          m[2],
          m[3],
          ...at(x, y).split(' ').map(Number),
        ] as number[];
      },
      rotate: (r: number) => {
        const [a, b, c, d, e, f] = m as [
          number,
          number,
          number,
          number,
          number,
          number,
        ];
        const cos = Math.round(Math.cos(r));
        const sin = Math.round(Math.sin(r));
        m = [
          a * cos + c * sin,
          b * cos + d * sin,
          c * cos - a * sin,
          d * cos - b * sin,
          e,
          f,
        ];
      },
      clearRect: () => undefined,
      beginPath: () => undefined,
      fill: () => undefined,
      stroke: () => undefined,
      moveTo: () => undefined,
      lineTo: () => undefined,
      rect: (x: number, y: number, w: number, h: number) => {
        calls.push(
          [at(x, y), at(x + w, y), at(x + w, y + h), at(x, y + h)].join(', ')
        );
      },
    } as unknown as CanvasRenderingContext2D;
    drawGeometry(
      ctx,
      {
        nodes: [
          { id: 'up', x: 0, y: 0, w: 100, h: 40 },
          { id: 'turned', x: 200, y: 0, w: 100, h: 40, angle: 90 },
        ],
        groups: [],
        edges: [],
        bounds: { x: 0, y: -30, w: 300, h: 100 },
      },
      new Set(),
      { scale: 1, x: 0, y: 0 },
      { node: 'black', nodeFill: 'white', frame: 'grey', edge: 'grey' },
      1,
      300,
      100
    );
    // Turned a quarter about (250, 20): standing upright, its corners
    // in the order of its own.
    expect(calls).toEqual([
      '0 0, 100 0, 100 40, 0 40',
      '270 -30, 270 70, 230 70, 230 -30',
    ]);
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
    expect(read.warnings.map(w => w.text)).toContain(
      'Cell c8: its end is not attached to a shape, which a Drawsmith line needs, so it was left out.'
    );
    expect(await readImport('<svg width="1"/>')).toEqual({
      status: 'other-xml',
      root: 'svg',
    });
    expect(await readImport('<mxfile></mxfile>')).toEqual({ status: 'empty' });
  });

  it('recognises PlantUML, even inside a reply, and names a type it does not read', async () => {
    const read = await readImport(
      'Here it is:\n\n```plantuml\n@startuml\nclass Order\nclass Line\nOrder *-- Line\nnot a statement\n@enduml\n```\n'
    );
    expect(read.status).toBe('ok');
    if (read.status !== 'ok') return;
    expect(read.format).toBe('plantuml');
    expect(read.kind).toBe('class');
    expect(read.doc.nodes.map(n => n.id)).toEqual(['Order', 'Line']);
    expect(read.warnings.map(w => w.text)).toEqual([
      '8:1 Line 8 is not a statement of a class diagram this reader knows, so it was skipped.',
    ]);
    expect(
      await readImport('@startgantt\n[Build] lasts 2 days\n@endgantt')
    ).toEqual({
      status: 'unsupported',
      keyword: 'gantt',
      format: 'plantuml',
    });
    for (const words of [EDITOR_LABELS, EDITOR_LABELS_AR]) {
      expect(words.importUnsupportedPlantUML('gantt')).toContain('PlantUML');
      expect(
        words.importFound({ format: 'plantuml', kind: 'x', nodes: 1, edges: 1 })
      ).toContain('PlantUML');
      for (const kind of [
        'activity',
        'component',
        'deployment',
        'usecase',
        'wbs',
      ])
        expect(words.diagramKind(kind)).not.toBe(words.diagramKind('free'));
    }
  });

  it('shows warnings of one kind about several things as one line, with a count and the first names', async () => {
    // Numbers as the Arabic words write them, in this runtime's digits.
    const ar = (n: number) => new Intl.NumberFormat('ar').format(n);
    const file = readFileSync(
      join(
        import.meta.dirname,
        '../packages/core/src/drawio/fixtures/looks.drawio'
      ),
      'utf8'
    );
    const read = await readImport(file);
    if (read.status !== 'ok') throw new Error(read.status);
    // The reader still gives one warning for each shape.
    expect(read.warnings.filter(w => w.text.includes('gradient')).length).toBe(
      3
    );
    expect(importWarningLines(read.warnings, EDITOR_LABELS)).toEqual([
      '3 shapes: the gradient is not carried: Plan the week, Buy groceries and Think it over',
      '"An aside" (cell aside): italic is not carried.',
      'Cell weigh: shadow is not carried.',
    ]);
    // In Arabic each line is the dictionary's sentence for the code,
    // filled from the style keys the reader gives.
    expect(importWarningLines(read.warnings, EDITOR_LABELS_AR)).toEqual([
      `${ar(3)} أشكال: لم يُنقل من تنسيقه «gradientColor»: Plan the week، Buy groceries وThink it over`,
      '«An aside»: لم يُنقل من تنسيقه «fontStyle».',
      'الخلية weigh: لم يُنقل من تنسيقه «shadow».',
    ]);

    // Past three names the rest are counted, and the plural follows the
    // count in both languages. These carry no code, so the Arabic line
    // keeps the reader's English sentence.
    const many = Array.from({ length: 6 }, (_, i) => ({
      text: `x ${i}`,
      kind: 'style-dropped the gradient is not carried',
      subject:
        i === 4
          ? { cell: `c${i}` }
          : {
              name: [
                'Christmas',
                'Go shopping',
                'Let me think',
                'Pack',
                '',
                'Rest',
              ][i] as string,
            },
      of: 'shape' as const,
    }));
    expect(importWarningLines(many, EDITOR_LABELS)).toEqual([
      '6 shapes: the gradient is not carried: Christmas, Go shopping, Let me think and 3 more',
    ]);
    expect(importWarningLines(many, EDITOR_LABELS_AR)).toEqual([
      `${ar(6)} أشكال: the gradient is not carried: Christmas، Go shopping، Let me think و${ar(3)} غيرها`,
    ]);
    const two = many.slice(3, 5);
    expect(importWarningLines(two, EDITOR_LABELS)).toEqual([
      '2 shapes: the gradient is not carried: Pack and cell c4',
    ]);
    expect(importWarningLines(two, EDITOR_LABELS_AR)).toEqual([
      'شكلان: the gradient is not carried: Pack والخلية c4',
    ]);
    const eleven = Array.from({ length: 11 }, (_, i) => ({
      ...(many[0] as (typeof many)[number]),
      subject: { name: `n${i}` },
    }));
    expect(importWarningLines(eleven, EDITOR_LABELS_AR)[0]).toMatch(
      new RegExp(`^${ar(11)} شكلًا: `)
    );
    // One alone is shown as the reader said it.
    expect(importWarningLines(many.slice(0, 1), EDITOR_LABELS)).toEqual([
      'x 0',
    ]);

    // Mermaid and PlantUML are grouped by their sentence, named by line.
    const mermaid = await readImport(
      'flowchart LR\n  a --> b\n  style a font-style:italic\n  style b font-style:italic\n'
    );
    if (mermaid.status !== 'ok') throw new Error(mermaid.status);
    expect(mermaid.warnings.map(w => w.text)).toEqual([
      '3:3 Not kept on a node: font-style:italic.',
      '4:3 Not kept on a node: font-style:italic.',
    ]);
    expect(importWarningLines(mermaid.warnings, EDITOR_LABELS)).toEqual([
      '2 times: Not kept on a node: font-style:italic: lines 3 and 4',
    ]);
    expect(importWarningLines(mermaid.warnings, EDITOR_LABELS_AR)).toEqual([
      `مرتان: تنسيق لا مكان له في المستند، فتُرك: السطران ${ar(3)} و${ar(4)}`,
    ]);
    const plantuml = await readImport(
      '@startuml\nclass A\nnot one\nnot two\n@enduml\n'
    );
    if (plantuml.status !== 'ok') throw new Error(plantuml.status);
    expect(importWarningLines(plantuml.warnings, EDITOR_LABELS)).toEqual(
      plantuml.warnings.map(w => w.text)
    );
  });

  it('passes on the fonts a draw.io file asks for, and names them in both languages', async () => {
    const read = await readImport(
      '<mxfile><diagram id="p" name="P"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>' +
        '<mxCell id="a" value="A" style="fontFamily=Recursive;fontSource=https%3A%2F%2Ffonts.googleapis.com%2Fcss%3Ffamily%3DRecursive;" vertex="1" parent="1"><mxGeometry width="80" height="40" as="geometry"/></mxCell>' +
        '</root></mxGraphModel></diagram></mxfile>'
    );
    if (read.status !== 'ok') throw new Error(read.status);
    expect(read.fonts).toEqual([
      {
        family: 'Recursive',
        source: 'https://fonts.googleapis.com/css?family=Recursive',
        count: 1,
      },
    ]);
    expect(EDITOR_LABELS.importFontsMissing(['Recursive'])).toBe(
      'This file uses the font Recursive, which this page has not loaded.'
    );
    expect(EDITOR_LABELS.importFontsMissing(['A', 'B', 'C'])).toBe(
      'This file uses the fonts A, B and C, which this page has not loaded.'
    );
    expect(EDITOR_LABELS_AR.importFontsMissing(['Recursive'])).toBe(
      'يستعمل هذا الملف الخط Recursive، ولم تحمّله هذه الصفحة.'
    );
    expect(EDITOR_LABELS_AR.importFontsMissing(['A', 'B'])).toBe(
      'يستعمل هذا الملف الخطين A وB، ولم تحمّلهما هذه الصفحة.'
    );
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

  it('says each grade: JSON and SVG keep everything, Mermaid and draw.io the nearest they have', async () => {
    expect(defaultExporters(EDITOR_LABELS).map(e => [e.id, e.grade])).toEqual([
      ['json', 'whole'],
      ['mermaid', 'nearest'],
      ['drawio', 'nearest'],
      ['svg', 'whole'],
    ]);
  });

  it('writes a draw.io file with each host shape as its stand-in, and lists what it loses', async () => {
    const drawio = defaultExporters(EDITOR_LABELS).find(e => e.id === 'drawio');
    expect(drawio?.extension).toBe('drawio');
    const out = (await drawio?.create(context)) as ExportResult;
    expect(String(out.content)).toMatch(/^<mxfile /);
    expect(String(out.content)).toContain('<mxCell id="a" value="A"');
    expect(out.warnings).toContain(
      "draw.io cannot draw the host's shape custom:step, so its nodes are written as round."
    );
    // In Arabic, the dictionary's sentence, with both shapes named in the
    // editor's words.
    const ar = (await defaultExporters(EDITOR_LABELS_AR, n => names[n] ?? n)
      .find(e => e.id === 'drawio')
      ?.create(context)) as ExportResult;
    expect(ar.warnings).toContain(
      `لا يرسم draw.io الشكل «${names['custom:step'] ?? ''}»، فكُتبت عقده «${names.round ?? ''}».`
    );
  });

  it('has an Arabic sentence for every code the dialogs can show, and keeps the English sentence for one it does not know', async () => {
    // The Mermaid parser's codes are not exported from a published entry,
    // so they are read from the list that declares them.
    const parser = readFileSync(
      join(import.meta.dirname, '../packages/core/src/mermaid-parser/types.ts'),
      'utf8'
    );
    const list = /PARSE_WARNING_CODES = \[([\s\S]*?)\] as const/.exec(parser);
    const parseCodes = [
      ...(list?.[1] ?? '').matchAll(/^ {2}'([a-z-]+)',/gm),
    ].map(m => m[1] as string);
    expect(parseCodes.length).toBeGreaterThan(10);
    const reading = [
      ...DRAWIO_WARNING_CODES,
      ...IMPORT_WARNING_CODES,
      ...parseCodes,
      ...PLANTUML_WARNING_CODES,
      ...COERCE_CODES,
    ];
    const writing = [...DRAWIO_WRITE_WARNING_CODES, ...WRITE_WARNING_CODES];
    expect(
      reading.filter(c => !EDITOR_LABELS_AR.importWarningCodes[c])
    ).toEqual([]);
    expect(
      writing.filter(c => !EDITOR_LABELS_AR.exportWarningCodes[c])
    ).toEqual([]);
    // None says an English sentence.
    for (const code of reading) {
      const said = EDITOR_LABELS_AR.importWarningCodes[code]?.({
        format: 'drawio',
        code,
      });
      expect(said).not.toMatch(/\b(the|is|was|not)\b/);
    }
    const unknown = importWarningLines(
      [
        {
          text: 'Something new happened.',
          note: { format: 'drawio', code: 'no-such-code' },
        },
      ],
      EDITOR_LABELS_AR
    );
    expect(unknown).toEqual(['Something new happened.']);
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
