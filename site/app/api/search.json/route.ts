import { flexsearchFromSource } from 'fumadocs-core/search/flexsearch';
import { placeOf } from '~/lib/nav';
import { referenceModel } from '~/lib/reference/data';
import { KIND_WORDS } from '~/lib/reference/model';
import { source } from '~/lib/source';

/* The search index, written once as a file when the site is built and
   searched in the page, so search works on a static host. Its name ends
   in .json so a host serves it as JSON, compressed. Words are indexed by
   their starts, which is what a reader types: every part of every word
   would make the file several times larger. */
export const dynamic = 'force-static';
/* A reference page is drawn from the code, not from its MDX, so its
   entries are added to the index here: one passage per entry, its name,
   its kind and its one sentence, so the reference does not swamp the
   guides with a passage per table cell. */
export const { staticGET: GET } = flexsearchFromSource(source, {
  document: { tokenize: 'forward' },
  buildIndex: async page => {
    // Where the page sits, as the sidebar names it: its area and group.
    const place = placeOf(page.url);
    const index = {
      title: page.data.title,
      ...(place
        ? {
            breadcrumbs: [
              place.area.title,
              ...(place.section ? [place.section] : []),
            ],
          }
        : {}),
      description: page.data.description,
      url: page.url,
      id: page.url,
      structuredData: page.data.structuredData,
    };
    const made = referenceModel()
      .packages.flatMap(p => p.pages)
      .find(p => p.address === page.url);
    if (!made) return index;
    const contents = made.groups.flatMap(group =>
      group.items
        .filter(item => !item.passedOn)
        .map(item => ({
          heading: item.name,
          content:
            `${item.name}, ${KIND_WORDS[item.kind]}. ${item.sentence}`.trim(),
        }))
    );
    return {
      ...index,
      structuredData: {
        ...index.structuredData,
        contents: [...index.structuredData.contents, ...contents],
      },
    };
  },
});
