import { Diagram } from '@drawsmith/react';

const orderFlow = `flowchart LR
  cart([Cart]) --> pay{Pay now?}
  pay -->|now| card[Card payment]
  pay -->|later| invoice[Send an invoice]
  card --> done([Order placed])
  invoice --> done`;

// The first page of the docs as a reader copies it: a Server Component
// that hands plain text to Diagram, light or dark with the computer.
export default function Page() {
  return (
    <article>
      <h1>Copied from the first page</h1>
      <Diagram
        source={orderFlow}
        title='Order flow'
        colors='system'
        className='diagram'
      />
      <Diagram
        source={orderFlow}
        title='Order flow, page colours'
        className='diagram'
      />
    </article>
  );
}
