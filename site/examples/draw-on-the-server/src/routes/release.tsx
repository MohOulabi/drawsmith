import { Diagram } from '@drawsmith/react';
import { prepareDiagram } from '@drawsmith/react/server';
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { useState } from 'react';
import { releaseFlow } from '../../lib/release-flow';

// [!mark prepare:3] [!note A server function runs on your server only, even when the page is reached by a link in the browser.]
const prepareRelease = createServerFn({ method: 'GET' }).handler(() =>
  prepareDiagram({ source: releaseFlow })
);

export const Route = createFileRoute('/release')({
  loader: () => prepareRelease(), // [!note The drawing is plain JSON, so it travels to the browser with the page.]
  component: ReleasePage,
});

function ReleasePage() {
  const prepared = Route.useLoaderData();
  const [picked, setPicked] = useState('Click a step.');
  return (
    <div
      style={{ width: '100%', maxWidth: 768, margin: '0 auto', padding: 32 }}
    >
      <Diagram
        // [!mark client:2] [!note The same text as on the server, so Diagram knows the drawing is its own.]
        source={releaseFlow}
        prepared={prepared}
        title='Releasing'
        colors='system'
        onNodeClick={(_id, node) => setPicked(`You picked ${node.label}.`)}
      />
      <p>{picked}</p>
    </div>
  );
}
