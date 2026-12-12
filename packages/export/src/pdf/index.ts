/*
 * `@drawsmith/export/pdf`: a diagram as a one-page PDF, or a file of pages
 * as a PDF of a page each, in pages, workers, Node and Bun alike. The flat SVG is drawn as vector paths, and its text
 * is set in embedded, cut-down fonts and shaped by HarfBuzz
 * (`harfbuzzjs`, an optional peer loaded on the first PDF with text), so
 * it can be searched and copied and Arabic reads right. The same input
 * gives the same bytes in every engine.
 */

import type { DiagramFile } from '@drawsmith/core/file';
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
import type { PngOptions } from '../png/prepare';
import { withFontSet } from '../png/prepare';
import type { LinkTarget } from './document';
import type { PdfPaper } from './page';
import { flatRoot, writePdfPages } from './render';
import { fontSources } from './sources';
import { FaceBook } from './text/faces';
import { setPages } from './text/index';
import { loadHarfBuzz } from './text/shape';

export type {
  ExportChoiceInput,
  ExportChoiceOption,
  ExportContext,
  ExportGrade,
  ExportOption,
  ExportPages,
} from '../exporter';
export {
  PDF_PAPER_WORDS,
  PDF_PAPER_WORDS_AR,
  type PdfExporter,
  type PdfExporterOptions,
  type PdfExportResult,
  type PdfPaperWords,
  pdfExporter,
} from './exporter';
export { PAPER_SIZES, type PaperSize, type PdfPaper } from './page';
export { MissingHarfBuzz } from './text/shape';

/** Something said about a PDF on its way out. */
export interface PdfWarning {
  from: 'pdf';
  /** `glyph-missing`: a character no font given has, drawn as an empty
   *  box. `font-variable`: a variable font, drawn at its default
   *  instance. `font-unreadable`: a font file that could not be read and
   *  was passed over. `page-link-missing`: a link to a page the PDF does
   *  not have, left out. Stable across versions. */
  code:
    | 'glyph-missing'
    | 'font-variable'
    | 'font-unreadable'
    | 'page-link-missing';
  /** Always `warning`: text is drawn otherwise than written, or a link
   *  is left out. */
  severity: 'warning';
  /** A sentence for people and models. Not stable. */
  message: string;
  /** The id of the page it is about, in a PDF of several pages:
   *  `glyph-missing` is said for each page it happens on, and
   *  `page-link-missing` for the page the link is on. Absent for what is
   *  said of the whole file, and for a page given no id. */
  page?: string;
}

/** One page of a PDF of several pages. */
export interface PdfPage {
  /** What `renderSvg` or `renderDiagram` wrote for the page, flattened
   *  as `renderPdf` flattens a single SVG. */
  svg: string;
  /** The page's id. A link `#page=<id>` on any page jumps to the page
   *  with that id, and a link to an id no page has is left out with the
   *  warning `page-link-missing`. Absent: no link reaches the page. */
  id?: string;
  /** The page's bookmark in the PDF's outline. Absent: `Page <n>`, its
   *  place counted from 1. */
  name?: string;
}

/** The size of one page of a PDF, in points. */
export interface PdfPageSize {
  width: number;
  height: number;
  /** The page's id, when it was given one. */
  id?: string;
}

/** How a PDF is made. */
export interface PdfOptions extends Omit<PngOptions, 'scale' | 'maxPixels'> {
  /**
   * The paper: `fit` gives a page the diagram's own size, one SVG unit to
   * three quarters of a point, as CSS has a pixel; a sheet (`a4`, `letter` or
   * `a3`, or `{ size, orientation, margin }`) centres the diagram
   * inside the margin, scaled down when it does not fit and never up.
   * Absent: `fit`.
   */
  paper?: PdfPaper;
  /**
   * More fonts, as file paths (on a server) or the bytes of TrueType,
   * OpenType or WOFF 1.0 files. Text whose font names one of their
   * families first is set in it, and a character the bundled fonts lack
   * (Chinese, Japanese and Korean text) is taken from the first of them
   * that has it. Absent: none.
   */
  fallbackFonts?: readonly (string | Uint8Array)[];
  /**
   * Where the bundled font files are (the files of this package's
   * `dist/fonts`): a URL, or a path on a server. Absent: the folder
   * beside this entry, read from the file system on a server and fetched
   * in a page.
   */
  fontFolder?: string | URL;
  /** The document's title. Absent: the SVG's own `<title>`, the first
   *  page's in a PDF of several pages. */
  title?: string;
  /** The language of the text, as a tag such as `en` or `ar`. Absent:
   *  `ar` when the text's first letter is Arabic, `he` when it is Hebrew,
   *  and otherwise none, since Latin and most other scripts do not say
   *  which language they are written in. In a PDF of several pages, the
   *  first page's text says it. */
  lang?: string;
  /** The date written as the file's creation and change date. Absent:
   *  none, so the same diagram gives the same bytes. */
  date?: Date;
}

