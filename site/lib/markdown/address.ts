import { SITE } from '../site';

/*
 * Where the Markdown of a docs page is served: at the page's own address
 * with `.md` added, written as a static file when the site is built. Links
 * in that Markdown are absolute, and a link to another docs page goes to
 * its Markdown, so a reader that fetched one page can follow the rest
 * without meeting HTML.
 */

/** The address of a docs page's Markdown, from the page's address. */
export function markdownUrl(page: string): string {
  return `${page.replace(/\/$/, '')}.md`;
}

/** Whether an address inside the site is a docs page, which has a
 *  Markdown version beside it. */
function isDocsPage(path: string): boolean {
  return (
    (path === '/docs' || path.startsWith('/docs/')) &&
    !/\.[a-z0-9]+$/i.test(path)
  );
}

/**
 * A link as the Markdown writes it: an address inside the site made
 * absolute, a docs page's address made its Markdown's, its `#anchor`
 * kept. An anchor alone stays as it is, and an address elsewhere too.
 */
export function markdownHref(href: string): string {
  if (!href.startsWith('/')) return href;
  const at = href.search(/[?#]/);
  const path = at < 0 ? href : href.slice(0, at);
  const rest = at < 0 ? '' : href.slice(at);
  const target = isDocsPage(path) ? markdownUrl(path) : path;
  return `${SITE.url}${target}${rest}`;
}
