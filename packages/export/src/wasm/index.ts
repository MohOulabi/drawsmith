/*
 * `@drawsmith/export/wasm`: PNG where no native binary can run (edge
 * runtimes, workers, Deno), drawn by resvg compiled to WebAssembly
 * (`@resvg/resvg-wasm`, an optional peer dependency the host installs).
 * It reads no files: the host hands in the fonts as bytes, and the wasm
 * module or where to load it from.
 */

import { leansRuns } from '../fonts/files';
import { withFamiliesOf } from '../fonts/names';
import { obliqueFont } from '../fonts/oblique';
import { isWoff, isWoff2 } from '../fonts/woff';
import { readFontFile, type Sfnt } from '../pdf/font/sfnt';
import {
  missingGlyphs,
  namedFonts,
  type PngWarning,
  readGivenFont,
} from '../png/fonts';
import {
  type PngImage,
  type PngOptions,
  type Prepared,
  preparePng,
  withFontSet,
} from '../png/prepare';

export type { PngWarning } from '../png/fonts';
export {
  DEFAULT_MAX_PIXELS,
  MAX_SIDE,
  type PngImage,
  type PngOptions,
} from '../png/prepare';

/** What resvg's wasm module can be started from: the compiled module,
 *  its bytes, a response or a URL to fetch, or a promise of one. */
export type WasmSource =
  | WebAssembly.Module
  | ArrayBuffer
  | Uint8Array
  | Response
  | URL
  | string
  | Promise<WebAssembly.Module | ArrayBuffer | Uint8Array | Response>;

/** Options for the wasm `renderPng`. */
export interface WasmPngOptions extends PngOptions {
  /**
   * The font files, as bytes of TrueType or OpenType files, in the order
   * they are registered: the bundled ones first (`@drawsmith/export`'s
   * `dist/fonts`: the four `Fustat-*.ttf`, the four `InterArabicFallback-*.ttf`
   * and the `NotoEmoji-*.ttf`), then any of the host's own. Text is drawn
   * only with these. Bytes that are not such a font are left out with a
   * `font-unreadable` warning.
   */
  fonts: readonly Uint8Array[];
  /** resvg's wasm module, for the first drawing only (later ones reuse
   *  it); see `initPng`. */
  wasm?: WasmSource;
}

interface ResvgWasm {
  initWasm(input: unknown): Promise<void>;
  Resvg: new (
    svg: string,
    options: unknown
  ) => {
    render(): {
      asPng(): Uint8Array;
      width: number;
      height: number;
      free(): void;
    };
    free(): void;
  };
}

let started: Promise<ResvgWasm> | undefined;

/* Read only on runtimes that resolve packages to files, and kept from
   bundlers, which would otherwise try to bundle Node's file system for a
   worker. */
const FS_PROMISES: string = 'node:fs/promises';

/** Where the installed binding keeps its wasm file, for runtimes that
 *  resolve packages: Node, Bun and Deno. */
async function defaultWasm(): Promise<unknown> {
  let url: string | undefined;
  try {
    /* Left undefined in the CommonJS build, which has no import.meta;
       there the module must be given. */
    url =
      typeof import.meta.resolve === 'function'
        ? import.meta.resolve('@resvg/resvg-wasm/index_bg.wasm')
        : undefined;
  } catch {}
  if (!url)
    throw new Error(
      "@drawsmith/export/wasm: cannot find resvg's wasm file here; pass `wasm` (the module, its bytes or its URL) to renderPng or initPng"
    );
  if (url.startsWith('file:')) {
    const fs = (await import(FS_PROMISES)) as {
      readFile(path: URL): Promise<Uint8Array>;
    };
    return fs.readFile(new URL(url));
  }
  return fetch(url);
}

/**
 * Starts resvg's wasm module, once; later calls give the same promise
 * whatever they pass. `wasm` is the module or where to load it from;
 * absent, the file `@resvg/resvg-wasm` installed is read where the
 * runtime resolves packages (Node, Bun, Deno), and elsewhere it must be
 * given (a worker's bundler can import the `.wasm` file as a module).
 */