/** A PDF as bytes, with its page's size in points. */
export interface PdfFile {
  /** On its own `ArrayBuffer`, so a `Response` or a `Blob` takes it as
   *  it is. */
  pdf: Uint8Array<ArrayBuffer>;
  /** The page's size, the first page's in a PDF of several pages. */
  width: number;
  height: number;
  warnings: PdfWarning[];
}

/** A PDF of several pages, with each page's size. */
export interface PdfPagesFile extends PdfFile {
  /** Each page's size and id, in page order. */
  pages: PdfPageSize[];
}

/** Where `#page=<id>` links go in a PDF of pages with these ids: to the
 *  page with that id, else nowhere, with a warning once for each page
 *  and id. Other links open their address. */
async function pageTargets(
  ids: readonly (string | undefined)[],
  warnings: PdfWarning[]
): Promise<LinkTarget> {
  const { readPageLink } = await import('@drawsmith/core/file');
  const said = new Set<string>();
  return (href, page) => {
    const id = readPageLink(href);
    if (id === undefined) return undefined;
    const to = ids.indexOf(id);
    if (to >= 0) return to;
    const on = ids[page];
    const key = JSON.stringify([page, id]);
    if (!said.has(key)) {
      said.add(key);
      warnings.push({
        from: 'pdf',
        code: 'page-link-missing',
        severity: 'warning',
        message: `A link to the page ${JSON.stringify(id)} was left out: the PDF has no page with that id.`,
        ...(on !== undefined ? { page: on } : {}),
      });
    }
    return null;
  };
}

async function render(
  pages: readonly PdfPage[],
  options: PdfOptions,
  several: boolean
): Promise<PdfPagesFile> {
  if (pages.length === 0)
    throw new RangeError('renderPdf: there are no pages to write');
  const withSet = withFontSet(options);
  const { sources, fallbacks } = await fontSources(options);
  const families = withSet.families ?? {};
  const available = [
    ...new Set(
      sources
        .map(s => s.family)
        .filter(f => !/^(Fustat|Inter Arabic|Noto Emoji)$/.test(f))
    ),
  ];
  const roots = pages.map(
    page =>
      flatRoot(page.svg, {
        ...withSet,
        families: {
          ...families,
          available: [...(families.available ?? []), ...available],
        },
      }).root
  );
  const book = new FaceBook(sources);
  const warnings: PdfWarning[] = [];
  const ids = pages.map(p => p.id);
  const file = await writePdfPages(
    roots,
    {
      paper: options.paper,
      title: options.title,
      lang: options.lang,
      date: options.date,
      ...(several
        ? {
            outline: pages.map((p, i) => p.name ?? `Page ${i + 1}`),
            target: await pageTargets(ids, warnings),
          }
        : {}),
    },
    async r => {
      const set = await setPages(r, book, fallbacks, loadHarfBuzz);
      const said: PdfWarning[] = [];
      set.pages.forEach((p, i) => {
        const id = ids[i];
        for (const n of p.notes)
          said.push({
            from: 'pdf',
            ...n,
            ...(several && id !== undefined ? { page: id } : {}),
          });
      });
      for (const n of set.notes) said.push({ from: 'pdf', ...n });
      warnings.push(...said);
      return set;
    }
  );
  const sizes = file.pages.map((size, i) => {
    const id = ids[i];
    return id !== undefined ? { ...size, id } : size;
  });
  const first = file.pages[0] as { width: number; height: number };
  return {
    pdf: file.pdf,
    width: first.width,
    height: first.height,
    warnings,
    pages: sizes,
  };
}

