// The app: a bar with the workflows and Run, then three columns, the side
// panel, the canvas and the run log. The canvas is the library's, given
// the step types as a kind, the app's theme and its cards; the rest is
// the app's own. Each workflow keeps its edits while the page is open,
// and the runs of the session are kept per workflow.

import type { DiagramDoc, Id } from '@drawsmith/core';
import { runRules } from '@drawsmith/core';
import {
  Canvas,
  EditorRoot,
  useDiagramStore,
  useDoc,
  useHistory,
  useMarks,
  usePlace,
  useSelection,
  useViewport,
} from '@drawsmith/react/edit';
import * as React from 'react';
import type { TestOutcome } from '../flow/handlers';
import { createRunSession, type RunRecord } from '../flow/runs';
import {
  automationStepTypes,
  STEP_TYPE_NAMES,
  TYPE_WORDS,
} from '../flow/step-types';
import { sampleWorkflows, type Workflow } from '../flow/workflows';
import { CANVAS_THEME } from './canvas-theme';
import { Icon, Mark, TypeIcon } from './icons';
import { Inspector } from './inspector';
import { OutcomesProvider, type OutcomesValue } from './outcomes';
import { RunLog } from './run-log';
import { stepRenderNode } from './step-card';

/** Made once: the editor reads each list once. */
const TYPES = automationStepTypes();
const KINDS = [TYPES.kind];
const RENDER_NODE = stepRenderNode(TYPES);
const PHONE = matchMedia('(max-width: 819px)').matches;

/** Waits on the wall clock, giving up when `signal` is aborted. */
function wallWait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(signal.reason);
    });
  });
}

type Mode = 'light' | 'dark';
type View = 'canvas' | 'step' | 'log';

