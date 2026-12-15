import { renderSvg, type Scene } from '@drawsmith/core/svg';
import { Diagram, type DiagramHandle } from '@drawsmith/react';
import { Button } from '@ui-sdk/react/button';
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from '@ui-sdk/react/segmented-control';
import { Toolbar, ToolbarButton } from '@ui-sdk/react/toolbar';
import {
  ArrowUpRight,
  Check,
  Expand,
  GitBranch,
  GitCommitHorizontal,
  Minimize,
  Minus,
  Moon,
  MousePointer2,
  Plus,
  Redo2,
  RotateCcw,
  Scan,
  Sun,
  Undo2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChooseAction, type Transfer } from './choose-action';
import { CommitActions, useCommitMenu } from './commit-actions';
import { CommitList } from './commit-list';
import { Controls, ImportLog } from './controls';
import { DragCanvas } from './drag';
import { clearFeedback, copyText, Feedback, notify } from './feedback';
import { type Disclosure, GIT, graph, THEME } from './graph';
import {
  type Commit,
  type History,
  initial,
  type Operation,
  plan,
  type Request,
  supportsOperation,
} from './history';
import { overview, useInspection } from './inspection';
import { highlightResult, useNodeMotion } from './node-motion';
import { ACTIONS, ScenarioMenu } from './pickers';
import { SCENARIOS, type ScenarioId } from './scenarios';
import { ExportMenu, type Layout, ViewOptions } from './view-options';

const KINDS = [GIT];
const PROGRESS: Record<Operation, string> = {
  rebase: 'Replaying commits',
  merge: 'Merging branches',
  squash: 'Combining commits',
  'cherry-pick': 'Copying commit',
  revert: 'Reverting commit',
};

function routeLabel({ operation, branch, target, pick }: Request) {
  if (operation === 'rebase') return `${branch} → ${target}`;
  if (operation === 'cherry-pick' || operation === 'revert')
    return `${pick} → ${branch}`;
  return `${target} → ${branch}`;
}

function download(svg: string) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'switchyard.svg';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Brand() {
  return (
    <h1>
      <svg
        viewBox='0 0 32 32'
        aria-hidden='true'
        width='28'
        height='28'
        fill='none'
      >
        <path
          fill='currentColor'
          d='M3 10a7 7 0 0 1 7-7h13c3.3 0 6 2.7 6 6v13a7 7 0 0 1-7 7H9a6 6 0 0 1-6-6Z'
        />
        <path
          d='M9 21c8 0 6-10 14-10M9 11h3m8 10h3'
          stroke='white'
          strokeWidth='2.5'
          strokeLinecap='round'
        />
        <circle cx='9' cy='21' r='2.2' fill='white' />
        <circle cx='23' cy='11' r='2.2' fill='white' />
      </svg>
      Switchyard
    </h1>
  );
}

interface Props {
  scenario: ScenarioId;
  onScenario: (id: ScenarioId) => void;
  operation: Operation;
  onOperation: (op: Operation) => void;
}

