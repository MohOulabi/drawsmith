import { flexsearchFromSource } from 'fumadocs-core/search/flexsearch';
import { source } from '~/lib/source';

/* The search index, written once as a file when the site is built and
   searched in the page, so search works on a static host. */
export const dynamic = 'force-static';
export const { staticGET: GET } = flexsearchFromSource(source);
