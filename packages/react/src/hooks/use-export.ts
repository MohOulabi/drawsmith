/* Exporting from an editor: the exporters in force for the document and
   the selection, each described as data, and one function that makes a
   file through the host's `onExport`, which the ready-made export dialog
   uses as a host's own dialog does. */

import {
  type DiagramDoc,
  type Geometry,
  type Id,
  type Kind,
  kindLabel,
  type Rect,
  type ShapeDefinition,
  type ShapeRegistry,
  writeKindText,
} from '@drawsmith/core';
import { collectElements } from '@drawsmith/core/edit';
import type { DiagramFile } from '@drawsmith/core/file';
import type { Scene } from '@drawsmith/core/svg';
import type { Theme } from '@drawsmith/core/theme';
import {
  admitExport,
  type EditorSession,
  type Labels,
} from '@drawsmith/dom/edit';
import { useMemo } from 'react';
import { useRootContext, useStoreSelector } from './context';
import { useLabels, useSessionOf } from './use-editor';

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
 *  (see `Exporter.options`) comes as it was before any was made: the
 *  ground kept, the canvas's colours, a scale of 1, live states drawn. */
export interface ExportContext {
  /** The document, or the part of it the selection takes. */
  readonly doc: DiagramDoc;
  /** The canvas, whose selection is what is exported (empty for the
   *  whole diagram); null without a canvas. */
  readonly session: ExportSession | null;
  /** The picture to write: the whole diagram, or the selection with the
   *  margin the selection helper gives, with the live states drawn in or
   *  left out; null with no canvas or nothing selected drawn. */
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
export interface ExportChoiceOption {
  readonly value: string;
  readonly label: string;
  /** A few words shown beside the label, saying what choosing it means
   *  for what is exported (Mermaid's types say what each leaves out).
   *  Absent: none. */
  readonly note?: string;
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
  /** The values, in the order shown: a list, or a function that works
   *  them out from what is exported (the context's `inputs` then hold the
   *  inputs before this one). A function that gives none, or fails, leaves
   *  the input out. */
  readonly choices:
    | readonly ExportChoiceOption[]
    | ((
        context: ExportContext
      ) =>
        | readonly ExportChoiceOption[]
        | Promise<readonly ExportChoiceOption[]>);
  /** The value it starts at, or a function that works it out from what is
   *  exported, as `choices` may. Absent, or not one of the choices: the
   *  first choice. */
  readonly initial?:
    | string
    | ((context: ExportContext) => string | Promise<string>);
}

/** An input of an exporter's own, which an export dialog draws as a row
 *  while the exporter is chosen and gives to `create` in the context.
 *  `choice` is the one kind today. Other kinds (a number, a line of text,
 *  a switch) may join later, so code that reads a list of inputs looks at
 *  `type` and passes over a kind it does not know. */
export type ExportInput = ExportChoiceInput;

/** What an exporter makes: text or a file, and what it could not keep. */
export interface ExportResult {
  readonly content: string | Blob;
  readonly warnings?: readonly string[];
}

/** A choice an export dialog offers a picture exporter that takes it: keep
 *  or leave out the ground, the colours, the scale in pixels, and whether
 *  the canvas's live states (its marks) are drawn. */
export type ExportOption = 'background' | 'colors' | 'scale' | 'marks';

/** The colours an export is drawn in: the canvas's, light or dark. */
export type ExportColors = 'canvas' | 'light' | 'dark';

/** The scales the ready-made dialog offers. */
export const EXPORT_SCALES: readonly number[] = [1, 2, 3];

/** The picture's choices, as a person makes them. */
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
 * has and says what it could not carry, which a dialog lists before the
 * download. `own` is a format of the host's own, such as that of the
 * engine that runs a workflow.
 */
export type ExportGrade = 'whole' | 'nearest' | 'own';

/** One way to export. PNG and PDF, from the export package's
 *  `pngExporter` and `pdfExporter`, have this shape. */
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
  /** The choices this exporter takes, which a dialog offers while it is
   *  chosen and gives in the context. Absent: none. */
  readonly options?: readonly ExportOption[];
  /** Inputs of its own, beyond the picture's choices: each is a row in
   *  a dialog, after the picture's, and its value comes in the context's
   *  `inputs`. Absent: none. */
  readonly inputs?: readonly ExportInput[];
  /** How much of a diagram it keeps (see `ExportGrade`). The warnings of
   *  one that is not whole are listed as what the format will not carry.
   *  Absent: `whole`. */
  readonly grade?: ExportGrade;
  /** The most pixels a picture may have, for an exporter that takes
   *  `scale`: an export larger than this is not made, and the largest
   *  scale that fits is named. */
  readonly maxPixels?: number;
  /** The longest side a picture may have, in pixels, likewise. */
  readonly maxSide?: number;
  /** `every`: it writes every page of a file of pages, from the
   *  context's `file`. An editor with pages then offers this page or
   *  every page. Absent: it is given the page shown. */
  readonly pages?: ExportPages;
  /** Makes the text or the file. */
  create(
    context: ExportContext
  ): string | Blob | ExportResult | Promise<string | Blob | ExportResult>;
}

