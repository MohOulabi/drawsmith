'use client';

import dynamic from 'next/dynamic';
import type { ComponentType } from 'react';

/* The examples that run in the browser, each loaded only by a page that
   shows it: every docs page is one route, and a plain import here would
   send the editor's code to a page that only shows a table. Each is still
   drawn into the HTML when the site is built. */
const LIVE: Record<string, ComponentType> = {
  'first-diagram': dynamic(() =>
    import('./first-diagram').then(m => m.FirstDiagram)
  ),
  'arriving-text': dynamic(() =>
    import('./arriving-text').then(m => m.ArrivingText)
  ),
  'themed-diagram': dynamic(() =>
    import('./themed-diagram').then(m => m.ThemedDiagram)
  ),
  'document-diagram': dynamic(() =>
    import('./document-diagram').then(m => m.DocumentDiagram)
  ),
  'own-controls': dynamic(() =>
    import('./own-controls').then(m => m.OwnControls)
  ),
  'connection-rule': dynamic(() =>
    import('./connection-rule').then(m => m.ConnectionRule)
  ),
  'walk-the-drawing': dynamic(() =>
    import('./walk-the-drawing').then(m => m.WalkTheDrawing)
  ),
  'whole-editor': dynamic(() =>
    import('./whole-editor').then(m => m.WholeEditor)
  ),
};

/** The names of the examples that run in the browser. */
export const LIVE_NAMES: string[] = Object.keys(LIVE);

/** One example that runs in the browser, by name. */
export function LiveExample({ name }: { name: string }) {
  const Live = LIVE[name];
  return Live ? <Live /> : null;
}
