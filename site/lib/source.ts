import { docs } from 'collections/server';
import { type InferPageType, loader } from 'fumadocs-core/source';

/** Every docs page, read from content/docs, served under /docs. */
export const source: ReturnType<typeof makeSource> = makeSource();

function makeSource() {
  return loader({
    baseUrl: '/docs',
    source: docs.toFumadocsSource(),
  });
}

/** One docs page as the loader gives it. */
export type DocsPage = InferPageType<typeof source>;