/** What to export: the whole diagram, or the selection. */
export type ExportScope = 'diagram' | 'selection';

/** The exporter of the kind `kind` names, among `kinds`, when it writes
 *  its own text: the kind's `write`, under the kind's name in words (in
 *  `labels`, else its own `label`), as a `.txt` file of the app's own
 *  grade. `useExport` adds it to the exporters it is given. */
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

/** The part of `doc` a copy of `ids` takes: the elements, what their
 *  groups hold, the edges whose ends both come, and the icons of the
 *  document's own that the nodes draw.
 *  Not part of the package's entry: `useExport` is. */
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

/** The picture's choices as `create` is given them. */
export interface ExportGiven {
  readonly background: boolean;
  readonly colorMode: 'light' | 'dark';
  readonly scale: number;
  readonly marks: boolean;
}

/** The choices as an exporter takes them: those it does not take as they
 *  were before any was made, the live states drawn only when the canvas
 *  has any, and the colours made light or dark.
 *  Not part of the package's entry: `useExport` is. */
export function choicesFor(
  exporter: Pick<Exporter, 'options'> | undefined,
  chosen: ExportChoices,
  canvas: 'light' | 'dark',
  marked: boolean
): ExportGiven {
  const takes = (o: ExportOption) => exporter?.options?.includes(o) === true;
  return {
    background: takes('background') ? chosen.background : true,
    colorMode:
      takes('colors') && chosen.colors !== 'canvas' ? chosen.colors : canvas,
    scale: takes('scale') ? chosen.scale : 1,
    marks: takes('marks') && marked ? chosen.marks : true,
  };
}

/** One of an exporter's own inputs as it is offered for what is exported:
 *  its choices worked out, and the value given to `create`. */
export interface ExportInputRow {
  /** The input's id, the key of its value in `ExportContext.inputs`. */
  readonly id: string;
  /** The row's name. */
  readonly label: string;
  readonly type: 'choice';
  /** The values offered, in order, each with its note when it has one. */
  readonly choices: readonly ExportChoiceOption[];
  /** The value given. */
  readonly value: string;
}

/**
 * Each of an exporter's own inputs as offered for what is exported: its
 * choices worked out, and its value: what was `chosen` while it is still
 * one of its choices, else the input's initial value, else its first
 * choice. `context` is what is exported, for choices and an initial value
 * worked out from it. An input with no choices is left out.
 * Not part of the package's entry: `useExport` is.
 */
export async function inputRows(
  exporter: Pick<Exporter, 'inputs'> | undefined,
  context: Omit<ExportContext, 'inputs'>,
  chosen: Readonly<Record<string, ExportInputValue>> = {}
): Promise<ExportInputRow[]> {
  const rows: ExportInputRow[] = [];
  const inputs: Record<string, ExportInputValue> = {};
  for (const input of exporter?.inputs ?? []) {
    // A kind of input this code does not know has no value.
    if (input.type !== 'choice') continue;
    const asked = { ...context, inputs: { ...inputs } };
    let choices: readonly ExportChoiceOption[];
    try {
      choices =
        typeof input.choices === 'function'
          ? await input.choices(asked)
          : input.choices;
    } catch {
      continue;
    }
    if (!Array.isArray(choices) || choices.length === 0) continue;
    const offered = (v: unknown): v is string =>
      choices.some(c => c.value === v);
    let value: string | undefined;
    const kept = chosen[input.id];
    if (offered(kept)) value = kept;
    else {
      const first =
        typeof input.initial === 'function'
          ? await input.initial(asked)
          : input.initial;
      value = offered(first) ? first : choices[0]?.value;
    }
    if (value === undefined) continue;
    inputs[input.id] = value;
    rows.push({
      id: input.id,
      label: input.label,
      type: 'choice',
      choices,
      value,
    });
  }
  return rows;
}

