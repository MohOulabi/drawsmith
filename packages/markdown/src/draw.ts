// One block's drawing, from its text and fence options to the hast a page
// gets: the figure, or the note that goes above the code that stays.
// Shared by the remark and rehype plugins.

import type { DiagramDoc, ShowingOptions } from '@drawsmith/core';
import {
  type RenderDiagramOptions,
  type RenderResult,
  type RenderWarning,
  renderDiagram,
} from '@drawsmith/core/render';
import type { Colors } from '@drawsmith/core/theme';
import type { Element, ElementContent, Properties } from 'hast';
import { fromFolder, fromMemory, sha256, toFolder, toMemory } from './cache';
import type { FenceOptions } from './meta';
import { svgToHast } from './svg-to-hast';

/** A language this plugin draws: Mermaid, or a Drawsmith document in
 *  JSON. */
export type DiagramLanguage = 'mermaid' | 'drawsmith';

/** What `onDiagram` is told about each block. */
export interface DiagramEvent {
  /** `ok` when drawn; otherwise why not, as `renderDiagram` says it. */
  status: RenderResult['status'];
  /** The fence's language. */
  language: DiagramLanguage;
  /** The block's text. */
  source: string;
  /** The title from the fence, if any. */
  title?: string;
  /** The whole result, with the SVG, the document and any warnings. */
  result: RenderResult;
  /** Whether the drawing came from the cache, in memory or in the folder. */
  cached: boolean;
  /** The path of the file being processed, when the pipeline gives one. */
  path?: string;
}

/**
 * Options of `remarkDrawsmith` and `rehypeDrawsmith`: the drawing's (see
 * `ShowingOptions`), as `renderDiagram` takes them, and the plugins' own.
 * `colors` is `page` when absent: colours are written as CSS variables
 * the page sets with `@drawsmith/core/theme.css`, so one SVG follows the
 * site's `.dark` class or `data-theme`; `system` writes both sets in the
 * SVG, for a page without the stylesheet. A theme joins the cache key by
 * its content and a font set by its `id`; the host's own definitions and
 * functions (`shapes`, `layouts`, `icons`, `nodeSize`, `transformScene`)
 * are told apart in memory by identity, and in `cacheDir` not at all: a
 * site that gives any of them and keeps drawings in a folder sets
 * `cacheKey`. Marks are not taken: they are a page's live state, and a
 * build draws a document as written.
 */
export interface DrawsmithMarkdownOptions
  extends Omit<ShowingOptions, 'marks'> {
  /** The fence languages to draw. Absent: both, `mermaid` and `drawsmith`. */
  languages?: readonly DiagramLanguage[];
  /** The class of each `<figure>`; the note above a block that was not
   *  drawn gets this class with `-note` after it. Absent: `drawsmith`. */
  className?: string;
  /** Whether to paint the diagram's own background. Absent: true. */
  background?: boolean;
  /**
   * What to do with a block that cannot be drawn: an unsupported Mermaid
   * type, a block that is empty, or one that cannot be read. `note` (the
   * default) keeps the code block as it was and puts a short note above it;
   * `code` keeps the block with no note; `throw` fails the file, for a site
   * that wants its build to stop. Each also leaves a message on the file.
   */
  failure?: 'note' | 'code' | 'throw';
  /** Told about every block drawn or not drawn, in page order. */
  onDiagram?: (event: DiagramEvent) => void;
  /** Keep drawings in memory for the life of the process. Absent: true. */
  cache?: boolean;
  /**
   * A folder to keep drawings in across builds, as one JSON file each,
   * named by the hash of the source and options. Absent: none. Delete it
   * to start afresh.
   */
  cacheDir?: string;
  /**
   * Added to every cache key, in memory and in `cacheDir`, and to the ids
   * of the drawings: the key cannot see inside the host's functions, so
   * change it whenever what `shapes`, `layouts`, `kinds`, `icons`,
   * `nodeSize` or `transformScene` draw changes, such as with a new
   * version of the package they come from. A site that gives any of them with a
   * `cacheDir` must set it, or a folder kept from a build before the
   * change keeps the old drawings.
   */
  cacheKey?: string;
}

