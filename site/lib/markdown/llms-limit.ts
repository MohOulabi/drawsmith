/** The most bytes one file of whole pages may hold (`/llms/<name>.txt`),
 *  which the site's check holds each to: small enough to attach to a chat
 *  or keep beside a project whole. A group larger than this is split
 *  between pages into numbered files. Before the files were split by
 *  group, every page but the reference's was one file of 1.58 MB and the
 *  reference another of 5.17 MB. Kept in a file of its own so the check
 *  reads it without the site's page source. */
export const LLMS_PART_MAX_BYTES = 150_000;

/** The most bytes one page may take in such a file. A longer page stops
 *  at a heading and names what is left in its own Markdown: the stability
 *  page's lists and the reference's longest pages. */
export const LLMS_PAGE_MAX_BYTES = 40_000;