/** The values of an exporter's own inputs, as `create` is given them (see
 *  `inputRows`).
 *  Not part of the package's entry: `useExport` is. */
export async function inputsFor(
  exporter: Pick<Exporter, 'inputs'> | undefined,
  context: Omit<ExportContext, 'inputs'>,
  chosen: Readonly<Record<string, ExportInputValue>> = {}
): Promise<Record<string, ExportInputValue>> {
  const rows = await inputRows(exporter, context, chosen);
  return Object.fromEntries(rows.map(r => [r.id, r.value]));
}

/** A picture's size: in diagram units as an SVG of `box` says it, and in
 *  pixels at `scale` as a PNG of it comes out, for a dialog that shows
 *  it. */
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

/** Whether a picture of `box` at `scale` is within an exporter's limits.
 *  Not part of the package's entry: `useExport` is. */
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

/** The largest of `EXPORT_SCALES` a picture of `box` fits at, or null
 *  when it fits at none.
 *  Not part of the package's entry: `useExport` is. */
export function largestFittingScale(
  box: Rect,
  exporter: Pick<Exporter, 'maxPixels' | 'maxSide'>
): number | null {
  for (const s of [...EXPORT_SCALES].sort((a, b) => b - a))
    if (fitsLimits(box, s, exporter)) return s;
  return null;
}

/** The picture an export of `ids` is of: the canvas's scene, with or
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

/** One exporter in force, described as data for a dialog to draw. */
export interface ExporterOffer {
  readonly id: string;
  readonly label: string;
  readonly extension: string;
  /** The file's media type: `text/plain` when the exporter names none. */
  readonly type: string;
  /** True for an `image/` type, a picture to preview. */
  readonly picture: boolean;
  /** How much of a diagram it keeps: `whole` when the exporter says
   *  nothing. */
  readonly grade: ExportGrade;
  /** The picture's choices it takes that apply now: `marks` only while
   *  the canvas shows live states. */
  readonly options: readonly ExportOption[];
  /** Its own inputs as declared. Their choices for what is exported, and
   *  the values given, come with what `run` makes. */
  readonly inputs: readonly ExportInput[];
  /** Whether it writes every page of a file of pages. */
  readonly pages: boolean;
  readonly maxPixels?: number;
  readonly maxSide?: number;
}

/** What to make, for `run`. Everything may be left out. */
export interface ExportRequest {
  /** The whole diagram or the selection. Absent: the selection while
   *  something is selected, else the whole diagram. */
  readonly scope?: ExportScope;
  /** The picture's choices; those left out are `DEFAULT_EXPORT_CHOICES`'.
   *  A choice the exporter does not take is not used. */
  readonly choices?: Partial<ExportChoices>;
  /** A value for each of the exporter's own inputs, by id; one left out,
   *  or no longer offered, starts where the input starts. */
  readonly inputs?: Readonly<Record<string, ExportInputValue>>;
  /** The file of pages the document is the page `current` of, for an
   *  editor that shows pages, when every page is to be written. Used only
   *  by an exporter whose `pages` is `every`, for the whole diagram:
   *  each page is handed over through `onExport` as the page shown is. */
  readonly pages?: { readonly file: DiagramFile; readonly current: string };
}

/** A file `run` made, and what it was made from. This is what the
 *  editor's `onExported` is told once the file has left. */