/** Every drawing option `renderDiagram` takes from the plugins' options:
 *  a key missing here fails to compile. */
const DRAWING_KEYS = Object.keys({
  theme: true,
  fontSet: true,
  icons: true,
  shapes: true,
  layouts: true,
  kinds: true,
  defaultLayout: true,
  transformScene: true,
  nodeSize: true,
  stackLeavesOver: true,
} satisfies Record<
  Exclude<keyof ShowingOptions, 'colors' | 'marks'>,
  true
>) as Exclude<keyof ShowingOptions, 'colors' | 'marks'>[];

/** The drawing options given, and no others. */
function drawingOf(options: DrawsmithMarkdownOptions): RenderDiagramOptions {
  const out: Record<string, unknown> = {};
  for (const key of DRAWING_KEYS)
    if (options[key] !== undefined) out[key] = options[key];
  return out as RenderDiagramOptions;
}

/** The settings every block of a pipeline shares. */
export interface Settings {
  colors: Colors;
  languages: ReadonlySet<string>;
  className: string;
  failure: 'note' | 'code' | 'throw';
  options: DrawsmithMarkdownOptions;
}

export function settingsOf(options: DrawsmithMarkdownOptions = {}): Settings {
  return {
    colors: options.colors ?? 'page',
    languages: new Set(options.languages ?? ['mermaid', 'drawsmith']),
    className: options.className ?? 'drawsmith',
    failure: options.failure ?? 'note',
    options,
  };
}

/** The language a fence or class names, if this plugin draws it. */
export function languageOf(
  name: string | null | undefined,
  settings: Settings
): DiagramLanguage | undefined {
  const lang = name?.toLowerCase();
  return lang && settings.languages.has(lang)
    ? (lang as DiagramLanguage)
    : undefined;
}

/* Objects the key cannot read (an icon set, a list of shapes, a function)
   are told apart within a process by identity. */
const identities = new WeakMap<object, number>();
let nextIdentity = 0;

function identity(value: object | undefined): number | null {
  if (!value) return null;
  let id = identities.get(value);
  if (id === undefined) {
    id = ++nextIdentity;
    identities.set(value, id);
  }
  return id;
}

/** Changes whenever what a cached drawing holds changes shape. */
const CACHE_FORMAT = 1;

let codePrint: Promise<string> | undefined;

/**
 * A print of the drawing code, for keys of drawings kept across builds: a
 * few small diagrams of different kinds drawn and hashed once a process, so
 * an upgrade that changes how they are drawn misses the old files.
 */
function drawingCodePrint(): Promise<string> {
  codePrint ??= (async () => {
    const probes = [
      'flowchart LR\n  a[Start] --> b{Check} -->|yes| c([Done])',
      'sequenceDiagram\n  A->>B: Ask\n  B-->>A: Answer',
      'classDiagram\n  A <|-- B\n  A : +int id',
      'mindmap\n  root\n    one\n    two',
    ];
    const drawn = await Promise.all(probes.map(p => renderDiagram(p)));
    return sha256(
      drawn.map(r => (r.status === 'ok' ? r.svg : r.status)).join()
    );
  })();
  return codePrint;
}

/** A block to draw. */
export interface Block {
  source: string;
  language: DiagramLanguage;
  fence: FenceOptions;
}

/**
 * What a block draws: its own text, or for a block holding a file of
 * pages the page the fence names (the first without `page=`), or the
 * failure of a page that is not there. Only a Drawsmith block can hold a
 * file, so `page=` on any other block is that failure too.
 */
async function pageOf(
  block: Block
): Promise<
  | string
  | { doc: DiagramDoc; notes: RenderWarning[] }
  | { failed: RenderResult }
