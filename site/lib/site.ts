/** What the site says about itself, in one place. */
export const SITE: {
  name: string;
  /** Where the site is served: the one value to change, and every canonical address, the sitemap,
   *  robots.txt and the share cards are made from it. */
  url: string;
  description: string;
  repository: string;
  /** The branch the "edit this page" links open files on. */
  branch: string;
  /** The Google Analytics measurement id of the published site. */
  googleAnalytics: string;
} = {
  name: 'Drawsmith',
  url: 'https://drawsmith.dev',
  description:
    'A headless SVG diagram engine that a model can write and people can edit. It draws flowcharts, sequence, class, ER and state diagrams, mind maps and more, from Mermaid or its own document, in React, with no framework, and on a server.',
  repository: 'https://github.com/MohOulabi/drawsmith',
  branch: 'main',
  googleAnalytics: 'G-CCF7P4PGP8',
};

/** The address of a file of the repository, for links to the source. */
export function sourceUrl(path: string): string {
  return `${SITE.repository}/blob/${SITE.branch}/${path}`;
}
