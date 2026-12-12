'use client';

import dynamic from 'next/dynamic';
import { type ComponentType, useState } from 'react';
import { EDITOR_GUIDE_LIVE } from './editor-guides-live';
import { FILES_GUIDE_LIVE } from './files-guides-live';
import { KIND_GUIDE_LIVE } from './kind-guides-live';
import { KIT_GUIDE_LIVE } from './kit-guides-live';
import { LAYOUT_GUIDE_LIVE } from './layout-guides-live';
import { LEARN_GUIDE_LIVE } from './learn-guides-live';
import { LOOKS_GUIDE_LIVE } from './looks-guides-live';
import { SHOW_GUIDE_LIVE } from './show-guides-live';

/* The examples that run in the browser, each loaded only by a page that
   shows it: every docs page is one route, and a plain import here would
   send the editor's code to a page that only shows a table. Each is still
   drawn into the HTML when the site is built. */
const LIVE: Record<string, ComponentType> = {
  ...LEARN_GUIDE_LIVE,
  ...SHOW_GUIDE_LIVE,
  ...FILES_GUIDE_LIVE,
  ...EDITOR_GUIDE_LIVE,
  ...KIT_GUIDE_LIVE,
  ...LAYOUT_GUIDE_LIVE,
  ...KIND_GUIDE_LIVE,
  ...LOOKS_GUIDE_LIVE,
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
  'port-click-picker': dynamic(() =>
    import('./port-click-picker').then(m => m.PortClickPicker)
  ),
  'new-node-request': dynamic(() =>
    import('./new-node-request').then(m => m.NewNodeRequest)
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
  'dash-styles': dynamic(() =>
    import('./dash-styles/app/outlines').then(m => m.Outlines)
  ),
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
