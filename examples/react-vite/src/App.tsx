import { fromMermaid } from '@drawsmith/core/mermaid';
import { Diagram } from '@drawsmith/react';
import { Editor } from './Editor';

// The diagram, written as Mermaid text.
const orderFlow = `flowchart LR
  cart([Cart]) --> pay{Pay now?}
  pay -->|now| card[Card payment]
  pay -->|later| invoice[Send an invoice]
  card --> done([Order placed])
  invoice --> done`;

// The same text read into a document, which the editor starts from.
const read = fromMermaid(orderFlow);
const orderDoc = read.status === 'ok' ? read.doc : undefined;

export function App() {
  return (
    <main className='page'>
      <header className='intro'>
        <h1>Drawsmith with Vite and React</h1>
        <p>
          One order flow, written as Mermaid text. The first panel shows it as
          it is, and in the second you can edit it.
        </p>
      </header>

      <div className='panels'>
        <section className='panel' aria-labelledby='shown'>
          <h2 id='shown'>Shown</h2>
          <p className='hint'>Hold Ctrl and scroll to zoom, then drag.</p>
          <div className='frame'>
            <Diagram source={orderFlow} title='Order flow' colors='system' />
          </div>
        </section>

        <section className='panel' aria-labelledby='edited'>
          <h2 id='edited'>Edited</h2>
          <p className='hint'>Drag a stage, or select one and press Delete.</p>
          <Editor doc={orderDoc} />
        </section>
      </div>
    </main>
  );
}
