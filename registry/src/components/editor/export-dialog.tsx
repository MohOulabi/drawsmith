'use client';

import {
  type DiagramDoc,
  type Geometry,
  type Id,
  type Kind,
  kindLabel,
  type Rect,
  type ShapeDefinition,
  writeKindText,
} from '@drawsmith/core';
import { collectElements } from '@drawsmith/core/edit';
import type { DiagramFile } from '@drawsmith/core/file';
import type {
  MermaidWriteType,
  MermaidWriteWarning,
} from '@drawsmith/core/mermaid/write';
import type { Scene, Theme } from '@drawsmith/core/svg';
import {
  admitExport,
  type EditorSession,
  type Labels,
  useDiagramStore,
  useDoc,
  useEditorSession,
  useLabels,
  useSelection,
  useShapes,
} from '@drawsmith/react/edit';
import * as React from 'react';
import { FieldProblem } from '@/components/editor/fields';
import { useFocusBack } from '@/components/editor/focus-back';
import {
  type EditorLabels,
  type ExportNote,
  useEditorLabels,
} from '@/components/editor/labels';
import { usePages } from '@/components/editor/pages';
import { CopyIcon } from '@/components/icons/copy';
import { ExportIcon } from '@/components/icons/export';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';

/** The canvas as an export sees it: what it draws, and the selection the
 *  export is of (none for the whole diagram). The shape of the session's
 *  own methods, so an exporter written for the session reads it as is. */
export interface ExportSession {
  /** The whole picture: the canvas's scene with the marks it shows drawn
   *  in, as the theme styles them, unless the live states are left out
   *  (the session's `getMarkedScene`, or `getScene`). */
  getScene(): Scene | null;
  getGeometry(): Geometry | null;
  /** The theme the canvas draws with, when it was given one. */
  readonly theme?: Theme | undefined;
  /** The font set the canvas measures and draws with, if any. */
  readonly fontSet?: EditorSession['fontSet'];
  readonly store: {
    getState(): { readonly selection: readonly Id[] };
  };
}

/** The value of one of an exporter's own inputs. */
export type ExportInputValue = string | number | boolean;

/** What an exporter's `create` is given. A choice the exporter does not take
 *  (see `Exporter.options`) comes as it was before the dialog had
 *  it: the ground kept, the canvas's colours, a scale of 1, live states
 *  drawn. */
export interface ExportContext {
  /** The document, or the part of it the selection takes. */
  readonly doc: DiagramDoc;
  /** The canvas, whose selection is what is exported (empty for the
   *  whole diagram); null without a canvas. */
  readonly session: ExportSession | null;
  /** The picture to write, the one the dialog's preview and size are of:
   *  the whole diagram, or the selection with the margin the selection
   *  helper gives, with the live states drawn in or left out; null with
   *  no canvas or nothing selected drawn. */
  readonly scene: Scene | null;
  /** The colours to draw in: the canvas's, or the light or dark chosen. */
  readonly colorMode: 'light' | 'dark';
  /** True keeps the diagram's ground; false leaves it out, transparent. */
  readonly background: boolean;
  /** Pixels per diagram unit, for an exporter that draws pixels. */
  readonly scale: number;
  /** The host's own shapes, as the editor draws with them, for an
   *  exporter that writes each as the stand-in its definition names;
   *  absent when there are none. */
  readonly shapes?: readonly ShapeDefinition[] | undefined;
  /** The value of each input the exporter declares itself (see
   *  `Exporter.inputs`), by the input's id; empty when it declares
   *  none. */
  readonly inputs: Readonly<Record<string, ExportInputValue>>;
  /** The file of pages the document is a page of, given only to an
   *  exporter whose `pages` is `every`, and only when the whole diagram
   *  is exported; absent when the editor shows one document. Such an
   *  exporter writes every page of it, each drawn from its document. */
  readonly file?: DiagramFile | undefined;
}

/** What of a file of pages an exporter writes: `every` page, from the
 *  context's `file`. An exporter that leaves it out writes the page
 *  shown. */
export type ExportPages = 'every';

/** One value a choice input offers, and the words it is shown as. */
export interface ExportInputChoice {
  readonly value: string;
  readonly label: string;
}

/** An input that is one of a few named values, drawn as a row of choices,
 *  or as a list when there are many. */
export interface ExportChoiceInput {
  readonly type: 'choice';
  /** Unique among the exporter's inputs: the key of its value in
   *  `ExportContext.inputs`. */
  readonly id: string;
  /** The row's name. */
  readonly label: string;
  /** The values, in the order shown. */
  readonly choices: readonly ExportInputChoice[];
  /** The value it starts at, or a function that works it out from what is
   *  exported (the context's `inputs` then hold the inputs before this
   *  one). Absent, or not one of the choices: the first choice. */
  readonly initial?:
    | string
    | ((context: ExportContext) => string | Promise<string>);
}

/** An input of an exporter's own, which the dialog draws as a row while
 *  the exporter is chosen and gives to `create` in the context. `choice`
 *  is the one kind today. Other kinds (a number, a line of text, a switch)
 *  may join later, so code that reads a list of inputs looks at `type`
 *  and passes over a kind it does not know. */
export type ExportInput = ExportChoiceInput;

/** What an exporter makes: text or a file, and what it could not keep. */
export interface ExportResult {
  readonly content: string | Blob;
  readonly warnings?: readonly string[];
}

/** A choice the dialog offers a picture exporter that takes it: keep or
 *  leave out the ground, the colours, the scale in pixels, and whether
 *  the canvas's live states (its marks) are drawn. */
export type ExportOption = 'background' | 'colors' | 'scale' | 'marks';

/** The colours an export is drawn in: the canvas's, light or dark. */
export type ExportColors = 'canvas' | 'light' | 'dark';

