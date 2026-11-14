'use client';

import dynamic from 'next/dynamic';

/* The key reference reads the default bindings and the editor's words from
   `@drawsmith/react/edit`, which runs as client code. It is loaded only by
   the page that shows it, and still drawn into the HTML when the site is
   built. */
const Keys = dynamic(() => import('./key-reference').then(m => m.KeyReference));

/** The default key bindings, by job. */
export function KeyTable() {
  return <Keys />;
}
