/**
 * `@drawsmith/core/drawio/write`: a document in, a draw.io file out. It is
 * its own entry so a page that only reads draw.io files never loads it; it
 * lays the document out through `@drawsmith/core/render`, which it loads
 * by name. It writes a file of pages as a draw.io file with a page for
 * each.
 */

export type { ToDrawioOptions, ToDrawioResult } from './to-drawio';
export { toDrawio } from './to-drawio';
export type {
  DrawioWriteWarning,
  DrawioWriteWarningCode,
} from './warnings';
export { DRAWIO_WRITE_WARNING_CODES } from './warnings';
