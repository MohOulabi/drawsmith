import Link from 'next/link';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { listDiagrams } from '../../../server/diagram-store';

export default function DiagramsPage() {
  return (
    <main className='mx-auto w-full max-w-3xl p-8'>
      <h1 className='mb-4 text-2xl font-semibold'>Diagrams</h1>
      <Suspense fallback={<p>Listing the diagrams…</p>}>
        <DiagramList />
      </Suspense>
    </main>
  );
}

// [!mark list:13]
async function DiagramList() {
  await connection();
  const ids = await listDiagrams();
  return (
    <ul>
      {ids.map(id => (
        <li key={id}>
          <Link href={`/diagrams/${id}`}>{id}</Link>
        </li>
      ))}
    </ul>
  );
}
