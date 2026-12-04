import { connection } from 'next/server';
import { Suspense } from 'react';
import { readDiagram } from '../lib/diagram-store';
import { OrderFlow } from './order-flow';

export default function Home() {
  return (
    <main className='mx-auto w-full max-w-3xl p-8'>
      <h1 className='mb-4 text-2xl font-semibold'>Order flow</h1>
      <Suspense fallback={<p>Loading the diagram…</p>}>
        <SavedOrderFlow />
      </Suspense>
    </main>
  );
}

async function SavedOrderFlow() {
  // [!mark load:3]
  await connection();
  const doc = await readDiagram();
  return <OrderFlow doc={doc} />;
}
