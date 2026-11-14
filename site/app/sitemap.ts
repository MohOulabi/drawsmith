import type { MetadataRoute } from 'next';
import { GALLERY } from '~/gallery/entries';
import { SITE } from '~/lib/site';
import { source } from '~/lib/source';

// Written once, when the site is built.
export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: SITE.url, changeFrequency: 'weekly', priority: 1 },
    { url: `${SITE.url}/ar`, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${SITE.url}/editor`, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${SITE.url}/ar/editor`, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${SITE.url}/examples`, changeFrequency: 'weekly', priority: 0.8 },
    ...GALLERY.map(entry => ({
      url: `${SITE.url}/examples/${entry.name}`,
      changeFrequency: 'monthly' as const,
      priority: 0.6,
    })),
    ...source.getPages().map(page => ({
      url: `${SITE.url}${page.url}`,
      changeFrequency: 'weekly' as const,
      priority: page.url === '/docs' ? 0.9 : 0.7,
    })),
  ];
}
