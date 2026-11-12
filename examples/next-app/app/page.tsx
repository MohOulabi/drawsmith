import { ServerDiagram } from '@drawsmith/react/server';
import { sample } from './samples';

// Drawn on the server when the page is built: the HTML has the finished
// diagram, and the browser adds pan, zoom and the keyboard to it.
export default function Page() {
  return (
    <article>
      <h1>Drawn on the server</h1>
      <p>
        This diagram was laid out on the server. The page arrives with it in the
        HTML, so it is there before any script runs; once the page is live it
        pans and zooms, and its nodes can be reached with the keyboard.
      </p>
      <ServerDiagram
        source={sample('flowchart/architecture.mmd')}
        className='diagram'
      />
      <h2>A sequence</h2>
      <p>Sequence diagrams are drawn the same way.</p>
      <ServerDiagram
        source={sample('sequence/checkout-payment.mmd')}
        className='diagram'
      />
    </article>
  );
}
