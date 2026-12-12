import { coerceDoc, type DiagramDoc } from '@drawsmith/core';
import { Diagram } from '@drawsmith/react';
import { useState } from 'react';
import sequence from './diagrams/checkout-sequence.json';
import flow from './diagrams/order-flow.json';
import architecture from './diagrams/shop-architecture.json';
import { LOOKS } from './looks';

const DIAGRAMS = [
  { id: 'flow', title: 'Order flow', doc: coerceDoc(flow).doc },
  { id: 'sequence', title: 'Checkout', doc: coerceDoc(sequence).doc },
  { id: 'architecture', title: 'The shop', doc: coerceDoc(architecture).doc },
];

// [!mark dressed:8] [!note Each look dresses each document once, when the app loads, so a switch draws objects it has seen before.]
const DRESSED = new Map<string, DiagramDoc[]>(
  LOOKS.map(look => [
    look.id,
    DIAGRAMS.map(diagram =>
      look.dress ? look.dress(diagram.doc) : diagram.doc
    ),
  ])
);

export default function App({
  look: chosen,
  onLook,
}: {
  /** The look to show, when the page holds the choice. */
  look?: string;
  onLook?: (id: string) => void;
}) {
  const [own, setOwn] = useState(LOOKS[0]?.id ?? '');
  const id = chosen ?? own;
  const look = LOOKS.find(l => l.id === id) ?? LOOKS[0];
  if (!look) return null;
  const docs = DRESSED.get(look.id) ?? [];
  const choose = (next: string) => {
    setOwn(next);
    onLook?.(next);
  };

  return (
    <div className='looks' data-look={look.id} data-ground={look.ground}>
      <fieldset className='looks-switch'>
        <legend>Look</legend>
        {LOOKS.map(l => (
          <button
            key={l.id}
            type='button'
            aria-pressed={l.id === look.id}
            onClick={() => choose(l.id)}
          >
            {l.name}
          </button>
        ))}
      </fieldset>
      {/* [!mark sheet:25] [!note A new key for each look starts the sheet afresh, so the page fades it in once and nothing slides from one look to the next.] */}
      <section key={look.id} className='looks-sheet' aria-label={look.name}>
        <header className='looks-head'>
          <h2>{look.name}</h2>
          <p>{look.about}</p>
        </header>
        <div className='looks-grid'>
          {DIAGRAMS.map((diagram, i) => (
            <figure
              key={diagram.id}
              className={`looks-figure looks-${diagram.id}`}
            >
              <figcaption>{diagram.title}</figcaption>
              <Diagram
                doc={docs[i]}
                title={`${diagram.title}, ${look.name}`}
                theme={look.theme}
                fontSet={look.fontSet}
                shapes={look.shapes}
                icons={look.icons}
                transformScene={look.transformScene}
              />
            </figure>
          ))}
        </div>
      </section>
    </div>
  );
}
