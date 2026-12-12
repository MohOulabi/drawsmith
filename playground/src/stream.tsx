// A replay of a recorded answer: a chat reply that writes a flowchart in
// Mermaid, or the same flowchart as a document written as JSON
// (`?answer=json`, or the Answer list), or a mind map (`?answer=mindmap`),
// a sequence diagram (`?answer=sequence`), a class diagram
// (`?answer=class`, whose rows arrive in the middle of its boxes) or a
// board (`?answer=board`) in Mermaid, handed to the
// editor a little at a time, on a timer. A mind map grows from what is
// drawn and is laid out once more at a complete end; a sequence diagram is
// laid out fresh as each piece lands. While it
// is written the person can drag, rename and delete what is there; their
// edits stay, and Undo takes back only their own steps. Play starts or goes on, Pause holds the text where it
// is, Stop ends the writing where it is. Boxes nobody touched make room
// for what arrives, and at the end they are laid out once more, or kept
// where they grew (`?settle=keep`, or the At the end list). Show brings
// what is being written into the middle of the view. Once a writing has
// ended, Add to it sends the canvas as Mermaid (`toMermaid`) and replays a
// second recorded answer that repeats it and adds a few steps (two topics
// to a mind map, a message to a sequence diagram), written under `extend`
// with the names `toMermaid` gave, so only those are added. The repeated
// part is handed over in one piece, so the new steps start at once. Lay
// out selected runs the `autoLayoutSelection` command on the boxes picked.

import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import './styles.css';
import './edit.css';

import { createDiagramStore } from '@drawsmith/core/edit';
import {
  createStream,
  type Stream,
  type StreamState,
} from '@drawsmith/dom/stream';
import {
  Canvas,
  type CanvasHandle,
  EditorRoot,
  useCommand,
  useHistory,
  useViewport,
} from '@drawsmith/react/edit';
import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot, type Root as ReactRoot } from 'react-dom/client';

/** The recorded answer, prose and fence included, as a reply reads. */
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

/** The same flowchart as a document written as JSON. Text that starts with
 *  `{` is read as a document, each box and line written once it is whole. */
const JSON_ANSWER = `${JSON.stringify(
  {
    version: 1,
    kind: 'flowchart',
    direction: 'TB',
    nodes: [
      { id: 'Start', label: 'Order placed', shape: 'stadium' },
      { id: 'Check', label: 'In stock?', shape: 'diamond' },
      { id: 'Reserve', label: 'Reserve items' },
      { id: 'Backorder', label: 'Place back order' },
      { id: 'Notify', label: 'Tell the customer' },
      { id: 'Pay', label: 'Take payment' },
      { id: 'Paid', label: 'Paid?', shape: 'diamond' },
      { id: 'Pack', label: 'Pack the parcel' },
      { id: 'Retry', label: 'Ask for another card' },
      { id: 'Ship', label: 'Hand to the courier' },
      { id: 'Track', label: 'Send tracking link' },
      { id: 'Done', label: 'Delivered', shape: 'stadium' },
    ],
    edges: [
      { id: 'in-stock', from: 'Start', to: 'Check' },
      { id: 'yes', from: 'Check', to: 'Reserve', label: 'yes' },
      { id: 'no', from: 'Check', to: 'Backorder', label: 'no' },
      { id: 'tell', from: 'Backorder', to: 'Notify' },
      { id: 'pay', from: 'Reserve', to: 'Pay' },
      { id: 'paid', from: 'Pay', to: 'Paid' },
      { id: 'pack', from: 'Paid', to: 'Pack', label: 'yes' },
      { id: 'retry', from: 'Paid', to: 'Retry', label: 'no' },
      { id: 'again', from: 'Retry', to: 'Pay' },
      { id: 'ship', from: 'Pack', to: 'Ship' },
      { id: 'track', from: 'Ship', to: 'Track' },
      { id: 'done', from: 'Track', to: 'Done' },
      { id: 'told', from: 'Notify', to: 'Done' },
    ],
  },
  null,
  2
)}\n`;