/**
 * Draws an SVG as a one-page PDF, or a list of pages as a PDF of a page
 * each. `svg` is what `renderSvg` or `renderDiagram` wrote, flattened here
 * for `colors` and `background`; an SVG flattened already is drawn as it
 * is.
 *
 * Each page of a list has its own size, or the paper chosen, and the
 * fonts are embedded once for the whole file. A link `#page=<id>` jumps
 * to the page with that id, and each page is a bookmark in the outline,
 * under its name.
 *
 * Throws when an SVG cannot be read, a `RangeError` for a margin that
 * leaves no room or an empty list, and `MissingHarfBuzz` when an SVG has
 * text and `harfbuzzjs` is not installed.
 */
export function renderPdf(svg: string, options?: PdfOptions): Promise<PdfFile>;
export function renderPdf(
  pages: readonly PdfPage[],
  options?: PdfOptions
): Promise<PdfPagesFile>;
export async function renderPdf(
  input: string | readonly PdfPage[],
  options: PdfOptions = {}
): Promise<PdfFile | PdfPagesFile> {
  if (typeof input === 'string') {
    const { pages: _pages, ...file } = await render(
      [{ svg: input }],
      options,
      false
    );
    return file;
  }
  return render(input, options, true);
}

/** Something said on the way from a diagram to a PDF: what
 *  `renderDiagram` said, with the page it is about in a file of pages, or
 *  what the PDF says. */
export type DiagramPdfWarning =
  | (RenderWarning & {
      /** The id of the page it is about, in a file of pages. */
      page?: string;
    })
  | PdfWarning;

/** A diagram drawn as a PDF. */
export interface DiagramPdfOk extends Omit<RenderOk, 'svg' | 'warnings'> {
  /** The PDF's bytes, on their own `ArrayBuffer`, so a `Response` or a
   *  `Blob` takes them as they are. */
  pdf: Uint8Array<ArrayBuffer>;
  /** Its page's size in points; `RenderOk`'s width and height are in SVG
   *  units, as `svgWidth` and `svgHeight` here. For a file of pages, the
   *  first page's, as `doc` and `description` are the first page's. */
  width: number;
  height: number;
  svgWidth: number;
  svgHeight: number;
  /** What `renderDiagram` said, then what the PDF says. */
  warnings: DiagramPdfWarning[];
  /** For a file of pages: each page's id and size in points, in page
   *  order. Absent for one diagram. */
  pages?: PdfPageSize[];
}

/** Mermaid of a type not drawn yet, as `renderDiagram` says it. */
export interface DiagramPdfUnsupported extends RenderUnsupported {
  /** In a file of pages, the id of the page that holds it. */
  page?: string;
}

/** Nothing to draw, as `renderDiagram` says it. */
export interface DiagramPdfEmpty extends RenderEmpty {
  /** In a file of pages, the id of the page with nothing to draw. */
  page?: string;
}

/** The input could not be drawn, or the PDF could not be written. */
export interface DiagramPdfError extends RenderError {
  /** In a file of pages, the id of the page that could not be drawn.
   *  Absent when the PDF itself could not be written. */
  page?: string;
}

/** What `renderDiagramPdf` gives: as `renderDiagram`, with the PDF in
 *  place of the SVG. For a file of pages, the first page that cannot be
 *  drawn gives its status, with its id as `page`. */
export type DiagramPdfResult =
  | DiagramPdfOk
  | DiagramPdfUnsupported
  | DiagramPdfEmpty
  | DiagramPdfError;

/** Options for `renderDiagramPdf`: those of `renderDiagram`, with
 *  `colors` narrowed to `light` or `dark` (absent: `light`), and those of
 *  `renderPdf`. */
export interface RenderDiagramPdfOptions
  extends Omit<RenderDiagramOptions, 'colors' | 'background' | 'title'>,
    PdfOptions {}

/** The file of pages an input holds, or undefined when it holds one
 *  diagram: a `DiagramFile`, or its JSON text unless `format` says the
 *  text is Mermaid. */
