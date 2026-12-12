import { useSyncExternalStore } from 'react';
import { type Reading, type Snapshot, startHealthFeed } from '../data/health';

/** The one feed the page reads, started when the page loads. An address
 *  ending in `?feed=held` keeps the first snapshot. */
export const FEED = startHealthFeed(
  new URLSearchParams(location.search).get('feed') === 'held'
);

/** The latest snapshot, read by a component. */
export function useSnapshot(): Snapshot {
  return useSyncExternalStore(FEED.subscribe, FEED.get);
}

/** One service's latest reading, read by a component: only the
 *  components of services that exist render on a tick. */
export function useReading(id: string): Reading | undefined {
  return useSyncExternalStore(FEED.subscribe, () =>
    FEED.get().readings.get(id)
  );
}

if (import.meta.hot) import.meta.hot.dispose(() => FEED.stop());