/** A launch plan as a mind map. */
const MIND_MAP_ANSWER = `Here is the launch as a mind map:

\`\`\`mermaid
mindmap
  root((Launch plan))
    Product
      Feature freeze
      Docs site
        Getting started
        Reference
      Playground polish
    Marketing
      Launch post
      Demo video
      Newsletter
    Community
      Chat server
      Good first issues
      Contributor guide
    Risks
      Layout regressions
      Bundle size creep
\`\`\`
`;

/** A checkout as a sequence diagram, its labels of many lengths so its
 *  columns widen as longer ones arrive. */
const SEQUENCE_ANSWER = `Here is the checkout as a sequence diagram:

\`\`\`mermaid
sequenceDiagram
  actor Buyer
  participant Shop
  participant Orders as Order service
  Buyer->>Shop: Pay
  Shop->>Orders: create the order with the items in the basket
  participant Pay as Payments
  Orders->>Pay: charge
  Pay-->>Orders: charged
  loop until packed
    Orders->>Orders: check stock
  end
  participant Store as Warehouse
  Orders->>Store: pick, pack and hand the parcel to the courier
  Store-->>Orders: shipped
  Orders-->>Shop: order placed
  Shop-->>Buyer: Thank you, your order is on its way
\`\`\`
`;

/** A shop's orders as a class diagram. The rows written after the boxes
 *  go at the end of their part, which is the middle of a box. */
const CLASS_ANSWER = `Here are the classes behind an order:

\`\`\`mermaid
classDiagram
  class Customer {
    +name: string
    +email: string
    +placeOrder()
  }
  class Order {
    +id: string
    +total: number
    +pay()
    +cancel()
  }
  class LineItem {
    +quantity: number
    +price: number
  }
  class Product {
    +title: string
    +stock: number
  }
  Customer "1" --> "*" Order : places
  Order "1" *-- "*" LineItem : holds
  LineItem --> Product : of
  Order : +status: string
  Order : +ship()
  Customer : +address: string
  Product : +restock()
\`\`\`
`;

/** A team's week as a board. */
const BOARD_ANSWER = `Here is the week as a board:

\`\`\`mermaid
kanban
  todo[To do]
    t1[Write the release notes]
    t2[Record the demo video]
    t3[Answer the open questions]
  doing[In progress]
    d1[Fix the overlapping labels]
    d2[Review the docs pages]
  review[In review]
    r1[Shorter loading screen]
  done[Done]
    x1[Ship the new export dialog]
    x2[Update the font tables]
\`\`\`
`;

const ANSWERS = {
  mermaid: ANSWER,
  json: JSON_ANSWER,
  mindmap: MIND_MAP_ANSWER,
  sequence: SEQUENCE_ANSWER,
  class: CLASS_ANSWER,
  board: BOARD_ANSWER,
} as const;
type Answer = keyof typeof ANSWERS;

/** What the second answer adds after repeating the canvas it was sent,
 *  for each kind of diagram the first wrote. */
const MORE: Record<'flowchart' | 'mindmap' | 'sequence', string> = {
  flowchart: `  Done --> Review[Ask for a review]
  Review --> Happy{Happy?}
  Happy -->|yes| Thanks([Say thank you])
  Happy -->|no| Help[Offer help]
  Help --> Thanks
`,
  mindmap: `    Support
      Help desk
`,
  sequence: `  Shop-->>Buyer: Here is your receipt
`,
};

/** The second answer: the canvas as it was sent, and a little more.
 *  `from` is where the part that is new starts. */
function moreAnswer(
  sent: string,
  type: string
): { text: string; from: number } {
  const more = MORE[type as keyof typeof MORE] ?? MORE.flowchart;
  const repeated = `Here it is with a little more:\n\n\`\`\`mermaid\n${sent}`;
  return { text: `${repeated}${more}\`\`\`\n`, from: repeated.length };
}

