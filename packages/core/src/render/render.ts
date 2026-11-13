// A source to an SVG string in one call, with no React and no DOM: Mermaid
// text, a document or its JSON text is read, measured with the bundled
// font's tables, laid out in the calling thread and written out by
// `renderSvg`. For build steps, command-line tools and servers.

import { coerceDoc } from '../coerce';
import { type DiagramDescription, describeDoc } from '../describe';
import { type FontSet, fontSetMeasurer, fontSetTheme } from '../font-set';
import type { Geometry } from '../geometry';
import { type EdgeRoutes, layoutDoc } from '../layout';
import { fromMermaid } from '../mermaid';
import type { DiagramDoc, Direction } from '../model';
import {
  defaultShapeRegistry,
  type ShapeRegistry,
  withCorners,
} from '../shapes';
import {
  buildScene,
  type Colors,
  DEFAULT_THEME,
  type IconSet,
  type MeasureOptions,
  measure,
  renderSvg,
  type Scene,
  type SceneTransform,
  type Theme,
} from '../svg';
import { createTableMeasurer } from '../text';
import { DEFAULT_FACES } from '../text/faces/default';
import type { TextMeasurer } from '../text/interface';

/** What `renderDiagram` draws. */
export type RenderInput = string | DiagramDoc | Record<string, unknown>;

/** Options for `renderDiagram`. */
export interface RenderDiagramOptions {
  /**
   * How a string is read. `auto` (the default) reads text whose first
   * character is `{` as a document in JSON and anything else as Mermaid.
   * An object is always a document.
   */
  format?: 'auto' | 'mermaid' | 'json';
  /**
   * Which colours the SVG carries, as `renderSvg` takes them: `system` (the
   * default; light, and dark when the reader's system prefers it), `light`,
   * `dark`, or `page`, which embeds no colours and leaves every
   * `var(--drawsmith-*)` to the page (`@drawsmith/core/theme.css`, which follows a
   * `.dark` class or `data-theme` on any ancestor).
   */
  colors?: Colors;
  /** The theme to measure, draw and embed colours with. Absent: the
   *  default theme. With `colors: 'page'` the page's variables still decide
   *  the colours; sizes and weights come from this theme. */
  theme?: Theme;
  /** The icons nodes are drawn with, such as a set from `@drawsmith/icons`.
   *  Absent: none. */
  icons?: IconSet;
  /** The shapes nodes are drawn with. Absent: `defaultShapeRegistry`. */
  shapes?: ShapeRegistry;
  /** Measures text. Absent: the tables of the bundled "Inter Arabic", the
   *  font `@drawsmith/core/fonts.css` declares, so sizes are the same on
   *  every engine. With `fontSet`, measures what the set does not. */
  measurer?: TextMeasurer;
  /** The host's own fonts (`createFontSet` in `@drawsmith/core/fonts`):
   *  text in their families, or in a theme key the set gives, is measured
   *  from the set's tables, laid over `measurer` (or the bundled faces),
   *  and the theme's stacks for the set's keys name its families first. */
  fontSet?: FontSet;
  /** The size of nodes the document gives none, in place of the size of
   *  their text; see `MeasureOptions.nodeSize`. */
  nodeSize?: MeasureOptions['nodeSize'];
  /** Tree layouts only: a parent with more leaf children than this sets
   *  them in a column under it; see `LayoutDocOptions.stackLeaves`.
   *  Absent: leaves stay in their row. */
  stackLeaves?: number;
  /** The flow direction, in place of the document's own. Absent: the
   *  document's (Mermaid's header for Mermaid). */
  direction?: Direction;
  /** Who routes the edges of a layered layout; see `layoutDoc`. Absent:
   *  `auto`. */
  routes?: EdgeRoutes;
  /** The accessible name. Absent: the kind of diagram (`Flowchart`). */
  title?: string;
  /** The accessible description. Absent: the diagram in words, from
   *  `describeDoc`. */
  description?: string;
  /**
   * Prefix of the ids in the SVG (its root's, its title's and its
   * description's). Absent: `drawsmith-` and a hash of the drawing, which differs
   * between different diagrams but is the same for the same diagram drawn
   * twice; give each its own when one page may show a diagram twice.
   * Letters, digits, `-` and `_` only.
   */
  idPrefix?: string;
  /** Whether to paint the background. Absent: true. */
  background?: boolean;
  /** The host's own drawing, applied to the scene once it is built: see
   *  `SceneTransform`. `prepareRender` applies it, so the scene it gives
   *  and every SVG written from it are drawn with it. */
  transformScene?: SceneTransform;
}

/** Something said about the input on its way to a picture. */
export interface RenderWarning {
  /** Which step said it: reading Mermaid, repairing a document, or layout
   *  (sizing text, which comes before it, says `font-not-measured`). */
  from: 'mermaid' | 'document' | 'layout';
  /** Stable across versions within its step. */
  code: string;
  /** A sentence for people and models. Not stable. */
  message: string;
  /** For Mermaid: `info` when nothing drawn changes. */
  severity?: 'warning' | 'info';
  /** For Mermaid: where in the text, counted from 1. */
  line?: number;
  column?: number;
  /** For a document: where in it, as `nodes[3].shape`. */
  path?: string;
  /** For layout: the element it is about. */
  id?: string;
}

