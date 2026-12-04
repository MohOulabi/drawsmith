import type { TableOfContents } from 'fumadocs-core/toc';
import { CODE_LISTS } from './codes';
import { referenceModel } from './data';
import { refId } from './ids';
import { KEY_JOBS } from './keys';
import { FORMAT_SECTIONS } from './sections';

/** The headings a reference page's component makes, for its "on this
 *  page" rail. */
export function madeReferenceHeadings(url: string): TableOfContents {
  const h2 = (title: string, id: string) => ({
    title,
    url: `#${id}`,
    depth: 2,
  });
  switch (url) {
    case '/docs/reference/document-format':
      return [
        h2('The rules for the whole document', 'the-rules'),
        ...FORMAT_SECTIONS.map(s => h2(s.title, s.id)),
        h2('Values', 'values'),
      ];
    case '/docs/reference/keys':
      return KEY_JOBS.map(j => h2(j.title, refId('keys', j.id)));
    case '/docs/reference/theme-variables':
      return [
        h2('The colours', 'colours'),
        h2('The palette', 'palette'),
        h2('The fonts', 'fonts'),
      ];
    case '/docs/reference/warnings':
      return CODE_LISTS.map(l => h2(l.title, refId('codes', l.id)));
    default:
      return referenceHeadings(url);
  }
}

/** The headings of a page of the reference area: a hub's parts, a page's
 *  groups, and the command line's commands. */
function referenceHeadings(url: string): TableOfContents {
  if (!url.startsWith('/docs/reference/')) return [];
  const h2 = (title: string, id: string) => ({
    title,
    url: `#${id}`,
    depth: 2,
  });
  const model = referenceModel();
  const pkg = model.packages.find(p => p.address === url);
  if (pkg)
    return [
      h2('Install', 'install'),
      h2('Entry points', 'entry-points'),
      h2('Its reference pages', 'pages'),
      ...(pkg.usedIn.length ? [h2('The guides that use it', 'guides')] : []),
    ];
  const page = model.packages
    .flatMap(p => p.pages)
    .find(p => p.address === url);
  if (!page) return [];
  return [
    ...page.groups.filter(g => g.items.length).map(g => h2(g.title, g.id)),
    ...(page.extra === 'cli-commands'
      ? model.cli.map(c =>
          h2(c.name === 'drawsmith' ? 'Every command' : c.name, c.id)
        )
      : []),
    ...(page.extra === 'icon-list'
      ? [h2('Every icon, drawn', 'pictures')]
      : []),
  ];
}
