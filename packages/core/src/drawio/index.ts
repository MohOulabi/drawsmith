/**
 * `@drawsmith/core/drawio`: a draw.io (diagrams.net) file in, a Drawsmith
 * document out. An entry of its own, loaded only where a page opens such a
 * file: it reads the XML with a small reader of its own (no DOM, no
 * dependency) and inflates a compressed page with the platform's
 * `DecompressionStream`, which is why it answers with a promise.
 */
import { inflatePage } from './inflate';

export type { DrawioFileImported, DrawioFileResult } from './file';
export { fromDrawioFile } from './file';

import { type DrawioOptions, type DrawioResult, startDrawio } from './start';

export type {
  DrawioEmpty,
  DrawioFont,
  DrawioImported,
  DrawioOptions,
  DrawioPage,
  DrawioResult,
  DrawioUnsupported,
} from './start';
export type { DrawioWarning, DrawioWarningCode } from './warnings';
export { DRAWIO_WARNING_CODES } from './warnings';

/**
 * Reads a draw.io (diagrams.net) file, compressed or not, into a Drawsmith
 * document: every box, line, label, group and position of one page, in the
 * nearest form the document holds, with a warning for each thing it could
 * not carry. It never throws and never rejects, whatever the text.
 *
 * - The text may be a whole `.drawio` file (`<mxfile>`), one page
 *   (`<diagram>` or `<mxGraphModel>`), or draw.io's clipboard text.
 * - Ids are the cells' own; a cell with none, or one whose id another cell
 *   already has, is given another, with a warning.
 * - A compressed page is inflated with the platform's `DecompressionStream`
 *   (browsers, Node and Bun all have it); that is why it is asynchronous.
 * - A link to another page is left out with a warning, since one page
 *   cannot hold it: `fromDrawioFile` reads every page and keeps it.
 */
export async function fromDrawio(
  text: string,
  options: DrawioOptions = {}
): Promise<DrawioResult> {
  const started = startDrawio(text, options);
  if ('done' in started) return started.done;
  const inflated = await inflatePage(started.compressed);
  return inflated.ok
    ? started.finish(inflated.text)
    : started.finish(null, inflated.why);
}
