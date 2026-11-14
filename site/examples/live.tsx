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
  'selection-note': dynamic(() =>
    import('./selection-note').then(m => m.SelectionNoteExample)
  ),
  'floating-editor': dynamic(() =>
    import('./floating-editor').then(m => m.FloatingEditor)
  ),
  'connected-copy': dynamic(() =>
    import('./connected-copy').then(m => m.ConnectedCopy)
  ),
  'port-click-picker': dynamic(() =>
    import('./port-click-picker').then(m => m.PortClickPicker)
  ),
  'new-node-request': dynamic(() =>
    import('./new-node-request').then(m => m.NewNodeRequest)
  ),
  'workflow-builder': dynamic(() =>
    import('./workflow-builder').then(m => m.WorkflowBuilder)
  ),
  'workflow-steps': dynamic(() =>
    import('./workflow-steps').then(m => m.WorkflowSteps)
  ),
  'workflow-rules': dynamic(() =>
    import('./workflow-rules').then(m => m.WorkflowRules)
  ),
  'workflow-settings': dynamic(() =>
    import('./workflow-settings').then(m => m.WorkflowSettings)
  ),
  'workflow-adding': dynamic(() =>
    import('./workflow-adding').then(m => m.WorkflowAdding)
  ),
  'workflow-graph': dynamic(() =>
    import('./workflow-graph').then(m => m.WorkflowGraph)
  ),
  'workflow-run': dynamic(() =>
    import('./workflow-run').then(m => m.WorkflowRun)
  ),
  'brand-theme': dynamic(() => import('./brand-theme').then(m => m.BrandTheme)),
  'layout-switch': dynamic(() =>
    import('./layout-switch').then(m => m.LayoutSwitch)
  ),
  lines: dynamic(() => import('./lines').then(m => m.Lines)),
  'own-shape': dynamic(() => import('./own-shape').then(m => m.OwnShape)),
  'own-editor': dynamic(() => import('./own-editor').then(m => m.OwnEditor)),
  'editor-arabic': dynamic(() =>
    import('./editor-arabic').then(m => m.EditorArabic)
  ),
  'editor-regions': dynamic(() =>
    import('./editor-regions').then(m => m.EditorRegions)
  ),
  'png-in-page': dynamic(() => import('./png-in-page').then(m => m.PngInPage)),
  'node-cards': dynamic(() => import('./node-cards').then(m => m.NodeCards)),
  'context-menu': dynamic(() =>
    import('./context-menu').then(m => m.ContextMenuExample)
  ),
  autosave: dynamic(() => import('./autosave').then(m => m.Autosave)),
  'own-shortcuts': dynamic(() =>
    import('./own-shortcuts').then(m => m.OwnShortcuts)
  ),
  'own-labels': dynamic(() => import('./own-labels').then(m => m.OwnLabels)),
  'icon-nodes': dynamic(() => import('./icon-nodes').then(m => m.IconNodes)),
  'kind-flowchart': dynamic(() =>
    import('./kind-flowchart').then(m => m.FlowchartKind)
  ),
  'more-kinds': dynamic(() => import('./more-kinds').then(m => m.MoreKinds)),
  'theme-switch': dynamic(() =>
    import('./theme-switch').then(m => m.ThemeSwitch)
  ),
  'editor-png': dynamic(() => import('./editor-png').then(m => m.EditorPng)),
};

/** The names of the examples that run in the browser. */
export const LIVE_NAMES: string[] = Object.keys(LIVE);

/** One example that runs in the browser, by name. */
export function LiveExample({ name }: { name: string }) {
  const Live = LIVE[name];
  return Live ? <Live /> : null;
}
