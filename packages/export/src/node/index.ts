/*
 * `@drawsmith/export/node`: PNG on a server, drawn by resvg's native
 * binding (`@resvg/resvg-js`) with the fonts this package ships. resvg is
 * loaded on the first drawing, not when this entry is imported, and never
 * by the flattener's entries.
 */

import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import {
  type RenderDiagramOptions,
  type RenderEmpty,
  type RenderError,
  type RenderInput,
  type RenderOk,
  type RenderUnsupported,
  renderDiagram,
} from '@drawsmith/core/render';
import { withFamiliesOf } from '../png/font-names';
import {
  fontSetFileList,
  type PngImage,
  type PngOptions,
  type Prepared,
  preparePng,
  withFontSet,
} from '../png/prepare';
import { isWoff, isWoff2, woffToSfnt } from '../png/woff';

export {
  DEFAULT_MAX_PIXELS,
  MAX_SIDE,
  type PngImage,
  type PngOptions,
} from '../png/prepare';

/** The font files this package ships, in the order they are registered:
 *  the four Fustat faces, the four Inter Arabic faces behind them (cut to
 *  the Greek, Cyrillic and symbols Fustat lacks), then the subsets of Noto
 *  Emoji. */
export const BUNDLED_FONT_FILES: readonly string[] = [
  'Fustat-Regular.ttf',
  'Fustat-Medium.ttf',
  'Fustat-SemiBold.ttf',
  'Fustat-Bold.ttf',
  'InterArabicFallback-Regular.ttf',
  'InterArabicFallback-Medium.ttf',
  'InterArabicFallback-SemiBold.ttf',
  'InterArabicFallback-Bold.ttf',
  ...['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'emoji'].map(
    part => `NotoEmoji-${part}.ttf`
  ),
];

/** Options for the server's `renderPng`. */
export interface NodePngOptions extends PngOptions {
  /**
   * More fonts, as file paths or the bytes of TrueType, OpenType or WOFF
   * 1.0 files, registered after the bundled ones. A glyph the bundled
   * fonts lack (Chinese, Japanese and Korean text) is drawn from the first
   * font that has it, and text whose font names one of their families
   * first is drawn in it (each file's `name` table gives its families;
   * see `FlattenFonts.available`). The files of `fontSet` come after
   * these. Absent: none.
   */
  fallbackFonts?: readonly (string | Uint8Array)[];
  /**
   * Whether the fonts installed on the machine are registered too, after
   * all the others. Off by default: with them, the same diagram can come
   * out differently on another machine. Absent: false.
   */
  systemFonts?: boolean;
}

/** The folder this module was loaded from. */
function moduleDir(): string {
  return dirname(fileURLToPath(import.meta.url));
}

let fontDir: string | undefined;

/**
 * The folder holding the bundled font files: `dist/fonts` of this
 * package, beside the built entry, or, running from source, the one a
 * build wrote. Throws when neither holds them.
 */
export function bundledFontDir(): string {
  if (fontDir) return fontDir;
  const here = moduleDir();
  for (const dir of [
    join(here, '..', 'fonts'),
    join(here, '..', '..', 'dist', 'fonts'),
  ])
    if (existsSync(join(dir, BUNDLED_FONT_FILES[0] as string))) {
      fontDir = dir;
      return dir;
    }
  throw new Error(
    '@drawsmith/export/node: the bundled fonts are missing; build the package or reinstall it'
  );
}

/** The bundled font files, as absolute paths. */
export function bundledFontFiles(): string[] {
  const dir = bundledFontDir();
  return BUNDLED_FONT_FILES.map(f => join(dir, f));
}

/** Every font file to register besides the bundled ones:
 *  `fallbackFonts`, then the font set's. */
function givenFonts(options: NodePngOptions): (string | Uint8Array)[] {
  return [
    ...(options.fallbackFonts ?? []),
    ...fontSetFileList(options.fontSet),
  ];
}

/** The SVG flattened for drawing, keeping each family a font given in
 *  `fallbackFonts` or the font set names. */
function prepare(svg: string, options: NodePngOptions): Prepared {
  const given: Uint8Array[] = [];
  for (const font of givenFonts(options)) {
    let bytes: Uint8Array;
    try {
      bytes = typeof font === 'string' ? readFileSync(font) : font;
    } catch {
      continue; // resvg says what is wrong with a file it cannot read
    }
    if (isWoff(bytes)) given.push(woffToSfnt(bytes, inflateSync));
    else if (!isWoff2(bytes)) given.push(bytes);
  }
  return preparePng(svg, withFamiliesOf(withFontSet(options), given));
}

/** Font bytes written once to a file of their own, named by their hash,
 *  because resvg's native binding reads fonts only from files. */
