import { SITE } from './site';

/* The site's own address in code on a page, filled in when the site is
   built, so a command that reaches this site (the registry under /r) shows
   the real address and follows `SITE.url` when it changes. */

/** What a page writes in code where the site's address goes. */
export const SITE_URL_TOKEN = '<site-url>';

interface Node {
  type: string;
  value?: string;
  children?: Node[];
}

/** Fills `<site-url>` in every code block and inline code of a page with
 *  the site's address. It runs before the install lines are split into a
 *  tab for each package manager, so each tab has the address. */
export function remarkSiteUrl() {
  const fill = (node: Node): void => {
    if (
      (node.type === 'code' || node.type === 'inlineCode') &&
      node.value?.includes(SITE_URL_TOKEN)
    )
      node.value = node.value.replaceAll(SITE_URL_TOKEN, SITE.url);
    for (const child of node.children ?? []) fill(child);
  };
  return (tree: Node) => fill(tree);
}
