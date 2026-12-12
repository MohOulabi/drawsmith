'use client';

import dynamic from 'next/dynamic';
import type { ComponentType } from 'react';

/* The live parts of the guides on files, pictures and style, each loaded
   only by the page that shows it. */
export const FILES_GUIDE_LIVE: Record<string, ComponentType> = {
  icons: dynamic(() => import('./icons-live').then(m => m.IconsLive)),
  'custom-shapes': dynamic(() =>
    import('./custom-shapes-live').then(m => m.CustomShapesLive)
  ),
  rtl: dynamic(() => import('./rtl-live').then(m => m.RtlLive)),
  theme: dynamic(() => import('./theme-live').then(m => m.ThemeLive)),
  fonts: dynamic(() => import('./fonts-live').then(m => m.FontsLive)),
  'mono-font-set': dynamic(() =>
    import('./mono-font-set-live').then(m => m.MonoFontSetLive)
  ),
  'rich-text-editor': dynamic(() =>
    import('./rich-text-editor-live').then(m => m.RichTextEditorLive)
  ),
  'open-and-save': dynamic(() =>
    import('./open-and-save/src/file-converter').then(m => m.FileConverter)
  ),
  'export-choices': dynamic(() =>
    import('./export-choices-live').then(m => m.ExportChoicesLive)
  ),
  'pdf-export': dynamic(() =>
    import('./pdf-export-live').then(m => m.PdfExportLive)
  ),
};
