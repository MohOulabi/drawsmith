import { sample } from '../../samples';
import { PdfButton } from './pdf-button';

// The PDF written in the browser, from a client component.
export default function Page() {
  return (
    <article>
      <h1>A PDF in the page</h1>
      <PdfButton source={sample('flowchart/checkout-flow.mmd')} />
    </article>
  );
}
