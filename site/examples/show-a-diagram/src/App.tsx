import { Diagram } from '@drawsmith/react';

// [!mark mermaid:6]
const orderFlow = `flowchart LR
  cart([Cart]) --> pay{Pay now?}
  pay -->|now| card[Card payment]
  pay -->|later| invoice[Send an invoice]
  card --> done([Order placed])
  invoice --> done`;

export default function App() {
  return (
    // [!mark width] [!note A full width, since the diagram is as wide as the box it is in.]
    <div
      style={{ width: '100%', maxWidth: 768, margin: '0 auto', padding: 32 }}
    >
      {/* [!mark diagram] */}
      <Diagram source={orderFlow} title='Order flow' colors='system' />
    </div>
  );
}
