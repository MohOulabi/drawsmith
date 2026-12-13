import { Analytics as VercelAnalytics } from '@vercel/analytics/next';
import { Consent } from './consent';

/* Counted only on the published site: a page read from a dev server
   sends nothing. */
const LIVE = process.env.NODE_ENV === 'production';

/** The site's two visit counters: the host's own, which sets no cookie,
 *  and Google Analytics, which waits for the reader's yes. */
export function Analytics() {
  if (!LIVE) return null;
  return (
    <>
      <VercelAnalytics />
      <Consent />
    </>
  );
}
