'use client';

import dynamic from 'next/dynamic';
import { type ComponentType, useState } from 'react';

/* The examples that run in the browser, each loaded only by a page that
   shows it: every docs page is one route, and a plain import here would
   send the editor's code to a page that only shows a table. Each is still
   drawn into the HTML when the site is built. */
const LIVE: Record<string, ComponentType> = {
  'first-diagram': dynamic(() =>
    import('./first-diagram').then(m => m.FirstDiagram)
  ),
  'diagram-clicks': dynamic(() =>
    import('./diagram-clicks').then(m => m.DiagramClicks)
  ),
  'diagram-handle': dynamic(() =>
    import('./diagram-handle').then(m => m.DiagramButtons)
  ),
  'diagram-states': dynamic(() =>
    import('./diagram-states').then(m => m.DiagramStates)
  ),
  'diagram-colors': dynamic(() =>
    import('./diagram-colors').then(m => m.DiagramColors)
  ),
  'marks-basic': dynamic(() => import('./marks-basic').then(m => m.MarksBasic)),
  'marks-content': dynamic(() =>
    import('./marks-content').then(m => m.MarksContent)
  ),
  'content-first': dynamic(() =>
    import('./content-first').then(m => m.ContentFirst)
  ),
  'content-box': dynamic(() => import('./content-box').then(m => m.ContentBox)),
  'content-inner': dynamic(() =>
    import('./content-inner').then(m => m.ContentInner)
  ),
  'content-kinds': dynamic(() =>
    import('./content-kinds').then(m => m.ContentKinds)
  ),
  'content-states': dynamic(() =>
    import('./content-states').then(m => m.ContentStates)
  ),
  'content-control': dynamic(() =>
    import('./content-control').then(m => m.ContentControl)
  ),
  'content-labels': dynamic(() =>
    import('./content-labels').then(m => m.ContentLabels)
  ),
  'stream-replay': dynamic(() =>
    import('./stream-replay').then(m => m.StreamReplay)
  ),
  'large-diagram': dynamic(() =>
    import('./large-diagram').then(m => m.LargeDiagram)
  ),
  'dagre-layout': dynamic(() =>
    import('./dagre-example').then(m => m.DagreExample)
  ),
  'tidy-tree-layout': dynamic(() =>
    import('./tidy-tree-example').then(m => m.TidyTreeExample)
  ),
  'elk-layout': dynamic(() => import('./elk-example').then(m => m.ElkExample)),
  'force-layout': dynamic(() =>
    import('./force-example').then(m => m.ForceExample)
  ),
  'own-view': dynamic(() => import('./own-view').then(m => m.OwnView)),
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
  'editor-icons': dynamic(() =>
    import('./editor-icons').then(m => m.EditorIcons)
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
  'dom-editor': dynamic(() =>
    import('./dom-editor-page').then(m => m.DomEditor)
  ),
  'make-room': dynamic(() => import('./make-room').then(m => m.MakeRoom)),
  'port-click-picker': dynamic(() =>
    import('./port-click-picker').then(m => m.PortClickPicker)
  ),
  'new-node-request': dynamic(() =>
    import('./new-node-request').then(m => m.NewNodeRequest)
  ),
  'workflow-package': dynamic(() =>
    import('./workflow-package-frame').then(m => m.WorkflowPackageFrame)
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
  'own-layout': dynamic(() => import('./own-layout').then(m => m.OwnLayout)),
  lines: dynamic(() => import('./lines').then(m => m.Lines)),
  'turned-nodes': dynamic(() =>
    import('./turned-nodes').then(m => m.TurnedNodes)
  ),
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
  'side-by-side': dynamic(() =>
    import('./side-by-side').then(m => m.SideBySide)
  ),
  'kanban-board': dynamic(() =>
    import('./kanban-board').then(m => m.KanbanBoard)
  ),
  'own-shortcuts': dynamic(() =>
    import('./own-shortcuts').then(m => m.OwnShortcuts)
  ),
  'own-labels': dynamic(() => import('./own-labels').then(m => m.OwnLabels)),
  'icon-nodes': dynamic(() => import('./icon-nodes').then(m => m.IconNodes)),
  'icon-places': dynamic(() => import('./icon-places').then(m => m.IconPlaces)),
  'icon-styles': dynamic(() => import('./icon-styles').then(m => m.IconStyles)),
  'icon-in-document': dynamic(() =>
    import('./icon-in-document').then(m => m.IconInDocument)
  ),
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

/** One example that runs in the browser, by name. With `onRequest`, its
 *  code is not loaded until the reader presses the button that asks. */
export function LiveExample({
  name,
  onRequest = false,
}: {
  name: string;
  onRequest?: boolean | undefined;
}) {
  const [asked, setAsked] = useState(!onRequest);
  const Live = LIVE[name];
  if (!Live) return null;
  if (!asked)
    return (
      <div className='example-request'>
        <button
          type='button'
          className='button-link'
          data-load-example={name}
          onClick={() => setAsked(true)}
        >
          Load the demo
        </button>
        <span>It loads its code and data only when asked.</span>
      </div>
    );
  return <Live />;
}
