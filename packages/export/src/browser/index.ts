/*
 * `@drawsmith/export/browser`: PNG in a page, drawn by the browser itself.
 * The flat SVG, with the faces it uses embedded as data, is drawn into a
 * canvas through an image, so the engine that draws the diagram on screen
 * draws the PNG too. No dependency beyond core.
 */

import type {
  DiagramDoc,
  Geometry,
  Id,
  ShapeDefinition,
} from '@drawsmith/core';
import type { FontSet } from '@drawsmith/core/font-set';
import { renderSvg, type Scene, type Theme } from '@drawsmith/core/svg';
import { parseXml, writeXml, type XmlElement } from '../flatten/xml';
import {
  DEFAULT_MAX_PIXELS,
  MAX_SIDE,
  type PngOptions,
  preparePng,
  sizedSvg,
  withFontSet,
} from '../png/prepare';
import {
  embeddedFaces,
  type FontFaceSource,
  pageFaces,
  usedFaces,
} from './fonts';
import { PROBE_SIDE, untilTextDrawn, withoutText } from './settle';

export {
  DEFAULT_MAX_PIXELS,
  MAX_SIDE,
  type PngOptions,
} from '../png/prepare';
export type { FontFaceSource } from './fonts';

/** Options for the browser's `renderPng`. */
export interface BrowserPngOptions extends PngOptions {
  /**
   * The faces to embed: `page` (the default) takes those the page's own
   * stylesheets declare with `@font-face` for the families the SVG names,
   * such as `@drawsmith/core/fonts.css`; a list gives them outright; false
   * embeds none, and the browser then draws with the fonts installed on
   * the reader's machine. Only the weights and styles the SVG draws in
   * are embedded.
   */
  fonts?: 'page' | readonly FontFaceSource[] | false;
}

/** The faces of a font set to embed: each file's bytes where the set
 *  gives them, else its URL, with the file's `unicode-range`. Paths are a
 *  server's and are passed over. */
function setFaces(set: FontSet | undefined): FontFaceSource[] {
  const out: FontFaceSource[] = [];
  for (const family of set?.families ?? [])
    for (const face of family.faces)
      face.tables.forEach((_, i) => {
        const file = face.files?.[i];
        const src = file instanceof Uint8Array ? file : face.urls?.[i];
        if (src === undefined) return;
        const range = face.unicodeRange?.[i];
        out.push({
          family: family.name,
          weight: face.weight,
          style: face.italic ? 'italic' : 'normal',
          src,
          always: true,
          ...(range ? { unicodeRange: range } : {}),
        });
      });
  return out;
}

/** The flat SVG with its faces inside it, sized to the PNG. */
async function drawableSvg(
  svg: string,
  options: BrowserPngOptions
): Promise<{ svg: string; width: number; height: number; fill?: string }> {
  const fonts = options.fonts ?? 'page';
  // A family the page or the list gives a face for keeps it, as one the
  // server is given a file for does.
  const given = fonts === false ? [] : fonts === 'page' ? pageFaces() : fonts;
  const named = [...new Set(given.map(f => f.family))];
  const withSet = withFontSet(options);
  const families = withSet.families ?? {};
  const prepared = preparePng(
    svg,
    named.length
      ? {
          ...withSet,
          families: {
            ...families,
            available: [...(families.available ?? []), ...named],
          },
        }
      : withSet
  );
  let out = sizedSvg(prepared);
  if (fonts !== false || options.fontSet) {
    const used = usedFaces(out);
    const css = await embeddedFaces(
      [
        ...setFaces(options.fontSet),
        ...(fonts === false ? [] : fonts === 'page' ? pageFaces(used) : fonts),
      ],
      used
    );
    if (css) {
      const nodes = parseXml(out);
      const root = nodes.find(
        (n): n is XmlElement => n.kind === 'element' && n.name === 'svg'
      ) as XmlElement;
      root.children.unshift({
        kind: 'element',
        name: 'style',
        attrs: [],
        children: [{ kind: 'text', text: css }],
      });
      out = writeXml(nodes);
    }
  }
  return {
    svg: out,
    width: prepared.width,
    height: prepared.height,
    ...(prepared.fill !== undefined ? { fill: prepared.fill } : {}),
  };
}