> {
  const wanted = block.fence.page;
  let value: unknown;
  if (block.language === 'drawsmith')
    try {
      value = JSON.parse(block.source);
    } catch {
      value = undefined;
    }
  const { isDiagramFile, coerceFile } =
    value !== undefined || wanted !== undefined
      ? await import('@drawsmith/core/file')
      : { isDiagramFile: () => false, coerceFile: undefined };
  if (!isDiagramFile(value) || !coerceFile) {
    if (wanted === undefined) return block.source;
    return {
      failed: {
        status: 'error',
        message: `page=${JSON.stringify(wanted)} names a page of a file of pages, and this block holds one diagram`,
        warnings: [],
      },
    };
  }
  const { file, notes } = coerceFile(value);
  const { pages } = file;
  const page =
    wanted === undefined
      ? pages[0]
      : (pages.find(p => p.id === wanted) ??
        pages.find(p => p.name === wanted));
  // What reading the file repaired in the page drawn, or in the file
  // round it, is said as reading a document says it.
  if (page)
    return {
      doc: page.doc,
      notes: notes
        .filter(n => n.page === undefined || n.page === page.id)
        .map(n => ({
          from: 'document' as const,
          code: n.code,
          severity: n.severity,
          message: n.message,
          path: n.path,
        })),
    };
  return {
    failed: {
      status: 'error',
      message: `no page is ${JSON.stringify(wanted)}; the pages are ${pages
        .map(p => (p.name ? `"${p.id}" ("${p.name}")` : `"${p.id}"`))
        .join(', ')}`,
      warnings: [],
    },
  };
}

/** A drawing with what reading its file said put before its own
 *  warnings. */
function withNotes(result: RenderResult, notes: RenderWarning[]): RenderResult {
  return notes.length
    ? { ...result, warnings: [...notes, ...result.warnings] }
    : result;
}

/** A block drawn, or the reason it was not. */
export interface Drawn {
  /** The prefix of the ids in the SVG. */
  prefix: string;
  result: RenderResult;
  cached: boolean;
}

/** Draws a block, from the cache when it can. */
export async function drawBlock(
  block: Block,
  settings: Settings
): Promise<Drawn> {
  const { options } = settings;
  const render: RenderDiagramOptions = {
    format: block.language === 'drawsmith' ? 'json' : 'mermaid',
    ...drawingOf(options),
    colors: settings.colors,
    ...(options.background === false ? { background: false } : {}),
    ...(block.fence.title ? { title: block.fence.title } : {}),
    ...(block.fence.direction ? { direction: block.fence.direction } : {}),
  };
  const described = JSON.stringify([
    CACHE_FORMAT,
    block.language,
    block.source,
    settings.colors,
    options.background !== false,
    block.fence.title ?? null,
    block.fence.direction ?? null,
    options.cacheKey ?? null,
    // Only with a page, so drawings without one keep their ids.
    ...(block.fence.page !== undefined ? [`page:${block.fence.page}`] : []),
    // Only with a theme, so drawings without one keep their ids.
    ...(options.theme ? [options.theme] : []),
    // Only with a font set, for the same reason, and by its print.
    ...(options.fontSet ? [`font-set:${options.fontSet.id}`] : []),
    ...(options.stackLeavesOver !== undefined
      ? [`stack-leaves:${options.stackLeavesOver}`]
      : []),
    ...(options.defaultLayout
      ? [`default-layout:${JSON.stringify(options.defaultLayout)}`]
      : []),
  ]);
  // The id prefix is part of the drawing, so it comes from the key's text
  // without the identities, which differ from process to process.
  const idPrefix = `drawsmith-${(await sha256(described)).slice(0, 12)}`;
  render.idPrefix = idPrefix;
  const key = await sha256(
    [
      described,
      identity(options.icons),
      identity(options.shapes),
      identity(options.layouts),
      identity(options.kinds),
      identity(options.nodeSize),
      identity(options.transformScene),
    ].join('\u0000')
  );
  const useMemory = options.cache !== false;
  const kept = useMemory ? fromMemory(key) : undefined;
  if (kept) return { prefix: idPrefix, result: await kept, cached: true };

  const folder = options.cacheDir;
  const fileKey = folder
    ? await sha256(`${described}\u0000${await drawingCodePrint()}`)
    : '';
  let cached = false;
  const result = (async (): Promise<RenderResult> => {
    if (folder) {
      const stored = await fromFolder(folder, fileKey);
      if (stored) {
        cached = true;
        return stored;
      }
    }
    const page = await pageOf(block);
    const fresh =
      typeof page === 'string'
        ? await renderDiagram(block.source, render)
        : 'doc' in page
          ? withNotes(
              await renderDiagram(page.doc, { ...render, format: 'json' }),
              page.notes
            )
          : page.failed;
    if (folder) await toFolder(folder, fileKey, fresh);
    return fresh;
  })();
  if (useMemory) toMemory(key, result);
  return { prefix: idPrefix, result: await result, cached };
}

