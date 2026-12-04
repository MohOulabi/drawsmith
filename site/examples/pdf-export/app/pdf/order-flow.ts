// The diagram the page shows and both PDFs are made from.
export const ORDER_FLOW = `flowchart LR
  cart([Cart]) --> pay{Pay now?}
  pay -->|now| card[Card payment]
  pay -->|later| invoice[Send an invoice]
  card --> done([Order placed])
  invoice -.-> done`;