/**
 * The SVG that `renderPng` draws, for a look at what is embedded: the
 * flat SVG at the PNG's size with a `<style>` of `@font-face` rules
 * holding the faces as data.
 */
export async function svgForPng(
  svg: string,
  options: BrowserPngOptions = {}
): Promise<string> {
  return (await drawableSvg(svg, options)).svg;
}

/**
 * Draws an SVG from `renderSvg` or `renderDiagram` as a PNG in the page:
 * flattened for `colors` and `background`, with the faces it uses embedded,
 * drawn into a canvas at `scale` and given back as a PNG `Blob`. Needs a
 * page (`document`); in a worker use `@drawsmith/export/wasm`.
 */
export async function renderPng(
  svg: string,
  options: BrowserPngOptions = {}
): Promise<Blob> {
  if (typeof document === 'undefined')
    throw new Error(
      '@drawsmith/export/browser draws in a page; in a worker use @drawsmith/export/wasm'
    );
  const drawable = await drawableSvg(svg, options);
  const urls: string[] = [];
  const decoded = async (text: string): Promise<HTMLImageElement> => {
    const url = URL.createObjectURL(
      new Blob([text], { type: 'image/svg+xml' })
    );
    urls.push(url);
    const image = new Image(drawable.width, drawable.height);
    image.decoding = 'sync';
    image.src = url;
    await image.decode();
    return image;
  };
  try {
    const image = await decoded(drawable.svg);
    const bare = withoutText(drawable.svg);
    if (bare) {
      // Safari draws an SVG image's text only once its embedded faces
      // have loaded, which is after decode() (see settle.ts).
      const k = Math.min(
        1,
        PROBE_SIDE / Math.max(drawable.width, drawable.height)
      );
      const probe = document.createElement('canvas');
      probe.width = Math.max(1, Math.round(drawable.width * k));
      probe.height = Math.max(1, Math.round(drawable.height * k));
      const g = probe.getContext('2d', { willReadFrequently: true });
      if (g) {
        const pixels = (from: HTMLImageElement) => {
          g.clearRect(0, 0, probe.width, probe.height);
          g.drawImage(from, 0, 0, probe.width, probe.height);
          return g.getImageData(0, 0, probe.width, probe.height).data;
        };
        const blank = pixels(await decoded(bare));
        await untilTextDrawn(
          () => pixels(image),
          blank,
          () => new Promise(done => setTimeout(done, 16))
        );
      }
    }
    const canvas = document.createElement('canvas');
    canvas.width = drawable.width;
    canvas.height = drawable.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('renderPng: no 2D canvas in this page');
    if (drawable.fill !== undefined) {
      context.fillStyle = drawable.fill;
      context.fillRect(0, 0, drawable.width, drawable.height);
    }
    context.drawImage(image, 0, 0, drawable.width, drawable.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        b => (b ? resolve(b) : reject(new Error('renderPng: no PNG made'))),
        'image/png'
      )
    );
  } finally {
    for (const url of urls) URL.revokeObjectURL(url);
  }
}

/** What an exporter reads from an export: the context an editor's export
 *  dialog gives its exporters, restated from the registry's
 *  `ExportContext` (a test holds the two equal), so the dialog can be given
 *  the exporter without this package knowing React. */
