'use client';

import dynamic from 'next/dynamic';
import type { ComponentType } from 'react';

/* The live parts of the guides on layout and the diagram types, each
   loaded only by the page that shows it. */
export const LAYOUT_GUIDE_LIVE: Record<string, ComponentType> = {
  'choose-layout': dynamic(() =>
    import('./choose-layout/app/edit/order-editor').then(m => m.OrderEditor)
  ),
  'custom-layout': dynamic(() =>
    import('./custom-layout/app/steps/steps').then(m => m.Steps)
  ),
  'layout-dagre': dynamic(() =>
    import('./layout-dagre/app/services/services').then(m => m.Services)
  ),
  'layout-d3-hierarchy': dynamic(() =>
    import('./layout-d3-hierarchy/app/team/team').then(m => m.Team)
  ),
  'layout-elk': dynamic(() =>
    import('./layout-elk/app/network/network').then(m => m.Network)
  ),
  'layout-d3-force': dynamic(() =>
    import('./layout-d3-force/app/people/people').then(m => m.People)
  ),
  edges: dynamic(() =>
    import('./edges/src/order-editor').then(m => m.OrderEditor)
  ),
  rotate: dynamic(() =>
    import('./rotate/src/order-editor').then(m => m.OrderEditor)
  ),
  'several-diagrams': dynamic(() =>
    import('./several-diagrams/src/order-editor').then(m => m.OrderEditor)
  ),
  trees: dynamic(() => import('./trees/src/org-chart').then(m => m.OrgChart)),
};
