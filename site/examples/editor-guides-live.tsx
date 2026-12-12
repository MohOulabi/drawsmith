'use client';

import dynamic from 'next/dynamic';
import type { ComponentType } from 'react';

/* The live parts of the guides on building an editor and on the ready-made
   editor, each loaded only by the page that shows it. */
export const EDITOR_GUIDE_LIVE: Record<string, ComponentType> = {
  'ready-made-editor': dynamic(() =>
    import('./ready-made-editor-live').then(m => m.ReadyMadeEditorLive)
  ),
  'make-room': dynamic(() => import('./make-room').then(m => m.MakeRoom)),
  'save-and-load': dynamic(() =>
    import('./save-and-load-live').then(m => m.SaveAndLoadLive)
  ),
  permissions: dynamic(() =>
    import('./permissions-live').then(m => m.PermissionsLive)
  ),
  shortcuts: dynamic(() =>
    import('./shortcuts/src/order-editor').then(m => m.OrderEditor)
  ),
  translate: dynamic(() =>
    import('./translate/src/order-editor').then(m => m.OrderEditor)
  ),
  'context-menu-guide': dynamic(() =>
    import('./context-menu-guide/src/order-editor').then(m => m.OrderEditor)
  ),
  'floating-guide': dynamic(() =>
    import('./floating-guide/src/order-editor').then(m => m.OrderEditor)
  ),
  'editor-model-answer': dynamic(() =>
    import('./editor-model-answer-live').then(m => m.EditorModelAnswerLive)
  ),
  'canvas-overlays': dynamic(() =>
    import('./canvas-overlays/src/order-editor').then(m => m.OrderEditor)
  ),
  'floating-ready-made': dynamic(() =>
    import('./floating-ready-made-live').then(m => m.FloatingReadyMadeLive)
  ),
  'extensions-guide': dynamic(() =>
    import('./extensions-guide/src/order-editor').then(m => m.OrderEditor)
  ),
  'plugin-guide': dynamic(() =>
    import('./plugin-guide/src/order-editor').then(m => m.OrderEditor)
  ),
  'change-in-code': dynamic(() =>
    import('./change-in-code/src/order-editor').then(m => m.OrderEditor)
  ),
  'check-guide': dynamic(() =>
    import('./check-guide/src/order-editor').then(m => m.OrderEditor)
  ),
  'no-react': dynamic(() => import('./no-react-live').then(m => m.NoReactLive)),
  'editor-panels-guide': dynamic(() =>
    import('./editor-panels-live').then(m => m.EditorPanelsLive)
  ),
  'editor-export-guide': dynamic(() =>
    import('./editor-export-live').then(m => m.EditorExportLive)
  ),
  'editor-own-export': dynamic(() =>
    import('./editor-own-export-live').then(m => m.EditorOwnExportLive)
  ),
  'editor-pages-guide': dynamic(() =>
    import('./editor-pages-live').then(m => m.EditorPagesLive)
  ),
  'editor-style-guide': dynamic(() =>
    import('./editor-style-live').then(m => m.EditorStyleLive)
  ),
};
