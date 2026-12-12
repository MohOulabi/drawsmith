/*
 * The PDF exporter an editor's export dialog takes, beside the PNG one:
 * the dialog's picture as a one-page PDF, or every page of a file of
 * pages as a PDF of a page each, with the paper as an input of its own
 * (the diagram's size, or A4, Letter or A3).
 */
import { renderSvg } from '@drawsmith/core/svg';
import type {
  ExportChoiceInput,
  ExportContext,
  ExportGrade,
  ExportOption,
  ExportPages,
} from '../exporter';
import { type PdfOptions, renderDiagramPdf, renderPdf } from './index';
import { PAPER_SIZES, type PdfPaper } from './page';

/** The words of the exporter's paper input. */
export interface PdfPaperWords {
  /** The row's name. */
  paper: string;
  fit: string;
  a4: string;
  letter: string;
  a3: string;
}

/** The paper input's words in English, the default. */
export const PDF_PAPER_WORDS: PdfPaperWords = {
  paper: 'Paper',
  fit: 'Diagram size',
  a4: 'A4',
  letter: 'Letter',
  a3: 'A3',
};

/** The paper input's words in Arabic. */
export const PDF_PAPER_WORDS_AR: PdfPaperWords = {
  paper: 'الورق',
  fit: 'بحجم المخطط',
  a4: 'A4',
  letter: 'Letter',
  a3: 'A3',
};

/** What an exporter makes, as the registry's `ExportResult`: the file,
 *  and the notes the dialog lists under it. */
export interface PdfExportResult {
  readonly content: Blob;
  readonly warnings: readonly string[];
}

/** A PDF exporter, as an editor's export dialog takes it among its
 *  exporters (the registry's `Exporter`, through `exporters`). */
export interface PdfExporter {
  readonly id: string;
  readonly label: string;
  readonly extension: string;
  readonly type: string;
  /** A picture keeps everything drawn: `whole`. */
  readonly grade: ExportGrade;
  /** The picture's choices it takes: the ground, the colours and the
   *  live states. A PDF is drawn in vectors, so it takes no scale. */
  readonly options: readonly ExportOption[];
  /** Its paper, as one input of its own, by the id `paper`. */
  readonly inputs: readonly ExportChoiceInput[];
  /** It writes `every` page of a file of pages the dialog gives it as
   *  `file`, a page of the PDF each. */
  readonly pages: ExportPages;
  create(context: ExportContext): Promise<PdfExportResult>;
}

/** Options for `pdfExporter`: what `renderPdf` takes apart from what the
 *  dialog chooses (the colours, the ground and the paper), with the words
 *  it shows. */
export interface PdfExporterOptions
  extends Omit<PdfOptions, 'colors' | 'background' | 'paper'> {
  /** Unique among the dialog's exporters. Absent: `pdf`. */
  id?: string;
  /** What the dialog shows. Absent: `PDF document`. */
  label?: string;
  /** The words of the paper input. Absent: `PDF_PAPER_WORDS`, in English;
   *  `PDF_PAPER_WORDS_AR` has them in Arabic. */
  paperWords?: PdfPaperWords;
  /** The paper the input starts at. Absent: `fit`. */
  initialPaper?: Extract<PdfPaper, string>;
  /** The space kept clear at each edge of a paper page, in points.
   *  Absent: 36, half an inch. */
  margin?: number;
  /** What the exporter says when there is nothing to draw. */
  emptyMessage?: string;
}

/** The papers the exporter's paper input offers: the page's own size, then
 *  each sheet. */
const PAPERS: readonly Extract<PdfPaper, string>[] = [
  'fit',
  ...(Object.keys(PAPER_SIZES) as (keyof typeof PAPER_SIZES)[]),
];

/**
 * A PDF exporter for an editor's export dialog, which a host passes in,
 * as to the registry's editor:
 *
 *   <Editor exporters={d => [...d, pngExporter(), pdfExporter()]} />
 *
 * It draws the scene the dialog gives it (the whole diagram or the
 * selection, with or without the live states) in the colours and with or
 * without the ground the dialog's choices say, on the paper its own input
 * names. What the PDF could not set (a character no font has) is listed
 * under the file. Given a file of more than one page (`file`, which a
 * dialog gives an exporter whose `pages` is `every` when the whole
 * diagram is exported), it writes every page, each drawn from its
 * document without the canvas's live states. `renderPdf` loads `harfbuzzjs` for the text, so the
 * page needs it installed, and the bundled fonts where `fontFolder` says.
 */
export function pdfExporter(options: PdfExporterOptions = {}): PdfExporter {
  const { id, label, paperWords, initialPaper, margin, emptyMessage, ...pdf } =
    options;
  const words = paperWords ?? PDF_PAPER_WORDS;
  return {
    id: id ?? 'pdf',
    label: label ?? 'PDF document',
    extension: 'pdf',
    type: 'application/pdf',
    grade: 'whole',
    options: ['background', 'colors', 'marks'],
    pages: 'every',
    inputs: [
      {
        type: 'choice',
        id: 'paper',
        label: words.paper,
        choices: PAPERS.map(value => ({ value, label: words[value] })),
        initial: initialPaper ?? 'fit',
      },
    ],
    async create(context: ExportContext): Promise<PdfExportResult> {
      const chosen = PAPERS.find(p => p === context.inputs.paper) ?? 'fit';
      const paper: PdfPaper =
        chosen === 'fit'
          ? 'fit'
          : { size: chosen, ...(margin !== undefined ? { margin } : {}) };
      const colorMode = context.colorMode;
      const theme = pdf.theme ?? context.session?.theme;
      const fontSet = pdf.fontSet ?? context.session?.fontSet;
      if (context.file && context.file.pages.length > 1) {
        const drawn = await renderDiagramPdf(context.file, {
          ...pdf,
          colors: colorMode,
          background: context.background,
          paper,
          ...(theme ? { theme } : {}),
          ...(fontSet ? { fontSet } : {}),
          ...(context.shapes ? { shapes: context.shapes } : {}),
        });
        if (drawn.status !== 'ok')
          throw new Error(
            drawn.status === 'error'
              ? drawn.message
              : (emptyMessage ?? 'There is nothing to draw.')
          );
        return {
          content: new Blob([drawn.pdf], { type: 'application/pdf' }),
          warnings: drawn.warnings.map(w => w.message),
        };
      }
      const scene = context.scene;
      if (!scene || scene.items.length <= 1)
        throw new Error(emptyMessage ?? 'There is nothing to draw.');
      const file = await renderPdf(
        renderSvg(scene, { colors: colorMode, ...(theme ? { theme } : {}) }),
        {
          ...pdf,
          colors: colorMode,
          background: context.background,
          paper,
          ...(theme ? { theme } : {}),
          ...(fontSet ? { fontSet } : {}),
        }
      );
      return {
        content: new Blob([file.pdf], {
          type: 'application/pdf',
        }),
        warnings: file.warnings.map(w => w.message),
      };
    },
  };
}
