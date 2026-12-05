// The recorded answer of stream.html, handed to the editor through
// EditorRoot's own props, as a React host whose model hook gives the text
// so far and whether it is still busy: `source={failed ? null : text}`
// and `streaming={busy}`, with no effect of the page's own. The status
// line reads useStreaming, Stop runs the action stopStreaming, and the
// host ends its request when it hears of the stop. Play starts an
// answer, Fail ends it as a failed request would. The registry's Show
// button does what Show does here: it brings what is being written into
// the middle of the view. `?settle=keep` keeps the boxes where they grew
// at the end, where by default they are laid out once more.

import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import './styles.css';
import './edit.css';

import { createDiagramStore } from '@drawsmith/core/edit';
import {
  Canvas,
  type CanvasHandle,
  EditorRoot,
  stepLabel,
  useAction,
  useHistory,
  useLabels,
  useStreaming,
  useViewport,
} from '@drawsmith/react/edit';
import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot, type Root as ReactRoot } from 'react-dom/client';

const ANSWER = `Here is the order flow as a flowchart:

\`\`\`mermaid
flowchart TD
  Start([Order placed]) --> Check{In stock?}
  Check -->|yes| Reserve[Reserve items]
  Check -->|no| Backorder[Place back order]
  Backorder --> Notify[Tell the customer]
  Reserve --> Pay[Take payment]
  Pay --> Paid{Paid?}
  Paid -->|yes| Pack[Pack the parcel]
  Paid -->|no| Retry[Ask for another card]
  Retry --> Pay
  Pack --> Ship[Hand to the courier]
  Ship --> Track[Send tracking link]
  Track --> Done([Delivered])
  Notify --> Done
\`\`\`

Each box is one step; the diamonds are the questions asked on the way.
`;

const QUERY = new URLSearchParams(window.location.search);
/** Characters handed over per tick, and the time between ticks in ms. */
const CHUNK = Number(QUERY.get('chunk') ?? 6);
const TICK = Number(QUERY.get('tick') ?? 60);
const SETTLE = QUERY.get('settle') === 'keep' ? 'keep' : 'fresh';

/** A stand-in for a host's own model hook: the text so far, whether the
 *  request is still running, and whether it failed. */
function useRecordedAnswer() {
  const [at, setAt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!busy) return;
    const timer = window.setInterval(() => {
      setAt(was => {
        const next = Math.min(ANSWER.length, was + CHUNK);
        if (next >= ANSWER.length) setBusy(false);
        return next;
      });
    }, TICK);
    return () => window.clearInterval(timer);
  }, [busy]);
  return {
    // Nothing yet while the request starts, as a model's hook gives.
    text: at === 0 ? undefined : ANSWER.slice(0, at),
    busy,
    failed,
    start() {
      setAt(0);
      setFailed(false);
      setBusy(true);
    },
    // A failure is said in the render that turns busy off.
    fail() {
      setFailed(true);
      setBusy(false);
    },
    end() {
      setBusy(false);
    },
  };
}

function Status() {
  const state = useStreaming();
  const labels = useLabels();
  const stop = useAction('stopStreaming');
  const { undo, canUndo, undoSteps } = useHistory();
  const count = state.added.nodes + state.added.edges + state.added.groups;
  const words = state.streaming
    ? `Writing: ${count} ${count === 1 ? 'element' : 'elements'}`
    : state.ended === 'complete'
      ? labels.streamComplete(state.added)
      : state.ended === 'stopped'
        ? labels.streamStopped(state.added)
        : 'Press Play to replay the answer';
  const top = undoSteps[0];
  const view = useViewport();
  const b = state.bounds;
  return (
    <div className='edit-tools'>
      <button
        type='button'
        onClick={stop.run}
        disabled={!stop.enabled}
        data-stream='stop'
      >
        {stop.label}
      </button>
      <button
        type='button'
        disabled={!state.streaming || !b}
        data-stream='show'
        onClick={() => {
          if (b) view.panTo(b.x + b.w / 2, b.y + b.h / 2);
        }}
      >
        Show
      </button>
      <button
        type='button'
        onClick={undo}
        disabled={!canUndo}
        data-stream='undo'
      >
        Undo
      </button>
      <span className='edit-selection' data-stream='status'>
        {words}
      </span>
      <span className='edit-selection' data-stream='step'>
        {top ? stepLabel(top.name, labels) : ''}
      </span>
    </div>
  );
}

function StreamReactPage() {
  const [store] = useState(() => createDiagramStore());
  const handles = useRef<(CanvasHandle | null)[]>([]);
  const answer = useRecordedAnswer();
  const [ends, setEnds] = useState<string[]>([]);

  useEffect(() => {
    Object.assign(window, {
      editPage: { stores: [store], canvases: handles.current },
      streamPage: { ends: () => ends },
    });
  }, [store, ends]);

  return (
    <EditorRoot
      store={store}
      source={answer.failed ? null : answer.text}
      streaming={answer.busy}
      settle={SETTLE}
      onStopStreaming={answer.end}
      onStreamingEnd={(_doc, info) => setEnds(e => [...e, info.ended])}
    >
      <div className='edit-page'>
        <header className='bar'>
          <div className='brand'>
            <span className='logo' aria-hidden='true' />
            <h1>Written while you edit, through the props</h1>
          </div>
          <div className='edit-tools stream-controls'>
            <button
              type='button'
              onClick={answer.start}
              disabled={answer.busy}
              data-stream='play'
            >
              Play
            </button>
            <button
              type='button'
              onClick={answer.fail}
              disabled={!answer.busy}
              data-stream='fail'
            >
              Fail
            </button>
          </div>
          <a className='jump' href='./stream.html'>
            The replay with no props
          </a>
        </header>
        <div className='edit-strip'>
          <Status />
        </div>
        <main className='edit-main'>
          <Canvas
            className='edit-canvas'
            title='Diagram being written'
            ref={handle => {
              handles.current[0] = handle;
            }}
          />
        </main>
      </div>
    </EditorRoot>
  );
}

// One root for the page's life: a hot reload in the dev server renders
// into the root it made before rather than making a second one.
const container = document.getElementById('root');
if (container) {
  const root: ReactRoot =
    (import.meta.hot?.data.root as ReactRoot | undefined) ??
    createRoot(container);
  if (import.meta.hot) import.meta.hot.data.root = root;
  root.render(
    <StrictMode>
      <StreamReactPage />
    </StrictMode>
  );
}