/**
 * Gives each drawing on a page its own ids. A drawing's ids come from the
 * hash of its source and options, so they differ between diagrams and stay
 * the same from build to build; the same diagram twice on a page gets `-2`,
 * `-3` after the second and later ones.
 */
export class PageIds {
  private seen = new Map<string, number>();

  take(prefix: string): string {
    const count = (this.seen.get(prefix) ?? 0) + 1;
    this.seen.set(prefix, count);
    return count === 1 ? prefix : `${prefix}-${count}`;
  }
}

/** The figure for a drawn block, as hast. */
export function figureOf(
  svg: string,
  prefix: string,
  id: string,
  settings: Settings
): Element {
  const text = id === prefix ? svg : svg.split(prefix).join(id);
  const root = svgToHast(text);
  // Scaled down to fit its column, never up, keeping its proportions.
  const style = root.properties.style;
  root.properties.style = `${typeof style === 'string' ? `${style};` : ''}max-width:100%;height:auto`;
  return {
    type: 'element',
    tagName: 'figure',
    properties: { className: [settings.className] },
    children: [root],
  };
}

/** The words of the note above a block that was not drawn. */
export function noteParts(result: Exclude<RenderResult, { status: 'ok' }>): {
  before: string;
  code?: string;
  after: string;
} {
  if (result.status === 'unsupported')
    return {
      before: 'This diagram is not drawn: Drawsmith does not draw ',
      code: result.keyword || result.type,
      after: ' diagrams yet.',
    };
  if (result.status === 'empty')
    return {
      before:
        result.reason === 'not-mermaid'
          ? 'This diagram is not drawn: no Mermaid diagram was found in it.'
          : 'This diagram is not drawn: the block is empty.',
      after: '',
    };
  return {
    before: `This diagram is not drawn: ${result.message.replace(/\.?$/, '.')}`,
    after: '',
  };
}

/** The note as hast, for the rehype plugin. */
export function noteElement(
  result: Exclude<RenderResult, { status: 'ok' }>,
  settings: Settings
): Element {
  const parts = noteParts(result);
  const children: ElementContent[] = [{ type: 'text', value: parts.before }];
  if (parts.code !== undefined)
    children.push({
      type: 'element',
      tagName: 'code',
      properties: {},
      children: [{ type: 'text', value: parts.code }],
    });
  if (parts.after) children.push({ type: 'text', value: parts.after });
  const properties: Properties = { className: [`${settings.className}-note`] };
  return { type: 'element', tagName: 'p', properties, children };
}

/** A one-line reason for the file's messages and for `throw`. */
export function reasonOf(
  result: Exclude<RenderResult, { status: 'ok' }>
): string {
  const parts = noteParts(result);
  return `${parts.before}${parts.code ?? ''}${parts.after}`;
}
