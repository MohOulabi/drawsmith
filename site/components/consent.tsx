'use client';

import Script from 'next/script';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { SITE } from '~/lib/site';

/* The reader's answer is kept in this browser and nowhere else. */
const KEY = 'drawsmith-analytics';

type Answer = 'yes' | 'no' | 'unasked' | 'unread';

const GTAG = `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${SITE.googleAnalytics}');`;

function stored(): Answer {
  try {
    const value = window.localStorage.getItem(KEY);
    return value === 'yes' || value === 'no' ? value : 'unasked';
  } catch {
    // Storage is closed to the page: count nothing and ask nothing.
    return 'no';
  }
}

/** Asks once whether Google Analytics may count this reader, and loads it
 *  only after a yes, and only on the published address. */
export function Consent() {
  const [answer, setAnswer] = useState<Answer>('unread');

  useEffect(() => {
    setAnswer(stored());
  }, []);

  const settle = (value: 'yes' | 'no') => {
    try {
      window.localStorage.setItem(KEY, value);
    } catch {
      // The answer then holds for this page only.
    }
    setAnswer(value);
  };

  if (answer === 'yes') {
    if (window.location.hostname !== new URL(SITE.url).hostname) return null;
    return (
      <>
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
  if (answer !== 'unasked') return null;
  return (
    <section className='consent' aria-label='Analytics cookies'>
      <p className='consent-words'>
        May this site use Google Analytics cookies to see which pages are read?
      </p>
      <div className='consent-buttons'>
        <Button variant='plain' size='sm' onClick={() => settle('no')}>
          Decline
        </Button>
        <Button variant='primary' size='sm' onClick={() => settle('yes')}>
          Accept
        </Button>
      </div>
    </section>
  );
}
