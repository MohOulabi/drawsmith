import { Diagram } from '@drawsmith/react';

// [!mark mermaid:6]
const orderFlow = `flowchart LR
  cart([Cart]) --> pay{Pay now?}
  pay -->|now| card[Card payment]
  pay -->|later| invoice[Send an invoice]
  card --> done([Order placed])
  invoice --> done`;

export default function Home() {
  return (
    <div className='mx-auto max-w-3xl p-8'>
      {/* [!mark diagram] [!note Plain text props travel from your server to the browser, so this page needs no use client line.] */}
      <Diagram source={orderFlow} title='Order flow' colors='system' />
    </div>
  );
}
