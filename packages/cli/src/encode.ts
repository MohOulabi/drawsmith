/* The one place a drawn SVG becomes the bytes of the file asked for. SVG
   is written as it is; PNG and PDF come from @drawsmith/export, an
   optional peer package, loaded only when one of them is asked for, and
   PDF also needs harfbuzzjs, another optional peer, to set its text. */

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

/** One page of a PDF of several: a drawn diagram with the page's id,
 *  which links between pages name, and its name, its bookmark. */
export interface DrawnPage extends Drawn {
  id: string;
  name?: string;
}

/** How to encode it. */
export interface EncodeOptions {
  format: 'svg' | 'png' | 'pdf';
  /** For PNG: pixels per unit of the SVG. */
  scale: number;
  /** For PDF: the paper. Absent: a page the diagram's own size. */
  paper?: 'fit' | 'a4' | 'letter' | 'a3' | undefined;
  /** For PNG and PDF: the colours to resolve an SVG that carries both light and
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

/** Something the PNG renderer or the PDF writer said about a drawing:
 *  `font-unreadable`, `glyph-missing`, or for PDF `font-variable`. */
export interface EncodeWarning {
  code: string;
  message: string;
  /** In a PDF of several pages, the id of the page it is about. */
  page?: string;
}

/** File contents, with what the renderer said while making them. */
export interface Encoded {
  bytes: string | Uint8Array;
  warnings: readonly EncodeWarning[];
}

/** Turns a drawn diagram into file contents, or for PDF, a list of
 *  pages into one PDF of a page each. */
export type Encoder = (
  drawn: Drawn | readonly DrawnPage[],
  options: EncodeOptions
) => Promise<Encoded>;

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
) => Promise<{ png: Uint8Array; warnings?: readonly EncodeWarning[] }>;

/** What `@drawsmith/export/pdf` must export for `--to pdf`: one SVG, or
 *  a list of pages. */
export type RenderPdf = (
  svg: string | readonly { svg: string; id?: string; name?: string }[],
  options: {
    colors: 'light' | 'dark';
    paper?: 'fit' | { size: 'a4' | 'letter' | 'a3' };
    fallbackFonts?: readonly (string | Uint8Array)[];
    fontSet?: FontSet;
  }
) => Promise<{ pdf: Uint8Array; warnings?: readonly EncodeWarning[] }>;

/** The entry the PNG renderer is loaded from, and its name there. */
export const PNG_ENTRY = '@drawsmith/export/node';
export const PNG_EXPORT_NAME = 'renderPng';

/** The entry the PDF writer is loaded from, and its name there. */
export const PDF_ENTRY = '@drawsmith/export/pdf';
export const PDF_EXPORT_NAME = 'renderPdf';

/** The one drawing a format other than PDF takes. */
function one(drawn: Drawn | readonly DrawnPage[]): Drawn {
  if ('svg' in drawn) return drawn;
  throw new Error('only a PDF holds several pages');
}

async function encodeSvg(
  drawn: Drawn | readonly DrawnPage[]
): Promise<Encoded> {
  return { bytes: one(drawn).svg, warnings: [] };
}

/**
 * The encoder for a format. For PNG it loads `@drawsmith/export/node` and
 * throws a UsageError (exit code 2) when the package is not installed,
 * before any file is drawn. `load` stands in for the import in tests.
 */
export async function loadEncoder(
  format: 'svg' | 'png' | 'pdf',
  load: () => Promise<unknown> = () =>
    format === 'pdf'
      ? import('@drawsmith/export/pdf')
      : import('@drawsmith/export/node'),
  loadShaper: () => Promise<unknown> = () => import(HARFBUZZ)
): Promise<Encoder> {
  if (format === 'svg') return encodeSvg;
  if (format === 'pdf') return loadPdf(load, loadShaper);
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
  return async (drawn, { scale, colors, fallbackFonts, fontSet }) => {
    const { png, warnings } = await run(one(drawn).svg, {
      scale,
      colors,
      ...(fallbackFonts?.length ? { fallbackFonts } : {}),
      ...(fontSet ? { fontSet } : {}),
    });
    return { bytes: png, warnings: warnings ?? [] };
  };
}

/* Named apart, so a bundler does not look for a package that may well
   not be installed. */
const HARFBUZZ: string = 'harfbuzzjs';

async function loadPdf(
  load: () => Promise<unknown>,
  loadShaper: () => Promise<unknown>
): Promise<Encoder> {
  let mod: Record<string, unknown>;
  try {
    mod = (await load()) as Record<string, unknown>;
  } catch {
    mod = {};
  }
  const toPdf = mod[PDF_EXPORT_NAME];
  if (typeof toPdf !== 'function')
    throw new UsageError(
      'PDF output needs @drawsmith/export, which is not installed here; install it beside @drawsmith/cli, or use --to svg.'
    );
  try {
    await loadShaper();
  } catch {
    throw new UsageError(
      'PDF output needs harfbuzzjs to set its text, which is not installed here; install it beside @drawsmith/cli (npm install harfbuzzjs), or use --to svg or png.'
    );
  }
  const run = toPdf as RenderPdf;
  return async (drawn, { colors, paper, fallbackFonts, fontSet }) => {
    const given =
      'svg' in drawn
        ? drawn.svg
        : drawn.map(p => ({
            svg: p.svg,
            id: p.id,
            ...(p.name !== undefined ? { name: p.name } : {}),
          }));
    const { pdf, warnings } = await run(given, {
      colors,
      ...(paper === undefined || paper === 'fit'
        ? {}
        : { paper: { size: paper } }),
      ...(fallbackFonts?.length ? { fallbackFonts } : {}),
      ...(fontSet ? { fontSet } : {}),
    });
    return { bytes: pdf, warnings: warnings ?? [] };
  };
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
          ? `${given} is a WOFF2 font, which cannot be drawn into a PNG or PDF; give its TrueType, OpenType or WOFF file.`
          : `${given} is not a TrueType, OpenType or WOFF font.`
      );
    out.push(tag === 'wOFF' ? bytes : path);
  }
  return out;
}
