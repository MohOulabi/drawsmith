// The workflow builder: the registry's whole editor, given the step kinds'
// shapes and cards, which lines they allow (canConnect), a rail and an
// inspector of the page's own, the problems and the run log beside the
// element list, and Open, Save, Auto layout and Run in the bar. The steps
// are @drawsmith/workflow's; what is this page's own lives in ./workflow,
// and this file only puts the parts in their places.

import type { DiagramDoc } from '@drawsmith/core';
import type { DiagramStore } from '@drawsmith/core/edit';
import { createTheme } from '@drawsmith/core/svg';
import { pngExporter } from '@drawsmith/export/browser';
import {
  connectedCopy,
  DEFAULT_LABELS,
  type EditorExtension,
  type EditorSession,
  type KeyBinding,
  type Labels,
  useDiagramStore,
  useEditorSession,
} from '@drawsmith/react/edit';
import { DELETE_AND_JOIN } from '@drawsmith/workflow/edit';
import * as React from 'react';
import { Editor } from '@/components/editor/editor';
import { ElementList } from '@/components/editor/element-list';
import { EDITOR_AR } from '@/components/editor/engine-labels-ar';
import type { Exporter } from '@/components/editor/export-dialog';
import { FLOATING_ACTION } from '@/components/editor/floating';
import { EDITOR_LABELS_AR } from '@/components/editor/labels-ar';
import { NextStep } from '@/components/workflow/next-step';
import type { Runner } from '@/components/workflow/run-panel';
import {
  ProblemList,
  RunButton,
  RunLog,
} from '@/components/workflow/run-panel';
import {
  NameNewSteps,
  StepInspector,
} from '@/components/workflow/step-inspector';
import { LINEWEIGHT_THEME } from '@/lib/lineweight-theme';
import { orderCanConnect, orderCommands, orderRunner } from './order';
import { kindIcon } from './ui/kind-icons';
import { orderRenderNode } from './ui/order-card';
import { FileButtons, SeedField, StepItems, StepPicker } from './ui/panels';
import { type Lang, WORDS } from './words';
import {
  fieldsOf,
  type Kind,
  type OrderKinds,
  orderKinds,
} from './workflow/kinds';
import { orderRules } from './workflow/play';
import { largeWorkflow, sampleWorkflow } from './workflow/sample';
import { ORDER_MARKS } from './workflow/states';

const QUERY = new URLSearchParams(location.search);

/** Lineweight, with the run's states as marks: the canvas and every
 *  picture exported from it draw them alike. */
const THEME = createTheme({ marks: ORDER_MARKS }, LINEWEIGHT_THEME);
const LANG: Lang = QUERY.get('lang') === 'ar' ? 'ar' : 'en';
const RTL = LANG === 'ar';
/** The kinds, made once for the page's language. */
const KINDS: OrderKinds = orderKinds(
  RTL,
  WORDS[LANG].labels,
  THEME.node.padding
);
/** The rules a workflow meets before it runs: the kinds' own, and that it
 *  has a trigger. */
const RULES = orderRules(KINDS);
/** The page's commands: the delete that keeps the flow joined. */
const COMMANDS = orderCommands(WORDS[LANG].deleteSteps);
/** What the editor adds to its session: a click on a connection point
 *  makes a connected copy. One array, so the editor never sees a changed
 *  list. */
const EXTENSIONS: readonly EditorExtension[] = [connectedCopy];

/** The editor's keys, with every key that deletes running the workflow's
 *  own delete, which keeps the flow joined. */
function workflowBindings(
  defaults: readonly KeyBinding[]
): readonly KeyBinding[] {
  return defaults.map(b =>
    'command' in b && b.command === 'deleteElements'
      ? { ...b, command: DELETE_AND_JOIN }
      : b
  );
}

/** The editor's keys, with Alt+F10 reaching the button that floats beside
 *  a selected step, as the shell binds it for its own floating parts. */
function withFloatingKey(
  defaults: readonly KeyBinding[]
): readonly KeyBinding[] {
  return [
    ...defaults,
    { keys: 'Alt+F10', action: { type: 'host', name: FLOATING_ACTION } },
  ];
}

