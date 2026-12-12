import { connection } from 'next/server';
import { Suspense } from 'react';
import { readDiagram } from '../../../server/diagram-store';
import App from '../../App';

export default function EditorPage() {
  return (
    // [!note Shown for the moment the read takes.]
    <Suspense fallback={<p>Opening the diagram…</p>}>
      <SavedDiagram />
    </Suspense>
  );
}

async function SavedDiagram() {
  // [!mark load:3] [!note Reads the saved diagram on every visit, not once when the app is built.]
  await connection();
  const doc = await readDiagram();
  return <App doc={doc} />;
}
