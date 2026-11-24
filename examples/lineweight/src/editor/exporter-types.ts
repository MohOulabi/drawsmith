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
  ExportContext,
  Exporter,
  ExportGrade,
  ExportOption,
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
