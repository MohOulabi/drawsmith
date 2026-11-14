import type { MetadataRoute } from 'next';
import { SITE } from '~/lib/site';
import { source } from '~/lib/source';

// Written once, when the site is built.
export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: SITE.url, changeFrequency: 'weekly', priority: 1 },
    ...source.getPages().map(page => ({
      url: `${SITE.url}${page.url}`,
      changeFrequency: 'weekly' as const,
      priority: page.url === '/docs' ? 0.9 : 0.7,
    })),
  ];
}