/** The scales the dialog offers. */
export const EXPORT_SCALES: readonly number[] = [1, 2, 3];

/** The choices of the dialog, which it keeps for the editor's life. */
export interface ExportChoices {
  readonly background: boolean;
  readonly colors: ExportColors;
  readonly scale: number;
  readonly marks: boolean;
}

/** Where the choices start: the ground kept, the canvas's colours, twice
 *  the size, live states drawn. */
export const DEFAULT_EXPORT_CHOICES: ExportChoices = {
  background: true,
  colors: 'canvas',
  scale: 2,
  marks: true,
};

/**
 * How much of a diagram a format keeps. `whole` keeps everything: the
 * product's own JSON, and a picture, which is all that is drawn. `nearest`
 * has a fixed vocabulary, such as Mermaid's: it writes the nearest thing it
 * has and says what it could not carry, which the dialog lists before the
 * download. `own` is a format of the host's own, such as that of the
 * engine that runs a workflow.
 */
export type ExportGrade = 'whole' | 'nearest' | 'own';

/** One way to export. A host passes more (PNG and PDF, from the export
 *  package's `pngExporter` and `pdfExporter`, have this shape). */
export interface Exporter {
  /** Unique among the exporters. */
  readonly id: string;
  /** What the choice shows. */
  readonly label: string;
  /** The file name's extension, without the dot: `json`. */
  readonly extension: string;
  /** The file's media type; an `image/` type is shown as a picture.
   *  Absent: `text/plain`. */
  readonly type?: string;
  /** The choices this exporter takes, which the dialog offers while it is
   *  chosen and gives in the context. Absent: none. */
  readonly options?: readonly ExportOption[];
  /** Inputs of its own, beyond the picture's choices: each is a row in
   *  the dialog, after the picture's, and its value comes in the context's
   *  `inputs`. Absent: none. */
  readonly inputs?: readonly ExportInput[];
  /** How much of a diagram it keeps (see `ExportGrade`). The warnings of
   *  one that is not whole are listed as what the format will not carry.
   *  Absent: `whole`. */
  readonly grade?: ExportGrade;
  /** The most pixels a picture may have, for an exporter that takes
   *  `scale`: the dialog says so before making a larger one, and names a
   *  scale that fits. */
  readonly maxPixels?: number;
  /** The longest side a picture may have, in pixels, likewise. */
  readonly maxSide?: number;
  /** `every`: it writes every page of a file of pages, from the
   *  context's `file`. An editor with pages then offers this page or
   *  every page, and gives a file of one page too unless it was opened
   *  from a plain document. Absent: it is given the page shown. */
  readonly pages?: ExportPages;
  /** Makes the text or the file. */
  create(
    context: ExportContext
  ): string | Blob | ExportResult | Promise<string | Blob | ExportResult>;
}

/** The exporter of the kind `kind` names, among `kinds`, when it writes
 *  its own text: the kind's `write`, under the kind's name in words (in
 *  `labels`, else its own `label`), as a `.txt` file of the app's own
 *  grade. */
export function kindExporters(
  kind: string | undefined,
  kinds: readonly Kind[] | undefined,
  labels?: Labels
): Exporter[] {
  const own = kinds?.find(k => k.name === kind && k.write);
  if (!own) return [];
  return [
    {
      id: own.name,
      label: labels?.kinds[own.name]?.label ?? kindLabel(own),
      extension: 'txt',
      grade: 'own',
      create: ({ doc }) => {
        const out = writeKindText(
          { ...doc, kind: own.name as DiagramDoc['kind'] },
          [own]
        );
        if (!out) throw new Error(`${own.name} could not write it`);
        return out.text;
      },
    },
  ];
}

/** What to export: the whole diagram, or the selection. */
export type ExportScope = 'diagram' | 'selection';

/** The part of `doc` a copy of `ids` takes: the elements, what their
 *  groups hold, the edges whose ends both come, and the icons of the
 *  document's own that the nodes draw. */
export function selectionDoc(doc: DiagramDoc, ids: readonly Id[]): DiagramDoc {
  const part = collectElements(doc, ids);
  const kept = new Set<Id>([
    ...part.nodes.map(n => n.id),
    ...part.groups.map(g => g.id),
  ]);
  const { groups: _groups, icons: _icons, ...rest } = doc;
  return {
    ...rest,
    // Only the icons of the document's own that these nodes draw.
    ...(part.icons ? { icons: [...part.icons] } : {}),
    nodes: part.nodes.map(n =>
      n.group !== undefined && !kept.has(n.group)
        ? (({ group: _group, ...node }) => node)(n)
        : n
    ),
    edges: part.edges.filter(e => kept.has(e.from) && kept.has(e.to)),
    ...(part.groups.length
      ? {
          groups: part.groups.map(g =>
            g.group !== undefined && !kept.has(g.group)
              ? (({ group: _group, ...group }) => group)(g)
              : g
          ),
        }
      : {}),
  };
}

/** The choices as an exporter takes them: those it does not take as they
 *  were before the dialog had them, the live states drawn only when the
 *  canvas has any, and the colours made light or dark. */
export function choicesFor(
  exporter: Pick<Exporter, 'options'> | undefined,
  chosen: ExportChoices,
  canvas: 'light' | 'dark',
  marked: boolean
): {
  background: boolean;
  colorMode: 'light' | 'dark';
  scale: number;
  marks: boolean;
} {
  const takes = (o: ExportOption) => exporter?.options?.includes(o) === true;
  return {
    background: takes('background') ? chosen.background : true,
    colorMode:
      takes('colors') && chosen.colors !== 'canvas' ? chosen.colors : canvas,
    scale: takes('scale') ? chosen.scale : 1,
    marks: takes('marks') && marked ? chosen.marks : true,
  };
}

