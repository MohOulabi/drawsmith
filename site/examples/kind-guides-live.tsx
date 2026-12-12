'use client';

import dynamic from 'next/dynamic';
import type { ComponentType } from 'react';

/* The live parts of the guides on diagram kinds and on workflows, each
   loaded only by the page that shows it. */
export const KIND_GUIDE_LIVE: Record<string, ComponentType> = {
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
  'kind-first': dynamic(() =>
    import('./kind-first/app/roadmap/roadmap-editor').then(m => m.RoadmapEditor)
  ),
  'kind-look': dynamic(() =>
    import('./kind-look/app/roadmap/roadmap-editor').then(m => m.RoadmapEditor)
  ),
  'kind-moves': dynamic(() =>
    import('./kind-moves/app/roadmap/roadmap-editor').then(m => m.RoadmapEditor)
  ),
  'kind-adding': dynamic(() =>
    import('./kind-adding/app/roadmap/roadmap-editor').then(
      m => m.RoadmapEditor
    )
  ),
  'kind-commands': dynamic(() =>
    import('./kind-commands/app/roadmap/roadmap-editor').then(
      m => m.RoadmapEditor
    )
  ),
  'kind-text': dynamic(() =>
    import('./kind-text/app/roadmap/roadmap-editor').then(m => m.RoadmapEditor)
  ),
  'kind-ship': dynamic(() =>
    import('./kind-ship/app/roadmap/roadmap-editor').then(m => m.RoadmapEditor)
  ),
  'kind-extend': dynamic(() =>
    import('./kind-extend/app/review/review-editor').then(m => m.ReviewEditor)
  ),
};
