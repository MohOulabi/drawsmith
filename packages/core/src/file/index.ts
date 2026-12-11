/* The `@drawsmith/core/file` entry point: a file of several pages, each a
   whole document, as draw.io has tabs. The pages live in an envelope around
   the documents, never inside the document format, so nothing that reads,
   draws or edits a document changes. It is an entry of its own, reaching
   the main entry by its published name, so a page that shows one document
   never loads it. */
export type { CoerceFileResult, FileNote } from './coerce';
export { coerceFile, isDiagramFile } from './coerce';
export { FILE_LIMITS, PAGE_ID_RE } from './limits';
export { pageLink, readPageLink } from './links';
export type { NewPage } from './pages';
export {
  addPage,
  duplicatePage,
  movePage,
  newPageId,
  removePage,
  renamePage,
  setPageDoc,
} from './pages';
export type { DiagramFile, DiagramPage } from './types';