export interface ExportContext {
  readonly doc: DiagramDoc;
  readonly session: {
    getScene(): Scene | null;
    getGeometry(): Geometry | null;
    /** The theme the canvas draws with, when it was given one. */
    readonly theme?: Theme | undefined;
    /** The font set the canvas measures and draws with, if any. */
    readonly fontSet?: FontSet | undefined;
    readonly store: {
      getState(): { readonly selection: readonly Id[] };
    };
  } | null;
  /** The picture to draw, as the dialog chose it: the whole diagram or
   *  the selection with its margin, with the canvas's live states drawn
   *  in or not; null when there is nothing to draw. */
  readonly scene: Scene | null;
  /** The colours to draw in. */
  readonly colorMode: 'light' | 'dark';
  /** True keeps the diagram's ground, false leaves it out. */
  readonly background: boolean;
  /** Pixels per diagram unit. */
  readonly scale: number;
  /** The host's own shapes, as the editor draws with them; absent when
   *  there are none. A picture draws them as the scene does already. */
  readonly shapes?: readonly ShapeDefinition[] | undefined;
  /** The values of the inputs an exporter declares itself, by id. The PNG
   *  exporter declares none and reads none. */
  readonly inputs: Readonly<Record<string, string | number | boolean>>;
}

/** The choices of an export dialog a picture exporter takes:
 *  `background`, `colors`, `scale` and `marks` (the canvas's live states),
 *  as the registry's `ExportOption`. */
export type ExportOption = 'background' | 'colors' | 'scale' | 'marks';

/** How much of a diagram a format keeps, as the registry's `ExportGrade`
 *  says: `whole` (everything, as a picture keeps all that is drawn),
 *  `nearest` (the nearest a fixed vocabulary has, with what it loses
 *  listed) or `own` (a format of the host's own). */
export type ExportGrade = 'whole' | 'nearest' | 'own';

/** A PNG exporter, as an editor's export dialog takes it among its
 *  exporters (the registry's `Exporter`, through `exporters`). */
export interface PngExporter {
  readonly id: string;
  readonly label: string;
  readonly extension: string;
  readonly type: string;
  /** A picture keeps everything drawn: `whole`. */
  readonly grade: ExportGrade;
  /** Every choice the dialog offers a picture. */
  readonly options: readonly ExportOption[];
  /** The most pixels the PNG may have, which the dialog warns of. */
  readonly maxPixels: number;
  /** The longest side the PNG may have, in pixels. */
  readonly maxSide: number;
  create(context: ExportContext): Promise<Blob>;
}

/** Options for `pngExporter`: what `renderPng` takes apart from what the
 *  dialog chooses (scale, colours, background), with the words it
 *  shows. */
export interface PngExporterOptions
  extends Omit<BrowserPngOptions, 'scale' | 'colors' | 'background'> {
  /** Unique among the dialog's exporters. Absent: `png`. */
  id?: string;
  /** What the dialog shows. Absent: `PNG picture`. */
  label?: string;
  /** What the exporter says when there is nothing to draw. */
  emptyMessage?: string;
}

/**
 * A PNG exporter for an editor's export dialog, which a host passes in, as
 * to the registry's editor:
 *
 *   <Editor exporters={d => [...d, pngExporter()]} />
 *
 * It draws the scene the dialog gives it (the whole diagram or the
 * selection, with or without the live states) at the scale, in the
 * colours and with or without the ground the dialog's choices say, so
 * the dialog's preview is the file itself.
 */
export function pngExporter(options: PngExporterOptions = {}): PngExporter {
  const { id, label, emptyMessage, ...png } = options;
  return {
    id: id ?? 'png',
    label: label ?? 'PNG picture',
    extension: 'png',
    type: 'image/png',
    grade: 'whole',
    options: ['background', 'colors', 'scale', 'marks'],
    maxPixels: png.maxPixels ?? DEFAULT_MAX_PIXELS,
    maxSide: MAX_SIDE,
    async create(context: ExportContext): Promise<Blob> {
      const scene = context.scene;
      if (!scene || scene.items.length <= 1)
        throw new Error(emptyMessage ?? 'There is nothing to draw.');
      const colorMode = context.colorMode;
      const theme = png.theme ?? context.session?.theme;
      const fontSet = png.fontSet ?? context.session?.fontSet;
      return renderPng(
        renderSvg(scene, { colors: colorMode, ...(theme ? { theme } : {}) }),
        {
          ...png,
          colors: colorMode,
          scale: context.scale,
          background: context.background,
          ...(theme ? { theme } : {}),
          ...(fontSet ? { fontSet } : {}),
        }
      );
    },
  };
}
