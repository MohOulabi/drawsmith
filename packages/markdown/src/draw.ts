// One block's drawing, from its text and fence options to the hast a page
// gets: the figure, or the note that goes above the code that stays.
// Shared by the remark and rehype plugins.

import type { ShapeRegistry } from '@drawsmith/core';
import type { FontSet } from '@drawsmith/core/font-set';
import {
  type RenderDiagramOptions,
  type RenderResult,
  renderDiagram,
} from '@drawsmith/core/render';
import type { Colors, IconSet, Theme } from '@drawsmith/core/svg';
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

/** Options of `remarkDrawsmith` and `rehypeDrawsmith`. */
export interface DrawsmithMarkdownOptions {
  /**
   * How colours are written. `page` (the default): as CSS variables the
   * page sets with `@drawsmith/core/theme.css`, so one SVG follows the
   * site's `.dark` class or `data-theme`. `light` and `dark`: fixed
   * colours in the SVG. `system`: both sets in the SVG, chosen by the
   * reader's system setting, for a page without the stylesheet.
   */
  colors?: Colors;
  /** The icons nodes are drawn with, such as a set from `@drawsmith/icons`. */
  icons?: IconSet;
  /** The theme to measure and draw with, from `createTheme` in
   *  `@drawsmith/core/svg`: its sizes and weights, and its colours unless
   *  `colors` is `page`, where the page's stylesheet decides them. Part of
   *  the cache key by its content. Absent: the default theme. */
  theme?: Theme;
  /** The host's own fonts, from `createFontSet` in
   *  `@drawsmith/core/font-set`, as `renderDiagram` takes them. Part of the
   *  cache key by its `id`. The page needs the set's `@font-face` rules
   *  (`fontFaceCss`). Absent: none. */
  fontSet?: FontSet;
  /** The shapes nodes are drawn with. Absent: the built-in catalogue. */
  shapes?: ShapeRegistry;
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
   * Added to every cache key: change it when something the key cannot see
   * changes, such as the contents of `icons` or `shapes`.
   */
  cacheKey?: string;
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

/* Objects the key cannot read (an icon set, a shape registry) are told
   apart within a process by identity. */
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
    colors: settings.colors,
    ...(options.icons ? { icons: options.icons } : {}),
    ...(options.shapes ? { shapes: options.shapes } : {}),
    ...(options.theme ? { theme: options.theme } : {}),
    ...(options.fontSet ? { fontSet: options.fontSet } : {}),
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
    // Only with a theme, so drawings without one keep their ids.
    ...(options.theme ? [options.theme] : []),
    // Only with a font set, for the same reason, and by its print.
    ...(options.fontSet ? [`font-set:${options.fontSet.id}`] : []),
  ]);
  // The id prefix is part of the drawing, so it comes from the key's text
  // without the identities, which differ from process to process.
  const idPrefix = `drawsmith-${(await sha256(described)).slice(0, 12)}`;
  render.idPrefix = idPrefix;
  const key = await sha256(
    `${described}\u0000${identity(options.icons)}\u0000${identity(options.shapes)}`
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
    const fresh = await renderDiagram(block.source, render);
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
