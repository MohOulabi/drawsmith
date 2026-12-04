'use client';

import dynamic from 'next/dynamic';
import type { ComponentType } from 'react';

/** The files and pictures guides' examples that run in the browser, each
 *  loaded only by the page that shows it. */
export const FILES_GUIDE_LIVE: Record<string, ComponentType> = {
  'open-and-save': dynamic(() =>
    import('./open-and-save/app/files/file-converter').then(
      m => m.FileConverter
    )
  ),
  'pdf-export': dynamic(() =>
    import('./pdf-export-live').then(m => m.PdfExportLive)
  ),
  'export-choices': dynamic(() =>
    import('./export-choices-live').then(m => m.ExportChoicesLive)
  ),
};