async function fileIn(
  input: RenderInput | DiagramFile,
  format: RenderDiagramOptions['format']
): Promise<unknown> {
  let value: unknown = input;
  if (typeof input === 'string') {
    if (format === 'mermaid' || !/^\s*\{/.test(input)) return undefined;
    try {
      value = JSON.parse(input);
    } catch {
      return undefined;
    }
  }
  const { isDiagramFile } = await import('@drawsmith/core/file');
  return isDiagramFile(value) ? value : undefined;
}

/**
 * Draws Mermaid text, a Drawsmith document or its JSON text as a PDF, in
 * one call: `renderDiagram`, then `renderPdf`. A file of pages
 * (`DiagramFile`, or its JSON text) gives a PDF of a page each, read with
 * `coerceFile`, each page drawn by `renderDiagram`, its links between
 * pages jumps inside the PDF and its page names the outline. Never
 * throws: bad input, a missing `harfbuzzjs` and a page that cannot be
 * laid out come back as a result with a status, as `renderDiagram`'s do.
 *
 *   const result = await renderDiagramPdf('flowchart LR\n  A --> B', { paper: { size: 'a4' } });
 *   if (result.status === 'ok') await writeFile('diagram.pdf', result.pdf);
 */
export async function renderDiagramPdf(
  input: RenderInput | DiagramFile,
  options: RenderDiagramPdfOptions = {}
): Promise<DiagramPdfResult> {
  const {
    colors,
    background: _background,
    families: _families,
    variables: _variables,
    fallbackFonts: _fallbackFonts,
    fontFolder: _fontFolder,
    paper: _paper,
    lang: _lang,
    date: _date,
    title,
    ...drawing
  } = options;
  const settings = {
    ...drawing,
    ...(title !== undefined ? { title } : {}),
    colors: colors ?? 'light',
  };
  const file = await fileIn(input, options.format);
  if (file !== undefined) return renderFilePdf(file, settings, options);
  const drawn = await renderDiagram(input as RenderInput, settings);
  if (drawn.status !== 'ok') return drawn;
  try {
    const made = await render([{ svg: drawn.svg }], options, false);
    const { svg: _svg, warnings, ...rest } = drawn;
    return {
      ...rest,
      pdf: made.pdf,
      width: made.width,
      height: made.height,
      svgWidth: drawn.width,
      svgHeight: drawn.height,
      warnings: [...warnings, ...made.warnings],
    };
  } catch (error) {
    return {
      status: 'error',
      message: error instanceof Error ? error.message : String(error),
      warnings: drawn.warnings,
    };
  }
}

/** A file of pages as a PDF of a page each. */
async function renderFilePdf(
  value: unknown,
  settings: RenderDiagramOptions,
  options: PdfOptions
): Promise<DiagramPdfResult> {
  const { coerceFile } = await import('@drawsmith/core/file');
  const { file, notes } = coerceFile(value);
  const warnings: DiagramPdfWarning[] = notes.map(n => ({
    from: 'document',
    code: n.code,
    severity: n.severity,
    message: n.message,
    ...(n.path !== '' ? { path: n.path } : {}),
    ...(n.page !== undefined ? { page: n.page } : {}),
  }));
  const drawn: RenderOk[] = [];
  for (const page of file.pages) {
    const one = await renderDiagram(page.doc, settings);
    for (const w of one.warnings) warnings.push({ ...w, page: page.id });
    if (one.status !== 'ok')
      return { ...one, warnings: warnings as RenderWarning[], page: page.id };
    drawn.push(one);
  }
  const first = drawn[0] as RenderOk;
  try {
    const made = await render(
      file.pages.map((page, i) => ({
        svg: (drawn[i] as RenderOk).svg,
        id: page.id,
        ...(page.name !== undefined ? { name: page.name } : {}),
      })),
      options,
      true
    );
    const { svg: _svg, warnings: _warnings, ...rest } = first;
    return {
      ...rest,
      deterministic: drawn.every(d => d.deterministic),
      pdf: made.pdf,
      width: made.width,
      height: made.height,
      svgWidth: first.width,
      svgHeight: first.height,
      warnings: [...warnings, ...made.warnings],
      pages: made.pages,
    };
  } catch (error) {
    return {
      status: 'error',
      message: error instanceof Error ? error.message : String(error),
      warnings: warnings as RenderWarning[],
    };
  }
}
