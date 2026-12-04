/*
 * `@drawsmith/export/pdf`: a diagram as a one-page PDF, in pages, workers,
 * Node and Bun alike. The flat SVG is drawn as vector paths, and its text
 * is set in embedded, cut-down fonts and shaped by HarfBuzz
 * (`harfbuzzjs`, an optional peer loaded on the first PDF with text), so
 * it can be searched and copied and Arabic reads right. The same input
 * gives the same bytes in every engine.
 */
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
import type { PdfPaper } from './page';
import { flatRoot, writePdf } from './render';
import { fontSources } from './sources';
import { FaceBook } from './text/faces';
import { setText } from './text/index';
import { loadHarfBuzz } from './text/shape';

export type {
  ExportChoiceInput,
  ExportContext,
  ExportGrade,
  ExportInputChoice,
  ExportOption,
} from '../exporter';
export {
  PDF_PAPER_WORDS,
  PDF_PAPER_WORDS_AR,
  type PdfExporter,
  type PdfExporterOptions,
  type PdfExportPaper,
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
   *  was passed over. Stable across versions. */
  code: 'glyph-missing' | 'font-variable' | 'font-unreadable';
  /** A sentence for people and models. Not stable. */
  message: string;
}

/** How a PDF is made. */
export interface PdfOptions extends Omit<PngOptions, 'scale' | 'maxPixels'> {
  /**
   * The paper: `fit` gives a page the diagram's own size, one SVG unit to
   * three quarters of a point, as CSS has a pixel; a paper page (`{ size:
   * 'a4' | 'letter' | 'a3', orientation, margin }`) centres the diagram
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
  /** The document's title. Absent: the SVG's own `<title>`. */
  title?: string;
  /** The language of the text, as a tag such as `en` or `ar`. Absent:
   *  `ar` when the text's first letter is Arabic, `he` when it is Hebrew,
   *  and otherwise none, since Latin and most other scripts do not say
   *  which language they are written in. */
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
  width: number;
  height: number;
  warnings: PdfWarning[];
}

async function render(svg: string, options: PdfOptions): Promise<PdfFile> {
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
  const { root } = flatRoot(svg, {
    ...withSet,
    families: {
      ...families,
      available: [...(families.available ?? []), ...available],
    },
  });
  const book = new FaceBook(sources);
  const warnings: PdfWarning[] = [];
  const file = await writePdf(
    root,
    {
      paper: options.paper,
      title: options.title,
      lang: options.lang,
      date: options.date,
    },
    async r => {
      const set = await setText(r, book, fallbacks, loadHarfBuzz);
      for (const n of set.notes) warnings.push({ from: 'pdf', ...n });
      return set;
    }
  );
  return { ...file, warnings };
}

/**
 * Draws an SVG as a one-page PDF. `svg` is what `renderSvg` or
 * `renderDiagram` wrote, flattened here for `colors` and `background`;
 * an SVG flattened already is drawn as it is.
 *
 * Throws when the SVG cannot be read, a `RangeError` for a margin that
 * leaves no room, and `MissingHarfBuzz` when the SVG has text and
 * `harfbuzzjs` is not installed.
 */
export async function renderPdf(
  svg: string,
  options: PdfOptions = {}
): Promise<PdfFile> {
  return render(svg, options);
}

/** A diagram drawn as a PDF. */
export interface DiagramPdfOk extends Omit<RenderOk, 'svg' | 'warnings'> {
  /** The PDF's bytes, on their own `ArrayBuffer`, so a `Response` or a
   *  `Blob` takes them as they are. */
  pdf: Uint8Array<ArrayBuffer>;
  /** Its page's size in points; `RenderOk`'s width and height are in SVG
   *  units, as `svgWidth` and `svgHeight` here. */
  width: number;
  height: number;
  svgWidth: number;
  svgHeight: number;
  /** What `renderDiagram` said, then what the PDF says. */
  warnings: (RenderWarning | PdfWarning)[];
}

/** What `renderDiagramPdf` gives: as `renderDiagram`, with the PDF in
 *  place of the SVG. */
export type DiagramPdfResult =
  | DiagramPdfOk
  | RenderUnsupported
  | RenderEmpty
  | RenderError;

/** Options for `renderDiagramPdf`: those of `renderDiagram`, with
 *  `colors` narrowed to `light` or `dark` (absent: `light`), and those of
 *  `renderPdf`. */
export interface RenderDiagramPdfOptions
  extends Omit<RenderDiagramOptions, 'colors' | 'background' | 'title'>,
    PdfOptions {}

/**
 * Draws Mermaid text, a Drawsmith document or its JSON text as a PDF, in
 * one call: `renderDiagram`, then `renderPdf`. Never throws: bad input, a
 * missing `harfbuzzjs` and a page that cannot be laid out come back as a
 * result with a status, as `renderDiagram`'s do.
 *
 *   const result = await renderDiagramPdf('flowchart LR\n  A --> B', { paper: { size: 'a4' } });
 *   if (result.status === 'ok') await writeFile('diagram.pdf', result.pdf);
 */
export async function renderDiagramPdf(
  input: RenderInput,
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
  const drawn = await renderDiagram(input, {
    ...drawing,
    ...(title !== undefined ? { title } : {}),
    colors: colors ?? 'light',
  });
  if (drawn.status !== 'ok') return drawn;
  try {
    const file = await render(drawn.svg, options);
    const { svg: _svg, warnings, ...rest } = drawn;
    return {
      ...rest,
      pdf: file.pdf,
      width: file.width,
      height: file.height,
      svgWidth: drawn.width,
      svgHeight: drawn.height,
      warnings: [...warnings, ...file.warnings],
    };
  } catch (error) {
    return {
      status: 'error',
      message: error instanceof Error ? error.message : String(error),
      warnings: drawn.warnings,
    };
  }
}
