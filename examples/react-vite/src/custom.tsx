import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import './styles.css';
import './custom.css';

import type { DiagramDoc, DiagramEdge, DiagramNode } from '@drawsmith/core';
import { createDiagramStore } from '@drawsmith/core/edit';
import {
  type ContentState,
  Diagram,
  type DiagramHandle,
  type RenderEdgeLabel,
  type RenderNode,
} from '@drawsmith/react';
import { Canvas, type CanvasHandle } from '@drawsmith/react/edit';
import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';

/** What a card shows, kept in the node's `meta`. */
interface CardData {
  title: string;
  fields: [string, string][];
  status: 'ok' | 'warn' | 'down';
}

function card(
  title: string,
  a: [string, string],
  b: [string, string],
  status: CardData['status']
): DiagramNode['meta'] {
  return { card: { title, fields: [a, b], status } };
}

const DOC: DiagramDoc = {
  version: 1,
  direction: 'LR',
  nodes: [
    {
      id: 'orders',
      label: 'Orders',
      meta: card('Orders', ['Rows', '12,408'], ['Owner', 'Sales'], 'ok'),
    },
    {
      id: 'payments',
      label: 'Payments',
      meta: card('Payments', ['Rows', '9,311'], ['Owner', 'Finance'], 'warn'),
    },
    {
      id: 'stock',
      label: 'Stock',
      meta: card('Stock', ['Rows', '3,020'], ['Owner', 'Stores'], 'down'),
    },
    {
      id: 'shipping',
      label: 'Shipping',
      meta: card('Shipping', ['Rows', '7,644'], ['Owner', 'Logistics'], 'ok'),
    },
    { id: 'counter', label: 'Clicks', meta: { counter: true } },
    { id: 'plain', label: 'A plain node' },
  ],
  edges: [
    {
      id: 'paid',
      from: 'orders',
      to: 'payments',
      label: 'paid',
      meta: { pill: true },
    },
    { id: 'reserved', from: 'payments', to: 'stock' },
    { id: 'ships', from: 'stock', to: 'shipping', label: 'ships' },
    { id: 'done', from: 'shipping', to: 'plain' },
    { id: 'counted', from: 'orders', to: 'counter' },
  ],
};

/** Many cards in a grid, placed, for timing a drag. */
function bigDoc(count: number): DiagramDoc {
  const nodes: DiagramNode[] = [];
  const edges: DiagramEdge[] = [];
  const columns = 20;
  for (let i = 0; i < count; i++) {
    nodes.push({
      id: `n${i}`,
      label: `Table ${i}`,
      x: (i % columns) * 260,
      y: Math.floor(i / columns) * 150,
      meta: card(
        `Table ${i}`,
        ['Rows', String(1000 + i * 7)],
        ['Owner', 'Team'],
        (['ok', 'warn', 'down'] as const)[i % 3] ?? 'ok'
      ),
    });
    if (i % columns)
      edges.push({ id: `e${i}`, from: `n${i - 1}`, to: `n${i}` });
  }
  return { version: 1, nodes, edges };
}

function cardOf(node: DiagramNode): CardData | undefined {
  return (node.meta as { card?: CardData } | undefined)?.card;
}

/** Renders of each card, by node id, for the browser check. */
const RENDERS: Record<string, number> = {};

