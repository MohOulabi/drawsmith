import '@fontsource-variable/fustat';
import '@fontsource/cascadia-mono/400.css';
import '@fontsource/cascadia-mono/600.css';
import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import './global.css';
import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import type { ReactNode } from 'react';
import { Analytics } from '~/components/analytics';
import { Document } from '~/components/document';
import { Providers } from '~/components/providers';
import { StructuredData } from '~/components/structured-data';
import { SITE } from '~/lib/site';

/* The text face for Latin letters, the same file the stylesheet above
   loads, given to Next so the page asks for it with its first bytes and
   draws in a fallback sized to match until it arrives: a heading or a lead
   that wrapped in the fallback would otherwise move everything under it. */
const textFace = localFont({
  src: '../node_modules/@fontsource-variable/fustat/files/fustat-latin-wght-normal.woff2',
  weight: '200 800',
  variable: '--font-text-latin',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: SITE.name, template: `%s · ${SITE.name}` },
  description: SITE.description,
  applicationName: SITE.name,
  keywords: [
    'diagram library',
    'SVG diagrams',
    'React diagrams',
    'Mermaid',
    'PlantUML',
    'draw.io',
    'flowchart',
    'sequence diagram',
    'diagram editor',
    'diagrams for AI',
  ],
  authors: [{ name: 'Mohammed AlOulabi', url: SITE.repository }],
  creator: 'Mohammed AlOulabi',
  category: 'technology',
  alternates: { canonical: '/' },
  openGraph: {
    type: 'website',
    siteName: SITE.name,
    title: SITE.name,
    description: SITE.description,
    url: '/',
    locale: 'en',
    images: [{ url: '/og/home.png', width: 1200, height: 630 }],
  },
  twitter: { card: 'summary_large_image', images: ['/og/home.png'] },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fffefe' },
    { media: '(prefers-color-scheme: dark)', color: '#1d1817' },
  ],
};

/* The page's language and direction come from its address (`Document`):
   the home page has an Arabic twin under /ar, and the layout reads both
   sides from logical properties. */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <Document className={textFace.variable}>
      <StructuredData />
      <Providers>{children}</Providers>
      <Analytics />
    </Document>
  );
}
