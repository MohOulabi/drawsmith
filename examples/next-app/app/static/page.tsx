import { StaticDiagram } from '@drawsmith/react/server';
import { sample } from '../samples';

// Markup only: these diagrams need no script at all, and take their
// colours from the page's theme.
export default function Page() {
  return (
    <article>
      <h1>No script</h1>
      <p>
        These diagrams are plain SVG in the HTML. They scale like images, follow
        the page between light and dark, and carry a description for screen
        readers.
      </p>
      <StaticDiagram source={sample('class/library-lending.mmd')} />
      <StaticDiagram source={sample('state/order-lifecycle.mmd')} />
    </article>
  );
}
