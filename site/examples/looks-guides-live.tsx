'use client';

import dynamic from 'next/dynamic';
import type { ComponentType } from 'react';

/* The live part of the looks page, loaded only by a page that shows it. */
export const LOOKS_GUIDE_LIVE: Record<string, ComponentType> = {
  looks: dynamic(() => import('./looks-live').then(m => m.LooksLive)),
};
