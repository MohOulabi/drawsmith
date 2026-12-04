/*
 * HarfBuzz, from `harfbuzzjs`, an optional peer dependency loaded on the
 * first PDF that sets text. It shapes each run of one face, one script
 * and one direction: joining forms, ligatures, marks and kerning. The
 * parts of the module called are written out here, so nothing else in
 * the package knows its types.
 */
import type { Sfnt } from '../font/sfnt';

interface HbHandle {
  readonly ptr: number;
}

interface HbBuffer extends HbHandle {
  add(codePoint: number, cluster: number): void;
  setDirection(direction: number): void;
  setScript(script: string): void;
  setClusterLevel(level: number): void;
  guessSegmentProperties(): void;
  getGlyphInfos(): { codepoint: number; cluster: number }[];
  getGlyphPositions(): {
    xAdvance: number;
    yAdvance: number;
    xOffset: number;
    yOffset: number;
  }[];
}

/** The parts of the `harfbuzzjs` module the writer calls. */
export interface HarfBuzz {
  Blob: new (data: Uint8Array) => HbHandle;
  Face: new (blob: HbHandle, index?: number) => HbHandle;
  Font: new (face: HbHandle) => HbHandle;
  Buffer: new () => HbBuffer;
  Feature: { fromString(text: string): HbHandle | undefined };
  Direction: { LTR: number; RTL: number };
  shape(font: HbHandle, buffer: HbBuffer, features?: HbHandle[]): void;
}

/** Thrown when `harfbuzzjs` is not installed. */
export class MissingHarfBuzz extends Error {
  override readonly name: string = 'MissingHarfBuzz';
}

/** The message for a missing `harfbuzzjs`, with the line that installs
 *  it. */
export const MISSING_HARFBUZZ: string =
  'renderPdf needs harfbuzzjs to set text, which it loads only for PDF: install it beside @drawsmith/export (npm install harfbuzzjs)';

let loaded: Promise<HarfBuzz> | undefined;

/** The first cause of an error, through any that wrap it. */
function rootOf(error: unknown): unknown {
  let at = error;
  for (let i = 0; i < 8 && at instanceof Error && at.cause !== undefined; i++)
    at = at.cause;
  return at;
}

/** Whether an import failed because the package is not there, rather than
 *  because it failed as it started. */
function notFound(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return (
    code === 'ERR_MODULE_NOT_FOUND' ||
    code === 'MODULE_NOT_FOUND' ||
    /cannot find (package|module)|failed to resolve module/i.test(
      error instanceof Error ? error.message : String(error)
    )
  );
}

/** The `harfbuzzjs` module, loaded once. Throws `MissingHarfBuzz` when it
 *  is not installed, and an error with the cause when it is installed but
 *  cannot start. */
export function loadHarfBuzz(): Promise<HarfBuzz> {
  // named as it is, so a page's bundler finds it and its wasm file
  loaded ??= import('harfbuzzjs').then(
    m => m as unknown as HarfBuzz,
    error => {
      loaded = undefined;
      const root = rootOf(error);
      if (notFound(root)) throw new MissingHarfBuzz(MISSING_HARFBUZZ);
      throw new Error(
        `renderPdf could not start harfbuzzjs, which sets its text: ${(root instanceof Error ? root.message : String(root)).replace(/\.+$/, '')}. A server bundle that moves its wasm file stops it: in Next.js, list '@drawsmith/export' in serverExternalPackages`,
        { cause: error }
      );
    }
  );
  return loaded;
}

/** One glyph as shaped, in font units, in the order it is drawn (left to
 *  right, whatever the run's direction). */
export interface ShapedGlyph {
  glyph: number;
  /** The index in the line's text of the first character of the glyph's
   *  cluster. */
  cluster: number;
  advance: number;
  dx: number;
  dy: number;
}

/** Shapes runs of one face. */
export interface Shaper {
  shape(
    codePoints: readonly { cp: number; at: number }[],
    rtl: boolean,
    script: string,
    features: readonly string[]
  ): ShapedGlyph[];
}

const shapers = new WeakMap<Sfnt, Shaper>();

/** A shaper over one face, made once. */
export function shaperOf(hb: HarfBuzz, face: Sfnt): Shaper {
  let s = shapers.get(face);
  if (s) return s;
  const font = new hb.Font(new hb.Face(new hb.Blob(face.file), face.index));
  const features = new Map<string, HbHandle>();
  const feature = (text: string): HbHandle | undefined => {
    let f = features.get(text);
    if (!f) {
      f = hb.Feature.fromString(text);
      if (f) features.set(text, f);
    }
    return f;
  };
  s = {
    shape(codePoints, rtl, script, wanted) {
      const buffer = new hb.Buffer();
      for (const { cp, at } of codePoints) buffer.add(cp, at);
      buffer.setDirection(rtl ? hb.Direction.RTL : hb.Direction.LTR);
      if (script) buffer.setScript(script);
      // marks keep the cluster of their base: MONOTONE_CHARACTERS
      buffer.setClusterLevel(1);
      buffer.guessSegmentProperties();
      hb.shape(
        font,
        buffer,
        wanted.map(feature).filter((f): f is HbHandle => f !== undefined)
      );
      const infos = buffer.getGlyphInfos();
      const positions = buffer.getGlyphPositions();
      return infos.map((info, i) => {
        const p = positions[i] as (typeof positions)[number];
        return {
          glyph: info.codepoint,
          cluster: info.cluster,
          advance: p.xAdvance,
          dx: p.xOffset,
          dy: p.yOffset,
        };
      });
    },
  };
  shapers.set(face, s);
  return s;
}
