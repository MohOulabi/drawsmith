/*
 * What every PNG entry does before drawing: flatten the SVG for the
 * colours and background asked for, work out the size in pixels, and
 * refuse a picture too large to draw. Pure, so the server, worker and
 * browser entries share it.
 */
import type { FontSet } from '@drawsmith/core/font-set';
import { DEFAULT_THEME, type Theme } from '@drawsmith/core/theme';
import { flattenSvg } from '../flatten/flatten';
import { DEFAULT_FONT_FAMILY, type FlattenFonts } from '../flatten/fonts';
import {
  attr,
  parseXml,
  setAttr,
  writeXml,
  type XmlElement,
  type XmlNode,
} from '../flatten/xml';

/** The most pixels a PNG may have unless `maxPixels` says otherwise:
 *  40 million, about 6,300 by 6,300, 160 MB of pixels in memory. */
export const DEFAULT_MAX_PIXELS = 40_000_000;

/** The longest side a PNG may have, in pixels, whatever `maxPixels` is.
 *  Browsers refuse larger canvases. */
export const MAX_SIDE = 16_384;

/** How a PNG is drawn; every entry takes these. */
export interface PngOptions {
  /** Pixels per unit of the SVG: 1, 2 or 3 for the usual screens, or any
   *  number above 0. Absent: 1. */
  scale?: number;
  /**
   * The colours to draw with: `light` or `dark`. An SVG drawn with
   * `colors: 'system'` or `'page'` takes these colours; one drawn with
   * fixed colours keeps them. Absent: `light`.
   */
  colors?: 'light' | 'dark';
  /** The theme given to `renderSvg`, for an SVG drawn with
   *  `colors: 'page'`. Absent: the default theme. */
  theme?: Theme;
  /** The host page's own CSS variables, as `flattenSvg` takes them. */
  variables?: Readonly<Record<string, string>>;
  /**
   * True keeps the background the SVG paints, false leaves it out so the
   * PNG has an alpha channel, and a string is a CSS colour to paint
   * instead (it may name a theme variable, such as `var(--drawsmith-surface)`).
   * Absent: true.
   */
  background?: boolean | string;
  /** The family names to write, as `flattenSvg` takes them, for a host
   *  that registers its own font. The server and wasm renderers add the
   *  families of the fonts they are given to `available`. Absent: `Inter
   *  Arabic`, then `Noto Emoji`. */
  families?: FlattenFonts;
  /** The most pixels the PNG may have; a larger picture is refused with
   *  a `RangeError` before anything is drawn. Absent: 40 million. */
  maxPixels?: number;
  /** The host's own fonts, the set the SVG was drawn with: text in its
   *  families keeps them, the theme's stacks for its keys name them first
   *  (as `renderDiagram` does with it), and each entry draws with its
   *  faces: paths, `file:` URLs or bytes on a server, URLs or files in a
   *  page, and only bytes in wasm, which reads no files, so a host there
   *  gives a set whose faces' `file` are the bytes (a shipped set such as
   *  `MONO_FONT_SET` with each file read and put in its place). */
  fontSet?: FontSet;
}

/** `options` with what a font set says: its families among those a face
 *  is available for, its `sans` key as the family the diagram's own text
 *  is written in, and its keys in the theme's stacks. The theme mapping is
 *  `fontSetTheme`'s from `@drawsmith/core/theme`, written out so a PNG
 *  entry does not load the measurer. */
export function withFontSet<T extends PngOptions>(options: T): T {
  const set = options.fontSet;
  if (!set) return options;
  const families = options.families ?? {};
  const keys = Object.entries(set.keys) as [keyof Theme['fonts'], string][];
  let theme = options.theme;
  if (keys.length) {
    const base = theme ?? DEFAULT_THEME;
    const fonts = { ...base.fonts };
    for (const [k, family] of keys) {
      const quoted = family.includes("'")
        ? `"${family.replace(/"/g, '')}"`
        : `'${family}'`;
      // a theme the set was applied to already is kept as it is
      if (!base.fonts[k].startsWith(quoted))
        fonts[k] = `${quoted}, ${base.fonts[k]}`;
    }
    theme = { ...base, fonts };
  }
  return {
    ...options,
    ...(theme ? { theme } : {}),
    families: {
      ...families,
      ...(set.keys.sans && families.sans === undefined
        ? { sans: set.keys.sans }
        : {}),
      available: [
        ...(families.available ?? []),
        ...set.families.map(f => f.name),
      ],
    },
  };
}

/** A PNG as bytes, with its size in pixels. */
export interface PngImage {
  /** On its own `ArrayBuffer`, so a `Response` or a `Blob` takes it as
   *  it is. */
  png: Uint8Array<ArrayBuffer>;
  width: number;
  height: number;
}

/** An SVG ready for a renderer. */
export interface Prepared {
  /** The flat SVG. */
  svg: string;
  /** Its size in SVG units, as its width and height say. */
  svgWidth: number;
  svgHeight: number;
  /** The PNG's size in pixels. */
  width: number;
  height: number;
  scale: number;
  /** A colour to paint beneath the picture, for an SVG that was flat
   *  already and asked for a background colour. */
  fill?: string;
  /** The family resvg falls back to. */
  defaultFamily: string;
}