function fontFile(bytes: Uint8Array): string {
  if (isWoff2(bytes))
    throw new Error(
      'renderPng: WOFF2 fonts cannot be read; pass the TrueType, OpenType or WOFF file'
    );
  const sfnt = isWoff(bytes) ? woffToSfnt(bytes, inflateSync) : bytes;
  const name = createHash('sha256').update(sfnt).digest('hex').slice(0, 32);
  const dir = join(tmpdir(), 'drawsmith-fonts');
  const path = join(dir, `${name}.ttf`);
  if (!existsSync(path)) {
    mkdirSync(dir, { recursive: true });
    const part = `${path}.${process.pid}.part`;
    writeFileSync(part, sfnt);
    renameSync(part, path);
  }
  return path;
}

interface ResvgModule {
  renderAsync(
    svg: string,
    options: unknown
  ): Promise<{ asPng(): Uint8Array; width: number; height: number }>;
}

let resvg: Promise<ResvgModule> | undefined;

/** The native binding, loaded once on first use. */
function loadResvg(): Promise<ResvgModule> {
  resvg ??= import('@resvg/resvg-js').then(
    m =>
      ((m as { default?: ResvgModule }).default ?? m) as unknown as ResvgModule
  );
  return resvg;
}

/**
 * Draws an SVG as a PNG. `svg` is what `renderSvg` or `renderDiagram`
 * wrote, flattened here for `colors` and `background`; an SVG flattened
 * already is drawn as it is. The same SVG and options
 * give the same bytes on one machine, run after run.
 *
 * Throws when the SVG cannot be read, and a `RangeError` for a scale that
 * is not above 0 or a picture over `maxPixels`.
 */
export async function renderPng(
  svg: string,
  options: NodePngOptions = {}
): Promise<PngImage> {
  return draw(prepare(svg, options), options);
}

async function draw(
  prepared: Prepared,
  options: NodePngOptions
): Promise<PngImage> {
  const extra = givenFonts(options).map(f =>
    typeof f === 'string' ? f : fontFile(f)
  );
  const { renderAsync } = await loadResvg();
  const image = await renderAsync(prepared.svg, {
    fitTo: { mode: 'zoom', value: prepared.scale },
    font: {
      fontFiles: [...bundledFontFiles(), ...extra],
      loadSystemFonts: options.systemFonts === true,
      defaultFontFamily: prepared.defaultFamily,
    },
    ...(prepared.fill !== undefined ? { background: prepared.fill } : {}),
    logLevel: 'off',
  });
  return {
    png: new Uint8Array(image.asPng()),
    width: image.width,
    height: image.height,
  };
}

/** A diagram drawn as a PNG. */
export interface DiagramPngOk extends Omit<RenderOk, 'svg'> {
  /** The PNG's bytes. */
  png: Uint8Array;
  /** Its size in pixels; `RenderOk`'s width and height are in SVG
   *  units, as `svgWidth` and `svgHeight` here. */
  width: number;
  height: number;
  svgWidth: number;
  svgHeight: number;
}

/** What `renderDiagramPng` gives: as `renderDiagram`, with the PNG in
 *  place of the SVG. */
export type DiagramPngResult =
  | DiagramPngOk
  | RenderUnsupported
  | RenderEmpty
  | RenderError;

/** Options for `renderDiagramPng`: those of `renderDiagram`, with
 *  `colors` narrowed to `light` or `dark` (absent: `light`), and those of
 *  `renderPng`. */
export interface RenderDiagramPngOptions
  extends Omit<RenderDiagramOptions, 'colors' | 'background'>,
    NodePngOptions {}

/**
 * Draws Mermaid text, a Drawsmith document or its JSON text as a PNG, in
 * one call: `renderDiagram`, then `renderPng`. Never throws: bad input,
 * and a picture over the size limit, come back as a result with a status,
 * as `renderDiagram`'s do.
 *
 *   const result = await renderDiagramPng('flowchart LR\n  A --> B', { scale: 2 });
 *   if (result.status === 'ok') await writeFile('diagram.png', result.png);
 */
export async function renderDiagramPng(
  input: RenderInput,
  options: RenderDiagramPngOptions = {}
): Promise<DiagramPngResult> {
  const {
    scale: _scale,
    colors,
    background: _background,
    families: _families,
    maxPixels: _maxPixels,
    variables: _variables,
    fallbackFonts: _fallbackFonts,
    systemFonts: _systemFonts,
    ...drawing
  } = options;
  const drawn = await renderDiagram(input, {
    ...drawing,
    colors: colors ?? 'light',
  });
  if (drawn.status !== 'ok') return drawn;
  try {
    const image = await draw(prepare(drawn.svg, options), options);
    const { svg: _svg, ...rest } = drawn;
    return {
      ...rest,
      png: image.png,
      width: image.width,
      height: image.height,
      svgWidth: drawn.width,
      svgHeight: drawn.height,
    };
  } catch (error) {
    return {
      status: 'error',
      message: error instanceof Error ? error.message : String(error),
      warnings: drawn.warnings,
    };
  }
}