/** A drawn diagram. */
export interface RenderOk {
  status: 'ok';
  /** A standalone `<svg>` string. */
  svg: string;
  /** Its natural size in pixels, as its `width` and `height` say. */
  width: number;
  height: number;
  /** The document drawn. */
  doc: DiagramDoc;
  /** The diagram in words; see `describeDoc`. */
  description: DiagramDescription;
  warnings: RenderWarning[];
  /** True when every label was measured from a table in the face it is
   *  drawn in, with no character estimated, so the picture is the same
   *  wherever it is drawn with the fonts the measurer was made from. False
   *  for a font no face measured (a `font-not-measured` warning says
   *  which), for emoji and for text no table covers, such as Chinese,
   *  Japanese and Korean with the bundled faces. */
  deterministic: boolean;
}

/** A diagram read, measured and laid out, not yet written. */
export interface PreparedRender extends Omit<RenderOk, 'svg'> {
  /** What to draw; `writePrepared` and `renderSvg` take it. */
  scene: Scene;
  /** Where every node, frame and edge is. */
  geometry: Geometry;
}

/** What `writePrepared` takes: the options of `renderDiagram` that only
 *  the writing reads. */
export type WritePreparedOptions = Pick<
  RenderDiagramOptions,
  | 'colors'
  | 'theme'
  | 'fontSet'
  | 'title'
  | 'description'
  | 'idPrefix'
  | 'background'
>;

/** A Mermaid type that is recognised but not drawn yet. */
export interface RenderUnsupported {
  status: 'unsupported';
  /** Which type it is: `gantt`, `pie`, ... */
  type: string;
  /** The header keyword as written (`gantt`, `stateDiagram-v2`). */
  keyword: string;
  /** The diagram's text from its header on, for another renderer. */
  source: string;
  warnings: RenderWarning[];
}

/** Nothing to draw. */
export interface RenderEmpty {
  status: 'empty';
  /** `empty`: no text, or a document with nothing in it. `not-mermaid`:
   *  text with no Mermaid diagram in it. */
  reason: 'empty' | 'not-mermaid';
  warnings: RenderWarning[];
}

/** The input could not be drawn. */
export interface RenderError {
  status: 'error';
  /** A sentence saying why. */
  message: string;
  warnings: RenderWarning[];
}

/** What `renderDiagram` gives. */
export type RenderResult =
  | RenderOk
  | RenderUnsupported
  | RenderEmpty
  | RenderError;

/** What `prepareRender` gives: as `RenderResult`, with a prepared diagram
 *  in place of a drawn one. */
export type PrepareRenderResult =
  | PreparedRender
  | RenderUnsupported
  | RenderEmpty
  | RenderError;

let tables: TextMeasurer | undefined;

/** The measurer over the bundled font's tables, made once. */
function defaultMeasurer(): TextMeasurer {
  tables ??= createTableMeasurer(DEFAULT_FACES);
  return tables;
}

/** The theme to measure and draw with: the given one, with the font set's
 *  keys naming its families first. */
