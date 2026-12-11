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
  type RenderWarning,
  renderDiagram,
} from '@drawsmith/core/render';
import {
  BUNDLED_FONT_FILES,
  BUNDLED_OBLIQUE_FILES,
  leansRuns,
} from '../fonts/files';
import { withFamiliesOf } from '../fonts/names';
import { readFontFile, type Sfnt } from '../pdf/font/sfnt';
import {
  missingGlyphs,
  namedFonts,
  type PngWarning,
  readGivenFont,
  unreadable,
} from '../png/fonts';
import {
  type PngImage,
  type PngOptions,
  type Prepared,
  preparePng,
  withFontSet,
} from '../png/prepare';

export { BUNDLED_FONT_FILES } from '../fonts/files';
export type { PngWarning } from '../png/fonts';
export {
  DEFAULT_MAX_PIXELS,
  MAX_SIDE,
  type PngImage,
  type PngOptions,
} from '../png/prepare';

/** Options for the server's `renderPng`. */
export interface NodePngOptions extends PngOptions {
  /**
   * More fonts, as file paths, `file:` URLs or the bytes of TrueType,
   * OpenType or WOFF 1.0 files, registered after the bundled ones. A glyph the bundled
   * fonts lack (Chinese, Japanese and Korean text) is drawn from the first
   * font that has it, and text whose font names one of their families
   * first is drawn in it (each file's `name` table gives its families;
   * see `FlattenFonts.available`). The files of `fontSet` come after
   * these. A file that cannot be read, or is not such a font, is left out
   * with a `font-unreadable` warning. Absent: none.
   */
  fallbackFonts?: readonly (string | Uint8Array)[];
  /**
   * Whether the fonts installed on the machine are registered too, after
   * all the others. Off by default: with them, the same diagram can come
   * out differently on another machine. With them, characters no font
   * given has are not looked for (`glyph-missing`), since the machine may
   * have them. Absent: false.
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

/** The paths of the bundled oblique faces, for a flat SVG holding a run
 *  in italic. */
function obliqueFontFiles(): string[] {
  const dir = bundledFontDir();
  return BUNDLED_OBLIQUE_FILES.map(f => join(dir, f));
}

let bundledFaces: Sfnt[] | undefined;

/** The faces of the bundled fonts, read once, for their character maps. */
function bundled(): Sfnt[] {
  bundledFaces ??= bundledFontFiles().flatMap(f =>
    readFontFile(new Uint8Array(readFileSync(f)))
  );
  return bundledFaces;
}

/** An SVG ready for resvg, with the font files to give it and what was
 *  said on the way. */
interface Ready {
  prepared: Prepared;
  files: string[];
  warnings: PngWarning[];
}

/**
 * The SVG flattened for drawing, keeping each family a font given in
 * `fallbackFonts` or the font set names. Each font given is read here,
 * since resvg passes over a file it cannot read without a word: one that
 * cannot be read, or is not a font it draws, is left out with a
 * `font-unreadable` warning. Characters no font has give `glyph-missing`,
 * unless the machine's own fonts are drawn with too.
 */
function prepare(svg: string, options: NodePngOptions): Ready {
  const warnings: PngWarning[] = [];
  const files: string[] = [];
  const faces: Sfnt[] = [];
  const sfnts: Uint8Array[] = [];
  for (const given of namedFonts(
    options.fallbackFonts ?? [],
    'fallbackFonts',
    options.fontSet
  )) {
    let bytes: Uint8Array;
    // a path, or a `file:` URL as a font set names its files beside itself
    const path =
      typeof given.font === 'string' && given.font.startsWith('file:')
        ? fileURLToPath(given.font)
        : given.font;
    if (typeof path === 'string')
      try {
        bytes = new Uint8Array(readFileSync(path));
      } catch (error) {
        const code = (error as { code?: unknown }).code;
        warnings.push(
          unreadable(
            given.name,
            code === 'ENOENT'
              ? 'is not there'
              : `could not be read${typeof code === 'string' ? ` (${code})` : ''}`
          )
        );
        continue;
      }
    else bytes = path;
    const read = readGivenFont(bytes, given, inflateSync);
    if ('code' in read) {
      warnings.push(read);
      continue;
    }
    faces.push(...read.faces);
    sfnts.push(read.sfnt);
    // resvg reads a plain font from its path, and anything else from a
    // file of its own
    files.push(
      typeof path === 'string' && read.sfnt === bytes
        ? path
        : fontFile(read.sfnt)
    );
  }
  const prepared = preparePng(svg, withFamiliesOf(withFontSet(options), sfnts));
  if (options.systemFonts !== true) {
    const missing = missingGlyphs(
      prepared.svg,
      [...bundled(), ...faces],
      'fallbackFonts'
    );
    if (missing) warnings.push(missing);
  }
  return { prepared, files, warnings };
}

/** Font bytes written once to a file of their own, named by their hash,
 *  because resvg's native binding reads fonts only from files. */
function fontFile(sfnt: Uint8Array): string {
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
 * `warnings` says what could not be drawn as asked: a font given that was
 * left out (`font-unreadable`, naming it) and characters no font given
 * has (`glyph-missing`, not looked for with `systemFonts`).
 *
 * Throws when the SVG cannot be read, and a `RangeError` for a scale that
 * is not above 0 or a picture over `maxPixels`.
 */
export async function renderPng(
  svg: string,
  options: NodePngOptions = {}
): Promise<PngImage & { warnings: PngWarning[] }> {
  const ready = prepare(svg, options);
  return { ...(await draw(ready, options)), warnings: ready.warnings };
}

async function draw(
  { prepared, files }: Ready,
  options: NodePngOptions
): Promise<PngImage> {
  const { renderAsync } = await loadResvg();
  const image = await renderAsync(prepared.svg, {
    fitTo: { mode: 'zoom', value: prepared.scale },
    font: {
      fontFiles: [
        ...bundledFontFiles(),
        ...(leansRuns(prepared.svg) ? obliqueFontFiles() : []),
        ...files,
      ],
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
export interface DiagramPngOk extends Omit<RenderOk, 'svg' | 'warnings'> {
  /** The PNG's bytes, on their own `ArrayBuffer`, so a `Response` or a
   *  `Blob` takes them as they are. */
  png: Uint8Array<ArrayBuffer>;
  /** Its size in pixels; `RenderOk`'s width and height are in SVG
   *  units, as `svgWidth` and `svgHeight` here. */
  width: number;
  height: number;
  svgWidth: number;
  svgHeight: number;
  /** What `renderDiagram` said, then what the PNG says. */
  warnings: (RenderWarning | PngWarning)[];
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
    const ready = prepare(drawn.svg, options);
    const image = await draw(ready, options);
    const { svg: _svg, ...rest } = drawn;
    return {
      ...rest,
      warnings: [...drawn.warnings, ...ready.warnings],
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
