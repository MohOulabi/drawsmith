import type { DiagramDoc } from '@drawsmith/core';
import { Suspense, use } from 'react';
import { OrderEditor } from './order-editor';

// [!mark load:6] [!note Asked once, when the app loads, so every render waits on the same request.]
const saved: Promise<DiagramDoc> = fetch('/api/diagram').then(response => {
  // [!note A server that cannot answer stops the app, so a failed read is never saved over the diagram.]
  if (!response.ok) throw new Error('The saved diagram could not be read.');
  return response.json();
});

function SavedEditor() {
  const doc = use(saved); // [!mark use]
  return <OrderEditor initialDoc={doc} />;
}

export default function App() {
  return (
    <div
      style={{ width: '100%', maxWidth: 768, margin: '0 auto', padding: 32 }}
    >
      {/* [!mark wait:3] [!note Shown for the moment the request takes.] */}
      <Suspense fallback={<p>Opening the diagram…</p>}>
        <SavedEditor />
      </Suspense>
    </div>
  );
}