export function App({
  operation: requested,
  onOperation,
  scenario,
  onScenario,
}: Props) {
  const sample = SCENARIOS[scenario].history;
  const [stack, setStack] = useState([sample]);
  const [revision, setRevision] = useState(0);
  const [cursor, setCursor] = useState(0);
  const history = stack[cursor];
  const imported = stack[0] !== sample;
  const operation = supportsOperation(history, requested)
    ? requested
    : 'revert';
  const [draft, setDraft] = useState(() => initial(history, operation));
  const request =
    draft.operation === operation ? draft : initial(history, operation);
  const projection = useMemo(() => plan(history, request), [history, request]);
  const [preview, setPreview] = useState(false);
  const after = preview && !projection.issue;
  const displayed = after ? projection.result : history;
  const [selected, setSelected] = useState('');
  const [section, setSection] = useState<Disclosure>('');
  function toggle(key: Disclosure) {
    setSection(open => (open === key ? '' : key));
  }
  const [transfer, setTransfer] = useState<Transfer | null>(null);
  const [hint, setHint] = useState('');
  const { menu, handlers } = useCommitMenu(displayed);
  const pending = useRef<{ request: Request; preview: boolean } | null>(null);
  const panel = useRef<HTMLElement>(null);
  const info = displayed.commits.find(c => c.key === selected);
  const [dark, setDark] = useState(() =>
    document.documentElement.dataset.theme
      ? document.documentElement.dataset.theme === 'dark'
      : matchMedia('(prefers-color-scheme: dark)').matches
  );
  const [expanded, setExpanded] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [compact, setCompact] = useState(false);
  const [layout, setLayout] = useState<Layout>('auto');
  const [phoneSize, setPhoneSize] = useState(
    () => matchMedia('(max-width: 680px)').matches
  );
  const vertical = layout === 'auto' ? phoneSize : layout === 'vertical';
  const diagram = useRef<DiagramHandle>(null);
  const scene = useRef<Scene | null>(null);
  const lastHistory = useRef(displayed);
  // A preview may add columns outside the panned viewport. Frame the
  // result, while retaining the user's view for ordinary selections.
  useEffect(() => {
    if (lastHistory.current === displayed) return;
    lastHistory.current = displayed;
    if (!imported) diagram.current?.reset();
  }, [displayed, imported]);
  const doc = useMemo(
    () =>
      graph(displayed, selected, vertical, dark, compact, section, transfer),
    [displayed, selected, vertical, dark, compact, section, transfer]
  );
  const workspace = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  useNodeMotion(canvas);
  // A wide log can open with the top-left corner empty. Reveal the tip
  // using Drawsmith's own focus navigation, keeping the full pan range.
  const framedHistory = useRef<History | null>(null);
  function revealTip(drawing: Scene) {
    if (!imported || transfer) return;
    if (selected) {
      framedHistory.current = null;
      return;
    }
    // Keep the user's pan and keyboard focus through visual changes.
    if (framedHistory.current === displayed) return;
    const branch = after
      ? request.branch
      : displayed.branches.keys().next().value;
    const tipId = displayed.branches.get(branch ?? '');
    const tip = displayed.commits.find(c => c.id === tipId);
    if (!tip) return;
    requestAnimationFrame(() => {
      if (scene.current !== drawing || !canvas.current) return;
      framedHistory.current = displayed;
      const fit = Math.min(
        canvas.current.clientWidth / drawing.viewBox.w,
        canvas.current.clientHeight / drawing.viewBox.h
      );
      if (fit < (diagram.current?.getViewport()?.zoom ?? 0) - 0.01)
        diagram.current?.focusNode(tip.key);
    });
  }
  const transformScene = useInspection(canvas, selected);
  // A press can unset Drawsmith's automatic fit. Frame the inspection
  // again when opening or changing details, leaving manual pan intact.
  useEffect(() => {
    if (!selected && !section && !vertical) return;
    const id = requestAnimationFrame(() => diagram.current?.reset());
    return () => cancelAnimationFrame(id);
  }, [selected, section, vertical]);
  function fitGraph() {
    setSection('');
    setSelected('');
    diagram.current?.fit();
  }
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  }, [dark]);
  const cancelTransfer = useCallback(() => {
    setTransfer(null);
    if (transfer) diagram.current?.focusNode(transfer.commit.key);
  }, [transfer]);
  useEffect(() => {
    function exit(event: KeyboardEvent) {
      if (
        event.key === '0' &&
        event.target instanceof Element &&
        canvas.current?.contains(event.target)
      ) {
        setSection('');
        setSelected('');
      }
      if (
        event.key === 'Escape' &&
        !event.defaultPrevented &&
        !document.querySelector(
          '.pop:popover-open,[role=dialog]:popover-open,dialog[open]'
        ) &&
        !(event.target instanceof HTMLInputElement)
      ) {
        if (transfer) {
          return;
        }
        setExpanded(false);
        setSelected('');
      }
    }
    window.addEventListener('keydown', exit);
    return () => window.removeEventListener('keydown', exit);
  }, [transfer]);
  const work = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState('');
  const cancelWork = useCallback(() => {
    work.current?.abort();
    work.current = null;
    setBusy('');
    clearFeedback();
  }, []);
  useEffect(() => {
    window.addEventListener('popstate', cancelWork);
    return () => {
      window.removeEventListener('popstate', cancelWork);
      work.current?.abort();
    };
  }, [cancelWork]);

  function change(next: Request) {
    setDraft(next);
    setPreview(false);
    setSelected('');
    cancelWork();
  }
  function focusPanel() {
    requestAnimationFrame(() => {
      const element = panel.current;
      element?.querySelector('.panel-body')?.scrollTo(0, 0);
      element
        ?.querySelector<HTMLElement>('.operation')
        ?.focus({ preventScroll: true });
      if (matchMedia('(max-width:900px)').matches)
        element?.scrollIntoView({ block: 'start' });
    });
  }
  function prepare(next: Request, show = false) {
    setTransfer(null);
    setExpanded(false);
    change(next);
    if (next.operation !== operation) {
      pending.current = { request: next, preview: show };
      onOperation(next.operation);
    }
    if (!show) focusPanel();
    else if (next.operation === operation) compare(true);
    else revealCanvas();
  }
  function choose(commit: Commit, destination: string) {
    setExpanded(false);
    setSelected('');
    cancelWork();
    setTransfer({ commit, destination });
  }
  function visit(key: string) {
    inspect(key);
    if (selected !== key) diagram.current?.focusNode(key);
  }
  useEffect(() => {
    const queued = pending.current;
    pending.current = null;
    const match = queued?.request.operation === operation ? queued : null;
    setDraft(match?.request ?? initial(history, operation));
    setPreview(match?.preview ?? false);
    setSelected('');
    setTransfer(null);
  }, [operation, history]);
  useEffect(() => {
    const phone = matchMedia('(max-width: 680px)');
    function resize() {
      setPhoneSize(phone.matches);
    }
    phone.addEventListener('change', resize);
    return () => phone.removeEventListener('change', resize);
  }, []);
  function load(source: History) {
    setTransfer(null);
    setRevision(previous => previous + 1);
    setStack([source]);
    setCursor(0);
    change(
      initial(
        source,
        supportsOperation(source, requested) ? requested : 'revert'
      )
    );
    notify(source === sample ? 'Sample restored' : 'Log loaded locally');
  }
  function inspect(key: string) {
    setSection('');
    setSelected(key === selected ? '' : key);
    if ((operation === 'cherry-pick' || operation === 'revert') && !after) {
      const pick = history.commits.find(c => c.key === key);
      if (pick) setDraft({ ...request, pick: pick.id });
    }
  }
  function revealCanvas() {
    const bar = workspace.current;
    if (bar && bar.getBoundingClientRect().top < 0)
      bar.scrollIntoView({ block: 'start' });
  }
  function compare(next: boolean) {
    setTransfer(null);
    setPreview(next);
    setSelected('');
    if (next) revealCanvas();
    cancelWork();
  }
  // UI SDK keeps the initiating button pending for this promise. Leaving
  // the preview cancels the in-flight save before it can change history.
  async function rehearse(next: Request, saving = false) {
    const result = next === request ? projection : plan(history, next);
    if (result.issue || work.current) return;
    const before = scene.current;
    if (!saving) prepare(next, true);
    const task = new AbortController();
    work.current = task;
    const label = saving ? 'Saving in sandbox' : PROGRESS[next.operation];
    const detail = routeLabel(next);
    if (
      canvas.current &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      setBusy(label);
      notify(label, { type: 'loading', detail });
      const tip = result.result.branches.get(next.branch);
      const affected = result.created.length
        ? result.created
        : result.result.commits.filter(c => c.id === tip);
      await highlightResult(
        canvas.current,
        new Set(affected.map(c => c.key)),
        saving,
        task.signal,
        () => saving || scene.current !== before
      );
    }
    if (task.signal.aborted) return;
    work.current = null;
    setBusy('');
    if (!saving) {
      notify(`${ACTIONS[next.operation][0]} preview`, { type: 'info', detail });
      return;
    }
    setStack([...stack.slice(0, cursor + 1), projection.result]);
    setCursor(cursor + 1);
    pending.current = { request, preview: false };
    setSelected('');
    setPreview(false);
    notify(`${ACTIONS[operation][0]} saved in sandbox`, {
      detail,
      undo: () => setCursor(cursor),
    });
  }
  async function save(copy: boolean) {
    if (!scene.current) return;
    const svg = renderSvg(overview(scene.current), {
      colors: dark ? 'dark' : 'light',
      theme: THEME,
      title,
      background: true,
    });
    if (!copy) {
      download(svg);
      notify('SVG export started');
      return;
    }
    await copyText(svg, 'SVG');
  }
  const title = `${after ? 'Projected' : 'Current'} Git history, ${displayed.commits.length} commits on ${displayed.branches.size} ${displayed.branches.size === 1 ? 'branch' : 'branches'}`;
  return (
    <div className='shell' data-expanded={expanded}>
      <header>
        <Brand />
        <div className='repo'>
          <span className='slash'>/</span>
          <ScenarioMenu
            current={scenario}
            imported={imported}
            choose={next => {
              if (next === scenario) {
                load(sample);
                onOperation(SCENARIOS[next].operation);
              } else onScenario(next);
            }}
          />
        </div>
        <div className='actions'>
          <Button
            className='icon theme'
            aria-label={dark ? 'Use light theme' : 'Use dark theme'}
            title={dark ? 'Light theme' : 'Dark theme'}
            onClick={() => setDark(!dark)}
          >
            {dark ? <Sun /> : <Moon />}
          </Button>
          <ExportMenu save={copy => void save(copy)} />
          <ImportLog load={load} />
        </div>
      </header>
      <main>
        <section className='workspace' aria-label='Branch map' {...handlers}>
          <div ref={workspace} className='bar'>
            <SegmentedControl
              className='compare'
              aria-label='Compare Git history'
              value={after ? 'after' : 'before'}
              onValueChange={value => compare(value === 'after')}
            >
              <SegmentedControlIndicator className='compare-indicator' />
              <SegmentedControlItem value='before'>Before</SegmentedControlItem>
              <SegmentedControlItem
                value='after'
                disabled={!!transfer || !!projection.issue}
              >
                After
              </SegmentedControlItem>
            </SegmentedControl>
            <ViewOptions
              compact={compact}
              setCompact={setCompact}
              layout={layout}
              setLayout={setLayout}
            />
            <Toolbar aria-label='Diagram view'>
              <ToolbarButton
                className='icon'
                aria-label='Zoom out'
                title='Zoom out'
                onClick={() => diagram.current?.zoomOut()}
              >
                <Minus />
              </ToolbarButton>
              <ToolbarButton
                className='zoom'
                title='Actual size'
                aria-label={`${Math.round(zoom * 100)}%, reset to actual size`}
                onClick={() => diagram.current?.zoomTo(1)}
              >
                {Math.round(zoom * 100)}%
              </ToolbarButton>
              <ToolbarButton
                className='icon'
                aria-label='Zoom in'
                title='Zoom in'
                onClick={() => diagram.current?.zoomIn()}
              >
                <Plus />
              </ToolbarButton>
              <ToolbarButton
                className='icon fit'
                aria-label='Fit graph'
                title='Fit graph (0)'
                onClick={fitGraph}
              >
                <Scan />
              </ToolbarButton>
            </Toolbar>

            <Button
              className='icon expand'
              aria-label={expanded ? 'Exit expanded view' : 'Expand graph'}
              title={expanded ? 'Exit expanded view' : 'Expand graph'}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? <Minimize /> : <Expand />}
            </Button>
          </div>
          <DragCanvas
            ref={canvas}
            history={displayed}
            after={after}
            selected={selected}
            dark={dark}
            choose={choose}
            feedback={setHint}
          >
            <Diagram
              key={`${revision}-${compact}-${vertical ? 'portrait' : 'landscape'}`}
              style={{ background: 'transparent' }}
              viewportMode='full-page'
              doc={doc}
              title={title}
              kinds={KINDS}
              colors={dark ? 'dark' : 'light'}
              theme={THEME}
              ref={diagram}
              className='diagram'
              readableFit={
                imported
                  ? 10.7
                  : displayed.commits.length > (vertical ? 12 : 18)
                    ? 12
                    : undefined
              }
              worker={false}
              streaming={false}
              transformScene={transformScene}
              onNodeClick={(id, _node, event) => {
                const piece =
                  event.target instanceof Element
                    ? event.target.getAttribute('data-drawsmith-piece')
                    : null;
                if (piece === 'files' || piece === 'people') toggle(piece);
                else inspect(id);
              }}
              onViewportChange={({ x, y, zoom }) => {
                setZoom(zoom);
                // Keep the grid anchored to world coordinates through pan and zoom.
                const pitch = 25 * zoom;
                const step = pitch * 2 ** Math.round(Math.log2(22 / pitch));
                const style = canvas.current?.style;
                style?.setProperty('--grid-origin', `${x}px ${y}px`);
                style?.setProperty('--grid-size', `${step}px`);
              }}
              onStateChange={state => {
                if (state.status === 'ok') {
                  scene.current = state.scene;
                  revealTip(state.scene);
                }
              }}
            />
          </DragCanvas>

          <div className='context'>
            {hint ? (
              <span className='status dragging' role='status'>
                <MousePointer2 />
                {hint}
              </span>
            ) : transfer ? (
              <span role='status' className='status dragging'>
                Choose an action for {transfer.commit.subject} on{' '}
                {transfer.destination}
              </span>
            ) : info ? (
              <div className='details'>
                <GitCommitHorizontal />
                <strong title={info.subject}>{info.subject}</strong>
                <code>{info.id.slice(0, 9)}</code>
                <span className='parents'>
                  {info.parents.length
                    ? `Parent${info.parents.length > 1 ? 's' : ''}`
                    : 'Initial commit'}
                  {info.parents.map(id => {
                    const parent = displayed.commits.find(c => c.id === id);
                    return parent ? (
                      <Button
                        key={id}
                        title={parent.subject}
                        onClick={() => visit(parent.key)}
                      >
                        {id.slice(0, 8)}
                      </Button>
                    ) : (
                      <code key={id}>{id.slice(0, 8)}</code>
                    );
                  })}
                </span>
                <div className='disclosures'>
                  {info.stats && (
                    <Button
                      aria-expanded={section === 'files'}
                      onClick={() => toggle('files')}
                    >
                      Files
                    </Button>
                  )}
                  <Button
                    aria-expanded={section === 'people'}
                    onClick={() => toggle('people')}
                  >
                    Contributors
                  </Button>
                </div>
                <span className='sr' aria-live='polite'>
                  {section === 'files'
                    ? info.stats?.changes
                        .map(
                          ([path, a, d]) =>
                            `${path}, ${a} additions, ${d} deletions`
                        )
                        .join('. ')
                    : section === 'people'
                      ? [info.author, info.coauthor].filter(Boolean).join(', ')
                      : ''}
                </span>
                <Button
                  className='icon'
                  aria-label='Close commit details'
                  onClick={() => setSelected('')}
                >
                  <X />
                </Button>
              </div>
            ) : (
              <>
                <span className='status' role='status'>
                  {after ? (
                    <>
                      <Check />
                      Preview · {projection.created.length} new{' '}
                      {projection.created.length === 1 ? 'commit' : 'commits'}
                    </>
                  ) : (
                    <>
                      <MousePointer2 />
                      <span className='guide'>Drag empty space to pan · </span>
                      Drag a commit to a branch tip
                      <span className='guide'> · Right-click for actions</span>
                    </>
                  )}
                </span>
                <span className='branch-count'>
                  <GitBranch />
                  {displayed.branches.size}{' '}
                  {displayed.branches.size === 1 ? 'branch' : 'branches'}
                </span>
              </>
            )}
          </div>
          <CommitList
            key={revision}
            history={displayed}
            selected={selected}
            inspect={visit}
          />
          <CommitActions
            menu={menu}
            history={displayed}
            after={after}
            selected={selected}
            inspect={visit}
            choose={choose}
            prepare={prepare}
          />
        </section>
        {transfer && (
          <ChooseAction
            key={transfer.commit.key}
            move={destination => setTransfer({ ...transfer, destination })}
            history={history}
            transfer={transfer}
            preview={next => void rehearse(next)}
            cancel={cancelTransfer}
          />
        )}
        <Controls
          panel={panel}
          back={() => compare(false)}
          tools={
            <div className='history-tools'>
              <Toolbar aria-label='Sandbox history'>
                <ToolbarButton
                  className='icon'
                  aria-label='Undo'
                  title='Undo'
                  disabled={!after && cursor === 0}
                  onClick={() => {
                    if (after) compare(false);
                    else {
                      setCursor(cursor - 1);
                      notify('Sandbox change undone');
                    }
                  }}
                >
                  <Undo2 />
                </ToolbarButton>
                <ToolbarButton
                  className='icon'
                  aria-label='Redo'
                  title='Redo'
                  disabled={after || cursor === stack.length - 1}
                  onClick={() => {
                    setCursor(cursor + 1);
                    notify('Sandbox change restored');
                  }}
                >
                  <Redo2 />
                </ToolbarButton>
                <ToolbarButton
                  className='icon'
                  aria-label='Reset to sample'
                  title='Reset to sample'
                  onClick={() => load(sample)}
                >
                  <RotateCcw />
                </ToolbarButton>
              </Toolbar>
            </div>
          }
          history={history}
          request={request}
          plan={projection}
          after={after}
          switchTo={next => {
            change(initial(history, next));
            onOperation(next);
          }}
          change={change}
          busy={busy}
          apply={() => rehearse(request, true)}
          preview={() => rehearse(request)}
          inspect={key => {
            inspect(key);
            diagram.current?.focusNode(key);
          }}
          selected={selected}
        />
      </main>
      <Feedback />
      <footer className='foot'>
        <span>
          <span className='source'>{imported ? 'Imported' : 'Sample'} · </span>
          Local sandbox
        </span>
        <a href='https://drawsmith.dev' target='_blank' rel='noreferrer'>
          Built with Drawsmith <ArrowUpRight />
        </a>
      </footer>
    </div>
  );
}