/**
 * The values of an exporter's own inputs, as `create` is given them: what
 * was `chosen` for each input while it is still one of its choices, else
 * the input's initial value, else its first choice. `context` is what is
 * exported, for an initial value worked out from it.
 */
export async function inputsFor(
  exporter: Pick<Exporter, 'inputs'> | undefined,
  context: Omit<ExportContext, 'inputs'>,
  chosen: Readonly<Record<string, ExportInputValue>> = {}
): Promise<Record<string, ExportInputValue>> {
  const inputs: Record<string, ExportInputValue> = {};
  for (const input of exporter?.inputs ?? []) {
    // A kind of input this dialog does not know has no value.
    if (input.type !== 'choice') continue;
    const offered = (v: unknown): v is string =>
      input.choices.some(c => c.value === v);
    let value: string | undefined;
    const kept = chosen[input.id];
    if (offered(kept)) value = kept;
    else {
      const first =
        typeof input.initial === 'function'
          ? await input.initial({ ...context, inputs: { ...inputs } })
          : input.initial;
      value = offered(first) ? first : input.choices[0]?.value;
    }
    if (value !== undefined) inputs[input.id] = value;
  }
  return inputs;
}

/** A picture's size: in diagram units as an SVG of `box` says it, and in
 *  pixels at `scale` as a PNG of it comes out. */
export function pictureSize(
  box: Rect,
  scale: number
): { units: { w: number; h: number }; pixels: { w: number; h: number } } {
  // To hundredths, as the SVG writes its width and height and as a PNG
  // entry reads them back.
  const w = Math.round(box.w * 100) / 100;
  const h = Math.round(box.h * 100) / 100;
  return {
    units: { w, h },
    pixels: { w: Math.ceil(w * scale), h: Math.ceil(h * scale) },
  };
}

/** Whether a picture of `box` at `scale` is within an exporter's limits. */
export function fitsLimits(
  box: Rect,
  scale: number,
  exporter: Pick<Exporter, 'maxPixels' | 'maxSide'>
): boolean {
  const { w, h } = pictureSize(box, scale).pixels;
  return (
    (exporter.maxSide === undefined || Math.max(w, h) <= exporter.maxSide) &&
    (exporter.maxPixels === undefined || w * h <= exporter.maxPixels)
  );
}

/** The largest of the dialog's scales a picture of `box` fits at, or
 *  null when it fits at none. */
export function largestFittingScale(
  box: Rect,
  exporter: Pick<Exporter, 'maxPixels' | 'maxSide'>
): number | null {
  for (const s of [...EXPORT_SCALES].sort((a, b) => b - a))
    if (fitsLimits(box, s, exporter)) return s;
  return null;
}

/** The most built-ins, and the most shapes, the line of what is drawn
 *  as plain shapes names before it gives only the counts. */
const MOST_STAND_INS = 3;
const MOST_SHAPE_NAMES = 6;

/** A writer's warning in the dictionary's words when it has an entry
 *  for the code, else in the writer's own. */
export function exportNoteLine(
  w: {
    code: string;
    message: string;
    id?: string;
    given?: string;
    drawnAs?: string;
  },
  format: ExportNote['format'],
  words: Pick<EditorLabels, 'exportWarningCodes'>,
  shapeName: (name: string) => string = name => name
): string {
  const say = words.exportWarningCodes[w.code];
  if (!say) return w.message;
  return `${say({
    format,
    code: w.code,
    ...(w.id === undefined ? {} : { id: w.id }),
    ...(w.given === undefined ? {} : { given: shapeName(w.given) }),
    ...(w.drawnAs === undefined ? {} : { drawnAs: shapeName(w.drawnAs) }),
  })}.`;
}

/** What Mermaid's writer said, in the dialog's words: the `stand-in`
 *  warnings, one per host shape, gathered into at most one line for each
 *  kind of loss over every shape together (the nodes drawn as built-in
 *  shapes, naming which become which while there are few enough; the
 *  nodes whose settings, connection points and shape names are lost),
 *  each only when something is lost; then every other warning as the
 *  writer says it. */
export function mermaidLosses(
  warnings: readonly MermaidWriteWarning[],
  words: EditorLabels,
  shapeName: (name: string) => string
): string[] {
  const losses = warnings.flatMap(w => (w.hostShape ? [w.hostShape] : []));
  const others = warnings
    .filter(w => !w.hostShape)
    .map(w => exportNoteLine(w, 'mermaid', words, shapeName));
  if (!losses.length) return others;
  const sum = (f: (l: (typeof losses)[number]) => number): number =>
    losses.reduce((n, l) => n + f(l), 0);
  const groups = new Map<string, string[]>();
  for (const l of losses) {
    const list = groups.get(l.standIn) ?? [];
    list.push(shapeName(l.shape));
    groups.set(l.standIn, list);
  }
  const named =
    groups.size <= MOST_STAND_INS && losses.length <= MOST_SHAPE_NAMES;
  const out = [
    words.exportLostShape({
      count: sum(l => l.nodes.length),
      shapes: losses.length,
      groups: named
        ? [...groups].map(([standIn, shapes]) => ({
            standIn: shapeName(standIn),
            shapes,
          }))
        : null,
    }),
  ];
  const settings = sum(l => l.settings.length);
  if (settings) out.push(words.exportLostSettings(settings));
  const ports = sum(l => l.ports.length);
  if (ports) out.push(words.exportLostPorts(ports));
  const unnamed = sum(l => (l.named ? 0 : l.nodes.length));
  if (unnamed) out.push(words.exportLostName(unnamed));
  return [...out, ...others];
}

/** The Mermaid types an export can be written as, in the order the row
 *  lists them: the writer's own list, named here because the writer is
 *  loaded only when Mermaid is chosen. */