function themeOf(
  options: Pick<RenderDiagramOptions, 'theme' | 'fontSet'>
): Theme | undefined {
  const set = options.fontSet;
  return set && Object.keys(set.keys).length > 0
    ? fontSetTheme(set, options.theme ?? DEFAULT_THEME)
    : options.theme;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

type Read =
  | { ok: true; value: unknown; warnings: RenderWarning[] }
  | { ok: false; result: Exclude<RenderResult, RenderOk> };

/** Reads the input as Mermaid or JSON, as far as a value to coerce. */
function read(input: unknown, format: RenderDiagramOptions['format']): Read {
  if (input === undefined || input === null)
    return {
      ok: false,
      result: { status: 'empty', reason: 'empty', warnings: [] },
    };
  if (typeof input !== 'string')
    return { ok: true, value: input, warnings: [] };
  const json =
    format === 'json' || (format !== 'mermaid' && /^\s*\{/.test(input));
  if (json) {
    if (input.trim() === '')
      return {
        ok: false,
        result: { status: 'empty', reason: 'empty', warnings: [] },
      };
    try {
      return { ok: true, value: JSON.parse(input), warnings: [] };
    } catch (error) {
      return {
        ok: false,
        result: {
          status: 'error',
          message: `The document is not valid JSON: ${messageOf(error)}`,
          warnings: [],
        },
      };
    }
  }
  const imported = fromMermaid(input);
  const warnings = imported.warnings.map(
    (w): RenderWarning => ({
      from: 'mermaid',
      code: w.code,
      message: w.message,
      severity: w.severity,
      line: w.line,
      column: w.column,
    })
  );
  if (imported.status === 'unsupported')
    return {
      ok: false,
      result: {
        status: 'unsupported',
        type: imported.type,
        keyword: imported.keyword,
        source: imported.source,
        warnings,
      },
    };
  if (imported.status === 'empty')
    return {
      ok: false,
      result: { status: 'empty', reason: imported.reason, warnings },
    };
  return { ok: true, value: imported.doc, warnings };
}

async function prepare(
  input: unknown,
  options: RenderDiagramOptions
): Promise<PrepareRenderResult> {
  const given = read(input, options.format);
  if (!given.ok) return given.result;
  const warnings = given.warnings;

  const coerced = coerceDoc(given.value);
  for (const n of coerced.notes)
    warnings.push({
      from: 'document',
      code: n.code,
      message: n.message,
      path: n.path,
    });
  if (coerced.notes.some(n => n.code === 'invalid-input'))
    return {
      status: 'error',
      message: coerced.notes[0]?.message ?? 'The document could not be read.',
      warnings,
    };
  const doc: DiagramDoc = options.direction
    ? { ...coerced.doc, direction: options.direction }
    : coerced.doc;
  if (doc.nodes.length === 0 && (doc.groups ?? []).length === 0)
    return { status: 'empty', reason: 'empty', warnings };

  const theme = themeOf(options);
  // Layout routes to the outlines the scene draws: on the theme's corners.
  const shapes = withCorners(
    options.shapes ?? defaultShapeRegistry,
    theme?.node.radii
  );
  const base = options.measurer ?? defaultMeasurer();
  const measured = measure(doc, {
    shapes,
    measurer: options.fontSet ? fontSetMeasurer(options.fontSet, base) : base,
    ...(theme ? { theme } : {}),
    ...(options.icons ? { icons: options.icons } : {}),
    ...(options.nodeSize ? { nodeSize: options.nodeSize } : {}),
  });
  const laid = await layoutDoc(doc, measured.sizes, {
    shapes,
    worker: false,
    ...(options.routes ? { routes: options.routes } : {}),
    ...(options.stackLeaves !== undefined
      ? { stackLeaves: options.stackLeaves }
      : {}),
  });
  for (const n of [...measured.notes, ...laid.notes])
    warnings.push({
      from: 'layout',
      code: n.code,
      message: n.message,
      ...(n.id !== undefined ? { id: n.id } : {}),
    });
  if (!laid.ok)
    return {
      status: 'error',
      message:
        laid.notes.find(n => n.code === 'engine-failed')?.message ??
        'The diagram could not be laid out.',
      warnings,
    };

  const scene = buildScene(doc, measured, laid.geometry, {
    shapes,
    ...(theme ? { theme } : {}),
    ...(options.transformScene
      ? { transformScene: options.transformScene }
      : {}),
  });
  return {
    status: 'ok',
    scene,
    geometry: laid.geometry,
    width: scene.viewBox.w,
    height: scene.viewBox.h,
    doc,
    description: describeDoc(doc),
    warnings,
    deterministic: measured.deterministic,
  };
}

/**
 * Draws Mermaid text, a Drawsmith document or its JSON text as a standalone
 * SVG string. Layout runs in the calling thread, so it needs no worker and
 * the same input and options give the same bytes in Node, Bun and browsers.
 * Never throws: bad input comes back as a result with a status.
 *
 *   const result = await renderDiagram('flowchart LR\n  A --> B');
 *   if (result.status === 'ok') write('diagram.svg', result.svg);
 */
export async function renderDiagram(
  input: RenderInput,
  options: RenderDiagramOptions = {}
): Promise<RenderResult> {
  const prepared = await prepareRender(input, options);
  if (prepared.status !== 'ok') return prepared;
  const { scene: _scene, geometry: _geometry, ...rest } = prepared;
  return { ...rest, svg: writePrepared(prepared, options) };
}

/**
 * The first half of `renderDiagram`: reads, measures and lays out, and
 * gives the scene instead of an SVG string. For a caller that wants one
 * layout written several times (`writePrepared`, once per colour mode), or
 * that needs to know where things are. Never throws on bad input.
 */
export async function prepareRender(
  input: RenderInput,
  options: RenderDiagramOptions = {}
): Promise<PrepareRenderResult> {
  try {
    return await prepare(input, options);
  } catch (error) {
    return {
      status: 'error',
      message: `The diagram could not be drawn: ${messageOf(error)}`,
      warnings: [],
    };
  }
}

/**
 * The second half: writes a prepared diagram as a standalone SVG string.
 * Laying out is the slow part, so writing the same diagram in light and
 * in dark costs little more than writing it once.
 */
export function writePrepared(
  prepared: PreparedRender,
  options: WritePreparedOptions = {}
): string {
  return renderSvg(prepared.scene, {
    colors: options.colors ?? 'system',
    description: options.description ?? prepared.description.text,
    ...(themeOf(options) ? { theme: themeOf(options) } : {}),
    ...(options.title ? { title: options.title } : {}),
    ...(options.idPrefix ? { idPrefix: options.idPrefix } : {}),
    ...(options.background === false ? { background: false } : {}),
  });
}