const QUERY = new URLSearchParams(window.location.search);
/** Characters handed over per tick, and the time between ticks in ms. */
const CHUNK = Number(QUERY.get('chunk') ?? 6);
const SPEEDS = { slow: 120, normal: 60, fast: 20 } as const;
type Speed = keyof typeof SPEEDS;
type Settle = 'fresh' | 'keep';

const IDLE: StreamState = {
  status: 'idle',
  streaming: false,
  warnings: [],
  added: { nodes: 0, edges: 0, groups: 0 },
};

function History() {
  const { undo, redo, canUndo, canRedo, undoCount } = useHistory();
  const layOut = useCommand('autoLayoutSelection');
  return (
    <div className='edit-tools'>
      <button type='button' onClick={undo} disabled={!canUndo}>
        Undo
      </button>
      <button type='button' onClick={redo} disabled={!canRedo}>
        Redo
      </button>
      <button
        type='button'
        onClick={() => void layOut.run()}
        disabled={!layOut.enabled}
        data-stream='layout-selected'
      >
        Lay out selected
      </button>
      <span className='edit-selection'>{undoCount} of your steps</span>
    </div>
  );
}

/** Brings the box round what is being written into the middle of the
 *  view. */
function Show({ state }: { state: StreamState }) {
  const view = useViewport();
  const b = state.bounds;
  return (
    <button
      type='button'
      disabled={!b}
      data-stream='show'
      onClick={() => {
        if (b) view.panTo(b.x + b.w / 2, b.y + b.h / 2);
      }}
    >
      Show
    </button>
  );
}

