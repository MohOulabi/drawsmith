import { connection } from 'next/server';
import { Suspense } from 'react';
import { readDiagram } from '../../server/diagram-store';
import { OrderEditor } from '../order-editor';

export default function Page() {
  return (
    // [!note Shown for the moment the read takes.]
    <Suspense fallback={<p>Opening the diagram…</p>}>
      <SavedEditor />
    </Suspense>
  );
}

async function SavedEditor() {
  // [!mark load:3] [!note Reads the diagram on every visit, not once when the app is built.]
  await connection();
  const doc = await readDiagram();
  return <OrderEditor initialDoc={doc} />;
}
