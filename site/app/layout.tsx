import '@fontsource-variable/fustat';
import '@fontsource/cascadia-mono/400.css';
import '@fontsource/cascadia-mono/600.css';
import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import './global.css';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Providers } from '~/components/providers';
import { SITE } from '~/lib/site';

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: SITE.name, template: `%s · ${SITE.name}` },
  description: SITE.description,
  applicationName: SITE.name,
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
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fffefe' },
    { media: '(prefers-color-scheme: dark)', color: '#1d1817' },
  ],
};

/* The page's language and direction are set here, once: a translated
   site gives `lang` and `dir` from its locale, and the layout already
   reads both sides from logical properties. */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang='en' dir='ltr' suppressHydrationWarning>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