/** Whether `svg` is flat already: no stylesheet, no classes and no
 *  variables left for a renderer to resolve. */
export function isFlat(svg: string): boolean {
  return !/<style[\s>]|\sclass="|var\(/.test(svg);
}

export function rootOf(nodes: XmlNode[]): XmlElement {
  const root = nodes.find(
    (n): n is XmlElement => n.kind === 'element' && n.name === 'svg'
  );
  if (!root) throw new Error('renderPng: no <svg> root element');
  return root;
}

/** The size the root gives, from its width and height, else its
 *  viewBox. */
export function sizeOf(root: XmlElement): { w: number; h: number } {
  const w = Number.parseFloat(attr(root, 'width') ?? '');
  const h = Number.parseFloat(attr(root, 'height') ?? '');
  if (w > 0 && h > 0) return { w, h };
  const vb = (attr(root, 'viewBox') ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  const vw = vb[2] ?? 0;
  const vh = vb[3] ?? 0;
  if (vw > 0 && vh > 0) return { w: vw, h: vh };
  throw new Error('renderPng: the <svg> gives no width and height');
}

/** Reads a scale, or throws a `RangeError`. */
export function scaleOf(scale: number | undefined): number {
  const s = scale ?? 1;
  if (!(Number.isFinite(s) && s > 0))
    throw new RangeError(`renderPng: scale must be a number above 0, not ${s}`);
  return s;
}

/**
 * `svg` flat for drawing with `options`, and the colour to paint beneath
 * it. An SVG from `renderSvg` or `renderDiagram` is flattened for the
 * colour mode and background asked for. One that is flat already is
 * drawn as it is: `colors`, `theme` and `variables` change nothing, false
 * leaves out the background group the flattener keeps, and a colour is
 * given as `fill`, to paint beneath it. Throws when the SVG cannot be
 * read.
 */
export function flatFor(
  svg: string,
  options: Omit<PngOptions, 'scale' | 'maxPixels' | 'fontSet'>
): { svg: string; fill?: string } {
  const background = options.background ?? true;
  if (isFlat(svg)) {
    if (background === true) return { svg };
    const nodes = parseXml(svg);
    const root = rootOf(nodes);
    root.children = root.children.filter(
      c =>
        !(
          c.kind === 'element' &&
          c.name === 'g' &&
          attr(c, 'data-drawsmith-kind') === 'background'
        )
    );
    return {
      svg: writeXml(nodes),
      ...(typeof background === 'string' ? { fill: background } : {}),
    };
  }
  return {
    svg: flattenSvg(svg, {
      colors: options.colors ?? 'light',
      background,
      ...(options.theme ? { theme: options.theme } : {}),
      ...(options.variables ? { variables: options.variables } : {}),
      ...(options.families ? { families: options.families } : {}),
    }),
  };
}

/**
 * The flat SVG and the PNG's size for `svg` drawn with `options`. An SVG
 * from `renderSvg` or `renderDiagram` is flattened for the colour mode and
 * background asked for. One that is flat already is drawn as it is:
 * `colors`, `theme` and `variables` change nothing, false leaves out
 * the background group the flattener keeps, and a colour is painted
 * beneath it. Throws when the SVG cannot be read, and a `RangeError` when
 * the PNG would be larger than allowed.
 */
export function preparePng(svg: string, options: PngOptions = {}): Prepared {
  const scale = scaleOf(options.scale);
  const { svg: flat, fill } = flatFor(svg, options);
  const { w, h } = sizeOf(rootOf(parseXml(flat)));
  const width = Math.ceil(w * scale);
  const height = Math.ceil(h * scale);
  const max = options.maxPixels ?? DEFAULT_MAX_PIXELS;
  if (width > MAX_SIDE || height > MAX_SIDE || width * height > max)
    throw new RangeError(
      `renderPng: the picture would be ${width} by ${height} pixels, over the limit of ` +
        (width > MAX_SIDE || height > MAX_SIDE
          ? `${MAX_SIDE} pixels a side`
          : `${max.toLocaleString('en')} pixels (maxPixels)`) +
        '; draw it at a smaller scale'
    );
  return {
    svg: flat,
    svgWidth: w,
    svgHeight: h,
    width,
    height,
    scale,
    ...(fill !== undefined ? { fill } : {}),
    defaultFamily: options.families?.sans ?? DEFAULT_FONT_FAMILY,
  };
}

/** `svg` with its root's width and height set to the PNG's size, its
 *  viewBox kept (or added from the old size), so a renderer that draws an
 *  SVG at its own size draws it at the PNG's. */
export function sizedSvg(prepared: Prepared): string {
  const nodes = parseXml(prepared.svg);
  const root = rootOf(nodes);
  if (attr(root, 'viewBox') === undefined)
    setAttr(root, 'viewBox', `0 0 ${prepared.svgWidth} ${prepared.svgHeight}`);
  setAttr(root, 'width', String(prepared.width));
  setAttr(root, 'height', String(prepared.height));
  return writeXml(nodes);
}
