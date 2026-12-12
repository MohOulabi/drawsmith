/*
 * Flat SVGs to the bytes of a PDF, a page each: the pages laid out, the
 * text laid out (fonts loaded and lines shaped, which is the only part
 * that waits), then everything drawn and written. The entry gives the
 * fonts; this file reads no file and loads no module.
 */
import type { Theme } from '@drawsmith/core/theme';
import type { FlattenFonts } from '../flatten/fonts';
import { attr, parseXml, type XmlElement } from '../flatten/xml';
import { flatFor, rootOf, sizeOf } from '../png/prepare';
import {
  type FontWriter,
  type LinkTarget,
  svgTitle,
  type WrittenPage,
  writeDocument,
} from './document';
import { drawSvg, type TextLayouts } from './draw';
import { layoutPage, type PdfPaper } from './page';

/** What `writePdf` is told. */
export interface WritePdfSettings {
  colors?: 'light' | 'dark' | undefined;
  theme?: Theme | undefined;
  variables?: Readonly<Record<string, string>> | undefined;
  background?: boolean | string | undefined;
  families?: FlattenFonts | undefined;
  paper?: PdfPaper | undefined;
  title?: string | undefined;
  lang?: string | undefined;
  date?: Date | undefined;
}

/** Lays out the text of a flat SVG's root: the lines it can draw, with
 *  the fonts they use, and the language the text reads in. */
export type LayoutText = (root: XmlElement) => Promise<{
  layouts: TextLayouts;
  fonts: FontWriter;
  lang: string;
}>;

/** Lays out the text of several roots, a page each, with one set of
 *  fonts for them all. */
export type LayoutPages = (roots: readonly XmlElement[]) => Promise<{
  pages: { layouts: TextLayouts; lang: string }[];
  fonts: FontWriter;
}>;

/** What `writePdfPages` is told beyond `writePdf`: a bookmark a page,
 *  and where links go. */
export interface WritePagesSettings extends WritePdfSettings {
  outline?: readonly string[] | undefined;
  target?: LinkTarget | undefined;
}

/** The flat SVG and its root, with the colour a flat SVG asked to have
 *  painted beneath it drawn in as its first element. */
export function flatRoot(
  svg: string,
  settings: WritePdfSettings
): { flat: string; root: XmlElement } {
  const { svg: flat, fill } = flatFor(svg, {
    ...(settings.colors ? { colors: settings.colors } : {}),
    ...(settings.theme ? { theme: settings.theme } : {}),
    ...(settings.variables ? { variables: settings.variables } : {}),
    ...(settings.background !== undefined
      ? { background: settings.background }
      : {}),
    ...(settings.families ? { families: settings.families } : {}),
  });
  const root = rootOf(parseXml(flat));
  if (fill !== undefined) {
    const { w, h } = sizeOf(root);
    const vb = viewBoxOf(root, w, h);
    root.children.unshift({
      kind: 'element',
      name: 'rect',
      attrs: [
        { name: 'x', value: String(vb[0]) },
        { name: 'y', value: String(vb[1]) },
        { name: 'width', value: String(vb[2]) },
        { name: 'height', value: String(vb[3]) },
        { name: 'fill', value: fill },
      ],
      children: [],
    });
  }
  return { flat, root };
}

function viewBoxOf(
  root: XmlElement,
  w: number,
  h: number
): [number, number, number, number] {
  const vb = (attr(root, 'viewBox') ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  return vb.length === 4 &&
    vb.every(Number.isFinite) &&
    (vb[2] as number) > 0 &&
    (vb[3] as number) > 0
    ? (vb as [number, number, number, number])
    : [0, 0, w, h];
}

/** The PDF of a flat SVG's root, and the page's size in points. */
export async function writePdf(
  root: XmlElement,
  settings: WritePdfSettings,
  text: LayoutText | undefined
): Promise<{
  pdf: Uint8Array<ArrayBuffer>;
  width: number;
  height: number;
}> {
  const { pdf, pages } = await writePdfPages(
    [root],
    settings,
    text
      ? async ([r]) => {
          const laid = await text(r as XmlElement);
          return {
            pages: [{ layouts: laid.layouts, lang: laid.lang }],
            fonts: laid.fonts,
          };
        }
      : undefined
  );
  const size = pages[0] as { width: number; height: number };
  return { pdf, width: size.width, height: size.height };
}

/** The PDF of flat SVG roots, a page each, and each page's size in
 *  points. The title and the language are the settings', else the first
 *  page's own. */
export async function writePdfPages(
  roots: readonly XmlElement[],
  settings: WritePagesSettings,
  text: LayoutPages | undefined
): Promise<{
  pdf: Uint8Array<ArrayBuffer>;
  pages: { width: number; height: number }[];
}> {
  const layouts = roots.map(root => {
    const { w, h } = sizeOf(root);
    return layoutPage(settings.paper, viewBoxOf(root, w, h), w, h);
  });
  const laid = text
    ? await text(roots)
    : {
        pages: roots.map(() => ({ layouts: new Map(), lang: '' })),
        fonts: undefined,
      };
  const written: WrittenPage[] = roots.map((root, i) => {
    const layout = layouts[i] as (typeof layouts)[number];
    return {
      layout,
      drawn: drawSvg(
        root,
        layout.base,
        [layout.width, layout.height],
        (laid.pages[i] as (typeof laid.pages)[number]).layouts
      ),
    };
  });
  const pdf = await writeDocument(
    written,
    {
      title: settings.title ?? svgTitle(roots[0] as XmlElement),
      lang: settings.lang ?? laid.pages[0]?.lang ?? '',
      date: settings.date,
      outline: settings.outline,
    },
    laid.fonts,
    settings.target
  );
  return {
    pdf,
    pages: layouts.map(l => ({
      width: l.width * l.userUnit,
      height: l.height * l.userUnit,
    })),
  };
}