/** The page's keys: the workflow's delete, and the key that reaches its
 *  floating button. One function, so the editor never sees a changed one. */
function pageBindings(defaults: readonly KeyBinding[]): readonly KeyBinding[] {
  return withFloatingKey(workflowBindings(defaults));
}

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
  // The editor's words, with each step's shape named by its kind, as the
  // export dialog says what a format loses of it.
  const labels = React.useMemo((): Partial<Labels> => {
    const base = RTL ? EDITOR_AR : DEFAULT_LABELS;
    return {
      ...(RTL ? EDITOR_AR : {}),
      shape: name => {
        const kind = KINDS.kindOf({
          id: '',
          shape: name as `custom:${string}`,
        });
        return kind === undefined ? base.shape(name) : KINDS.labelOf(kind);
      },
    };
  }, []);
  const [seed, setSeed] = React.useState(1);
  const seedNow = React.useRef(seed);
  seedNow.current = seed;
  const [runner] = React.useState(() =>
    orderRunner(KINDS, () => seedNow.current)
  );
  const [said, say] = React.useState('');
  const canConnect = React.useMemo(
    () => orderCanConnect(KINDS, words.reasons.loop),
    [words]
  );
  // Each step is a card; anything else is drawn as the editor draws it.
  const renderNode = React.useMemo(
    () => orderRenderNode(KINDS, words),
    [words]
  );
  // The editor's exporters, and a PNG picture beside them.
  const exporters = React.useCallback(
    (defaults: readonly Exporter[]): readonly Exporter[] => [
      ...defaults,
      pngExporter({ label: words.png }),
    ],
    [words]
  );
  React.useEffect(() => () => runner.stop(), [runner]);
  return (
    <main className='flex h-dvh flex-col'>
      <h1 className='sr-only'>{words.title}</h1>
      <Editor
        defaultDoc={doc}
        dir={RTL ? 'rtl' : 'ltr'}
        labels={labels}
        {...(RTL ? { editorLabels: EDITOR_LABELS_AR } : {})}
        shapes={KINDS.pack.shapes}
        theme={THEME}
        canConnect={canConnect}
        commands={COMMANDS}
        // A click on a step's connection point adds a step of the same kind
        // beyond it, connected.
        extensions={EXTENSIONS}
        bindings={pageBindings}
        renderNode={renderNode}
        fileName={words.fileName}
        exportFileName='workflow'
        exporters={exporters}
        railItems={<StepItems kinds={KINDS} words={words} />}
        nodePicker={<StepPicker kinds={KINDS} words={words} />}
        // Every step is chosen by its kind and set up in the inspector, so
        // a double click guessing a kind would add one to replace: steps
        // come from the rail or from a line drawn out of another step.
        placeOnDoubleClick={false}
        importButton={<FileButtons words={words} say={say} />}
        primaryAction={<RunButton runner={runner} words={words} />}
        lists={
          <>
            <ElementList className='min-h-[120px] flex-[3_1_0]' />
            <ProblemList rules={RULES} words={words} />
            <RunLog
              runner={runner}
              words={words}
              aside={<SeedField seed={seed} onSeed={setSeed} words={words} />}
            />
          </>
        }
        panels={
          <>
            <StepInspector
              kinds={KINDS}
              fields={kind => fieldsOf(KINDS, kind as Kind)}
              words={{
                step: words.stepSettings,
                name: words.name,
                more: words.moreSettings,
                field: key => words.fields[key] ?? key,
                choice: value => words.choices[value] ?? value,
              }}
            />
            <p className='mt-auto px-3.5 py-2.5 text-key text-ink-soft'>
              {words.exportNote}
            </p>
          </>
        }
      >
        <ForChecks runner={runner} />
        <NameNewSteps kinds={KINDS} number={words.number} />
        <NextStep
          kinds={KINDS}
          icon={kindIcon}
          words={{ nextStep: words.nextStep, full: words.reasons.outputUsed }}
        />
        <p role='status' className='sr-only'>
          {said}
        </p>
      </Editor>
    </main>
  );
}