export interface ExportMade {
  readonly status: 'made';
  /** The exporter's id. */
  readonly exporter: string;
  readonly scope: ExportScope;
  /** The picture's choices as `create` was given them. */
  readonly choices: ExportGiven;
  /** The values of the exporter's own inputs as `create` was given them. */
  readonly inputs: Readonly<Record<string, ExportInputValue>>;
  /** The exporter's own inputs as offered for what was exported, for a
   *  dialog to draw. */
  readonly rows: readonly ExportInputRow[];
  /** True when every page of a file of pages was written. */
  readonly everyPage: boolean;
  /** The text or the file. */
  readonly content: string | Blob;
  /** What the exporter said, such as what the format could not carry. */
  readonly warnings: readonly string[];
  /** The picture's box in diagram units, when there was a picture. */
  readonly box?: Rect;
}

/** What `run` gives: a file made; a picture over the exporter's limits,
 *  with the largest of `EXPORT_SCALES` that fits (null for none); a
 *  refusal by the host's `onExport`; or a failure, with the exporter's
 *  reason. */
export type ExportOutcome =
  | ExportMade
  | {
      readonly status: 'too-large';
      readonly exporter: string;
      readonly box: Rect;
      readonly fits: number | null;
    }
  | { readonly status: 'refused'; readonly exporter: string }
  | {
      readonly status: 'failed';
      readonly exporter: string;
      readonly reason: string;
    };

/** What `useExport` returns. */
export interface ExportValue {
  /** The exporters in force, in order: those given, then the exporter of
   *  the document's kind when it writes its own text. */
  readonly exporters: readonly ExporterOffer[];
  /** How many elements are selected; with any, `selection` is a scope. */
  readonly selected: number;
  /**
   * Makes the file of the exporter `id`, as the ready-made export dialog
   * does: the picture drawn from the canvas, the document (or the
   * selection's part of it) handed to the root's `onExport` with the
   * exporter's id as its `format`, then to the exporter. It never throws.
   * Making a file is not exporting it: call `exported` once it is saved
   * or copied.
   */
  run(id: string, request?: ExportRequest): Promise<ExportOutcome>;
  /** Tells the root's `onExported` that `made` left the editor, saved or
   *  copied. Call it once per file that leaves, never for a preview. */
  exported(made: ExportMade): void;
}

/** The exporters given, then the kind's own. */
function inForce(
  given: readonly Exporter[],
  kind: string | undefined,
  kinds: readonly Kind[] | undefined,
  labels: Labels
): Exporter[] {
  const own = kindExporters(kind, kinds, labels);
  return own.length ? [...given, ...own] : [...given];
}

/** The host's own shapes among `registry`'s, for an exporter that writes
 *  each as its stand-in. */
function hostShapes(
  registry: ShapeRegistry | undefined
): ShapeDefinition[] | undefined {
  const own = (registry?.names() ?? [])
    .filter(name => name.startsWith('custom:'))
    .map(name => registry?.get(name) as ShapeDefinition);
  return own.length ? own : undefined;
}

/**
 * Exporting from the editor under the nearest `EditorRoot`, for a host
 * that builds its own export dialog: the exporters in force for the
 * document and the selection, each as data, and `run`, which makes one's
 * file through the root's `onExport`. `exporters` is the host's list (the
 * export package's `pngExporter` and `pdfExporter`, or its own); the
 * exporter of the document's kind joins it. Pass a stable list.
 */
