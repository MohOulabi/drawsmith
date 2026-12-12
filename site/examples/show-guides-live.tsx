'use client';

import dynamic from 'next/dynamic';
import type { ComponentType } from 'react';

/* The live parts of the guides on showing diagrams, each loaded only by
   the page that shows it. */
export const SHOW_GUIDE_LIVE: Record<string, ComponentType> = {
  'cards-in-nodes': dynamic(() =>
    import('./cards-in-nodes-live').then(m => m.CardsInNodesLive)
  ),
  'draw-model-output': dynamic(() =>
    import('./draw-model-output-live').then(m => m.DrawModelOutputLive)
  ),
  'from-your-data': dynamic(() => import('./from-your-data/src/App')),
  // Made in the browser only, so the build never makes the 2,000 services.
  'large-service-map': dynamic(() => import('./large-service-map/src/App'), {
    ssr: false,
  }),
  'read-on-a-phone': dynamic(() =>
    import('./read-on-a-phone-live').then(m => m.ReadOnAPhoneLive)
  ),
};
