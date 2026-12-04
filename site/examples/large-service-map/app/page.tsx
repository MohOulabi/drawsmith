import { connection } from 'next/server';
import { Suspense } from 'react';
import { getServiceMap } from '../lib/service-map';
import { ServiceMap } from './service-map';

export default function Home() {
  return (
    <main className='mx-auto w-full max-w-5xl p-8'>
      <Suspense fallback={<p>Loading the map…</p>}>
        <SavedMap />
      </Suspense>
    </main>
  );
}

async function SavedMap() {
  // [!mark load:3]
  await connection();
  const doc = await getServiceMap();
  return <ServiceMap doc={doc} />;
}
