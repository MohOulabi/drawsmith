/**
 * Links between pages: `#page=<id>`, which a node's `link` may hold as it
 * holds any reference with no scheme, so a document needs nothing new to
 * point at another page of its file.
 */
import { PAGE_ID_RE } from './limits';

/** The link to a page of the same file: `#page=<id>`. */
export function pageLink(id: string): string {
  return `#page=${id}`;
}

const PAGE_LINK_RE = /^#page=([A-Za-z0-9._:-]{1,64})(?:&|$)/;

/**
 * The id of the page a link names, or undefined for any other link. It
 * reads `#page=<id>`, and `#page=<id>&...` with more after it, such as an
 * element on that page. Whether the file has such a page is the caller's
 * to check.
 */
export function readPageLink(href: string): string | undefined {
  const id = PAGE_LINK_RE.exec(href)?.[1];
  return id !== undefined && PAGE_ID_RE.test(id) ? id : undefined;
}
