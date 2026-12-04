import { connection } from 'next/server';
import { Suspense } from 'react';
import { readDiagram } from '../../lib/diagram-store';
import { OrderEditor } from './order-editor';

export default function EditPage() {
  return (
    <main className='mx-auto w-full max-w-3xl p-8'>
      <h1 className='mb-4 text-2xl font-semibold'>Edit the order flow</h1>
      {/* [!mark wait:3] [!note Shown for the moment the read takes.] */}
      <Suspense fallback={<p>Loading the diagram…</p>}>
        <SavedOrderEditor />
      </Suspense>
    </main>
  );
}

async function SavedOrderEditor() {
  // [!mark load:2] [!note Reads the diagram on every visit, not once when the app is built.]
  await connection();
  const doc = await readDiagram();
  return <OrderEditor initialDoc={doc} />;
}
