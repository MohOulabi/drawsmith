import { SITE } from '~/lib/site';

/* What the site is, in the vocabulary search engines and answer engines
   read: the site itself, and the library it documents. */
const DATA = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'WebSite',
      '@id': `${SITE.url}/#website`,
      name: SITE.name,
      url: SITE.url,
      description: SITE.description,
      inLanguage: 'en',
    },
    {
      '@type': 'SoftwareSourceCode',
      '@id': `${SITE.url}/#library`,
      name: SITE.name,
      description: SITE.description,
      url: SITE.url,
      codeRepository: SITE.repository,
      programmingLanguage: 'TypeScript',
      runtimePlatform: 'Node.js, browsers',
      license: 'https://opensource.org/licenses/MIT',
      keywords:
        'diagrams, SVG, React, Mermaid, PlantUML, draw.io, flowchart, sequence diagram, diagram editor, headless',
    },
    {
      '@type': 'SoftwareApplication',
      '@id': `${SITE.url}/#software`,
      name: SITE.name,
      description: SITE.description,
      url: SITE.url,
      applicationCategory: 'DeveloperApplication',
      operatingSystem: 'Any',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      license: 'https://opensource.org/licenses/MIT',
      downloadUrl: 'https://www.npmjs.com/package/@drawsmith/core',
    },
  ],
};

/** The site's structured data, written once into every page. */
export function StructuredData() {
  return (
    <script
      type='application/ld+json'
      // biome-ignore lint/security/noDangerouslySetInnerHtml: fixed data of this file, with no reader's input
      dangerouslySetInnerHTML={{ __html: JSON.stringify(DATA) }}
    />
  );
}
