import type { TableOfContents } from 'fumadocs-core/toc';
import { CODE_LISTS } from './codes';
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
    case '/docs/packages/core/format':
      return [
        h2('The rules for the whole document', 'the-rules'),
        ...FORMAT_SECTIONS.map(s => h2(s.title, s.id)),
        h2('Values', 'values'),
      ];
    case '/docs/packages/react-edit/keys':
      return KEY_JOBS.map(j => h2(j.title, refId('keys', j.id)));
    case '/docs/packages/core/theme-variables':
      return [
        h2('The colours', 'colours'),
        h2('The palette', 'palette'),
        h2('The fonts', 'fonts'),
      ];
    case '/docs/packages/core/warnings':
      return CODE_LISTS.map(l => h2(l.title, refId('codes', l.id)));
    default:
      return [];
  }
}
