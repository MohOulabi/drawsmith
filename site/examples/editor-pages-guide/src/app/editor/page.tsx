import { connection } from 'next/server';
import { Suspense } from 'react';
import { readDiagram } from '../../../server/diagram-store';
import App from '../../App';

export default function EditorPage() {
  return (
    <Suspense fallback={<p>Opening the diagram…</p>}>
      <SavedFile />
    </Suspense>
  );
}

async function SavedFile() {
  // [!mark load:3] [!note Reads the saved file on every visit, not once when the app is built.]
  await connection();
  const file = await readDiagram();
  return <App file={file} />;
}