/** The page's colours: the address's, else the computer's. */
function firstMode(): Mode {
  const asked = new URLSearchParams(location.search).get('theme');
  if (asked === 'dark' || asked === 'light') return asked;
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** Puts the marks of the run in view on the canvas. */
function RunMarks({ run }: { run: RunRecord | undefined }): null {
  const marks = useMarks();
  const now = run?.marks;
  React.useEffect(() => {
    marks.set(now ?? {});
  }, [marks, now]);
  return null;
}

/** Adds a step of a chosen type, from a short list under a button. */
function AddStep(): React.JSX.Element {
  const place = usePlace();
  const [open, setOpen] = React.useState(false);
  const box = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      box.current?.querySelector('button')?.focus();
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return (
    <div className='add' ref={box}>
      <button
        type='button'
        className='button'
        aria-expanded={open}
        aria-controls='add-list'
        onClick={() => setOpen(o => !o)}
      >
        <Icon name='plus' size={15} /> Add step
      </button>
      {open ? (
        <ul id='add-list' className='add-list' aria-label='Step types'>
          {STEP_TYPE_NAMES.map(type => (
            <li key={type}>
              <button
                type='button'
                // biome-ignore lint/a11y/noAutofocus: the list opens for a choice, so the first is ready
                autoFocus={type === STEP_TYPE_NAMES[0]}
                onClick={() => {
                  setOpen(false);
                  place.add(TYPES.newStep(type));
                }}
              >
                <span
                  className='card-icon'
                  data-family={TYPES.byName[type].data.family}
                >
                  <TypeIcon type={type} size={16} />
                </span>
                <span>
                  <span className='add-name'>{TYPE_WORDS[type]}</span>
                  <span className='add-blurb'>
                    {TYPES.byName[type].data.blurb}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function CanvasTools(): React.JSX.Element {
  const { undo, redo, canUndo, canRedo } = useHistory();
  const view = useViewport();
  return (
    <div className='tools' role='toolbar' aria-label='Canvas'>
      <AddStep />
      <span className='tools-gap' />
      <button
        type='button'
        className='icon-button'
        aria-label='Undo'
        disabled={!canUndo}
        onClick={undo}
      >
        <Icon name='undo' />
      </button>
      <button
        type='button'
        className='icon-button'
        aria-label='Redo'
        disabled={!canRedo}
        onClick={redo}
      >
        <Icon name='redo' />
      </button>
      <span className='tools-gap' />
      <button
        type='button'
        className='icon-button'
        aria-label='Zoom out'
        disabled={!view.canZoomOut}
        onClick={view.zoomOut}
      >
        <Icon name='minus' />
      </button>
      <span className='zoom mono'>
        <span className='sr-only'>Zoom </span>
        {Math.round(view.zoom * 100)}%
      </span>
      <button
        type='button'
        className='icon-button'
        aria-label='Zoom in'
        disabled={!view.canZoomIn}
        onClick={view.zoomIn}
      >
        <Icon name='plus' />
      </button>
      <button
        type='button'
        className='icon-button'
        aria-label='Show the whole workflow'
        onClick={view.fit}
      >
        <Icon name='fit' />
      </button>
    </div>
  );
}

interface WorkspaceProps {
  workflow: Workflow;
  workflows: readonly Workflow[];
  onWorkflow(id: string): void;
  session: ReturnType<typeof createRunSession>;
  runs: readonly RunRecord[];
  viewed: RunRecord | undefined;
  onView(id: string): void;
  mode: Mode;
  onMode(mode: Mode): void;
}

function Workspace({
  workflow,
  workflows,
  onWorkflow,
  session,
  runs,
  viewed,
  onView,
  mode,
  onMode,
}: WorkspaceProps): React.JSX.Element {
  const store = useDiagramStore();
  const { doc } = useDoc();
  const selection = useSelection();
  const viewport = useViewport();
  const [view, setView] = React.useState<View>('canvas');
  const problems = React.useMemo(
    () => runRules(doc, [], { kinds: KINDS }),
    [doc]
  );
  const selected =
    selection.ids.length === 1 &&
    TYPES.typeOf(doc.nodes.find(n => n.id === selection.ids[0])) !== undefined
      ? (selection.ids[0] as Id)
      : null;
  const busy = viewed?.state === 'running';
  const run = () => {
    onView(
      session.start({
        id: workflow.id,
        name: workflow.name,
        doc: store.getState().doc,
        initial: workflow.initial,
      })
    );
    setView(v => (v === 'step' ? 'log' : v));
  };
  /** Selects a step and puts it in the middle of the canvas. */
  const pick = (step: Id) => {
    selection.select([step]);
    const node = store.getState().doc.nodes.find(n => n.id === step);
    if (node?.x !== undefined && node.y !== undefined)
      viewport.panTo(node.x + (node.w ?? 0) / 2, node.y + (node.h ?? 0) / 2);
  };
  return (
    <div className='app' data-view={view}>
      <header className='bar'>
        <div className='brand'>
          <Mark />
          <span className='brand-name'>Spindle</span>
        </div>
        <nav className='flows' aria-label='Workflows'>
          {workflows.map(w => (
            <button
              key={w.id}
              type='button'
              className='flow-tab'
              aria-current={w.id === workflow.id ? 'page' : undefined}
              onClick={() => onWorkflow(w.id)}
            >
              {w.name}
            </button>
          ))}
        </nav>
        <div className='bar-end'>
          <button
            type='button'
            className='icon-button'
            aria-label='Dark mode'
            aria-pressed={mode === 'dark'}
            onClick={() => onMode(mode === 'dark' ? 'light' : 'dark')}
          >
            <Icon name={mode === 'dark' ? 'sun' : 'moon'} />
          </button>
          <button
            type='button'
            className='button primary run'
            disabled={busy || problems.length > 0}
            title={
              problems.length > 0
                ? 'Fix the problems in the side panel first.'
                : undefined
            }
            onClick={run}
          >
            <Icon name='play' size={14} />
            {busy ? 'Running…' : 'Run'}
          </button>
        </div>
      </header>
      <fieldset className='views'>
        <legend className='sr-only'>Show</legend>
        {(['canvas', 'step', 'log'] as const).map(v => (
          <button
            key={v}
            type='button'
            aria-pressed={view === v}
            onClick={() => setView(v)}
          >
            {v === 'canvas' ? 'Canvas' : v === 'step' ? 'Settings' : 'Run log'}
          </button>
        ))}
      </fieldset>
      <main className='work'>
        <h1 className='sr-only'>{workflow.name}</h1>
        <aside
          className='side'
          aria-label='Settings'
          data-has-step={selected ? true : undefined}
        >
          <Inspector
            stepTypes={TYPES}
            workflow={workflow}
            problems={problems}
            onClose={() => selection.clear()}
          />
        </aside>
        <section className='stage' aria-label='Workflow canvas'>
          <CanvasTools />
          <Canvas
            className='canvas'
            colors={mode}
            title={`${workflow.name} workflow`}
            renderNode={RENDER_NODE}
            // On a phone the workflow opens at a size its words can be
            // read at, from its start, rather than whole.
            {...(PHONE ? { readableFit: 8 } : {})}
          />
          <RunMarks run={viewed} />
        </section>
        <aside className='log-col' aria-label='Run log'>
          <RunLog
            session={session}
            runs={runs}
            run={viewed}
            onView={onView}
            selected={selected}
            onPick={step => {
              pick(step);
            }}
            onClearSelection={() => selection.clear()}
            workflowName={workflow.name}
          />
        </aside>
      </main>
    </div>
  );
}

export function App(): React.JSX.Element {
  const [workflows] = React.useState(sampleWorkflows);
  const docs = React.useRef(new Map<string, DiagramDoc>());
  const [activeId, setActiveId] = React.useState(workflows[0]?.id ?? '');
  const active = workflows.find(w => w.id === activeId) as Workflow;
  const [mode, setMode] = React.useState<Mode>(firstMode);
  React.useLayoutEffect(() => {
    document.documentElement.dataset.theme = mode;
  }, [mode]);

  // How each step behaves in test runs, per workflow.
  const [outcomes, setOutcomes] = React.useState<
    Record<string, Record<Id, TestOutcome>>
  >({});
  const outcomesNow = React.useRef(outcomes);
  outcomesNow.current = outcomes;
  const outcomeValue = React.useMemo<OutcomesValue>(
    () => ({
      of: step => outcomes[activeId]?.[step] ?? 'succeeds',
      set: (step, outcome) =>
        setOutcomes(all => ({
          ...all,
          [activeId]: { ...all[activeId], [step]: outcome },
        })),
    }),
    [outcomes, activeId]
  );

  const [session] = React.useState(() =>
    createRunSession({
      stepTypes: TYPES,
      wait: wallWait,
      outcomeOf: (workflowId, step) =>
        outcomesNow.current[workflowId]?.[step] ?? 'succeeds',
    })
  );
  const all = React.useSyncExternalStore(session.subscribe, session.runs);
  const runs = React.useMemo(
    () => all.filter(r => r.workflowId === activeId),
    [all, activeId]
  );
  const [viewedIds, setViewedIds] = React.useState<Record<string, string>>({});
  const viewed =
    runs.find(r => r.id === viewedIds[activeId]) ?? runs.at(-1) ?? undefined;
  React.useEffect(
    () => () => {
      for (const run of session.runs())
        if (run.state === 'running') session.cancel(run.id);
    },
    [session]
  );

  return (
    <OutcomesProvider value={outcomeValue}>
      <EditorRoot
        key={activeId}
        defaultDoc={docs.current.get(activeId) ?? active.doc}
        kinds={KINDS}
        theme={CANVAS_THEME}
        onChange={doc => docs.current.set(activeId, doc)}
      >
        <Workspace
          workflow={active}
          workflows={workflows}
          onWorkflow={setActiveId}
          session={session}
          runs={runs}
          viewed={viewed}
          onView={id => setViewedIds(v => ({ ...v, [activeId]: id }))}
          mode={mode}
          onMode={setMode}
        />
      </EditorRoot>
    </OutcomesProvider>
  );
}
