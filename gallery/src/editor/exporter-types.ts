/* The registry's exporter types and the ones `@drawsmith/export/browser`
   restates, held equal by the type check: the registry never imports the
   export package, so this page, which uses both, is where a drift between
   them fails to compile. Nothing imports this file. */

import type {
  ExportContext as BrowserExportContext,
  ExportGrade as BrowserExportGrade,
  ExportOption as BrowserExportOption,
  PngExporter,
} from '@drawsmith/export/browser';
import type {
  ExportContext as PdfExportContext,
  PdfExporter,
} from '@drawsmith/export/pdf';
import type {
  ExportContext,
  Exporter,
  ExportGrade,
  ExportOption,
  ExportPages,
} from '@/components/editor/export-dialog';

/** True when each type can stand for the other. */
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

/** The context a dialog gives is the one a PNG exporter reads, the values
 *  of an exporter's own inputs included. */
export const CONTEXTS_MATCH: Same<ExportContext, BrowserExportContext> = true;

/** The choices a dialog offers are the ones a PNG exporter names. */
export const OPTIONS_MATCH: Same<ExportOption, BrowserExportOption> = true;

/** The grades a dialog reads are the ones a PNG exporter names. */
export const GRADES_MATCH: Same<ExportGrade, BrowserExportGrade> = true;

/** What `pngExporter` makes is an exporter the dialog takes. */
export const PNG_IS_AN_EXPORTER: PngExporter extends Exporter ? true : false =
  true;

/** The PDF entry restates the same context. */
export const PDF_CONTEXTS_MATCH: Same<ExportContext, PdfExportContext> = true;

/** What `pdfExporter` makes is an exporter the dialog takes, its paper
 *  input one the dialog draws. */
export const PDF_IS_AN_EXPORTER: PdfExporter extends Exporter ? true : false =
  true;

/** An exporter that writes every page names it as the dialog reads it:
 *  the PDF exporter's `pages` is the dialog's `ExportPages`. */
export const PAGES_MATCH: PdfExporter extends { readonly pages: infer P }
  ? Same<P, ExportPages>
  : true = true;
