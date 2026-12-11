'use client';

import dynamic from 'next/dynamic';
import { type ComponentType, useState } from 'react';
import { EDITOR_GUIDE_LIVE } from './editor-guides-live';
import { FILES_GUIDE_LIVE } from './files-guides-live';
import { KIND_GUIDE_LIVE } from './kind-guides-live';

/* The examples that run in the browser, each loaded only by a page that
   shows it: every docs page is one route, and a plain import here would
   send the editor's code to a page that only shows a table. Each is still
   drawn into the HTML when the site is built. */
const LIVE: Record<string, ComponentType> = {
  ...EDITOR_GUIDE_LIVE,
  ...FILES_GUIDE_LIVE,
  ...KIND_GUIDE_LIVE,
  'ready-made-editor': dynamic(() =>
    import('./ready-made-editor-live').then(m => m.ReadyMadeEditorLive)
  ),
  'draw-model-output': dynamic(() =>
    import('./draw-model-output-live').then(m => m.DrawModelOutputLive)
  ),
  'large-service-map': dynamic(() =>
    import('./large-service-map-live').then(m => m.LargeServiceMapLive)
  ),
  'save-to-your-server': dynamic(() =>
    import('./save-to-your-server-live').then(m => m.SaveToYourServerLive)
  ),
  'use-a-document': dynamic(() =>
    import('./use-a-document/app/order-flow').then(m => m.OrderFlow)
  ),
  edit: dynamic(() =>
    import('./edit/app/edit/order-editor').then(m => m.OrderEditor)
  ),
  export: dynamic(() => import('./export-live').then(m => m.ExportLive)),
  'drawing-steps': dynamic(() =>
    import('./drawing-steps').then(m => m.DrawingSteps)
  ),
  'newer-document': dynamic(() =>
    import('./newer-document').then(m => m.NewerDocument)
  ),
  'who-holds-the-document': dynamic(() =>
    import('./who-holds-the-document').then(m => m.WhoHoldsTheDocument)
  ),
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
  'own-view': dynamic(() => import('./own-view').then(m => m.OwnView)),
  'arriving-text': dynamic(() =>
    import('./arriving-text').then(m => m.ArrivingText)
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
  'workflow-builder': dynamic(() =>
    import('./workflow-live-examples').then(m => m.WorkflowBuilderLive)
  ),
  'workflow-run': dynamic(() =>
    import('./workflow-live-examples').then(m => m.WorkflowRunLive)
  ),
  'workflow-steps': dynamic(() =>
    import('./workflow-live-examples').then(m => m.WorkflowStepsLive)
  ),
  'workflow-connections': dynamic(() =>
    import('./workflow-live-examples').then(m => m.WorkflowConnectionsLive)
  ),
  'workflow-live': dynamic(() =>
    import('./workflow-live-examples').then(m => m.WorkflowLiveLive)
  ),
  'workflow-save': dynamic(() =>
    import('./workflow-live-examples').then(m => m.WorkflowSaveLive)
  ),
  'layout-switch': dynamic(() =>
    import('./layout-switch').then(m => m.LayoutSwitch)
  ),
  'own-editor': dynamic(() => import('./own-editor').then(m => m.OwnEditor)),
  'editor-regions': dynamic(() =>
    import('./editor-regions').then(m => m.EditorRegions)
  ),
  'node-cards': dynamic(() => import('./node-cards').then(m => m.NodeCards)),
  'context-menu': dynamic(() =>
    import('./context-menu').then(m => m.ContextMenuExample)
  ),
  'kanban-board': dynamic(() =>
    import('./kanban-board').then(m => m.KanbanBoard)
  ),
  'own-shortcuts': dynamic(() =>
    import('./own-shortcuts').then(m => m.OwnShortcuts)
  ),
  'own-labels': dynamic(() => import('./own-labels').then(m => m.OwnLabels)),
  'kind-flowchart': dynamic(() =>
    import('./kind-flowchart').then(m => m.FlowchartKind)
  ),
  'more-kinds': dynamic(() => import('./more-kinds').then(m => m.MoreKinds)),
  'theme-switch': dynamic(() =>
    import('./theme-switch').then(m => m.ThemeSwitch)
  ),
  'editor-png': dynamic(() => import('./editor-png').then(m => m.EditorPng)),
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
    import('./edges/app/edit/order-editor').then(m => m.OrderEditor)
  ),
  rotate: dynamic(() =>
    import('./rotate/app/edit/order-editor').then(m => m.OrderEditor)
  ),
  'several-diagrams': dynamic(() =>
    import('./several-diagrams/app/edit/order-editor').then(m => m.OrderEditor)
  ),
  trees: dynamic(() =>
    import('./trees/app/org/org-chart').then(m => m.OrgChart)
  ),
  icons: dynamic(() => import('./icons-live').then(m => m.IconsLive)),
  'custom-shapes': dynamic(() =>
    import('./custom-shapes-live').then(m => m.CustomShapesLive)
  ),
  rtl: dynamic(() => import('./rtl-live').then(m => m.RtlLive)),
  theme: dynamic(() => import('./theme-live').then(m => m.ThemeLive)),
  'read-on-a-phone': dynamic(() =>
    import('./read-on-a-phone-live').then(m => m.ReadOnAPhoneLive)
  ),
  'mono-font-set': dynamic(() =>
    import('./mono-font-set-live').then(m => m.MonoFontSetLive)
  ),
  'dash-styles': dynamic(() =>
    import('./dash-styles/app/outlines').then(m => m.Outlines)
  ),
  fonts: dynamic(() => import('./fonts-live').then(m => m.FontsLive)),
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