export function initPng(wasm?: WasmSource): Promise<void> {
  started ??= (async () => {
    let binding: ResvgWasm;
    try {
      binding = (await import('@resvg/resvg-wasm')) as unknown as ResvgWasm;
    } catch {
      throw new Error(
        '@drawsmith/export/wasm needs @resvg/resvg-wasm: install it beside @drawsmith/export'
      );
    }
    const input =
      wasm instanceof URL
        ? fetch(wasm)
        : typeof wasm === 'string'
          ? fetch(wasm)
          : (wasm ?? defaultWasm());
    await binding.initWasm(await input);
    return binding;
  })();
  const ready = started;
  ready.catch(() => {
    if (started === ready) started = undefined;
  });
  return ready.then(() => undefined);
}

function fontBytes(font: Uint8Array): Uint8Array {
  if (isWoff(font) || isWoff2(font))
    throw new Error(
      'renderPng: WOFF and WOFF2 fonts cannot be read here; pass the TrueType or OpenType file'
    );
  return font;
}

function draw(
  binding: ResvgWasm,
  prepared: Prepared,
  fonts: readonly Uint8Array[]
): PngImage {
  const resvg = new binding.Resvg(prepared.svg, {
    fitTo: { mode: 'zoom', value: prepared.scale },
    font: {
      fontBuffers: fonts.map(fontBytes),
      defaultFontFamily: prepared.defaultFamily,
    },
    ...(prepared.fill !== undefined ? { background: prepared.fill } : {}),
  });
  try {
    const image = resvg.render();
    try {
      return {
        png: image.asPng().slice(),
        width: image.width,
        height: image.height,
      };
    } finally {
      image.free();
    }
  } finally {
    resvg.free();
  }
}

/** Nothing a fonts list needs to unpack: WOFF is refused before. */
function noInflate(): Uint8Array {
  throw new Error('renderPng: WOFF fonts cannot be read here');
}

/**
 * Draws an SVG as a PNG, as `@drawsmith/export/node` does, with resvg's
 * wasm build and the fonts given. `warnings` says what could not be drawn
 * as asked: bytes in `fonts` or the font set that are not a font, left
 * out (`font-unreadable`), and characters no font given has
 * (`glyph-missing`).
 *
 * Throws when the SVG cannot be read, when no fonts are given, and a
 * `RangeError` for a bad scale or a picture over `maxPixels`.
 */
export async function renderPng(
  svg: string,
  options: WasmPngOptions
): Promise<PngImage & { warnings: PngWarning[] }> {
  if (!options?.fonts?.length)
    throw new Error(
      'renderPng: pass the font files as `fonts`; without them no text is drawn'
    );
  const warnings: PngWarning[] = [];
  const fonts: Uint8Array[] = [];
  const faces: Sfnt[] = [];
  for (const given of namedFonts(options.fonts, 'fonts', options.fontSet)) {
    if (typeof given.font === 'string')
      throw new Error(
        `renderPng: a font set's file is a path (${given.font}), which cannot be read here; give its bytes`
      );
    const bytes = fontBytes(given.font);
    const read = readGivenFont(bytes, given, noInflate);
    if ('code' in read) warnings.push(read);
    else {
      fonts.push(bytes);
      faces.push(...read.faces);
    }
  }
  const prepared = preparePng(svg, withFamiliesOf(withFontSet(options), fonts));
  const missing = missingGlyphs(prepared.svg, faces, 'fonts');
  if (missing) warnings.push(missing);
  await initPng(options.wasm);
  const drawn = leansRuns(prepared.svg)
    ? [...fonts, ...obliques(fonts)]
    : fonts;
  return {
    ...draw(await (started as Promise<ResvgWasm>), prepared, drawn),
    warnings,
  };
}

/** The oblique faces made from given fonts, by their bytes. */
const LEANT = new WeakMap<Uint8Array, Uint8Array | null>();

/** The oblique face of each upright TrueType font of the bundled family
 *  or of Inter Arabic among `fonts`, as the server's files are, for a
 *  flat SVG holding a run in italic. */
function obliques(fonts: readonly Uint8Array[]): Uint8Array[] {
  const out: Uint8Array[] = [];
  for (const bytes of fonts) {
    let leant = LEANT.get(bytes);
    if (leant === undefined) {
      leant = null;
      try {
        const face = readFontFile(bytes)[0];
        if (
          face &&
          !face.italic &&
          face.outlines === 'glyf' &&
          face.families.some(f => f === 'Fustat' || f === 'Inter Arabic')
        )
          leant = obliqueFont(bytes);
      } catch {
        leant = null;
      }
      LEANT.set(bytes, leant);
    }
    if (leant) out.push(leant);
  }
  return out;
}
