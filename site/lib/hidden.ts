/** Pages that are built and kept out of sight for now: no sidebar entry,
 *  no link from another page, not in the sitemap or the lists for
 *  assistants, and marked for search engines to leave out. Take an
 *  address out of this list to show its page again. */
export const HIDDEN_PAGES: readonly string[] = [
  '/docs/roadmap',
  '/docs/learn/stability',
];

/** Whether a page's address is one kept out of sight. */
export function isHidden(url: string): boolean {
  return HIDDEN_PAGES.includes(url.split('#')[0] ?? url);
}
