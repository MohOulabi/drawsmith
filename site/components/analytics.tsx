import { Analytics as VercelAnalytics } from '@vercel/analytics/next';
import Script from 'next/script';
import { SITE } from '~/lib/site';

/* Counted only on the published site: a page read from a dev server or a
   local build sends nothing. */
const LIVE = process.env.NODE_ENV === 'production';

const GTAG = `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${SITE.googleAnalytics}');`;

/** The site's two visit counters: the host's own, and Google Analytics,
 *  both loaded after the page is ready to use. */
export function Analytics() {
  if (!LIVE) return null;
  return (
    <>
      <VercelAnalytics />
      <Script
        src={`https://www.googletagmanager.com/gtag/js?id=${SITE.googleAnalytics}`}
        strategy='afterInteractive'
      />
      <Script id='google-analytics' strategy='afterInteractive'>
        {GTAG}
      </Script>
    </>
  );
}