function Card(props: { data: CardData; id: string }) {
  RENDERS[props.id] = (RENDERS[props.id] ?? 0) + 1;
  const { data } = props;
  return (
    <div className='card' data-card={props.id}>
      <div className='card-title'>
        <span className={`card-dot ${data.status}`} />
        {data.title}
      </div>
      <dl>
        {data.fields.map(([k, v]) => (
          <div key={k} style={{ display: 'contents' }}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** A node with a button inside: the button takes its own clicks. */
function Counter(props: { id: string }) {
  const [clicks, setClicks] = useState(0);
  return (
    <div className='card' data-card={props.id}>
      <div className='card-title'>Clicks</div>
      <button
        type='button'
        data-drawsmith-interactive
        onClick={() => setClicks(c => c + 1)}
      >
        Clicked {clicks} {clicks === 1 ? 'time' : 'times'}
      </button>
    </div>
  );
}

const renderNode: RenderNode = (node: DiagramNode, _state: ContentState) => {
  const data = cardOf(node);
  if (data) return <Card data={data} id={node.id} />;
  if ((node.meta as { counter?: boolean } | undefined)?.counter)
    return <Counter id={node.id} />;
  return undefined;
};

const renderEdgeLabel: RenderEdgeLabel = edge =>
  (edge.meta as { pill?: boolean } | undefined)?.pill ? (
    <span className='pill' data-pill={edge.id}>
      <span aria-hidden='true'>&#10003;</span>
      {edge.label}
    </span>
  ) : undefined;

/** Cards and the counter have their own size; layout needs it first. */
function nodeSize(node: DiagramNode): { w: number; h: number } | undefined {
  if (cardOf(node)) return { w: 200, h: 96 };
  if ((node.meta as { counter?: boolean } | undefined)?.counter)
    return { w: 160, h: 80 };
  return undefined;
}

/** The page follows the reader's light or dark setting. */
function usePageTheme(): void {
  useEffect(() => {
    const html = document.documentElement;
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      html.classList.toggle('dark', query.matches);
      html.classList.toggle('light', !query.matches);
    };
    apply();
    query.addEventListener('change', apply);
    return () => query.removeEventListener('change', apply);
  }, []);
}

/** The diagram with one more card between two, so the others move. */
const GROWN: DiagramDoc = {
  ...DOC,
  nodes: [
    ...DOC.nodes,
    {
      id: 'audit',
      label: 'Audit',
      meta: card('Audit', ['Rows', '412'], ['Owner', 'Risk'], 'ok'),
    },
  ],
  edges: [
    ...DOC.edges.filter(e => e.id !== 'paid'),
    {
      id: 'paid',
      from: 'orders',
      to: 'audit',
      label: 'paid',
      meta: { pill: true },
    },
    { id: 'audited', from: 'audit', to: 'payments' },
  ],
};

const BIG = Number(new URLSearchParams(window.location.search).get('n') ?? 0);

function App() {
  usePageTheme();
  const doc = useState(() => (BIG > 0 ? bigDoc(BIG) : DOC))[0];
  // The viewer's document, which the browser check grows by a card.
  const [shown, setShown] = useState(doc);
  const [store] = useState(() => createDiagramStore({ doc }));
  const diagram = useRef<DiagramHandle>(null);
  const canvas = useRef<CanvasHandle>(null);
  useEffect(() => {
    Object.assign(window, {
      customPage: {
        diagram,
        canvas,
        store,
        renders: RENDERS,
        grow: () => setShown(GROWN),
      },
    });
  }, [store]);
  return (
    <>
      <header className='bar'>
        <div className='brand'>
          <span className='mark' aria-hidden='true' />
          <h1>Content of your own</h1>
        </div>
        <a className='jump' href='./'>
          The viewer
        </a>
      </header>
      <main className={BIG > 0 ? 'custom-page big' : 'custom-page'}>
        {BIG > 0 ? null : (
          <>
            <h2>Read-only</h2>
            <Diagram
              ref={diagram}
              className='custom-view custom-viewer'
              label='Tables, read-only'
              doc={shown}
              renderNode={renderNode}
              renderEdgeLabel={renderEdgeLabel}
              nodeSize={nodeSize}
            />
            <h2>Editable</h2>
          </>
        )}
        <Canvas
          ref={canvas}
          store={store}
          className='custom-view custom-editor'
          label='Tables, editable'
          renderNode={renderNode}
          renderEdgeLabel={renderEdgeLabel}
          nodeSize={nodeSize}
        />
      </main>
    </>
  );
}

const root = document.getElementById('root');
if (root)
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