function StreamPage() {
  const [store] = useState(() => createDiagramStore());
  const handles = useRef<(CanvasHandle | null)[]>([]);
  const stream = useRef<Stream | null>(null);
  const [at, setAt] = useState(0);
  const atNow = useRef(0);
  atNow.current = at;
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<Speed>(
    (QUERY.get('speed') as Speed | null) ?? 'normal'
  );
  const [state, setState] = useState<StreamState>(IDLE);
  const [settle, setSettle] = useState<Settle>(
    QUERY.get('settle') === 'keep' ? 'keep' : 'fresh'
  );
  const [answer, setAnswer] = useState<Answer>(() => {
    const asked = QUERY.get('answer');
    return asked && asked in ANSWERS ? (asked as Answer) : 'mermaid';
  });
  /** True from a press of Add to it until the next Play. */
  const [adding, setAdding] = useState(false);
  /** The answer being replayed, chosen when Play starts a writing. */
  const text = useRef<string>(ANSWERS[answer]);
  /** How many shapes the writing had written each time it said so. */
  const counts = useRef<number[]>([]);

  // Hands over the next piece of the answer each tick while playing; the
  // whole answer ends the writing as complete.
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setAt(was => Math.min(text.current.length, was + CHUNK));
    }, SPEEDS[speed]);
    return () => window.clearInterval(timer);
  }, [playing, speed]);

  useEffect(() => {
    const s = stream.current;
    if (!s || at === 0) return;
    s.setSource(text.current.slice(0, at));
    if (at >= text.current.length) {
      s.end();
      setPlaying(false);
    }
  }, [at]);

  /** Starts replaying `answer` as a new writing `s`, its first `from`
   *  characters handed over in one piece. */
  function begin(s: Stream, answer: string, from = 0): void {
    text.current = answer;
    counts.current = [];
    s.subscribe(() => {
      setState(s.getState());
      counts.current.push(s.getState().added.nodes);
    });
    stream.current = s;
    setState(s.getState());
    setAt(from);
  }

  function play(): void {
    if (!stream.current || stream.current.getState().ended) {
      const session = handles.current[0]?.getSession();
      if (!session) return;
      setAdding(false);
      begin(createStream(session, { settle }), ANSWERS[answer]);
    }
    setPlaying(true);
  }

  /** Sends the canvas as Mermaid and replays an answer that adds to it. */
  async function addToIt(): Promise<void> {
    const session = handles.current[0]?.getSession();
    if (!session || !stream.current?.getState().ended) return;
    setAdding(true);
    const { toMermaid } = await import('@drawsmith/core/mermaid/write');
    const sent = toMermaid(store.getState().doc);
    const more = moreAnswer(sent.text, sent.type);
    begin(
      createStream(session, { settle, extend: { names: sent.names } }),
      more.text,
      more.from
    );
    setPlaying(true);
  }

  function stop(): void {
    setPlaying(false);
    stream.current?.stop();
  }

  // The browser check drives the page through these. The list is the
  // one the canvas's ref writes into, so it always holds the handle now.
  useEffect(() => {
    Object.assign(window, {
      editPage: { stores: [store], canvases: handles.current },
      streamPage: {
        state: () => stream.current?.getState() ?? IDLE,
        // The text handed over so far, and a way to hand other text, as a
        // reply that is written again would.
        source: () => text.current.slice(0, atNow.current),
        setSource: (next: string) => stream.current?.setSource(next),
        counts: () => counts.current,
      },
    });
  }, [store]);

  const writing = state.streaming && !state.ended;
  const did = adding ? 'added' : 'written';
  const words =
    adding && !state.ended
      ? `Adding to it: ${state.added.nodes} shapes and ${state.added.edges} lines so far`
      : state.ended
        ? `Ended ${state.ended}: ${state.added.nodes} shapes and ${state.added.edges} lines ${did}`
        : writing
          ? `Writing: ${state.added.nodes} shapes and ${state.added.edges} lines so far`
          : 'Press Play to replay the answer';

  return (
    <EditorRoot store={store}>
      <div className='edit-page'>
        <header className='bar'>
          <div className='brand'>
            <span className='logo' aria-hidden='true' />
            <h1>Written while you edit</h1>
          </div>
          <div className='edit-tools stream-controls'>
            <button
              type='button'
              onClick={play}
              disabled={playing}
              data-stream='play'
            >
              Play
            </button>
            <button
              type='button'
              onClick={() => setPlaying(false)}
              disabled={!playing}
              data-stream='pause'
            >
              Pause
            </button>
            <button
              type='button'
              onClick={stop}
              disabled={!writing}
              data-stream='stop'
            >
              Stop
            </button>
            <button
              type='button'
              onClick={() => void addToIt()}
              disabled={!state.ended || playing}
              data-stream='add'
            >
              Add to it
            </button>
            <Show state={state} />
            <label className='edit-sample'>
              <span>At the end</span>
              <select
                value={settle}
                onChange={e => setSettle(e.target.value as Settle)}
                data-stream='settle'
              >
                <option value='fresh'>Lay out again</option>
                <option value='keep'>Keep as grown</option>
              </select>
            </label>
            <label className='edit-sample'>
              <span>Answer</span>
              <select
                value={answer}
                onChange={e => setAnswer(e.target.value as Answer)}
                data-stream='answer'
              >
                <option value='mermaid'>Mermaid</option>
                <option value='json'>JSON</option>
                <option value='mindmap'>Mind map</option>
                <option value='sequence'>Sequence diagram</option>
                <option value='class'>Class diagram</option>
                <option value='board'>Board</option>
              </select>
            </label>
            <label className='edit-sample'>
              <span>Speed</span>
              <select
                value={speed}
                onChange={e => setSpeed(e.target.value as Speed)}
              >
                <option value='slow'>Slow</option>
                <option value='normal'>Normal</option>
                <option value='fast'>Fast</option>
              </select>
            </label>
            <span className='edit-selection' role='status'>
              {words}
            </span>
          </div>
          <a className='jump' href='./edit.html'>
            The editor
          </a>
        </header>
        <div className='edit-strip'>
          <History />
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
      <StreamPage />
    </StrictMode>
  );
}
