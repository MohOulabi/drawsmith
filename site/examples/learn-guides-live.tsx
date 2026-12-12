'use client';

import dynamic from 'next/dynamic';
import type { ComponentType } from 'react';

/* The live parts of the Learn path, the pages for assistants and the docs
   home, each loaded only by the page that shows it. */
export const LEARN_GUIDE_LIVE: Record<string, ComponentType> = {
  'save-to-your-server': dynamic(() =>
    import('./save-to-your-server-live').then(m => m.SaveToYourServerLive)
  ),
  'use-a-document': dynamic(() =>
    import('./use-a-document/src/order-flow').then(m => m.OrderFlow)
  ),
  edit: dynamic(() =>
    import('./edit/src/order-editor').then(m => m.OrderEditor)
  ),
  export: dynamic(() => import('./export-live').then(m => m.ExportLive)),
  'drawing-steps': dynamic(() =>
    import('./drawing-steps').then(m => m.DrawingSteps)
  ),
  'who-holds-the-document': dynamic(() =>
    import('./who-holds-the-document').then(m => m.WhoHoldsTheDocument)
  ),
  'newer-document': dynamic(() =>
    import('./newer-document').then(m => m.NewerDocument)
  ),
};