export const EXPORT_MERMAID_TYPES: readonly MermaidWriteType[] = [
  'flowchart',
  'sequence',
  'class',
  'er',
  'state',
  'mindmap',
  'architecture',
  'requirement',
  'timeline',
  'c4',
  'journey',
  'kanban',
];

/** The exporters every editor has: Drawsmith JSON, Mermaid (its writer
 *  loaded only when chosen, each host shape written as its stand-in, the
 *  type an input of its own that starts at the type the writer would
 *  choose), draw.io (its writer loaded only when chosen, laid out as the
 *  canvas is, each host shape written as its stand-in) and SVG of the
 *  dialog's picture, in the colours, with the ground and the
 *  live states chosen. `shapeName` gives a shape's name in the editor's
 *  words for what Mermaid loses; absent, the name as written. */
export function defaultExporters(
  words: EditorLabels,
  shapeName: (name: string) => string = name => name
): Exporter[] {
  return [
    {
      id: 'json',
      label: words.formatJson,
      extension: 'json',
      type: 'application/json',
      grade: 'whole',
      pages: 'every',
      create: ({ doc, file }) => `${JSON.stringify(file ?? doc, null, 2)}\n`,
    },
    {
      id: 'mermaid',
      label: words.formatMermaid,
      extension: 'mmd',
      grade: 'nearest',
      inputs: [
        {
          type: 'choice',
          id: 'type',
          label: words.mermaidType,
          choices: EXPORT_MERMAID_TYPES.map(value => ({
            value,
            label: words.mermaidTypes[value],
          })),
          // The type the writer chooses for what is exported.
          initial: async ({ doc, shapes }) => {
            const { toMermaid } = await import('@drawsmith/core/mermaid/write');
            return toMermaid(doc, shapes ? { shapes } : {}).type;
          },
        },
      ],
      create: async ({ doc, shapes, inputs }) => {
        const { toMermaid } = await import('@drawsmith/core/mermaid/write');
        const options = shapes ? { shapes } : {};
        // The type the writer chooses is written as it writes it unasked,
        // with what it says of its choice; another is asked for by name.
        const chosen = toMermaid(doc, options);
        const type = EXPORT_MERMAID_TYPES.find(t => t === inputs.type);
        const out =
          type === undefined || type === chosen.type
            ? chosen
            : toMermaid(doc, { ...options, type });
        return {
          content: out.text,
          warnings: mermaidLosses(out.warnings, words, shapeName),
        };
      },
    },
    {
      id: 'drawio',
      label: words.formatDrawio,
      extension: 'drawio',
      type: 'application/vnd.jgraph.mxfile',
      grade: 'nearest',
      pages: 'every',
      // Laid out as the canvas lays it out, with the canvas's theme and
      // fonts, each host shape written as its stand-in.
      create: async ({ doc, file, shapes, session }) => {
        const { toDrawio } = await import('@drawsmith/core/drawio/write');
        const out = await toDrawio(file ?? doc, {
          ...(shapes ? { shapes } : {}),
          ...(session?.theme ? { theme: session.theme } : {}),
          ...(session?.fontSet ? { fontSet: session.fontSet } : {}),
        });
        return {
          content: out.text,
          warnings: out.warnings.map(w =>
            exportNoteLine(w, 'drawio', words, shapeName)
          ),
        };
      },
    },
    {
      id: 'svg',
      label: words.formatSvg,
      extension: 'svg',
      type: 'image/svg+xml',
      grade: 'whole',
      options: ['background', 'colors', 'marks'],
      create: async ({ session, scene, colorMode, background }) => {
        if (!scene) throw new Error(words.exportNothing);
        const { renderSvg } = await import('@drawsmith/core/svg');
        const theme = session?.theme;
        return `${renderSvg(scene, {
          colors: colorMode,
          background,
          ...(theme ? { theme } : {}),
        })}\n`;
      },
    },
  ];
}

/** The picture an export of `scope` is of: the canvas's scene, with or
 *  without its marks, cut to the selection when one is exported. */
async function sceneOf(
  session: EditorSession | null,
  doc: DiagramDoc,
  ids: readonly Id[],
  marks: boolean
): Promise<Scene | null> {
  if (!session) return null;
  const whole = marks ? session.getMarkedScene() : session.getScene();
  if (!whole || ids.length === 0) return whole;
  const { selectionScene } = await import('@drawsmith/core/svg/selection');
  const geometry = session.getGeometry();
  return selectionScene(whole, doc, ids, geometry ? { geometry } : {});
}

/** Saves `content` as a file named `name`, through a link the browser
 *  follows. */
