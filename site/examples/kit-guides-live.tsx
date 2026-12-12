'use client';

import dynamic from 'next/dynamic';
import type { ComponentType } from 'react';

/* The live parts of the guides on your own editor and on UI kits, each
   loaded only by the page that shows it. */
export const KIT_GUIDE_LIVE: Record<string, ComponentType> = {
  'build-an-editor': dynamic(() =>
    import('./build-an-editor/src/order-editor').then(m => m.OrderEditor)
  ),
  'kit-shadcn': dynamic(() =>
    import('./kit-shadcn-live').then(m => m.KitShadcnLive)
  ),
  'kit-ariakit': dynamic(() =>
    import('./kit-ariakit-live').then(m => m.KitAriakitLive)
  ),
  'kit-uisdk': dynamic(() =>
    import('./kit-uisdk-live').then(m => m.KitUisdkLive)
  ),
};
