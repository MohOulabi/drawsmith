// The approvals page: the registry's whole editor, given the flow's kind
// and nothing else of the steps (the kind brings their shapes, offers each
// step type in the tool rail with its icon, names each step's shape by its
// type, checks its two rules and asks its connection rule about every
// line), the page's three icons beside the built-in ones, the problems the
// rules find and the run beside the element list, an inspector for each
// step's settings, and Run in the bar.

import type { DiagramDoc } from '@drawsmith/core';
import type { DiagramStore } from '@drawsmith/core/edit';
import { createTheme } from '@drawsmith/core/theme';
import {
  type EditorSession,
  useDiagramStore,
  useEditorSession,
} from '@drawsmith/react/edit';
import { runMarks } from '@drawsmith/workflow/run';
import * as React from 'react';
import { Editor } from '@/components/editor/editor';
import { ElementList } from '@/components/editor/element-list';
import { EDITOR_AR } from '@/components/editor/engine-labels-ar';
import { EDITOR_LABELS_AR } from '@/components/editor/labels-ar';
import {
  ProblemList,
  RunButton,
  RunLog,
  type Runner,
} from '@/components/workflow/run-panel';
import { StepInspector } from '@/components/workflow/step-inspector';
import { LINEWEIGHT_THEME } from '@/lib/lineweight-theme';
import { APPROVAL_ICONS } from './flow/icons';
import { approvalRules, approvalRunner, wallWait } from './flow/runner';
import { sampleFlow } from './flow/sample';
import { approvalStepTypes, fieldsOf } from './flow/step-types';
import { type Lang, WORDS } from './flow/words';

const QUERY = new URLSearchParams(location.search);
const LANG: Lang = QUERY.get('lang') === 'ar' ? 'ar' : 'en';
const RTL = LANG === 'ar';

/** The package's marks in the palette's indigo, so a run reads apart from
 *  the hand colour of what a person selects. */
const THEME = createTheme({ marks: runMarks('indigo') }, LINEWEIGHT_THEME);

/** The types, made once for the page's language. */
const STEP_TYPES = approvalStepTypes(RTL, WORDS[LANG].labels);
const KINDS = [STEP_TYPES.kind];
const RULES = approvalRules(STEP_TYPES);

/** What the page's check reads. */
declare global {
  interface Window {
    approvalsPage?: {
      store: DiagramStore;
      session: () => EditorSession | null;
      run: Runner;
    };
  }
}

/** Hands the check the store, the editing session and the run. */
function ForChecks({ run }: { run: Runner }): null {
  const store = useDiagramStore();
  const session = useEditorSession();
  const now = React.useRef(session);
  now.current = session;
  React.useEffect(() => {
    window.approvalsPage = { store, session: () => now.current, run };
  }, [store, run]);
  return null;
}

export function ApprovalsPage(): React.JSX.Element {
  const words = WORDS[LANG];
  const [doc] = React.useState<DiagramDoc>(() =>
    sampleFlow(LANG, { unfinished: QUERY.get('sample') === 'unfinished' })
  );
  const [run] = React.useState(() =>
    approvalRunner({ stepTypes: STEP_TYPES, words, wait: wallWait })
  );
  React.useEffect(() => () => run.stop(), [run]);
  return (
    <main className='flex h-dvh flex-col'>
      <h1 className='sr-only'>{words.title}</h1>
      <Editor
        defaultDoc={doc}
        dir={RTL ? 'rtl' : 'ltr'}
        {...(RTL ? { labels: EDITOR_AR } : {})}
        {...(RTL ? { editorLabels: EDITOR_LABELS_AR } : {})}
        theme={THEME}
        kinds={KINDS}
        icons={APPROVAL_ICONS}
        // A flow too wide to fit whole at a size its labels can be read
        // at, as on a phone, opens at that size from its start.
        readableFit={11}
        exportFileName='approvals'
        primaryAction={<RunButton runner={run} words={words} />}
        lists={
          <>
            <ElementList className='min-h-[120px] flex-[2_1_0]' />
            <ProblemList rules={RULES} words={words} />
            <RunLog
              runner={run}
              words={words}
              className='min-h-[160px] flex-[3_1_0]'
            />
          </>
        }
        panels={
          <StepInspector
            stepTypes={STEP_TYPES}
            fields={stepType => fieldsOf(STEP_TYPES, stepType)}
            words={{
              step: words.stepSettings,
              name: words.name,
              more: words.more,
              field: key => words.fields[key] ?? key,
              choice: value => value,
            }}
          />
        }
      >
        <ForChecks run={run} />
      </Editor>
    </main>
  );
}
