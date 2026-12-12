// The whole chain from input to scene, as one async function with no React:
// Mermaid text (or a document) -> document -> sizes -> geometry -> scene.
//
// Everything heavy is loaded with a dynamic import on first use, so a page
// pays for it only when it draws: the Mermaid front end only for `source`
// (which loads the reader for a type only once a header names it), the
// JSON text reader only for a `source` that starts with `{`, and the
// scene builder, the font tables and layout (which itself loads ELK only
// for documents without positions) for both. Bundlers split each import
// into its own chunk.

import type {
  CoerceNote,
  DiagramDescription,
  DiagramDoc,
  DrawingOptions,
  Geometry,
} from '@drawsmith/core';
import type { FontSet } from '@drawsmith/core/font-set';
import type { LayoutNote, LayoutWorkerFactory } from '@drawsmith/core/layout';
import type { MermaidWarning } from '@drawsmith/core/mermaid/load';
import type { Scene } from '@drawsmith/core/svg';
import type { Theme } from '@drawsmith/core/theme';

/** What to draw: Mermaid text, or a document. */
export interface DiagramInput {
  /** Mermaid text, bare or inside a chat reply (a fence, prose around it).
   *  Text that starts with `{` is a document written as JSON, read by
   *  `fromJson` from `@drawsmith/core/json`, so it may arrive as
   *  Mermaid does. */
  source?: string;
  /** A Drawsmith document, or any JSON value (or JSON text) that should be
   *  one: it is repaired by `coerceDoc`. Used when `source` is absent. */
  doc?: unknown;
}

/** Options for `drawDiagram`: the drawing's (see `DrawingOptions`), and
 *  how this drawing runs. */
export interface DrawDiagramOptions extends DrawingOptions {
  /** Cancels the drawing. A cancelled call resolves to `null`. */
  signal?: AbortSignal;
  /** Where layout runs: a factory for a worker running
   *  `@drawsmith/core/layout/elk-worker`, or `false` for the calling thread.
   *  Absent: a worker in a browser page, the calling thread elsewhere. A
   *  host's own layout runs in the calling thread. */
  worker?: LayoutWorkerFactory | false;
  /** The text is the start of a longer text still arriving, such as a
   *  model's reply being streamed: an unfinished last line is held back, so
   *  nothing half-written is drawn, and ids keep their meaning as text is
   *  appended (see `fromMermaid`). With `previous`, the drawing always
   *  grows from it. Default false. */
  streaming?: boolean;
  /** The geometry of the drawing on screen, for a diagram that changes:
   *  nodes it holds keep their place, moving only to make room, and new
   *  ones are placed beside their neighbours (see `layoutDoc`). While
   *  `streaming`, always used; otherwise only when the document shares
   *  at least half its nodes both ways with it, since a document that
   *  is mostly new is better laid out afresh. */
  previous?: Geometry;
  /** Told as the drawing moves from one step to the next, so a host can
   *  say what is happening while a large diagram takes a while. */
  onProgress?: (progress: DiagramProgress) => void;
}

/** Which step of the chain is running, and the size of the diagram once
 *  it is known. The layout engine reports nothing while it works, so there
 *  is no share done. */
export interface DiagramProgress {
  /** `reading`: loading the code and reading the text or the document;
   *  `measuring`: sizing every label; `laying-out`: placing everything,
   *  off the main thread in a page; `drawing`: building the scene. */
  step: 'reading' | 'measuring' | 'laying-out' | 'drawing';
  /** The document's nodes, from `measuring` on. */
  nodes?: number;
  /** The document's edges, from `measuring` on. */
  edges?: number;
}

/** Something said about the input on its way to a picture, by the step
 *  that said it: reading Mermaid (what was skipped, approximated or
 *  repaired), repairing a document with `coerceDoc`, or layout (what it
 *  noticed or decided). Each keeps every field its step gives. */
export type DiagramWarning =
  | (MermaidWarning & { from: 'mermaid' })
  | (CoerceNote & { from: 'document' })
  | (LayoutNote & { from: 'layout' });

