// Where the home page's links go and what it states as fact, in one place.

import { SITE, sourceUrl } from '~/lib/site';

/** Where the page's links go: the editor and the docs are pages of this
 *  site; the licence, the changes and the workflow example are read on
 *  GitHub. */
export const LINKS = {
  editor: '/editor',
  examples: '/examples',
  docs: '/docs',
  headless: '/docs/guides/own-editor',
  roadmap: '/docs/roadmap',
  compatibility: '/docs/learn/stability',
  mermaid: '/docs/reference/format-mermaid',
  plantuml: '/docs/reference/format-plantuml',
  drawio: '/docs/reference/format-drawio-read',
  source: SITE.repository,
  licence: sourceUrl('LICENSE'),
  changes: `${SITE.repository}/tree/${SITE.branch}/.changeset`,
  workflow: `${SITE.repository}/tree/${SITE.branch}/examples/workflow`,
} as const;

/**
 * Gzipped sizes, in kB, of the published packages as their size check
 * measures them: the viewer (`@drawsmith/react`, without the engine), the
 * engine's main entry (`@drawsmith/core`), the editing entry
 * (`@drawsmith/react/edit`, without the viewer and the engine) and
 * `renderDiagram`'s own code (`@drawsmith/core/render`, without the entries
 * it draws through).
 */
export const WEIGHT_KB = {
  viewer: 21.9,
  engine: 19.4,
  edit: 79.9,
  render: 1.5,
} as const;
