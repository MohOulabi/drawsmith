/*
 * A flat SVG to the bytes of a one-page PDF: the page laid out, the text
 * laid out (fonts loaded and lines shaped, which is the only part that
 * waits), then everything drawn and written. The entry gives the fonts;
 * this file reads no file and loads no module.
 */
import type { Theme } from '@drawsmith/core/svg';
import type { FlattenFonts } from '../flatten/fonts';
import { attr, parseXml, type XmlElement } from '../flatten/xml';
import { flatFor, rootOf, sizeOf } from '../png/prepare';
import { type FontWriter, svgTitle, writeDocument } from './document';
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
  const { w, h } = sizeOf(root);
  const layout = layoutPage(settings.paper, viewBoxOf(root, w, h), w, h);
  const laid = text
    ? await text(root)
    : { layouts: new Map(), fonts: undefined, lang: '' };
  const drawn = drawSvg(
    root,
    layout.base,
    [layout.width, layout.height],
    laid.layouts
  );
  const pdf = await writeDocument(
    drawn,
    layout,
    {
      title: settings.title ?? svgTitle(root),
      lang: settings.lang ?? laid.lang,
      date: settings.date,
    },
    laid.fonts
  );
  return {
    pdf,
    width: layout.width * layout.userUnit,
    height: layout.height * layout.userUnit,
  };
}