function download(content: string | Blob, name: string, type: string): void {
  const blob =
    typeof content === 'string' ? new Blob([content], { type }) : content;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.style.display = 'none';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** What the dialog remembers between one opening and the next, for the
 *  editor's life: the exporter last chosen, the picture's choices, and
 *  what was chosen for each exporter's own inputs, by exporter id. */
interface Remembered {
  exporter?: string;
  choices: ExportChoices;
  inputs: Record<string, Record<string, ExportInputValue>>;
}

/** No inputs chosen: one object, so an exporter with none never looks
 *  changed. */
const NO_INPUTS: Readonly<Record<string, ExportInputValue>> = {};

/** The most choices drawn side by side; more are a list. */
const MOST_CHOICES_ACROSS = 4;

type Made =
  | { status: 'busy' }
  | {
      status: 'ready';
      content: string | Blob;
      warnings: readonly string[];
      /** The picture's box, for a picture exporter. */
      box?: Rect;
    }
  | { status: 'too-large'; box: Rect; fits: number | null }
  | { status: 'failed'; reason: string };

/** A file name made safe to save: no path, no characters a file system
 *  refuses. */
function safeName(name: string): string {
  const clean = name
    .trim()
    .replace(/[\\/:*?"<>|\p{Cc}]+/gu, '-')
    .replace(/^\.+/, '');
  return clean || 'diagram';
}

/** A row of choices: its name, then the choices across. */
function ChoiceRow<T extends string>({
  option,
  name,
  value,
  choices,
  onChange,
  describedBy,
  says = 'data-choice',
  slot = 'option',
}: {
  option: string;
  name: string;
  value: T;
  choices: readonly { value: T; label: string }[];
  onChange(next: T): void;
  describedBy?: string;
  /** The attribute each choice carries its value in. */
  says?: string;
  /** Whether the row is one of the dialog's own options or an input of
   *  the exporter's, which says how it is named in the page. */
  slot?: 'option' | 'input';
}): React.JSX.Element {
  const id = React.useId();
  // An exporter's input is named as one, in place of the option's names.
  const named: Record<string, string | undefined> =
    slot === 'input'
      ? {
          'data-slot': 'export-input',
          'data-option': undefined,
          'data-input': option,
        }
      : {};
  return (
    <div
      data-slot='export-option'
      data-option={option}
      {...named}
      className='grid gap-x-3 gap-y-1 sm:grid-cols-[7.5rem_minmax(0,1fr)] sm:items-center'
    >
      <span id={`${id}-name`} className='text-meta font-[650] text-ink'>
        {name}
      </span>
      <RadioGroup
        value={value}
        onValueChange={next => onChange(next as T)}
        aria-labelledby={`${id}-name`}
        {...(describedBy ? { 'aria-describedby': describedBy } : {})}
        className='flex flex-wrap gap-x-4 gap-y-1.5'
      >
        {choices.map(c => (
          <div key={c.value} className='flex items-center gap-2'>
            <RadioGroupItem
              id={`${id}-${c.value}`}
              value={c.value}
              {...{ [says]: c.value }}
            />
            <Label htmlFor={`${id}-${c.value}`} className='text-ui text-ink'>
              {c.label}
            </Label>
          </div>
        ))}
      </RadioGroup>
    </div>
  );
}

/** A row with a list to choose from, for an input with many choices. */
function ListRow({
  input,
  value,
  onChange,
}: {
  input: ExportChoiceInput;
  value: string;
  onChange(next: string): void;
}): React.JSX.Element {
  const id = React.useId();
  return (
    <div
      data-slot='export-input'
      data-input={input.id}
      data-value={value}
      className='grid gap-x-3 gap-y-1 sm:grid-cols-[7.5rem_minmax(0,1fr)] sm:items-center'
    >
      <span id={id} className='text-meta font-[650] text-ink'>
        {input.label}
      </span>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger aria-labelledby={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {input.choices.map(c => (
            <SelectItem key={c.value} value={c.value} data-choice={c.value}>
              {c.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** The picture as it will be written, from the file itself, small, with
 *  a checker pattern behind it when the ground is left out. */
function Preview({
  made,
  type,
  clear,
  alt,
}: {
  made: Made;
  type: string;
  clear: boolean;
  alt: string;
}): React.JSX.Element {
  // The last file made, which stays while the next is made, so the
  // dialog keeps its shape as a choice changes.
  const ready = made.status === 'ready' ? made.content : null;
  const [content, setContent] = React.useState<string | Blob | null>(null);
  React.useEffect(() => {
    if (ready !== null) setContent(ready);
  }, [ready]);
  const [url, setUrl] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (content === null) return;
    const blob =
      typeof content === 'string' ? new Blob([content], { type }) : content;
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [content, type]);
  const shown = made.status === 'ready' || made.status === 'busy' ? url : null;
  return (
    <div
      data-slot='export-preview'
      data-clear={clear ? '' : undefined}
      className={cn(
        'grid h-36 place-items-center overflow-hidden rounded-soft border border-rule bg-ground-sunk p-2',
        clear &&
          'bg-[repeating-conic-gradient(var(--lw-rule)_0_25%,var(--lw-ground-raised)_0_50%)] bg-[length:12px_12px]'
      )}
    >
      {shown ? (
        <img
          data-slot='export-preview-image'
          src={shown}
          alt={alt}
          className={cn(
            'max-h-full max-w-full object-contain',
            made.status === 'busy' && 'opacity-50'
          )}
        />
      ) : null}
    </div>
  );
}

/** The body of the dialog, made each time it opens, so it reads the
 *  document, the selection and the marks as they were then. */
function ExportBody({
  exporters: listed,
  fileName: initialName,
  remembered,
}: {
  exporters: readonly Exporter[];
  fileName: string;
  remembered: Remembered;
}): React.JSX.Element {
  const words = useEditorLabels();
  const { doc } = useDoc();
  const store = useDiagramStore();
  // A kind of the app's own that writes its text is offered for a
  // document of that kind, after the others.
  const kinds = store.getState().kinds;
  const engineWords = useLabels();
  const exporters = React.useMemo(
    () => [...listed, ...kindExporters(doc.kind, kinds, engineWords)],
    [listed, doc.kind, kinds, engineWords]
  );
  const session = useEditorSession();
  const { ids } = useSelection();
  const pages = usePages();
  // Every page, or only the one shown, for a format that takes a file.
  const [every, setEvery] = React.useState(true);
  const id = React.useId();
  // The host's own shapes, as the canvas draws them, for an exporter that
  // writes each as its stand-in.
  const all = useShapes();
  const hostShapes = React.useMemo(() => {
    const own = all
      .filter(s => s.name.startsWith('custom:'))
      .map(s => s.definition);
    return own.length ? own : undefined;
  }, [all]);
  const [chosen, setChosen] = React.useState(
    () =>
      exporters.find(f => f.id === remembered.exporter)?.id ??
      exporters[0]?.id ??
      ''
  );
  const [scope, setScope] = React.useState<ExportScope>(
    ids.length > 0 ? 'selection' : 'diagram'
  );
  const [choices, setChoices] = React.useState(remembered.choices);
  const [name, setName] = React.useState(initialName);
  const [said, setSaid] = React.useState('');
  const exporter = exporters.find(f => f.id === chosen) ?? exporters[0];
  const box = React.useRef<HTMLDivElement>(null);
  const choose = (next: Partial<ExportChoices>) => {
    const all = { ...choices, ...next };
    setChoices(all);
    remembered.choices = all;
  };
  // What was chosen for each exporter's own inputs, and the values the
  // file shown was made with, which the rows show.
  const [chosenInputs, setChosenInputs] = React.useState(remembered.inputs);
  const ownInputs = (exporter && chosenInputs[exporter.id]) || NO_INPUTS;
  const [given, setGiven] = React.useState<{
    exporter: string;
    inputs: Readonly<Record<string, ExportInputValue>>;
  }>({ exporter: '', inputs: NO_INPUTS });
  const chooseInput = (input: string, value: ExportInputValue) => {
    if (!exporter) return;
    const all = {
      ...chosenInputs,
      [exporter.id]: { ...chosenInputs[exporter.id], [input]: value },
    };
    setChosenInputs(all);
    remembered.inputs = all;
  };

  // The document, selection and marks as the dialog opened, so what is
  // shown does not change while it is read.
  const [opened] = React.useState(() => ({
    doc,
    ids,
    marked: Object.keys(session?.marks.all() ?? {}).length > 0,
    canvas: session?.getColorMode() ?? ('light' as const),
  }));
  const takes = (o: ExportOption) => exporter?.options?.includes(o) === true;
  const picture = exporter?.type?.startsWith('image/') === true;
  const { background, colorMode, scale, marks } = choicesFor(
    exporter,
    choices,
    opened.canvas,
    opened.marked
  );

  const [made, setMade] = React.useState<Made>({ status: 'busy' });
  React.useEffect(() => {
    if (!exporter) return;
    let live = true;
    setMade(was => (was.status === 'busy' ? was : { status: 'busy' }));
    const selection = scope === 'selection' ? opened.ids : [];
    // The file, for a format that takes one, when the whole of it is
    // asked for: every page, or the one page of a file that was not read
    // from a plain document.
    const count = pages?.file.pages.length ?? 0;
    const whole =
      pages &&
      exporter.pages === 'every' &&
      selection.length === 0 &&
      (count > 1 ? every : !pages.plainDocument)
        ? pages.file
        : undefined;
    (async (): Promise<Made> => {
      const scene = await sceneOf(session, opened.doc, selection, marks);
      const view: ExportSession | null = session
        ? {
            getScene: () =>
              marks ? session.getMarkedScene() : session.getScene(),
            getGeometry: () => session.getGeometry(),
            theme: session.theme,
            fontSet: session.fontSet,
            store: {
              getState: () => ({ ...session.store.getState(), selection }),
            },
          }
        : null;
      const sized =
        scene && exporter.options?.includes('scale')
          ? scene.viewBox
          : undefined;
      if (sized && !fitsLimits(sized, scale, exporter))
        return {
          status: 'too-large',
          box: sized,
          fits: largestFittingScale(sized, exporter),
        };
      // The app's `onExport` has its say on the document handed over; a
      // picture is drawn from the canvas, which it does not change.
      const leaving = admitExport(store.getState().policy, {
        doc: selection.length
          ? selectionDoc(opened.doc, selection)
          : opened.doc,
        format: exporter.id,
      });
      if (!leaving) return { status: 'failed', reason: words.exportRefused };
      // Each page is handed over as the page shown is.
      let file: DiagramFile | undefined;
      if (whole) {
        const policy = store.getState().policy;
        const checked = whole.pages.map(p => {
          const doc =
            p.id === pages?.current
              ? leaving
              : admitExport(policy, { doc: p.doc, format: exporter.id });
          return doc ? { ...p, doc } : null;
        });
        if (checked.some(p => p === null))
          return { status: 'failed', reason: words.exportRefused };
        file = { ...whole, pages: checked as DiagramFile['pages'] };
      }
      const context = {
        ...(file ? { file } : {}),
        doc: leaving,
        session: view,
        scene,
        colorMode,
        background,
        scale,
        ...(hostShapes ? { shapes: hostShapes } : {}),
      };
      const inputs = await inputsFor(exporter, context, ownInputs);
      if (live) setGiven({ exporter: exporter.id, inputs });
      const out = await exporter.create({ ...context, inputs });
      const result =
        typeof out === 'string' || out instanceof Blob ? { content: out } : out;
      return {
        status: 'ready',
        content: result.content,
        warnings: result.warnings ?? [],
        ...(scene ? { box: scene.viewBox } : {}),
      };
    })().then(
      next => {
        if (live) setMade(next);
      },
      (error: unknown) => {
        if (live)
          setMade({
            status: 'failed',
            reason: error instanceof Error ? error.message : String(error),
          });
      }
    );
    return () => {
      live = false;
    };
  }, [
    exporter,
    scope,
    opened,
    session,
    background,
    colorMode,
    scale,
    marks,
    hostShapes,
    ownInputs,
    store,
    words,
    pages,
    every,
  ]);

  const text =
    made.status === 'ready' && typeof made.content === 'string'
      ? made.content
      : '';

  const copy = () => {
    const clip = (
      navigator as { clipboard?: { writeText(t: string): Promise<void> } }
    ).clipboard;
    if (!clip) {
      setSaid(words.copyFailed);
      return;
    }
    clip.writeText(text).then(
      () => setSaid(words.copied),
      () => setSaid(words.copyFailed)
    );
  };

  const factsBox =
    made.status === 'ready' || made.status === 'too-large'
      ? made.box
      : undefined;
  const size = factsBox ? pictureSize(factsBox, scale) : undefined;
  const file = `${safeName(name)}.${exporter?.extension ?? 'txt'}`;
  return (
    <div
      ref={box}
      data-slot='export-body'
      data-busy={made.status === 'busy' ? '' : undefined}
      className='grid min-w-0 gap-4'
    >
      <fieldset data-slot='export-format' className='grid gap-2'>
        <legend className='mb-2 text-meta font-[650] text-ink'>
          {words.exportFormat}
        </legend>
        <RadioGroup
          value={exporter?.id ?? ''}
          onValueChange={next => {
            setChosen(next);
            remembered.exporter = next;
            setSaid('');
          }}
          className='grid-cols-2 gap-x-4 gap-y-2'
        >
          {exporters.map(f => (
            <div key={f.id} className='flex items-center gap-2'>
              <RadioGroupItem
                id={`${id}-f-${f.id}`}
                value={f.id}
                data-format={f.id}
              />
              <Label htmlFor={`${id}-f-${f.id}`} className='text-ui text-ink'>
                {f.label}
              </Label>
            </div>
          ))}
        </RadioGroup>
      </fieldset>
      {opened.ids.length > 0 ||
      (pages && exporter?.pages === 'every' && pages.file.pages.length > 1) ||
      takes('background') ||
      takes('colors') ||
      exporter?.inputs?.length ? (
        <div className='grid gap-3'>
          {opened.ids.length > 0 ? (
            <div data-slot='export-scope' className='grid gap-1'>
              <ChoiceRow
                option='scope'
                name={words.exportScope}
                value={scope}
                choices={[
                  {
                    value: 'selection',
                    label: words.scopeSelection(opened.ids.length),
                  },
                  { value: 'diagram', label: words.scopeDiagram },
                ]}
                onChange={v => setScope(v)}
                says='data-scope'
                describedBy={`${id}-scope-note`}
              />
              <p
                id={`${id}-scope-note`}
                data-slot='export-scope-note'
                className='text-meta text-ink-soft sm:ps-[8.25rem]'
              >
                {words.exportScopeNote}
              </p>
            </div>
          ) : null}
          {pages &&
          exporter?.pages === 'every' &&
          scope === 'diagram' &&
          pages.file.pages.length > 1 ? (
            <ChoiceRow
              option='pages'
              name={words.exportPages}
              value={every ? 'every' : 'this'}
              choices={[
                {
                  value: 'every',
                  label: words.exportEveryPage(pages.file.pages.length),
                },
                { value: 'this', label: words.exportThisPage },
              ]}
              onChange={v => setEvery(v === 'every')}
              says='data-pages'
            />
          ) : null}
          {takes('background') ? (
            <ChoiceRow
              option='background'
              name={words.exportBackground}
              value={choices.background ? 'kept' : 'clear'}
              choices={[
                { value: 'kept', label: words.backgroundKept },
                { value: 'clear', label: words.backgroundClear },
              ]}
              onChange={v => choose({ background: v === 'kept' })}
            />
          ) : null}
          {takes('colors') ? (
            <ChoiceRow
              option='colors'
              name={words.exportColors}
              value={choices.colors}
              choices={[
                { value: 'canvas', label: words.colorsCanvas },
                { value: 'light', label: words.colorsLight },
                { value: 'dark', label: words.colorsDark },
              ]}
              onChange={v => choose({ colors: v })}
            />
          ) : null}
          {takes('scale') ? (
            <ChoiceRow
              option='scale'
              name={words.exportScale}
              value={String(choices.scale)}
              choices={EXPORT_SCALES.map(s => ({
                value: String(s),
                label: words.scaleLabel(s),
              }))}
              onChange={v => choose({ scale: Number(v) })}
            />
          ) : null}
          {takes('marks') && opened.marked ? (
            <ChoiceRow
              option='marks'
              name={words.exportMarks}
              value={choices.marks ? 'drawn' : 'left-out'}
              choices={[
                { value: 'drawn', label: words.marksDrawn },
                { value: 'left-out', label: words.marksLeftOut },
              ]}
              onChange={v => choose({ marks: v === 'drawn' })}
            />
          ) : null}
          {(exporter?.inputs ?? []).map(input => {
            if (input.type !== 'choice') return null;
            // The value the file shown was made with; none until the
            // first is worked out.
            const value =
              given.exporter === exporter?.id
                ? String(given.inputs[input.id] ?? '')
                : '';
            return input.choices.length > MOST_CHOICES_ACROSS ? (
              <ListRow
                key={input.id}
                input={input}
                value={value}
                onChange={v => chooseInput(input.id, v)}
              />
            ) : (
              <ChoiceRow
                key={input.id}
                slot='input'
                option={input.id}
                name={input.label}
                value={value}
                choices={input.choices}
                onChange={v => chooseInput(input.id, v)}
              />
            );
          })}
        </div>
      ) : null}
      {picture && exporter ? (
        <div className='grid gap-1.5'>
          <Preview
            made={made}
            type={exporter.type ?? 'image/png'}
            clear={!background}
            alt={words.exportPreview}
          />
          <p
            data-slot='export-facts'
            aria-live='polite'
            className='min-h-[1.4em] text-meta text-ink-soft'
          >
            {size
              ? takes('scale')
                ? words.exportPixels(size.pixels.w, size.pixels.h)
                : words.exportUnits(size.units.w, size.units.h)
              : ''}
          </p>
          {made.status === 'too-large' && size ? (
            <div data-slot='export-limit'>
              <FieldProblem
                id={`${id}-limit`}
                text={words.exportTooLarge({
                  scale,
                  width: size.pixels.w,
                  height: size.pixels.h,
                  limit: exporter.maxPixels ?? size.pixels.w * size.pixels.h,
                  ...(exporter.maxSide !== undefined &&
                  Math.max(size.pixels.w, size.pixels.h) > exporter.maxSide
                    ? { side: exporter.maxSide }
                    : {}),
                  fits: made.fits,
                })}
              />
            </div>
          ) : null}
        </div>
      ) : null}
      <div className='grid gap-1'>
        <Label htmlFor={`${id}-name`}>{words.fileName}</Label>
        <div className='flex items-center gap-1.5' dir='ltr'>
          <Input
            id={`${id}-name`}
            data-slot='export-name'
            dir='auto'
            value={name}
            spellCheck={false}
            onChange={e => setName(e.target.value)}
          />
          <span className='shrink-0 text-ui text-ink-soft'>
            .{exporter?.extension}
          </span>
        </div>
      </div>
      {made.status === 'failed' ? (
        <FieldProblem
          id={`${id}-failed`}
          text={words.exportFailed(made.reason)}
        />
      ) : picture || made.status === 'too-large' ? null : made.status ===
          'ready' && typeof made.content !== 'string' ? (
        <p className='text-meta text-ink-soft'>{words.exportFile}</p>
      ) : (
        <div className='grid gap-1'>
          <Label htmlFor={`${id}-text`}>{words.exportText}</Label>
          <textarea
            id={`${id}-text`}
            data-slot='export-text'
            readOnly
            rows={8}
            dir='ltr'
            spellCheck={false}
            aria-busy={made.status === 'busy'}
            value={text}
            className={cn(
              'w-full min-w-0 resize-none rounded-soft border border-rule-strong bg-ground-sunk p-2 font-code text-[0.75rem] leading-[1.5] text-ink',
              'outline-none focus-visible:border-hand focus-visible:shadow-[0_0_0_1px_var(--lw-hand)]'
            )}
          />
        </div>
      )}
      {made.status === 'ready' && made.warnings.length > 0 ? (
        <div
          className='grid gap-1'
          data-slot='export-warnings'
          data-grade={exporter?.grade ?? 'whole'}
        >
          <h3 className='text-meta font-[650] text-ink'>
            {(exporter?.grade ?? 'whole') === 'whole'
              ? words.exportNotes
              : words.exportWarnings}
          </h3>
          <ul className='m-0 grid list-none gap-1 p-0 text-meta text-ink'>
            {made.warnings.map((w, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: warnings may repeat and never move
              <li key={i}>
                <FieldProblem id={`${id}-w-${i}`} text={w} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <DialogFooter>
        <span
          role='status'
          className='me-auto self-center text-meta text-ink-soft'
        >
          {made.status === 'busy' ? words.exportBusy : said}
        </span>
        <Button
          variant='plain'
          data-action='export-copy'
          disabled={!text}
          onClick={copy}
        >
          <CopyIcon />
          {words.copyText}
        </Button>
        <Button
          data-action='export-download'
          disabled={made.status !== 'ready' || !exporter}
          onClick={() => {
            if (made.status !== 'ready' || !exporter) return;
            download(made.content, file, exporter.type ?? 'text/plain');
          }}
        >
          <ExportIcon />
          {words.download}
        </Button>
      </DialogFooter>
    </div>
  );
}

/** What `ExportDialog` takes. */
export interface ExportDialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  /** The exporters: a list in place of the defaults, or a function from
   *  the defaults to the list. PNG comes this way, from the host. */
  exporters?:
    | readonly Exporter[]
    | ((defaults: readonly Exporter[]) => readonly Exporter[]);
  /** The file name without its extension. Default `diagram`. */
  fileName?: string;
  /** Classes for the dialog, after its own. */
  className?: string;
}

/**
 * The export dialog: choose an exporter (Drawsmith JSON, Mermaid, draw.io, SVG and
 * whatever a host adds), the whole diagram or the selection, and for a
 * picture the ground, the colours, the size and the live states, and
 * whatever inputs the exporter declares for itself; see a
 * small preview of the very file, its size, and what the exporter cannot
 * keep; then download it or copy its text. The choices, and what was
 * chosen for each exporter's inputs, are kept while the dialog stays
 * mounted, so a second export starts from the first.
 * Mermaid's writer is loaded only when Mermaid is chosen, and draw.io's
 * only when draw.io is.
 */
export function ExportDialog({
  open,
  onOpenChange,
  exporters: given,
  fileName = 'diagram',
  className,
}: ExportDialogProps): React.JSX.Element {
  const words = useEditorLabels();
  const labels = useLabels();
  const exporters = React.useMemo(() => {
    const defaults = defaultExporters(words, labels.shape);
    if (given === undefined) return defaults;
    return typeof given === 'function' ? given(defaults) : given;
  }, [words, labels, given]);
  const focusBack = useFocusBack();
  // Kept for the dialog's life, which is the editor's: never in the
  // document, never in the browser's storage.
  const remembered = React.useRef<Remembered>({
    choices: DEFAULT_EXPORT_CHOICES,
    inputs: {},
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-dialog='export'
        closeLabel={words.close}
        onCloseAutoFocus={focusBack}
        className={cn(
          'max-h-[calc(100dvh-2rem)] max-w-lg overflow-y-auto',
          className
        )}
      >
        <DialogHeader>
          <DialogTitle>{words.exportTitle}</DialogTitle>
          <DialogDescription>{words.exportDescription}</DialogDescription>
        </DialogHeader>
        {open ? (
          <ExportBody
            exporters={exporters}
            fileName={fileName}
            remembered={remembered.current}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
