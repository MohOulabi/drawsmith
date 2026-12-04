'use client';

import './page-answers-saves';
import { useSyncExternalStore } from 'react';

/* A line under a ready-made editor that says when the page answered a
   save. In the docs column the editor takes its narrow layout, which hides
   the Saving and Saved its top bar shows in an app, so this line shows
   the same thing. It counts the saves sent to `/api/diagram`, which
   `page-answers-saves` answers in the page. */

interface Seen {
  count: number;
  at: string;
}

let seen: Seen = { count: 0, at: '' };
const listeners = new Set<() => void>();

if (typeof window !== 'undefined' && !('drawsmithCountsSaves' in window)) {
  Object.assign(window, { drawsmithCountsSaves: true });
  const send = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const response = await send(input, init);
    if (String(input) === '/api/diagram' && init?.method === 'PUT') {
      seen = {
        count: seen.count + 1,
        at: new Date().toLocaleTimeString(),
      };
      for (const listener of listeners) listener();
    }
    return response;
  };
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** What the page's stand-in route has answered so far. */
export function SavesLine() {
  const { count, at } = useSyncExternalStore(
    subscribe,
    () => seen,
    () => seen
  );
  return (
    <p role='status' className='example-note'>
      {count === 0
        ? 'No save sent yet. Change the diagram and one goes half a second later.'
        : `Saved ${count === 1 ? 'once' : `${count} times`}, the last at ${at}.`}
    </p>
  );
}
