/* The one place a drawn SVG becomes the bytes of the file asked for. SVG
   is written as it is; PNG comes from @drawsmith/export, an optional peer
   package, loaded only when PNG is asked for. */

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
   *  dark, as `--theme auto` writes it. An SVG drawn light or dark keeps
   *  its own. */
  mode: 'light' | 'dark';
}

/** Turns a drawn diagram into file contents. */
export type Encoder = (
  drawn: Drawn,
  options: EncodeOptions
) => Promise<string | Uint8Array>;

/** What `@drawsmith/export/node` must export for `--format png`: a
 *  function from an SVG string (as renderDiagram writes it) to a PNG. */
export type RenderPng = (
  svg: string,
  options: { scale: number; mode: 'light' | 'dark' }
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
      'PNG output needs @drawsmith/export, which is not installed here; install it beside @drawsmith/cli, or use --format svg.'
    );
  const run = toPng as RenderPng;
  return async (drawn, options) =>
    (await run(drawn.svg, { scale: options.scale, mode: options.mode })).png;
}
