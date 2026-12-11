/**
 * A Drawsmith file: one or more pages, each a whole document. The pages
 * live in an envelope around the documents and never inside the document
 * format, so each page stays a document that compares byte for byte, is
 * pasted on its own and is drawn by everything that draws a document.
 */
import type { DiagramDoc, Meta } from '../model/types';

/**
 * A Drawsmith file: one or more pages, each a version 1 document, kept
 * whole so each page compares byte for byte and pastes on its own. Told
 * apart from a document by having `pages` and no `nodes`.
 */
export interface DiagramFile {
  /** A JSON Schema URL for editors with JSON support. Ignored by Drawsmith
   *  and never written by it. Absent: none. */
  $schema?: string;
  /** File format version. Always `1`. Required; `coerceFile` adds it to
   *  input that has none. */
  version: 1;
  /** The pages, in tab order: at least one and at most
   *  `FILE_LIMITS.pages`. Required. */
  pages: DiagramPage[];
  /** Host data: a JSON object Drawsmith never reads and always keeps.
   *  Absent: none. */
  meta?: Meta;
}

/** One page of a file: a whole document under an id and a name. */
export interface DiagramPage {
  /** 1 to 64 of `[A-Za-z0-9._:-]`, unique among the file's pages. A link
   *  names the page by it as `#page=<id>`. `coerceFile` and `addPage` give
   *  `page:<n>` to a page with none. Required. */
  id: string;
  /** The name shown on the page's tab, at most `FILE_LIMITS.pageName`
   *  characters. Absent: the interface names it by its place, as "Page
   *  2". */
  name?: string;
  /** The page's document. Required. */
  doc: DiagramDoc;
}
