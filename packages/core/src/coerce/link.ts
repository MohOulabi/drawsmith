/* The rule for a node's link, as reading a document applies it, for an
   editor to check what a person types before it is written. */

import { LIMITS } from '../model/constants';
import { LINK_RE } from '../schema/patterns';

/**
 * True when `text` is a link a document keeps as it is: `http:`, `https:`
 * or `mailto:` (lower case), or a reference with no scheme (`/docs`,
 * `#top`, `page.html`), with no spaces or control characters, and at most
 * `LIMITS.linkLength` characters. Any other text is dropped when a
 * document is read. It does not trim: trim typed text first.
 */
export function isUsableLink(text: string): boolean {
  return text.length <= LIMITS.linkLength && LINK_RE.test(text);
}
