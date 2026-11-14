// The workflow builder: the registry's whole editor, given the steps'
// shapes and cards, which lines it allows (canConnect), a rail and an inspector of the
// page's own, the problems and the run log beside the element list, and
// Open, Save, Auto layout and Run in the bar. Everything about workflows
// lives in ./workflow; this file only puts the parts in their places.

import type { DiagramDoc } from '@drawsmith/core';
import type { CanConnect, DiagramStore } from '@drawsmith/core/edit';
import { createTheme } from '@drawsmith/core/svg';
import { pngExporter } from '@drawsmith/export/browser';
import type { RenderNode } from '@drawsmith/react';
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
import * as React from 'react';
import { Editor } from '@/components/editor/editor';
import { ElementList } from '@/components/editor/element-list';
import { EDITOR_AR } from '@/components/editor/engine-labels-ar';
import type { Exporter } from '@/components/editor/export-dialog';
import { FLOATING_ACTION } from '@/components/editor/floating';
import { EDITOR_LABELS_AR } from '@/components/editor/labels-ar';
import { LINEWEIGHT_THEME } from '@/lib/lineweight-theme';
import { NextStep } from './ui/next-step';
import {
  FileButtons,
  ProblemList,
  RunButton,
  RunLog,
  StepItems,
  StepPicker,
} from './ui/panels';
import { StepCard } from './ui/step-card';
import { NameNewSteps, StepInspector } from './ui/step-inspector';
import { type Lang, WORDS } from './words';
import { workflowCanConnect } from './workflow/connections';
import { DELETE_STEPS, workflowCommands } from './workflow/delete';
import { KINDS, type Kind, kindOf, stepShapes } from './workflow/kinds';
import { createRunner, type Runner } from './workflow/player';
import { largeWorkflow, sampleWorkflow } from './workflow/sample';
import { RUN_MARKS } from './workflow/states';

const QUERY = new URLSearchParams(location.search);

/** Lineweight, with the run's states as marks: the canvas and every
 *  picture exported from it draw them alike. */
const THEME = createTheme({ marks: RUN_MARKS }, LINEWEIGHT_THEME);
const LANG: Lang = QUERY.get('lang') === 'ar' ? 'ar' : 'en';
const RTL = LANG === 'ar';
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
      ? { ...b, command: DELETE_STEPS }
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
  const [shapes] = React.useState(() =>
    stepShapes(RTL, words.kinds, THEME.node.padding)
  );
  // The editor's words, with each step's shape named by its kind, as the
  // export dialog says what a format loses of it.
  const labels = React.useMemo((): Partial<Labels> => {
    const base = RTL ? EDITOR_AR : DEFAULT_LABELS;
    return {
      ...(RTL ? EDITOR_AR : {}),
      shape: name => {
        const kind = name.replace(/^custom:/, '');
        return (KINDS as readonly string[]).includes(kind)
          ? words.kinds[kind as Kind]
          : base.shape(name);
      },
    };
  }, [words]);
  const commands = React.useMemo(
    () => workflowCommands(words.deleteSteps),
    [words]
  );
  const [runner] = React.useState(createRunner);
  const [seed, setSeed] = React.useState(1);
  const [said, say] = React.useState('');
  const canConnect = React.useMemo<CanConnect>(
    () => workflowCanConnect(words.reasons),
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
        shapes={shapes}
        theme={THEME}
        canConnect={canConnect}
        commands={commands}
        // A click on a step's connection point adds a step of the same kind
        // beyond it, connected.
        extensions={EXTENSIONS}
        bindings={pageBindings}
        renderNode={renderNode}
        fileName={words.fileName}
        exportFileName='workflow'
        exporters={exporters}
        railItems={<StepItems words={words} />}
        nodePicker={<StepPicker words={words} />}
        // Every step is chosen by its kind and set up in the inspector, so
        // a double click guessing a kind would add one to replace: steps
        // come from the rail or from a line drawn out of another step.
        placeOnDoubleClick={false}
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
        <NameNewSteps words={words} />
        <NextStep words={words} />
        <p role='status' className='sr-only'>
          {said}
        </p>
      </Editor>
    </main>
  );
}