/** What was said about the input on its way to a picture. */
export interface DiagramReport {
  /** In the order the steps ran: Mermaid, then the document, then
   *  layout. */
  warnings: DiagramWarning[];
}

/** A drawn diagram. */
export interface DiagramOk extends DiagramReport {
  status: 'ok';
  scene: Scene;
  /** The document drawn, for looking up what was clicked. */
  doc: DiagramDoc;
  /** Where layout put everything, for hit testing and for drawing only
   *  what is in view (see `createDiagramIndex` in
   *  `@drawsmith/core/diagram-index`). */
  geometry: Geometry;
  /** The diagram in words, for screen readers and as a text alternative,
   *  with the nodes in reading order; see `describeDoc`. */
  description: DiagramDescription;
  /** Present when the drawing grew from `previous` rather than being laid
   *  out afresh: what was there kept its place. */
  grown?: true;
}

/** A Mermaid type, or a document kind, that cannot be drawn yet. */
export interface DiagramUnsupported extends DiagramReport {
  status: 'unsupported';
  /** The Mermaid type (`sequence`, `gantt`, ...) or the document's kind. */
  type: string;
  /** The Mermaid header as written (`sequenceDiagram`); empty for a
   *  document. */
  keyword: string;
  /** The diagram's Mermaid text without the fence or prose around it, ready
   *  to hand to another renderer; empty for a document. */
  source: string;
}

/** Nothing to draw. */
export interface DiagramEmpty extends DiagramReport {
  status: 'empty';
  /** `empty`: no text, or a document with nothing in it. `not-mermaid`:
   *  text with no Mermaid diagram in it. */
  reason: 'empty' | 'not-mermaid';
  /** Only for text read as `streaming`: it is not a diagram yet but may
   *  become one as more arrives (prose before the fence, a fence half
   *  written, a header with nothing under it). Absent, it is final; see
   *  `MermaidEmpty` in `@drawsmith/core/mermaid`. */
  partial?: true;
}

/** The input could not be drawn. */
export interface DiagramError extends DiagramReport {
  status: 'error';
  /** A sentence saying why. */
  message: string;
}

/** What `drawDiagram` gives for an input. */
export type DiagramResult =
  | DiagramOk
  | DiagramUnsupported
  | DiagramEmpty
  | DiagramError;

/** The engine modules a drawing needs besides Mermaid, loaded together. */
interface Engine {
  coerceDoc: typeof import('@drawsmith/core').coerceDoc;
  describeDoc: typeof import('@drawsmith/core').describeDoc;
  registriesOf: typeof import('@drawsmith/core').registriesOf;
  withCorners: typeof import('@drawsmith/core').withCorners;
  measure: typeof import('@drawsmith/core/svg').measure;
  buildScene: typeof import('@drawsmith/core/svg').buildScene;
  layoutDoc: typeof import('@drawsmith/core/layout').layoutDoc;
  measurer: import('@drawsmith/core').TextMeasurer;
  defaultTheme: Theme;
}

/** How long a drawing waits for a part of its code to arrive (the
 *  engine, the Mermaid reader, a font set's entry) before it ends as an
 *  error that says so. A page whose script files are refused or never
 *  answered would otherwise say it is drawing for ever. */
const LOAD_LIMIT_MS = 20_000;

