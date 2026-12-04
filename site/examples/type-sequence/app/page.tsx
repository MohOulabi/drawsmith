import { Diagram } from '@drawsmith/react';

// [!mark text:14]
const checkout = `sequenceDiagram
  participant Web as Web app
  participant Api as Orders API
  participant Pay as Payments
  Web->>+Api: POST /orders
  Api->>+Pay: Authorise the card
  alt The card is authorised
    Pay-->>Api: Approved
  else The card is declined
    Pay-->>Api: Declined
  end
  deactivate Pay
  Note over Web,Api: The order is saved either way
  Api-->>-Web: 201 Created`;

export default function Home() {
  return (
    <div className='mx-auto w-full max-w-3xl p-8'>
      {/* [!mark diagram] */}
      <Diagram source={checkout} title='Checkout' colors='system' />
    </div>
  );
}
