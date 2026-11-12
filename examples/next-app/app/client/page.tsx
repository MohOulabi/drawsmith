import { sample } from '../samples';
import { Editor } from './editor';

// The text is read on the server; the diagram is drawn in the browser, and
// again whenever the text changes.
export default function Page() {
  return (
    <article>
      <h1>Drawn in the browser</h1>
      <p>Edit the text; the diagram follows.</p>
      <Editor initial={sample('flowchart/checkout-flow.mmd')} />
    </article>
  );
}
