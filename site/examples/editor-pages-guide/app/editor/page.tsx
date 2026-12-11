import { connection } from 'next/server';
import { Suspense } from 'react';
import { readDiagram } from '../../lib/diagram-store';
import { DiagramEditor } from './diagram-editor';

export default function EditorPage() {
  return (
    <Suspense fallback={<p>Opening the diagram…</p>}>
      <SavedDiagram />
    </Suspense>
  );
}

async function SavedDiagram() {
  await connection();
  const file = await readDiagram();
  return <DiagramEditor initialFile={file} />;
}