export function useExport(exporters: readonly Exporter[]): ExportValue {
  const root = useRootContext('useExport');
  const editor = useSessionOf('useExport');
  const { store, marks } = root;
  const labels = useLabels();
  const kind = useStoreSelector(store, s => s.doc.kind, []);
  // The kinds a canvas wrote into the store, else those the root was given.
  const kinds = useStoreSelector(store, s => s.kinds, []) ?? root.base.kinds;
  const selected = useStoreSelector(store, s => s.selection.length, []);
  const list = useMemo(
    () => inForce(exporters, kind, kinds, labels),
    [exporters, kind, kinds, labels]
  );
  const marked = Object.keys((editor?.marks ?? marks).all()).length > 0;
  const offers = useMemo(
    () =>
      list.map(
        (e): ExporterOffer => ({
          id: e.id,
          label: e.label,
          extension: e.extension,
          type: e.type ?? 'text/plain',
          picture: e.type?.startsWith('image/') === true,
          grade: e.grade ?? 'whole',
          options: (e.options ?? []).filter(o => o !== 'marks' || marked),
          inputs: e.inputs ?? [],
          pages: e.pages === 'every',
          ...(e.maxPixels === undefined ? {} : { maxPixels: e.maxPixels }),
          ...(e.maxSide === undefined ? {} : { maxSide: e.maxSide }),
        })
      ),
    [list, marked]
  );
  return useMemo(() => {
    const run = async (
      id: string,
      request: ExportRequest = {}
    ): Promise<ExportOutcome> => {
      const exporter = list.find(e => e.id === id);
      if (!exporter)
        return {
          status: 'failed',
          exporter: id,
          reason: `There is no exporter "${id}".`,
        };
      try {
        return await make(exporter, request);
      } catch (error) {
        return {
          status: 'failed',
          exporter: id,
          reason: error instanceof Error ? error.message : String(error),
        };
      }
    };
    const make = async (
      exporter: Exporter,
      request: ExportRequest
    ): Promise<ExportOutcome> => {
      const state = store.getState();
      const session = editor;
      const scope: ExportScope =
        request.scope ?? (state.selection.length > 0 ? 'selection' : 'diagram');
      const selection = scope === 'selection' ? [...state.selection] : [];
      const canvasMarked =
        Object.keys((session?.marks ?? marks).all()).length > 0;
      const given = choicesFor(
        exporter,
        { ...DEFAULT_EXPORT_CHOICES, ...request.choices },
        session?.getColorMode() ?? 'light',
        canvasMarked
      );
      const scene = await sceneOf(session, state.doc, selection, given.marks);
      const sized =
        scene && exporter.options?.includes('scale')
          ? scene.viewBox
          : undefined;
      if (sized && !fitsLimits(sized, given.scale, exporter))
        return {
          status: 'too-large',
          exporter: exporter.id,
          box: sized,
          fits: largestFittingScale(sized, exporter),
        };
      // The host's `onExport` has its say on the document handed over; a
      // picture is drawn from the canvas, which it does not change.
      const policy = store.getState().policy;
      const leaving = admitExport(policy, {
        doc: selection.length ? selectionDoc(state.doc, selection) : state.doc,
        format: exporter.id,
      });
      if (!leaving) return { status: 'refused', exporter: exporter.id };
      // Each page is handed over as the page shown is.
      const pages =
        exporter.pages === 'every' && selection.length === 0
          ? request.pages
          : undefined;
      let file: DiagramFile | undefined;
      if (pages) {
        const checked = pages.file.pages.map(p => {
          const doc =
            p.id === pages.current
              ? leaving
              : admitExport(policy, { doc: p.doc, format: exporter.id });
          return doc ? { ...p, doc } : null;
        });
        if (checked.some(p => p === null))
          return { status: 'refused', exporter: exporter.id };
        file = { ...pages.file, pages: checked as DiagramFile['pages'] };
      }
      const view: ExportSession | null = session
        ? {
            getScene: () =>
              given.marks ? session.getMarkedScene() : session.getScene(),
            getGeometry: () => session.getGeometry(),
            theme: session.theme,
            fontSet: session.fontSet,
            store: {
              getState: () => ({ ...session.store.getState(), selection }),
            },
          }
        : null;
      const shapes = hostShapes(session?.shapes ?? root.shapes);
      const context: Omit<ExportContext, 'inputs'> = {
        ...(file ? { file } : {}),
        doc: leaving,
        session: view,
        scene,
        colorMode: given.colorMode,
        background: given.background,
        scale: given.scale,
        ...(shapes ? { shapes } : {}),
      };
      const rows = await inputRows(exporter, context, request.inputs);
      const inputs = Object.fromEntries(rows.map(r => [r.id, r.value]));
      const out = await exporter.create({ ...context, inputs });
      const result =
        typeof out === 'string' || out instanceof Blob ? { content: out } : out;
      return {
        status: 'made',
        exporter: exporter.id,
        scope,
        choices: given,
        inputs,
        rows,
        everyPage: file !== undefined,
        content: result.content,
        warnings: result.warnings ?? [],
        ...(scene ? { box: scene.viewBox } : {}),
      };
    };
    return {
      exporters: offers,
      selected,
      run,
      exported: made => root.exported(made),
    };
  }, [list, offers, selected, store, editor, marks, root]);
}
