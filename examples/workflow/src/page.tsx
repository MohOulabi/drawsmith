// The workflow builder: the registry's whole editor, given the steps'
// shapes and cards, the connection rule, a rail and an inspector of the
// page's own, the problems and the run log beside the element list, and
// Open, Save, Auto layout and Run in the bar. Everything about workflows
// lives in ./workflow; this file only puts the parts in their places.

import type { DiagramDoc } from '@drawsmith/core';
import type { DiagramStore } from '@drawsmith/core/edit';
import type { RenderNode } from '@drawsmith/react';
import {
  type ConnectionRule,
  type EditorSession,
  useDiagramStore,
  useEditorSession,
} from '@drawsmith/react/edit';
import * as React from 'react';
import { Editor } from '@/components/editor/editor';
import { ElementList } from '@/components/editor/element-list';
import { EDITOR_AR } from '@/components/editor/engine-labels-ar';
import { EDITOR_LABELS_AR } from '@/components/editor/labels';
import {
  FileButtons,
  ProblemList,
  RunButton,
  RunLog,
  StepItems,
} from './ui/panels';
import { StepCard } from './ui/step-card';
import { StepInspector } from './ui/step-inspector';
import { type Lang, WORDS } from './words';
import { workflowRule } from './workflow/connections';
import { kindOf, stepShapes } from './workflow/kinds';
import { createRunner, type Runner } from './workflow/run';
import { largeWorkflow, sampleWorkflow } from './workflow/sample';

const QUERY = new URLSearchParams(location.search);
const LANG: Lang = QUERY.get('lang') === 'ar' ? 'ar' : 'en';
const RTL = LANG === 'ar';

/** What the page's check reads. */
declare global {
  interface Window {
    workflowPage?: {
      store: DiagramStore;
      session: () => EditorSession | null;
      runner: Runner;
    };
  }
}

/** Hands the check the store, the session and the runner. */
function ForChecks({ runner }: { runner: Runner }): null {
  const store = useDiagramStore();
  const session = useEditorSession();
  const now = React.useRef(session);
  now.current = session;
  React.useEffect(() => {
    window.workflowPage = { store, session: () => now.current, runner };
  }, [store, runner]);
  return null;
}

export function WorkflowPage(): React.JSX.Element {
  const words = WORDS[LANG];
  // Made once: the editor keeps them for its life.
  const [doc] = React.useState<DiagramDoc>(() =>
    QUERY.get('sample') === 'large' ? largeWorkflow() : sampleWorkflow(LANG)
  );
  const [shapes] = React.useState(() => stepShapes(RTL));
  const [runner] = React.useState(createRunner);
  const [seed, setSeed] = React.useState(1);
  const [said, say] = React.useState('');
  const rule = React.useMemo<ConnectionRule>(
    () => workflowRule(words.reasons),
    [words]
  );
  // Each step is a card; anything else is drawn as the editor draws it.
  const renderNode = React.useCallback<RenderNode>(
    (node, state) =>
      kindOf(node) ? (
        <StepCard node={node} state={state} words={words} />
      ) : undefined,
    [words]
  );
  React.useEffect(() => () => runner.stop(), [runner]);
  return (
    <main className='flex h-dvh flex-col'>
      <h1 className='sr-only'>{words.title}</h1>
      <Editor
        defaultDoc={doc}
        dir={RTL ? 'rtl' : 'ltr'}
        {...(RTL ? { labels: EDITOR_AR, editorLabels: EDITOR_LABELS_AR } : {})}
        shapes={shapes}
        connectionRule={rule}
        renderNode={renderNode}
        fileName={words.fileName}
        exportFileName='workflow'
        railItems={<StepItems words={words} />}
        importButton={<FileButtons words={words} say={say} />}
        primaryAction={<RunButton runner={runner} seed={seed} words={words} />}
        lists={
          <>
            <ElementList className='min-h-[120px] flex-[3_1_0]' />
            <ProblemList words={words} />
            <RunLog
              runner={runner}
              seed={seed}
              onSeed={setSeed}
              words={words}
            />
          </>
        }
        panels={
          <>
            <StepInspector words={words} />
            <p className='mt-auto px-3.5 py-2.5 text-key text-ink-soft'>
              {words.exportNote}
            </p>
          </>
        }
      >
        <ForChecks runner={runner} />
        <p role='status' className='sr-only'>
          {said}
        </p>
      </Editor>
    </main>
  );
}
