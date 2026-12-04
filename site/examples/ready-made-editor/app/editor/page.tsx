import { connection } from 'next/server';
import { Suspense } from 'react';
import { readDiagram } from '../../lib/diagram-store';
import { DiagramEditor } from './diagram-editor';

export default function EditorPage() {
  return (
    // [!note Shown for the moment the read takes.]
    <Suspense fallback={<p>Opening the diagram…</p>}>
      <SavedDiagram />
    </Suspense>
  );
}

async function SavedDiagram() {
  // [!mark load:2] [!note Reads the diagram on every visit, not once when the app is built.]
  await connection();
  const doc = await readDiagram();
  return <DiagramEditor initialDoc={doc} />;
}