/** `load`, or a rejection once `LOAD_LIMIT_MS` pass without it settling. */
function arrived<T>(load: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () =>
        reject(
          new Error(
            `its code did not arrive within ${LOAD_LIMIT_MS / 1000} seconds. Reload the page; if it happens again, check that the page can load its own script files.`
          )
        ),
      LOAD_LIMIT_MS
    );
    // On a server the timer must not keep the process alive.
    (timer as unknown as { unref?(): void }).unref?.();
    load.then(
      value => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

/** A part of the code loaded the first time it is asked for. A part that
 *  failed to load (a dropped connection) is tried again next time rather
 *  than failing every later drawing. */
function onDemand<T>(load: () => Promise<T>): () => Promise<T> {
  let part: Promise<T> | undefined;
  return () => {
    if (!part) {
      part = arrived(load());
      part.catch(() => {
        part = undefined;
      });
    }
    return part;
  };
}

/** The theme's entry, which the drawing entry's code shares. */
const loadTheme = onDemand(() => import('@drawsmith/core/theme'));

const loadEngine = onDemand(
  (): Promise<Engine> =>
    Promise.all([
      import('@drawsmith/core'),
      import('@drawsmith/core/svg'),
      import('@drawsmith/core/layout'),
      import('@drawsmith/core/text'),
      import('@drawsmith/core/text/faces/default'),
      loadTheme(),
    ]).then(([core, svg, layout, text, faces, theme]) => ({
      coerceDoc: core.coerceDoc,
      describeDoc: core.describeDoc,
      registriesOf: core.registriesOf,
      withCorners: core.withCorners,
      measure: svg.measure,
      buildScene: svg.buildScene,
      layoutDoc: layout.layoutDoc,
      measurer: text.createTableMeasurer(faces.DEFAULT_FACES),
      defaultTheme: theme.DEFAULT_THEME,
    }))
);

/** The font set's entry, loaded the first time a set is drawn with. */
const loadFontSets = onDemand(() => import('@drawsmith/core/font-set'));

/** One measurer per set and base, so its widths are measured once. */
const setMeasurers = new WeakMap<
  import('@drawsmith/core').TextMeasurer,
  Map<string, import('@drawsmith/core').TextMeasurer>
>();

/**
 * What a drawing measures and draws with: the bundled faces and the
 * theme, or, with a font set, its measurer laid over them and the theme
 * its keys give. Shared by every drawing, on a page and on a server.
 */
export async function drawingFonts(
  base: import('@drawsmith/core').TextMeasurer,
  defaultTheme: Theme,
  theme: Theme | undefined,
  fontSet: FontSet | undefined
): Promise<{
  measurer: import('@drawsmith/core').TextMeasurer;
  theme: Theme | undefined;
}> {
  if (!fontSet) return { measurer: base, theme };
  const [m, t] = await Promise.all([loadFontSets(), loadTheme()]);
  let byId = setMeasurers.get(base);
  if (!byId) {
    byId = new Map();
    setMeasurers.set(base, byId);
  }
  let measurer = byId.get(fontSet.id);
  if (!measurer) {
    measurer = m.fontSetMeasurer(fontSet, base);
    byId.set(fontSet.id, measurer);
  }
  return {
    measurer,
    theme: Object.keys(fontSet.keys).length
      ? t.fontSetTheme(fontSet, theme ?? defaultTheme)
      : theme,
  };
}

/** The Mermaid front end, loaded the first time a `source` is Mermaid. */
const loadMermaidFront = onDemand(() => import('@drawsmith/core/mermaid/load'));

/** The JSON text reader, loaded the first time a `source` is JSON. */
const loadJsonReader = onDemand(() => import('@drawsmith/core/json'));

/**
 * Starts loading what drawing needs, without drawing anything: call it
 * where a diagram is likely to appear soon (on hover, on route change), so
 * the first drawing does not wait for the download. `mermaid: true` loads
 * the Mermaid front end too; the reader for a type is loaded once a header
 * names it.
 */
export function preloadDiagram(options: { mermaid?: boolean } = {}): void {
  loadEngine().catch(() => {});
  if (options.mermaid) loadMermaidFront().catch(() => {});
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** What each step said, as one list in the order the steps ran. */
function report(
  said: {
    warnings?: readonly MermaidWarning[];
    notes?: readonly CoerceNote[];
    layoutNotes?: readonly LayoutNote[];
  } = {}
): DiagramReport {
  return {
    warnings: [
      ...(said.warnings ?? []).map(w => ({ ...w, from: 'mermaid' as const })),
      ...(said.notes ?? []).map(n => ({ ...n, from: 'document' as const })),
      ...(said.layoutNotes ?? []).map(n => ({
        ...n,
        from: 'layout' as const,
      })),
    ],
  };
}

/** Reads a document given as JSON text; anything else is passed on. */
function parseJson(
  value: unknown
): { ok: true; value: unknown } | { ok: false; message: string } {
  if (typeof value !== 'string') return { ok: true, value };
  try {
    return { ok: true, value: JSON.parse(value) };
  } catch (error) {
    return {
      ok: false,
      message: `The document is not valid JSON: ${messageOf(error)}`,
    };
  }
}

/**
 * Draws an input as a scene: reads Mermaid or repairs a document, measures
 * it, lays it out and builds the scene. Never throws: anything that goes
 * wrong comes back as a result with a status. Resolves to `null` when the
 * signal cancels it.
 */
export async function drawDiagram(
  input: DiagramInput,
  options: DrawDiagramOptions = {}
): Promise<DiagramResult | null> {
  try {
    return await draw(input, options);
  } catch (error) {
    if (options.signal?.aborted) return null;
    return {
      status: 'error',
      message: `The diagram could not be drawn: ${messageOf(error)}`,
      ...report(),
    };
  }
}

async function draw(
  input: DiagramInput,
  options: DrawDiagramOptions
): Promise<DiagramResult | null> {
  const { signal, onProgress } = options;
  let warnings: MermaidWarning[] = [];
  let given: unknown;
  // Text that may still become a diagram, or more of one.
  let partial: { partial?: true } = {};

  onProgress?.({ step: 'reading' });
  // A document written as JSON text, whole or arriving: the rule
  // `renderDiagram` reads by.
  let docNotes: readonly CoerceNote[] = [];
  if (typeof input.source === 'string' && /^\s*\{/.test(input.source)) {
    const source = input.source;
    const streaming = options.streaming === true;
    const [read] = await Promise.all([
      loadJsonReader().then(m => m.fromJson(source, { streaming })),
      loadEngine(),
    ]);
    if (signal?.aborted) return null;
    const invalid = read.warnings.find(w => w.code === 'invalid-json');
    if (invalid)
      return { status: 'error', message: invalid.message, ...report() };
    // Text that ends before the document does is drawn as far as it is
    // whole: with no `streaming` flag, the first text of an answer still
    // arriving is read as complete.
    docNotes = read.warnings.filter((w): w is CoerceNote => !('line' in w));
    if (read.partial) partial = { partial: true };
    if (read.status === 'empty')
      return {
        status: 'empty',
        reason: 'empty',
        ...partial,
        ...report({ notes: docNotes }),
      };
    given = read.doc;
  } else if (typeof input.source === 'string') {
    // Both start at once, so reading (and loading the reader for the type)
    // does not wait for the engine.
    const source = input.source;
    const streaming = options.streaming === true;
    const [read] = await Promise.all([
      // The reader for the type is loaded on demand too.
      loadMermaidFront().then(m =>
        arrived(m.loadMermaid(source, { streaming }))
      ),
      loadEngine(),
    ]);
    if (signal?.aborted) return null;
    warnings = read.warnings;
    const notLoaded = warnings.find(w => w.code === 'reader-not-loaded');
    if (notLoaded)
      return {
        status: 'error',
        message: notLoaded.message,
        ...report({ warnings }),
      };
    if (read.partial) partial = { partial: true };
    if (read.status === 'unsupported')
      return {
        status: 'unsupported',
        type: read.type,
        keyword: read.keyword,
        source: read.source,
        ...report({ warnings }),
      };
    if (read.status === 'empty')
      return {
        status: 'empty',
        reason: read.reason,
        ...partial,
        ...report({ warnings }),
      };
    given = read.doc;
  } else if (input.doc === undefined || input.doc === null) {
    return { status: 'empty', reason: 'empty', ...report() };
  } else {
    const parsed = parseJson(input.doc);
    if (!parsed.ok)
      return { status: 'error', message: parsed.message, ...report() };
    given = parsed.value;
  }

  const e = await loadEngine();
  if (signal?.aborted) return null;
  // A document from Mermaid is valid already, and coerceDoc returns it
  // unchanged; running it anyway keeps one path for both inputs.
  const coerced = e.coerceDoc(given);
  const doc = coerced.doc;
  const notes = [...docNotes, ...coerced.notes];
  if (notes.some(n => n.code === 'invalid-input'))
    return {
      status: 'error',
      message: notes[0]?.message ?? 'The document could not be read.',
      ...report({ warnings, notes }),
    };
  if (doc.nodes.length === 0 && (doc.groups ?? []).length === 0)
    return {
      status: 'empty',
      reason: 'empty',
      ...partial,
      ...report({ warnings, notes }),
    };

  const counts = { nodes: doc.nodes.length, edges: doc.edges.length };
  onProgress?.({ step: 'measuring', ...counts });
  const { measurer, theme } = await drawingFonts(
    e.measurer,
    e.defaultTheme,
    options.theme,
    options.fontSet
  );
  if (signal?.aborted) return null;
  let parts: ReturnType<Engine['registriesOf']>;
  try {
    parts = e.registriesOf(options);
  } catch (error) {
    return {
      status: 'error',
      message: messageOf(error),
      ...report({ warnings, notes }),
    };
  }
  // Layout routes to the outlines the scene draws: on the theme's corners.
  const shapes = e.withCorners(parts.shapes, theme?.node.radii);
  const measured = e.measure(doc, {
    shapes,
    measurer,
    icons: options.icons,
    nodeSize: options.nodeSize,
    ...(theme ? { theme } : {}),
    ...(options.defaultLayout ? { defaultLayout: options.defaultLayout } : {}),
    ...(options.kinds ? { kinds: options.kinds } : {}),
  });
  const previous =
    options.previous && (options.streaming || sharesMost(doc, options.previous))
      ? options.previous
      : undefined;
  onProgress?.({ step: 'laying-out', ...counts });
  const laid = await e.layoutDoc(doc, measured.sizes, {
    shapes,
    ...(options.layouts ? { layouts: options.layouts } : {}),
    ...(options.defaultLayout ? { defaultLayout: options.defaultLayout } : {}),
    ...(options.kinds ? { kinds: options.kinds } : {}),
    ...(previous ? { previous } : {}),
    ...(options.stackLeavesOver !== undefined
      ? { stackLeavesOver: options.stackLeavesOver }
      : {}),
    ...(signal ? { signal } : {}),
    ...(options.worker !== undefined ? { worker: options.worker } : {}),
  });
  if (signal?.aborted) return null;
  const layoutNotes = [...measured.notes, ...laid.notes];
  if (!laid.ok) {
    if (laid.reason === 'aborted') return null;
    if (laid.reason === 'unsupported')
      return {
        status: 'unsupported',
        type: doc.kind ?? 'diagram',
        keyword: '',
        source: '',
        ...report({ warnings, notes, layoutNotes }),
      };
    const failed = layoutNotes.find(n => n.code === 'engine-failed');
    return {
      status: 'error',
      message: failed?.message ?? 'The layout failed.',
      ...report({ warnings, notes, layoutNotes }),
    };
  }
  onProgress?.({ step: 'drawing', ...counts });
  const scene = e.buildScene(doc, measured, laid.geometry, {
    shapes,
    ...(theme ? { theme } : {}),
    ...(options.defaultLayout ? { defaultLayout: options.defaultLayout } : {}),
    ...(options.kinds ? { kinds: options.kinds } : {}),
    ...(options.transformScene
      ? { transformScene: options.transformScene }
      : {}),
  });
  return {
    status: 'ok',
    scene,
    doc,
    geometry: laid.geometry,
    description: e.describeDoc(
      doc,
      options.kinds ? { kinds: options.kinds } : {}
    ),
    ...(previous && laid.method === 'arranged' ? { grown: true as const } : {}),
    ...report({ warnings, notes, layoutNotes }),
  };
}

/**
 * Whether a document and an earlier drawing are mostly the same diagram:
 * at least half the visible nodes of each are in the other. One node
 * added to ten, or one of ten removed, is the same diagram changed; a
 * document that doubled, or that kept two of ten nodes, is a new one.
 */
export function sharesMost(doc: DiagramDoc, previous: Geometry): boolean {
  const before = new Set(previous.nodes.map(n => n.id));
  let now = 0;
  let shared = 0;
  for (const n of doc.nodes) {
    if (n.hidden) continue;
    now++;
    if (before.has(n.id)) shared++;
  }
  return shared > 0 && 2 * shared >= Math.max(now, before.size);
}
