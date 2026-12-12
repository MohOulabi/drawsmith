import type { DiagramDoc } from '@drawsmith/core';
import { Suspense, use } from 'react';
import { OrderEditor } from './order-editor';

const saved: Promise<DiagramDoc> = fetch('/api/diagram').then(response => {
  if (!response.ok) throw new Error('The saved diagram could not be read.');
  return response.json();
});

function SavedEditor() {
  const doc = use(saved);
  return <OrderEditor initialDoc={doc} />;
}

export default function App() {
  return (
    <div
      style={{ width: '100%', maxWidth: 768, margin: '0 auto', padding: 32 }}
    >
      <Suspense fallback={<p>Opening the diagram…</p>}>
        <SavedEditor />
      </Suspense>
    </div>
  );
}
