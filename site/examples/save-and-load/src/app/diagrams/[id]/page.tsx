import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { readDiagram } from '../../../../server/diagram-store';
import { DiagramEditor } from '../../../diagram-editor';

export default function DiagramPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <main className='mx-auto w-full max-w-3xl p-8'>
      <Suspense fallback={<p>Opening the diagram…</p>}>
        <SavedDiagram params={params} />
      </Suspense>
    </main>
  );
}

// [!mark load:12]
async function SavedDiagram({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const doc = await readDiagram(id);
  if (!doc) notFound();
  return (
    <>
      <h1 className='mb-4 text-2xl font-semibold'>{id}</h1>
      {/* [!note A new key gives each diagram an editor of its own, with its own history.] */}
      <DiagramEditor key={id} id={id} initialDoc={doc} />
    </>
  );
}
