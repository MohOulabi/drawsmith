'use client';

import { Suspense, use } from 'react';
import { ServiceMap } from './large-service-map/app/service-map';
import { getServiceMap } from './large-service-map/lib/service-map';

const map = typeof window === 'undefined' ? undefined : getServiceMap();

function Loaded({ from }: { from: ReturnType<typeof getServiceMap> }) {
  return <ServiceMap doc={use(from)} />;
}

/** The large map, its document made in the page by the example's own
 *  stand-in, as the page's server would hand it over. */
export function LargeServiceMapLive() {
  if (!map) return <p>Loading the map…</p>;
  return (
    <Suspense fallback={<p>Loading the map…</p>}>
      <Loaded from={map} />
    </Suspense>
  );
}
