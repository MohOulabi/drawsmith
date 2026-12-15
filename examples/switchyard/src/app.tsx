import { renderSvg, type Scene } from '@drawsmith/core/svg';
import { Diagram, type DiagramHandle } from '@drawsmith/react';
import { Button } from '@ui-sdk/react/button';
import { Toolbar, ToolbarButton } from '@ui-sdk/react/toolbar';
import {
  ArrowUpRight,
  Check,
  Download,
  FolderGit2,
  GitBranch,
  GitCommitHorizontal,
  GitFork,
  Maximize,
  Minimize,
  Minus,
  Moon,
  PanelRight,
  Plus,
  Redo2,
  RotateCcw,
  Sun,
  Undo2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CommitList } from './commit-list';
import { Controls, ImportLog } from './controls';
import { GIT, graph, railway, THEME } from './graph';
import {
  type History,
  initial,
  type Operation,
  plan,
  type Request,
  SAMPLE,
} from './history';

const KINDS = [GIT];

function download(scene: Scene, title: string, dark: boolean) {
  const svg = renderSvg(scene, {
    colors: dark ? 'dark' : 'light',
    theme: THEME,
    title,
    background: true,
  });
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
  operation: Operation;
  onOperation: (op: Operation) => void;
}

export function App({ operation, onOperation }: Props) {
  const [stack, setStack] = useState([SAMPLE]);
  const [revision, setRevision] = useState(0);
  const [cursor, setCursor] = useState(0);
  const history = stack[cursor];
  const [draft, setDraft] = useState(() => initial(history, operation));
  const request =
    draft.operation === operation ? draft : initial(history, operation);
  const projection = useMemo(() => plan(history, request), [history, request]);
  const [preview, setPreview] = useState(false);
  const after = preview && !projection.issue;
  const displayed = after ? projection.result : history;
  const [selected, setSelected] = useState('');
  const info = displayed.commits.find(c => c.key === selected);
  const [dark, setDark] = useState(
    () => matchMedia('(prefers-color-scheme: dark)').matches
  );
  const [expanded, setExpanded] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [vertical, setVertical] = useState(
    () => matchMedia('(max-width: 680px)').matches
  );
  const diagram = useRef<DiagramHandle>(null);
  const scene = useRef<Scene | null>(null);
  const doc = useMemo(
    () => graph(displayed, selected, vertical, dark),
    [displayed, selected, vertical, dark]
  );
  const workspace = useRef<HTMLDivElement>(null);
  const [message, setMessage] = useState('');
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  }, [dark]);
  useEffect(() => {
    function exit(event: KeyboardEvent) {
      if (
        event.key === 'Escape' &&
        !(event.target instanceof HTMLInputElement)
      ) {
        setExpanded(false);
        setSelected('');
      }
    }
    window.addEventListener('keydown', exit);
    return () => window.removeEventListener('keydown', exit);
  }, []);
  const imported = stack[0] !== SAMPLE;

  function change(next: Request) {
    setDraft(next);
    setPreview(false);
    setSelected('');
    setMessage('');
  }
  useEffect(() => {
    setDraft(initial(history, operation));
    setPreview(false);
    setSelected('');
  }, [operation, history]);
  useEffect(() => {
    const phone = matchMedia('(max-width: 680px)');
    function resize() {
      setVertical(phone.matches);
    }
    phone.addEventListener('change', resize);
    return () => phone.removeEventListener('change', resize);
  }, []);
  function load(source: History) {
    setRevision(previous => previous + 1);
    setStack([source]);
    setCursor(0);
    change(initial(source, operation));
    setMessage(source === SAMPLE ? 'Sample restored.' : 'Log loaded locally.');
  }
  function inspect(key: string) {
    setSelected(key === selected ? '' : key);
    if (operation === 'cherry-pick' && !after) {
      const pick = history.commits.find(c => c.key === key);
      if (pick) setDraft({ ...request, pick: pick.id });
    }
  }
  function compare(next: boolean) {
    setPreview(next);
    setSelected('');
    if (
      next &&
      workspace.current &&
      workspace.current.getBoundingClientRect().top < 0
    )
      workspace.current.scrollIntoView({ block: 'start' });
    setMessage(
      next ? `Preview. ${projection.summary}` : 'Showing the original graph.'
    );
  }
  function keep() {
    setStack([...stack.slice(0, cursor + 1), projection.result]);
    setCursor(cursor + 1);
    change(initial(projection.result, operation));
    setMessage('Kept in the sandbox. Undo to go back.');
  }
  const title = `${after ? 'Projected' : 'Current'} Git history, ${displayed.commits.length} commits on ${displayed.branches.size} branches`;
  return (
    <div className='shell' data-expanded={expanded}>
      <header>
        <Brand />
        <div className='repo'>
          <span className='slash'>/</span>
          <FolderGit2 />
          {imported ? 'Imported history' : 'storefront'}
          {!imported && <span className='sample'>Sample</span>}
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
          <Button
            className='button save'
            aria-label='Export SVG'
            title='Export SVG'
            onClick={() => {
              if (scene.current) download(scene.current, title, dark);
            }}
          >
            <Download />
            <span>Export SVG</span>
          </Button>
          <ImportLog load={load} />
        </div>
      </header>
      <main>
        <section className='workspace' aria-label='Branch map'>
          <div ref={workspace} className='bar'>
            <h2>
              <GitFork />
              Branch graph
            </h2>
            <div className='compare'>
              <Button aria-pressed={!after} onClick={() => compare(false)}>
                Before
              </Button>
              <Button
                aria-pressed={after}
                disabled={!!projection.issue}
                onClick={() => compare(true)}
              >
                After
              </Button>
            </div>

            <div className='history-tools'>
              {' '}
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
                      setMessage('Undone.');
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
                    setMessage('Redone.');
                  }}
                >
                  <Redo2 />
                </ToolbarButton>
                <ToolbarButton
                  className='icon'
                  aria-label='Reset to sample'
                  title='Reset to sample'
                  onClick={() => load(SAMPLE)}
                >
                  <RotateCcw />
                </ToolbarButton>
              </Toolbar>
            </div>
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
                title='Fit graph'
                onClick={() => diagram.current?.fit()}
              >
                <Maximize />
              </ToolbarButton>
            </Toolbar>

            <Button
              className='icon expand'
              aria-label={expanded ? 'Exit expanded view' : 'Expand graph'}
              title={expanded ? 'Exit expanded view' : 'Expand graph'}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? <Minimize /> : <PanelRight />}
            </Button>
          </div>
          <div className='drawing' data-preview={after} data-trace={!!selected}>
            <Diagram
              key={`${revision}-${vertical ? 'portrait' : 'landscape'}`}
              style={{ background: 'transparent' }}
              doc={doc}
              title={title}
              kinds={KINDS}
              colors={dark ? 'dark' : 'light'}
              theme={THEME}
              ref={diagram}
              className='diagram'
              readableFit={
                displayed.commits.length > (vertical ? 12 : 18) ? 12 : undefined
              }
              worker={false}
              streaming={false}
              transformScene={railway}
              onNodeClick={id => inspect(id)}
              onViewportChange={view => setZoom(view.zoom)}
              onStateChange={state => {
                if (state.status === 'ok') scene.current = state.scene;
              }}
            />
          </div>

          <div className='context'>
            {info ? (
              <div className='details'>
                <GitCommitHorizontal />
                <strong>{info.subject}</strong>
                <code>{info.id}</code>
                <span>
                  {info.parents.length
                    ? `Parent${info.parents.length > 1 ? 's' : ''}  ${info.parents.join(', ')}`
                    : 'Initial commit'}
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
                    message || 'Select a commit to trace its history'
                  )}
                </span>
                <span className='branch-count'>
                  <GitBranch />
                  {displayed.branches.size} branches
                </span>
              </>
            )}
          </div>
          <CommitList
            key={revision}
            history={displayed}
            selected={selected}
            inspect={key => {
              inspect(key);
              if (selected !== key) diagram.current?.focusNode(key);
            }}
          />
        </section>
        <Controls
          history={history}
          request={request}
          plan={projection}
          after={after}
          switchTo={next => {
            change(initial(history, next));
            onOperation(next);
          }}
          change={change}
          apply={keep}
          preview={() => compare(true)}
          inspect={key => {
            inspect(key);
            diagram.current?.focusNode(key);
          }}
          selected={selected}
        />
      </main>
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
