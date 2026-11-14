import { ServerDiagram } from '@drawsmith/react/server';

const source = `sequenceDiagram
  participant Page
  participant Server
  Page->>Server: Request /docs
  Server->>Server: Lay out and draw the diagram
  Server-->>Page: HTML with the finished SVG
  Page->>Page: Pan, zoom and keys, nothing drawn again`;

// A Server Component: the diagram is in the HTML, drawn when the page is
// built, and the browser only adds pan, zoom and the keyboard.
export function ServerDrawn() {
  return <ServerDiagram source={source} title='Drawn on the server' />;
}
