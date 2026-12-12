import { fromMermaid } from '@drawsmith/core/mermaid';
import { CheckoutEditor } from './checkout-editor';

// [!mark text:14] [!note The same text as on the page that shows the diagram.]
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

export default function App() {
  // [!mark read:2] [!note The text read into a document. In Next.js this runs on your server, and the document, plain JSON, travels to the editor as a prop.]
  const read = fromMermaid(checkout);
  if (read.status !== 'ok') return <p>This text holds no sequence diagram.</p>;
  return (
    <div className='mx-auto w-full max-w-3xl p-8'>
      <CheckoutEditor initialDoc={read.doc} />
    </div>
  );
}
