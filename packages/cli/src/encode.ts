/* The one place a drawn SVG becomes the bytes of the file asked for. SVG
   is written as it is; PNG comes from @drawsmith/export, an optional peer
   package, loaded only when PNG is asked for. */

import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { FontSet } from '@drawsmith/core/font-set';
import { UsageError } from './args';

/** What `encode` is given: a drawn diagram. */
export interface Drawn {
  /** The standalone SVG string from renderDiagram. */
  svg: string;
  /** Its natural size in pixels. */
  width: number;
  height: number;
}

/** How to encode it. */
export interface EncodeOptions {
  format: 'svg' | 'png';
  /** For PNG: pixels per unit of the SVG. */
  scale: number;
  /** For PNG: the colours to resolve an SVG that carries both light and
   *  dark, as `--colors system` writes it. An SVG drawn light or dark keeps
   *  its own. */
  colors: 'light' | 'dark';
  /** For PNG: fonts to draw with after the bundled ones, as `readFonts`
   *  gives them. */
  fallbackFonts?: readonly (string | Uint8Array)[];
  /** For PNG: the font set the SVG was drawn with, whose files it draws
   *  with. */
  fontSet?: FontSet | undefined;
}

/** Turns a drawn diagram into file contents. */
export type Encoder = (
  drawn: Drawn,
  options: EncodeOptions
) => Promise<string | Uint8Array>;

/** What `@drawsmith/export/node` must export for `--to png`: a
 *  function from an SVG string (as renderDiagram writes it) to a PNG. */
export type RenderPng = (
  svg: string,
  options: {
    scale: number;
    colors: 'light' | 'dark';
    fallbackFonts?: readonly (string | Uint8Array)[];
    fontSet?: FontSet;
  }
) => Promise<{ png: Uint8Array }>;

/** The entry the PNG renderer is loaded from, and its name there. */
export const PNG_ENTRY = '@drawsmith/export/node';
export const PNG_EXPORT_NAME = 'renderPng';

async function encodeSvg(drawn: Drawn): Promise<string> {
  return drawn.svg;
}

/**
 * The encoder for a format. For PNG it loads `@drawsmith/export/node` and
 * throws a UsageError (exit code 2) when the package is not installed,
 * before any file is drawn. `load` stands in for the import in tests.
 */
export async function loadEncoder(
  format: 'svg' | 'png',
  load: () => Promise<unknown> = () => import('@drawsmith/export/node')
): Promise<Encoder> {
  if (format === 'svg') return encodeSvg;
  let mod: Record<string, unknown>;
  try {
    mod = (await load()) as Record<string, unknown>;
  } catch {
    mod = {};
  }
  const toPng = mod[PNG_EXPORT_NAME];
  if (typeof toPng !== 'function')
    throw new UsageError(
      'PNG output needs @drawsmith/export, which is not installed here; install it beside @drawsmith/cli, or use --to svg.'
    );
  const run = toPng as RenderPng;
  return async (drawn, { scale, colors, fallbackFonts, fontSet }) =>
    (
      await run(drawn.svg, {
        scale,
        colors,
        ...(fallbackFonts?.length ? { fallbackFonts } : {}),
        ...(fontSet ? { fontSet } : {}),
      })
    ).png;
}

/** The first four bytes of each kind of font file the PNG renderer reads:
 *  TrueType, OpenType, a collection of either, and WOFF 1.0. */
const FONT_TAGS = ['\0\x01\0\0', 'true', 'OTTO', 'ttcf', 'wOFF'];

/**
 * The font files given with `--fallback-font`, read against `cwd` and checked to be
 * fonts before anything is drawn: a path for TrueType and OpenType, which
 * the renderer reads itself, and the bytes of a WOFF. A file that cannot
 * be read or is not such a font is a UsageError naming it.
 */
export async function readFonts(
  paths: readonly string[],
  cwd: string
): Promise<(string | Uint8Array)[]> {
  const out: (string | Uint8Array)[] = [];
  for (const given of paths) {
    const path = resolve(cwd, given);
    let bytes: Uint8Array;
    try {
      bytes = await readFile(path);
    } catch {
      throw new UsageError(`Cannot read the font ${given}.`);
    }
    const tag = String.fromCharCode(...bytes.subarray(0, 4));
    if (!FONT_TAGS.includes(tag))
      throw new UsageError(
        tag === 'wOF2'
          ? `${given} is a WOFF2 font, which cannot be drawn into a PNG; give its TrueType, OpenType or WOFF file.`
          : `${given} is not a TrueType, OpenType or WOFF font.`
      );
    out.push(tag === 'wOFF' ? bytes : path);
  }
  return out;
}
